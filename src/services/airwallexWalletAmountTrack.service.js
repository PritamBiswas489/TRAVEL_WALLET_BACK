import db from "../databases/models/index.js";
import "../config/environment.js";
import * as Sentry from "@sentry/node";
import AirwallexPaymentService from "./airwallexPayment.service.js";

const { Op, AirwallexWalletAmountTrack, sequelize } = db;

export default class AirwallexWalletAmountTrackService {
  /**
   * Generic method to update or create field with transaction lock
   * Prevents concurrent insertions/updates for same userId
   */
  static async updateFieldByUserId(userId, fieldName, amount) {
    const transaction = await sequelize.transaction();
    try {
      // Valid field names
      const validFields = [
        "creditCardRechargeAmt",
        "p2pAmt",
        "p2pAmtSent",
        "bankRechargeAmt",
        "refundCreditCardRechargeAmt",
        "refundBankRechargeAmt",
      ];

      if (!validFields.includes(fieldName)) {
        await transaction.rollback();
        throw new Error(`INVALID_FIELD_NAME: ${fieldName}`);
      }

      // Use findOrCreate for atomic operation
      const [track, created] = await AirwallexWalletAmountTrack.findOrCreate({
        where: { userId },
        defaults: {
          creditCardRechargeAmt: 0.0,
          p2pAmt: 0.0,
          p2pAmtSent: 0.0,
          bankRechargeAmt: 0.0,
          refundCreditCardRechargeAmt: 0.0,
          refundBankRechargeAmt: 0.0,
        },
        transaction,
      });

      // Lock the row
      await AirwallexWalletAmountTrack.findOne(
        {
          where: { id: track.id },
          lock: transaction.LOCK.UPDATE,
          transaction,
        }
      );

      // Update field value
      const currentValue = parseFloat(track[fieldName]) || 0;
      const newValue = currentValue + parseFloat(amount);

      await track.update({ [fieldName]: newValue }, { transaction });

      await transaction.commit();
      return track;
    } catch (error) {
      await transaction.rollback();
      console.error("Error in updateFieldByUserId:", error?.message);
      process.env.SENTRY_ENABLED === "true" && Sentry.captureException(error);
      throw error;
    }
  }

  /**
   * Get or create wallet amount track for user
   */
  static async getOrCreateTrack(userId) {
    try {
      let track = await AirwallexWalletAmountTrack.findOne({
        where: { userId },
      });

      if (!track) {
        track = await AirwallexWalletAmountTrack.create({
          userId,
          creditCardRechargeAmt: 0.0,
          p2pAmt: 0.0,
          p2pAmtSent: 0.0,
          bankRechargeAmt: 0.0,
          refundCreditCardRechargeAmt: 0.0,
          refundBankRechargeAmt: 0.0,
        });
      }

      return track;
    } catch (error) {
      console.error("Error in getOrCreateTrack:", error?.message);
      process.env.SENTRY_ENABLED === "true" && Sentry.captureException(error);
      throw error;
    }
  }

  /**
   * Update credit card recharge amount with transaction lock
   */
  static async updateCreditCardRechargeAmt(userId, amount) {
    return this.updateFieldByUserId(userId, "creditCardRechargeAmt", amount);
  }

  /**
   * Update P2P amount with transaction lock
   */
  static async updateP2pAmt(userId, amount) {
    return this.updateFieldByUserId(userId, "p2pAmt", amount);
  }

  /**
   * Update sent P2P amount with transaction lock
   */
  static async updateP2pAmtSent(userId, amount) {
    return this.updateFieldByUserId(userId, "p2pAmtSent", amount);
  }

  /**
   * Update bank recharge amount with transaction lock
   */
  static async updateBankRechargeAmt(userId, amount) {
    return this.updateFieldByUserId(userId, "bankRechargeAmt", amount);
  }

  /**
   * Update refund credit card recharge amount with transaction lock
   */
  static async updateRefundCreditCardRechargeAmt(userId, amount) {
    return this.updateFieldByUserId(userId, "refundCreditCardRechargeAmt", amount);
  }

  /**
   * Update refund bank recharge amount with transaction lock
   */
  static async updateRefundBankRechargeAmt(userId, amount) {
    return this.updateFieldByUserId(userId, "refundBankRechargeAmt", amount);
  }
  static async getRefundableAmount({userId}, callback) {
    try{
       const accountBalance = await new Promise((resolve, reject) => {
              AirwallexPaymentService.getAccountBalance(
                {
                  userId,
                  i18n: null,
                },
                (error, response) => {
                  if (error) return reject(error);
                  resolve(response?.data || {});
                },
              );
            });
    const W = Number(accountBalance?.ILS); //wallet balance
    const walletTrack = await AirwallexWalletAmountTrackService.getOrCreateTrack(userId);
    const P2P_received = Number(walletTrack?.p2pAmt); // P2P received amount
    const P2P_sent = Number(walletTrack?.p2pAmtSent); // P2P sent amount
    const CC = Number(walletTrack?.creditCardRechargeAmt); // Credit card recharge amount
    const R = Number(walletTrack?.refundCreditCardRechargeAmt); // Refund credit card recharge amount
    
    if (![W, P2P_received, P2P_sent, CC, R].every(Number.isFinite)) {
       callback(new Error("INVALID_REFUND_BALANCE_INPUT"));
       return;
    }
    const P_net = Math.max(0, P2P_received - P2P_sent);
    const Refundable = Math.min(W, Math.max(0, W - P_net), CC - R);
    console.log({ W, P2P_received, P2P_sent, P_net, CC, R, Refundable });
    console.log("Refundable amount:", Refundable);
    return callback(null, {data : {Refundable}});
    }catch(error) {
       callback(new Error("FAILED_TO_GET_REFUNDABLE_AMOUNT"));
    }
  }

  /**
   * Get track by userId
   */
  static async getTrackByUserId(userId) {
    try {
      const track = await AirwallexWalletAmountTrack.findOne({
        where: { userId },
      });

      if (!track) {
        throw new Error("TRACK_NOT_FOUND");
      }

      return track;
    } catch (error) {
      console.error("Error in getTrackByUserId:", error?.message);
      process.env.SENTRY_ENABLED === "true" && Sentry.captureException(error);
      throw error;
    }
  }

  /**
   * Reset all amounts for a user
   */
  static async resetAllAmounts(userId) {
    const transaction = await sequelize.transaction();
    try {
      const track = await AirwallexWalletAmountTrack.findOne(
        {
          where: { userId },
          lock: transaction.LOCK.UPDATE,
          transaction,
        }
      );

      if (!track) {
        throw new Error("TRACK_NOT_FOUND");
      }

      await track.update(
        {
          creditCardRechargeAmt: 0.0,
          p2pAmt: 0.0,
          p2pAmtSent: 0.0,
          bankRechargeAmt: 0.0,
          refundCreditCardRechargeAmt: 0.0,
          refundBankRechargeAmt: 0.0,
        },
        { transaction }
      );

      await transaction.commit();
      return track;
    } catch (error) {
      await transaction.rollback();
      console.error("Error in resetAllAmounts:", error?.message);
      process.env.SENTRY_ENABLED === "true" && Sentry.captureException(error);
      throw error;
    }
  }

 
}
