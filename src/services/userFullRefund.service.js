import "../config/environment.js";
import db from "../databases/models/index.js";
import * as Sentry from "@sentry/node";
import AirwallexPaymentService from "./airwallexPayment.service.js";
import { enqueueDeleteAccountRefund } from "../queues/airwallexRefund.queue.js";
import ActiveOperationService, { OP_TYPE } from "./activeOperations.service.js";
import NotificationService from "./notification.service.js"; 
const { AirwallexPaymentIntent, sequelize, Op, AirwallexPaymentIntentRefundBulkRecords, AirwallexPaymentIntentRefund, AirwallexPaymentSplitReverse } = db;

export default class UserFullRefundService {
  static async getRefundablePaymentIntents(userId, transaction) {
    return AirwallexPaymentIntent.findAll({
      where: {
        userId,
        isCompleteRefund: false,
        isCompleteReverseSplit: false,
        status: "SUCCEEDED",
        // add this if you only want successful payments, e.g. status: "SUCCEEDED"
        [Op.and]: [
          // totalRefundAmount = totalReverseSplitAmount (NULL treated as 0)
          db.Sequelize.literal(
            `COALESCE("totalRefundAmount", 0) = COALESCE("totalReverseSplitAmount", 0)`,
          ),
          // splitAmount - totalRefundAmount > 0
          db.Sequelize.literal(
            `COALESCE("splitAmount", 0) - COALESCE("totalRefundAmount", 0) > 0`,
          ),
        ],
      },
      attributes: {
        include: [
          [
            db.Sequelize.literal(
              `COALESCE("splitAmount", 0) - COALESCE("totalRefundAmount", 0)`,
            ),
            "refundableAmount",
          ],
        ],
      },
      order: [["createdAt", "DESC"]], // newest first (LIFO)
      transaction,
      limit: 10, // limit to 10 refundable payment intents at a time
      lock: transaction ? transaction.LOCK.UPDATE : undefined, // prevents double refunds
    });
  }
  static allocateRefund(intents, walletBalance) {
    let remaining = Math.round(Number(walletBalance) * 100); // work in cents
    const allocations = [];

    for (const intent of intents) {
      if (remaining <= 0) break;

      const refundable = Math.round(
        Number(intent.get("refundableAmount")) * 100,
      );
      const refundNow = Math.min(refundable, remaining);

      allocations.push({ intent, amount: refundNow / 100 });
      remaining -= refundNow;
    }

    return allocations;
  }

  static async userBalanceFullRefund(userId, payload, callback) {
    let result;
    try {
      const hasActiveRefund = await ActiveOperationService.hasActive(userId, OP_TYPE.REFUND);
      if (hasActiveRefund) {
        return callback(new Error("ACTIVE_REFUND_IN_PROGRESS"));
      }
      const accountBalance = await new Promise((resolve, reject) => {
        AirwallexPaymentService.getAccountBalance(
          { userId, i18n: null, payload },
          (error, response) => {
            if (error) return reject(error);
            resolve(response?.data || {});
          },
        );
      });
     
      const currentBalance = Number(accountBalance?.ILS);
      if (!Number.isFinite(currentBalance) || currentBalance <= 0) {
        return callback(new Error("INSUFFICIENT_BALANCE."));
      }

      const refundAmount = Number(payload?.refundAmount) || 0;
      if(refundAmount >=0){
        if (refundAmount > currentBalance) {
          return callback(new Error("INSUFFICIENT_BALANCE."));
        }
      }
      // Determine the amount that may need to be refunded
      const amtNeedtoRefund = refundAmount > 0 ? refundAmount : currentBalance;
      console.log("Amount need to refund:", amtNeedtoRefund);
      
      const allocations = await sequelize.transaction(async (transaction) => {
        const refundablePaymentIntents =
          await UserFullRefundService.getRefundablePaymentIntents(
            userId,
            transaction,
          );
        return UserFullRefundService.allocateRefund(
          refundablePaymentIntents,
          amtNeedtoRefund,
        );
      });

      // console.dir(allocations, { depth: null, colors: true });
      // return callback(null, { data : allocations });

      if (allocations.length === 0) {
        return callback(new Error("NO_REFUNDABLE_PAYMENT_INTENTS."));
      }
     

      const createdBulkRecord = await AirwallexPaymentIntentRefundBulkRecords.create(
        { userId, refund_amount: amtNeedtoRefund, refund_paymentIntent_count: allocations.length, status: 'INITIATED' },
        { transaction: null }
      );

      const data = [];
      for (const { intent, amount } of allocations) {
        const allocationResult = {
          paymentId: intent.id,
          splitAmount: intent.splitAmount,
          amount,
        };

        try {
          const operationId = `payment:${intent.id}`;
          const operationStarted = await ActiveOperationService.start(
            userId,
            OP_TYPE.REFUND,
            operationId,
          );
          
          if (!operationStarted) {
            data.push({ ...allocationResult, status: "INITIATED" });
            continue;
          }

          try {
            console.log("Enqueuing delete account refund for mainRecordId:", createdBulkRecord.id);
            await enqueueDeleteAccountRefund({
              userId,
              amount,
              paymentId: intent.id,
              mainRecordId: createdBulkRecord.id
            });
          } catch (error) {
            await ActiveOperationService.end(
              userId,
              OP_TYPE.REFUND,
              operationId,
            );
            throw error;
          }

          data.push({
            ...allocationResult,
            status: "INITIATED",
          });
        } catch (error) {
          data.push({
            ...allocationResult,
            status: "FAILED",
            error: error?.message || "REFUND_PROCESS_FAILED",
          });
        }
      }

      result = { data };
    } catch (error) {
      process.env.SENTRY_ENABLED === "true" && Sentry.captureException(error);
      return callback(error);
    }
    return callback(null, result);
  }
  static async handleFinalRefundStatus({ paymentIntentRefundId }) {
     //need to start transaction to handle final refund status update
     const transaction = await sequelize.transaction();
     try {
      //LOCK the bulk record row for update to prevent race conditions
       const refundIntent = await AirwallexPaymentIntentRefund.findOne({
          where: { id: paymentIntentRefundId },
          transaction,
          lock: transaction.LOCK.UPDATE,
       });

       const mainRecordId = refundIntent?.mainRecordId;

       const bulkRecord = await AirwallexPaymentIntentRefundBulkRecords.findOne({
          where: { id: mainRecordId },
          transaction,
          lock: transaction.LOCK.UPDATE,
       });
       

       if (!bulkRecord) {
         throw new Error("BULK_RECORD_NOT_FOUND");
       }

       const refund_amount = parseFloat(bulkRecord?.refund_amount) || 0;
       let refunded_amount = parseFloat(bulkRecord?.refunded_amount) || 0;
       const refund_paymentIntent_count = bulkRecord?.refund_paymentIntent_count;
       let refund_paymentIntent_completed_count = bulkRecord?.refund_paymentIntent_completed_count || 0;
       let bulkRecordStatus = bulkRecord.status;
       refund_paymentIntent_completed_count += 1;
       if(refundIntent.status === "SUCCEEDED" || refundIntent.status === "SETTLED") {
           console.log({refunded_amount});
           console.log("Refund intent succeeded, amount:", parseFloat(refundIntent.amount));
             refunded_amount += parseFloat(refundIntent.amount) || 0;
       }
       if(refund_paymentIntent_completed_count === refund_paymentIntent_count) {
            if(refunded_amount >= refund_amount) {
                bulkRecordStatus = "SUCCEEDED";
            }else if(refunded_amount > 0 && refunded_amount < refund_amount){
                bulkRecordStatus = "PARTIALLY_SUCCEEDED";
            } else {
                bulkRecordStatus = "FAILED";
            }

            //send notification or trigger any other necessary actions based on the final bulk record status
          NotificationService.notifyRefundStatusUpdate({
               userId:bulkRecord?.userId,
               amount: bulkRecord?.refund_amount,
               currency: refundIntent?.currency,
               status: bulkRecordStatus,
             });


       }
       await AirwallexPaymentIntentRefundBulkRecords.update(
         {
           refunded_amount,
           refund_paymentIntent_completed_count,
           status: bulkRecordStatus,
         },
         {
           where: { id: mainRecordId },
           transaction,
         }
       );
       await transaction.commit();
       console.log("Bulk record updated successfully");
     } catch (error) {
       console.log("Error message",error?.message);
       await transaction.rollback();
       throw error;
     }

  }

  static async getUserRefundList(userId, payload, callback) {
    try {
      const page = Math.max(Number.parseInt(payload?.page, 10) || 1, 1);
      const limit = Math.min(Math.max(Number.parseInt(payload?.limit, 10) || 10, 1), 100);

      const { rows, count } = await AirwallexPaymentIntentRefundBulkRecords.findAndCountAll({
        where: { userId },
        include: [
          { model: AirwallexPaymentIntentRefund, as: "refunds", required: false, attributes:{exclude: ["createdAt", "updatedAt","rawPayload"]} },
          { model: AirwallexPaymentSplitReverse, as: "splitReverses", required: false, attributes:{exclude: ["createdAt", "updatedAt","rawPayload"]} },
        ],
        order: [["createdAt", "DESC"], ["id", "DESC"]],
        limit,
        offset: (page - 1) * limit,
        distinct: true,
      });

      return callback(null, {
        data: {
          list: rows,
          pagination: {
            total: count,
            page,
            limit,
            totalPages: Math.ceil(count / limit),
          },
        },
      });
    } catch (error) {
      Sentry.captureException(error);
      return callback(error);
    }
  }
}
