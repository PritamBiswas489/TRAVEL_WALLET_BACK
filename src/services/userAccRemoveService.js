import "../config/environment.js";
import db from "../databases/models/index.js";
import * as Sentry from "@sentry/node";
import { writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import AirwallexPaymentService from "./airwallexPayment.service.js";
import UserService from "./user.service.js";
import ActiveOperationService, { OP_TYPE } from "./activeOperations.service.js";
const {
  modelWithUserIdFields,
  sequelize,
  User,
  AirwallexKycAccount,
  AirwallexCustomerOffboardingRecord,
} = db;

export default class UserAccRemoveService {
  static async removeUserAccount(userid) {
    try {
      await sequelize.transaction(async (transaction) => {
        const userRecord = await User.findByPk(userid, { transaction });
        if (!userRecord) {
          throw new Error(`User with id ${userid} not found`);
        }
       
        for (const { model: modelName, fields } of modelWithUserIdFields) {
          const model = db[modelName];
          for (const { attribute } of fields) {
            try {
              await model.destroy({
                where: { [attribute]: userid },
                transaction,
              });
            } catch (error) {
              console.log(
                `Failed to delete records from ${modelName} where ${attribute} = ${userid}:`,
                error?.message,
              );
            }
          }
        }
        await userRecord.destroy({ transaction });
      });
      return true;
    } catch (error) {
      console.error(error);
      process.env.SENTRY_ENABLED === "true" && Sentry.captureException(error);
      throw error;
    }
  }
  static async executeUserAccountRemoval(userId, i18n, payload) {
    try {
      const deleteProfileResponse = () => ({
        status: 200,
        data: {
          action: "deleteProfile",
          message: i18n.__("DELETE_PROFILE"),
        },
      });

      if (payload?.forceDelete) {
        return deleteProfileResponse();
      }
      const kycAccount = await UserService.getUserAirwallexKycDetails({
        whereFields: { userId },
      });
      if (!kycAccount?.airwallexAccountId) {
        return deleteProfileResponse();
      }

      const hasActivePaymentOperation = await ActiveOperationService.hasActive(
        userId,
        OP_TYPE.PAYMENT,
      );
      const hasActiveRefundOperation = await ActiveOperationService.hasActive(
        userId,
        OP_TYPE.REFUND,
      );
      if (hasActivePaymentOperation && hasActiveRefundOperation) {
        return {
          status: 200,
          data: {
            action: "waitForActivePaymentAndRefundOperation",
            message: i18n.__("WAIT_FOR_ACTIVE_PAYMENT_AND_REFUND_OPERATION"),
          },
        };
      }
      if (hasActivePaymentOperation) {
        return {
          status: 200,
          data: {
            action: "waitForActivePaymentOperation",
            message: i18n.__("WAIT_FOR_ACTIVE_PAYMENT_OPERATION"),
          },
        };
      }
      if (hasActiveRefundOperation) {
        return {
          status: 200,
          data: {
            action: "waitForActiveRefundOperation",
            message: i18n.__("WAIT_FOR_ACTIVE_REFUND_OPERATION"),
          },
        };
      }

      if (kycAccount?.airwallexAccountId) {
        const accountBalance = await new Promise((resolve, reject) => {
          AirwallexPaymentService.getAccountBalance(
            {
              userId,
              i18n: null,
              ...(kycAccount?.airwallexAccountId
                ? {
                    payload: {
                      airwallexAccountId: kycAccount?.airwallexAccountId,
                    },
                  }
                : {}),
            },
            (error, response) => {
              if (error) return resolve({});
              resolve(response?.data || {});
            },
          );
        });
        const currentBalance = accountBalance?.ILS
          ? Number(accountBalance?.ILS)
          : 0;
        if (currentBalance > 0 && kycAccount?.status === "ACTIVE") {
          return {
            status: 200,
            data: {
              action: "executeRefund",
              currentBalance,
              message: i18n.__("EXECUTE_REFUND", { currentBalance }),
            },
          };
        }
        const offboardingRequest =
          await AirwallexCustomerOffboardingRecord.findOne({
            where: { accountId: kycAccount?.airwallexAccountId },
          });
        if (!offboardingRequest) {
          return {
            status: 200,
            data: {
              action: "requestOffboarding",
              message: i18n.__("REQUEST_OFFBOARDING"),
            },
          };
        }
        if (offboardingRequest && offboardingRequest.status === "PENDING") {
          return {
            status: 200,
            data: {
              action: "waitForOffboarding",
              message: i18n.__("WAIT_FOR_OFFBOARDING"),
            },
          };
        }
        if (offboardingRequest && offboardingRequest.status === "CANCELLED") {
          return {
            status: 200,
            data: {
              action: "requestOffboardingCancelled",
              message: i18n.__("REQUEST_OFFBOARDING_CANCELLED"),
            },
          };
        }
        if (
          offboardingRequest &&
          offboardingRequest.status === "COMPLETED" &&
          kycAccount?.status === "SUSPENDED"
        ) {
          return {
            status: 200,
            data: {
              action: "deleteProfile",
              message: i18n.__("OFFBOARDING_COMPLETED"),
            },
          };
        }
      }

      return deleteProfileResponse();
    } catch (error) {
      console.error(error);
      process.env.SENTRY_ENABLED === "true" && Sentry.captureException(error);
      throw error;
    }
  }
}
