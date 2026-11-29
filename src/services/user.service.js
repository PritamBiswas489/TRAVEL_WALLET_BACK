import "../config/environment.js";
import db from "../databases/models/index.js";
import * as Sentry from "@sentry/node";
import KycService from "./kyc.service.js";
import { hashStr, compareHashedStr, generateToken } from "../libraries/auth.js";
import moment from "moment-timezone";
import { enqueueTokenNotification } from "../queues/pushNotification.queue.js";

const { Op, User, UserKyc, UserWallet, UserDevices, UserFcm, UserSettings, AirwallexKycAccount } = db;

export default class UserService {
  static async getCachedUserData(userId){
    const user = await User.findOneCached({
      where: { id: userId },
    });
    return user;
  }
  static async getUserById(userId) {
    console.log("Fetching user by ID:", userId);  
    try {
      const user = await this.getCachedUserData(userId);
      return user;
    } catch (error) {
      console.error("Error fetching user by ID:", error);
      process.env.SENTRY_ENABLED === "true" && Sentry.captureException(error);
      throw error;
    }
  }
  static async createSiteApplicant({ id, userId }) {
    try {
      const newSiteApplicant = await UserKyc.create({
        uuid: id,
        userId,
      });
      return newSiteApplicant;
    } catch (error) {
      console.error("Error creating site applicant:", error);
      process.env.SENTRY_ENABLED === "true" && Sentry.captureException(error);
      throw error;
    }
  }
  static async updateKycData({ applicantid, id }) {
    try {
      const updatedKyc = await UserKyc.update(
        { applicantId: applicantid },
        { where: { id } }
      );
      return updatedKyc;
    } catch (error) {
      console.error("Error updating KYC data:", error);
      process.env.SENTRY_ENABLED === "true" && Sentry.captureException(error);
      throw error;
    }
  }
  static async getUserKycData(userId) {
    try {
      const userKyc = await UserKyc.findOne({
        where: { userId },
      });
      return userKyc;
    } catch (error) {
      console.error("Error fetching user KYC data:", error);
      process.env.SENTRY_ENABLED === "true" && Sentry.captureException(error);
      throw error;
    }
  }
   
  static async updateKycStatus({ applicantid, status }) {
    try {
      const updatedKyc = await UserKyc.update(
        { status },
        { where: { applicantId: applicantid } }
      );
      return updatedKyc;
    } catch (error) {
      console.error("Error updating KYC status:", error);
      process.env.SENTRY_ENABLED === "true" && Sentry.captureException(error);
      throw error;
    }
  }
  static async deleteUserKycData(userId) {
    try {
      const userKyc = await UserKyc.findOne({
        where: { userId },
      });
      if (!userKyc) {
        // No KYC data found for this user
        return 0;
      }
      const applicantId = userKyc.applicantId;
      const deletedKyc = await UserKyc.destroy({
        where: { userId },
      });
      if (applicantId) {
        await KycService.deleteWebHookStatus(applicantId);
      }
      return deletedKyc;
    } catch (error) {
      console.error("Error deleting user KYC data:", error);
      process.env.SENTRY_ENABLED === "true" && Sentry.captureException(error);
      throw error;
    }
  }

  static async clearDeviceId(userId, deviceid, sendNotification, i18n, callback) {
    try {
      const userdevice = await UserDevices.findOne({ where: { userId: userId, deviceID: deviceid } });
      const userFcm = await UserFcm.findOne({ where: { userId: userId, deviceID: deviceid } });
      let fcmToken = "";
      let deviceName = '';
      if(userFcm){
        fcmToken = userFcm.fcmToken;
      }
      if(userdevice){
        deviceName = userdevice.deviceName;
      }
      
      if (!userdevice) {
        return callback("User not found", null);
      }
      await userdevice.destroy();
      if(userFcm){
        await userFcm.destroy();
      }
      const allDevice = await UserDevices.findAll({ where: { userId: userId } });
      if (sendNotification && fcmToken) {
        console.log(
          "Sending device logged out notification to FCM token:",
          fcmToken,
        );
        try {
          enqueueTokenNotification({
            fcmToken: fcmToken,
            title: i18n.__("DEVICE_LOGGED_OUT", {
              deviceName: deviceName || deviceid,
            }),
            body: i18n.__("YOUR_DEVICE_HAS_BEEN_LOGGED_OUT", {
              deviceName: deviceName || deviceid,
            }),
            data: {
              deviceId: deviceid,
              action: "DEVICE_LOGGED_OUT",
            },
          });
        } catch (error) {
          console.error("Error enqueueing token notification:", error);
          process.env.SENTRY_ENABLED === "true" &&
            Sentry.captureException(error);
        }
      }
      return callback(null, { data:  allDevice });
    } catch (error) {
      console.error("Error clearing device ID:", error);
      process.env.SENTRY_ENABLED === "true" && Sentry.captureException(error);
      return callback("Error clearing device ID", null);
    }
  }
  static async getUserDetails(userId) {
    try {

      const cachedUser = await this.getCachedUserData(userId);
      if (!cachedUser) return null;

      const attributes = { exclude: ["createdAt", "updatedAt"] };
      const where = { userId };
      const [devices, kyc, fcm, settings] = await Promise.all([
        UserDevices.findAll({ where, attributes }),
        UserKyc.findOne({ where, attributes }),
        UserFcm.findOne({ where, attributes }),
        UserSettings.findOne({ where, attributes }),
      ]);

      const plainUser = typeof cachedUser.toJSON === "function" ? cachedUser.toJSON() : { ...cachedUser };
      plainUser.kyc = kyc?.toJSON() ?? null;
      plainUser.fcm = fcm?.toJSON() ?? null;
      plainUser.settings = settings?.toJSON() ?? null;
      plainUser.devices = devices.map((d) => {
        const device = d.toJSON();
        if (device.firstLoggedIn)
          device.firstLoggedIn = moment
            .utc(device.firstLoggedIn)
            .tz(process.env.TIMEZONE)
            .format("YYYY-MM-DD HH:mm:ss");
        if (device.lastLoggedIn)
          device.lastLoggedIn = moment
            .utc(device.lastLoggedIn)
            .tz(process.env.TIMEZONE)
            .format("YYYY-MM-DD HH:mm:ss");
        return device;
      });
      return plainUser;
    } catch (error) {
      console.error("Error fetching user details:", error);
      process.env.SENTRY_ENABLED === "true" && Sentry.captureException(error);
      throw error;
    }
  }
  static async checkDeviceIdExistance(userId, deviceID) {
    try {
      const user = await UserDevices.findOneCached({ where: { userId,  deviceID } });
      return !!user;
    } catch (error) {
      console.error("Error checking device ID existence:", error);
      process.env.SENTRY_ENABLED === "true" && Sentry.captureException(error);
      throw error;
    } 
  }
  static async createDefaultAdminUser() {

    try{
      const user = await User.findOne({
        where: { role: "ADMIN" },
      });
      if (user) {
        console.log("Admin user already exists.");
        return;
      }
      const adminUser = {
        name: "Admin User",
        email: "admin@travelmoney.co.il",
        phoneNumber: "1111111111",
        password: await hashStr("admin@travelmoney.co.il"),
        role: "ADMIN",
        status: "active",
      };
      await User.create(adminUser);
      console.log("Default admin user created successfully.");
    }catch (error) {
      console.error("Error creating default admin user:", error);
      process.env.SENTRY_ENABLED === "true" && Sentry.captureException(error);
      throw error;
    }
  }
  static async getUserAirwallexKycAccountId(userId) {
      let account;
      try{
         account = await AirwallexKycAccount.findOneCached({ where: { userId } });
      }  catch (error) {
      }
      return account ? account.airwallexAccountId : null;
   }
   static async getUserAirwallexKycDetails({whereFields}) {
      let account;
      try{
         account = await AirwallexKycAccount.findOneCached({ where: whereFields });
      }  catch (error) {
      }
      return account ? account : null;
   }
  }

