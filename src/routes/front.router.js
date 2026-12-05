import "../config/environment.js";
import express from "express";
import { default as loginRouter } from "./login.router.js";
import { default as notificationRouter } from "./notification.router.js";
import trackIpAddressDeviceId from "../middlewares/trackIpAddressDeviceId.js";
const router = express.Router();
import ContactUsController from "../controllers/contactus.controller.js";
import KycController from "../controllers/kyc.controller.js";
import ContentController from "../controllers/content.controller.js";
import ExpensesCategoriesController from "../controllers/expenses.categories.controller.js";
import fs from "fs";
import path from "path";
import PhilippinesPaymentController from "../controllers/philippinesPayment.controller.js";
import VietnamPaymentController from "../controllers/vietnamPayment.controller.js";
import multer from "multer";
import DecodeQrCodeService from "../services/decodeQrCode.service.js";
import WebhookEventsService from "../services/webhookEvents.service.js";
import BankTransferPaymentController from "../controllers/bankTransferPayment.controller.js";
import AirwallexPaymentController from "../controllers/airwallexPayment.controller.js";
import { countryCodes } from "../config/countries.js";
import { verifyAirwallexSignature } from "../libraries/utility.js";
import { registeredWebhookEventNames } from "../config/webhookEvents.js";
import { enqueueAirwallexGlobalWebhook } from "../queues/airwallexGlobalWebhook.queue.js";
import { fileURLToPath } from "url";

router.use(trackIpAddressDeviceId);

/**
 * @swagger
 * /api/front/contact-us:
 *   post:
 *     summary: Save contact us content
 *     tags: [Non authenticated routes]
 *     security:
 *       - bearerAuth: []
 *       - refreshToken: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               address:
 *                 type: string
 *                 required: true
 *               phoneOne:
 *                 type: string
 *                 required: true
 *               phoneTwo:
 *                 type: string
 *                 required: false
 *               email:
 *                 type: string
 *                 required: true
 *               website:
 *                 type: string
 *                 required: false
 *     responses:
 *       200:
 *         description: Content saved successfully
 */
router.post("/contact-us", async (req, res, next) => {
  const response = await ContactUsController.saveContent({
    payload: { ...req.params, ...req.query, ...req.body },
    headers: req.headers,
  });
  res.return(response);
});
//create swagger  for below router
/**
 * @swagger
 * /api/front/contact-us:
 *   get:
 *     summary: Get contact us content
 *     tags: [Non authenticated routes]
 *     security:
 *       - bearerAuth: []
 *       - refreshToken: []
 *     responses:
 *       200:
 *         description: Contact us endpoint is working
 */
router.get("/contact-us", async (req, res, next) => {
  const response = await ContactUsController.listAll({
    payload: { ...req.params, ...req.query, ...req.body },
    headers: req.headers,
  });
  res.return(response);
});

/**
 * @swagger
 * /api/front/faq-list:
 *   get:
 *     summary: Get list of FAQs
 *     tags: [Non authenticated routes]
 *     security:
 *       - bearerAuth: []
 *       - refreshToken: []
 *     responses:
 *       200:
 *         description: List of FAQs retrieved successfully
 */
router.get("/faq-list", async (req, res, next) => {
  const response = await ContentController.listFaqs({
    payload: { ...req.params, ...req.query, ...req.body },
    headers: req.headers,
  });
  res.return(response);
});

/**
 * @swagger
 * /api/front/terms-and-conditions:
 *   get:
 *     summary: Get terms and conditions content
 *     tags: [Non authenticated routes]
 *     security:
 *       - bearerAuth: []
 *       - refreshToken: []
 *     responses:
 *       200:
 *         description: Terms and conditions retrieved successfully
 */
router.get("/terms-and-conditions", async (req, res, next) => {
  const response = await ContentController.getTermsAndConditions({
    payload: { ...req.params, ...req.query, ...req.body },
    headers: req.headers,
  });
  res.return(response);
});

/**
 * @swagger
 * /api/front/get-settings:
 *   get:
 *     summary: Get application settings
 *     tags: [Non authenticated routes]
 *     security:
 *       - bearerAuth: []
 *       - refreshToken: []
 *     responses:
 *       200:
 *         description: Application settings retrieved successfully
 */
router.get("/get-settings", async (req, res, next) => {
  const response = await ContentController.getSettings({
    payload: { ...req.params, ...req.query, ...req.body },
    headers: req.headers,
  });
  res.return(response);
});

/**
 * @swagger
 * /api/front/privacy-policy:
 *   get:
 *     summary: Get privacy policy content
 *     tags: [Non authenticated routes]
 *     security:
 *       - bearerAuth: []
 *       - refreshToken: []
 *     responses:
 *       200:
 *         description: Privacy policy retrieved successfully
 */
router.get("/privacy-policy", async (req, res, next) => {
  const response = await ContentController.getPrivacyPolicy({
    payload: { ...req.params, ...req.query, ...req.body },
    headers: req.headers,
  });
  res.return(response);
});
/**
 * @swagger
 * /api/front/expenses-categories:
 *   get:
 *     summary: Get expenses categories content
 *     tags: [Non authenticated routes]
 *     security:
 *       - bearerAuth: []
 *       - refreshToken: []
 *     responses:
 *       200:
 *         description: Expenses categories retrieved successfully
 */
router.get("/expenses-categories", async (req, res, next) => {
  const response = await ExpensesCategoriesController.listExpenses({
    payload: { ...req.params, ...req.query, ...req.body },
    headers: req.headers,
  });
  res.return(response);
});
/**
 * @swagger
 * /api/front/countries:
 *   get:
 *     summary: Get list of supported countries
 *     tags: [Non authenticated routes]
 *     security:
 *       - bearerAuth: []
 *       - refreshToken: []
 *     responses:
 *       200:
 *         description: List of countries retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       code:
 *                         type: string
 *                       name:
 *                         type: string
 */
router.get("/countries", async (req, res, next) => {
  res.json({ success: true, data: countryCodes });
});

/**
 * @swagger
 * /api/front/sumsub-kyc-webhook:
 *   post:
 *     summary: Handle Sumsub KYC webhook events
 *     tags: [Kyc-webhook (Deprecated)]
 *     security:
 *       - bearerAuth: []
 *       - refreshToken: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             description: Payload sent by Sumsub KYC webhook
 *     responses:
 *       200:
 *         description: Webhook received successfully
 */
router.post("/sumsub-kyc-webhook", async (req, res) => {
  // Handle the webhook event
  // const data = JSON.stringify(req.body, null, 2);
  // const now = new Date();
  // const filename = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}.txt`;
  // const filePath = path.join(process.cwd(), 'public', filename);

  // fs.writeFile(filePath, data, (err) => {
  //    if (err) {
  //       console.error('Error writing webhook data:', err);
  //       return res.status(500).send('Failed to save webhook data');
  //    }
  //    console.log('Received Sumsub KYC webhook:', req.body);
  //    res.status(200).send('Webhook received');
  // });

  const response = await KycController.createWebhookStatusResponse({
    payload: { ...req.params, ...req.query, ...req.body },
    headers: req.headers,
  });
  res.return(response);
});
/**
 * @swagger
 * /api/front/pisopay-callback:
 *   post:
 *     summary: Handle PisoPay callback events
 *     tags: [Philippines Payment Callback]
 *     security:
 *       - bearerAuth: []
 *       - refreshToken: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             description:  Payload sent by PisoPay callback
 *     responses:
 *       200:
 *         description: Callback received successfully
 */

router.post("/pisopay-callback", async (req, res) => {
  const response = await PhilippinesPaymentController.callbackTransaction({
    payload: { ...req.params, ...req.query, ...req.body },
    headers: req.headers,
  });
  res.return(response);
});

/**
 * @swagger
 * /api/front/ninePay-ipn:
 *   post:
 *     summary: Handle NinePay IPN events
 *     tags: [Vietnam Payment Callback]
 *     security:
 *       - bearerAuth: []
 *       - refreshToken: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             description:  Payload sent by NinePay IPN
 *     responses:
 *       200:
 *         description: Callback received successfully
 */
router.post("/ninePay-ipn", async (req, res) => {
  const response = await VietnamPaymentController.ninePayIpn({
    payload: { ...req.params, ...req.query, ...req.body },
    headers: req.headers,
  });
  res.return(response);
});

const uploaddecodeQrCodeImageDir = "./uploads/decodeQrCodeImage/";
if (!fs.existsSync(uploaddecodeQrCodeImageDir)) {
  fs.mkdirSync(uploaddecodeQrCodeImageDir, { recursive: true });
}

const storageDecodeQrCodeImage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploaddecodeQrCodeImageDir);
  },
  filename: (req, file, cb) => {
    // Create unique filename: timestamp-originalname
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + "-" + file.originalname);
  },
});

const fileFilterSalesReport = (req, file, cb) => {
  const allowedMimes = ["image/jpeg", "image/jpg", "image/png", "image/heic"];
  if (allowedMimes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error("Invalid file type"), false);
  }
};

const uploadDecodeQrCodeImage = multer({
  storage: storageDecodeQrCodeImage,
  fileFilter: fileFilterSalesReport,
});
/**
 * @swagger
 * /api/front/decodeQrCodeImage:
 *   post:
 *     summary: Upload and decode a QR code image
 *     tags: [Non authenticated routes]
 *     security:
 *       - bearerAuth: []
 *       - refreshToken: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *                 description: The QR code image file to upload
 *     responses:
 *       200:
 *         description: QR code image uploaded and decoded successfully
 *       400:
 *         description: Invalid file type or upload error
 */
router.post(
  "/decodeQrCodeImage",
  uploadDecodeQrCodeImage.single("file"),
  async (req, res) => {
    if (!req.file) {
      return res
        .status(400)
        .json({ error: "No file uploaded or invalid file type" });
    }
    const path = req.file.path;
    try {
      const decodedText = await DecodeQrCodeService.decodeQR(path);
      // Optionally, delete the file after decoding
      fs.unlink(path, (err) => {
        if (err) {
          console.error("Error deleting file:", err);
        }
      });
      if (decodedText === null) {
        return res.status(400).json({ error: "No QR code found in the image" });
      }
      res.json({ decodedText });
    } catch (error) {
      fs.unlink(path, (err) => {
        if (err) {
          console.error("Error deleting file:", err);
        }
      });
      console.error("Error decoding QR code:", error);
      res.status(500).json({ error: "Failed to decode QR code" });
    }
  },
);

/**
 * @swagger
 * /api/front/bank-transfer-payment:
 *   post:
 *     summary: Initiate a bank transfer payment
 *     tags: [Auth-Deposit Bank Transfer routes]
 *     security:
 *       - bearerAuth: []
 *       - refreshToken: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             description: Payload for initiating bank transfer payment
 *     responses:
 *       200:
 *         description: Bank transfer payment initiated successfully
 */
router.post("/bank-transfer-payment", async (req, res, next) => {
  const response =
    await BankTransferPaymentController.initiateBankTransferPayment({
      payload: { ...req.params, ...req.query, ...req.body },
      headers: req.headers,
    });
  res.return(response);
});

/**
 * @swagger
 * /api/front/bank-transfer-payment-webhook:
 *   post:
 *     summary: Handle bank transfer payment webhook events
 *     tags: [Auth-Deposit Bank Transfer routes]
 *     security:
 *       - bearerAuth: []
 *       - refreshToken: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             description: Payload sent by bank transfer payment webhook
 *     responses:
 *       200:
 *         description: Webhook received successfully
 */
router.post("/bank-transfer-payment-webhook", async (req, res, next) => {
  const response =
    await BankTransferPaymentController.handleBankTransferPaymentWebhook({
      payload: { ...req.params, ...req.query, ...req.body },
      headers: req.headers,
    });
  res.return(response);
});

/**
 * @swagger
 * /api/front/airwallex-payment-webhook:
 *   post:
 *     summary: Handle airwallex payment webhook events
 *     tags: [Auth-Deposit-airwallex routes]
 *     security:
 *       - bearerAuth: []
 *       - refreshToken: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             description: Payload sent by airwallex payment webhook
 *     responses:
 *       200:
 *         description: Webhook received successfully
 */
router.post("/airwallex-payment-webhook", async (req, res, next) => {
  const response = await AirwallexPaymentController.handlePaymentWebhook({
    payload: { ...req.params, ...req.query, ...req.body },
    headers: req.headers,
  });
  res.return(response);
});

/**
 * @swagger
 * /api/front/airwallex-main-global-webhook:
 *   post:
 *     summary: Handle Airwallex main global webhook events
 *     tags: [AirWallex-global-webhook]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             description: Payload sent by Airwallex deposit webhook
 *     responses:
 *       200:
 *         description: Webhook received successfully
 */
router.post("/airwallex-main-global-webhook", async (req, res, next) => {
  try {
    const payload = { ...req.params, ...req.query, ...req.body };
    console.log("$$$$$$$ Received Airwallex main global webhook: $$$$$$$", payload?.name);
    const signatureCheck  = payload?.nocheck ? true : false; //for testing purposes, skip signature verification if nocheck is true
    if (!signatureCheck) {
      const rawBody = JSON.stringify(payload).toString("utf8");
      if (
        !verifyAirwallexSignature(
          rawBody,
          req.headers["x-timestamp"],
          req.headers["x-signature"],
          process.env.AIRWALLEX_GLOBAL_WEBHOOK_SECRET,
        )
      ) {
        return res.status(401).json({ message: "Webhook signature verification failed" });
      }
    }

    if (!registeredWebhookEventNames.has(payload?.name)) {
      return res
        .status(200)
        .json({ message: "Webhook received successfully but event not matched" });
    }

    try{
      await WebhookEventsService.saveWebhookEvent(payload);
    } catch (error) {
      console.error("Error saving webhook event:", error);
    }
    
    await enqueueAirwallexGlobalWebhook({ payload });
    return res.status(200).json({ message: "Webhook received successfully" });
  } catch (error) {
    console.error("Error handling Airwallex main global webhook:", error);
    if (res.headersSent) {
      return next(error);
    }
    return res.status(500).json({ message: "Internal server error" });
  }
});

/**
 * @swagger
 * /api/front/airwallet-liveness-check-redirect-url:
 *   get:
 *     summary: Get Airwallex liveness check redirect URL
 *     tags: [Airwallex-liveness-check-return]
 *     security:
 *       - bearerAuth: []
 *       - refreshToken: []
 *     responses:
 *       200:
 *         description: Redirect URL fetched successfully
 */
router.get("/airwallet-liveness-check-return-url", async (req, res, next) => {
  const response =
    await AirwallexPaymentController.getAirwalletLivenessCheckReturnUrl({
      payload: { ...req.params, ...req.query, ...req.body },
      headers: req.headers,
    });
  res.return(response);
});

/**
 * @swagger
 * /api/front/airwallet-liveness-check-error-url:
 *   get:
 *     summary: Get Airwallex liveness check error URL
 *     tags: [Airwallex-liveness-check-return]
 *     security:
 *       - bearerAuth: []
 *       - refreshToken: []
 *     responses:
 *       200:
 *         description: Error URL fetched successfully
 */
router.get("/airwallet-liveness-check-error-url", async (req, res, next) => {
  const response =
    await AirwallexPaymentController.getAirwalletLivenessCheckErrorUrl({
      payload: { ...req.params, ...req.query, ...req.body },
      headers: req.headers,
    });
  res.return(response);
});

/**
 * @swagger
 * /api/front/retrieve-payment-intent/{paymentIntentId}:
 *   get:
 *     summary: Retrieve Airwallex payment intent
 *     tags:
 *       - Front-airwallex-kyc-wallet routes
 *     security:
 *       - bearerAuth: []
 *       - refreshToken: []
 *     parameters:
 *       - in: path
 *         name: paymentIntentId
 *         required: true
 *         schema:
 *           type: string
 *         description: Airwallex payment intent ID
 *     responses:
 *       200:
 *         description: Success - Payment intent retrieved
 */
router.get("/retrieve-payment-intent/:paymentIntentId", async (req, res) => {
  const response = await AirwallexPaymentController.retrievePaymentIntent({
    payload: { ...req.params, ...req.query, ...req.body },
    headers: req.headers,
  });
  res.return(response);
});
/**
 * @swagger
 * /api/front/add-payment-action-operation:
 *   post:
 *     summary: Add payment action operation
 *     tags: [Front-airwallex-kyc-wallet routes]
 *     security:
 *       - bearerAuth: []
 *       - refreshToken: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             description: Payment action operation payload
 *             required:
 *               - paymentIntentId
 *             properties:
 *               paymentIntentId:
 *                 type: string
 *                 description: Airwallex payment intent ID
 *     responses:
 *       200:
 *         description: Payment action operation added successfully
 */
router.post("/add-payment-action-operation", async (req, res) => {
  const response = await AirwallexPaymentController.addPaymentActionOperation({
    payload: { ...req.params, ...req.query, ...req.body },
    headers: req.headers,
  });
  res.return(response);
});

router.use("/login", loginRouter);
router.use("/notification", notificationRouter);

/**
 * @swagger
 * /api/front/missing-language-keys:
 *   get:
 *     summary: Get missing language keys
 *     tags: [Non authenticated routes]
 *     security:
 *       - bearerAuth: []
 *       - refreshToken: []
 *     responses:
 *       200:
 *         description: Missing language keys fetched successfully
 */
router.get("/missing-language-keys", async (req, res) => {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  // adjust the relative path to wherever this file sits
  const MISSING_FILE = path.resolve(__dirname, "../locales/missing-keys.json");
  let missingKeys = {};
  if (fs.existsSync(MISSING_FILE)) {
    missingKeys = JSON.parse(fs.readFileSync(MISSING_FILE, "utf8"));
  }
  res.return({
    status: 200,
    data: missingKeys,
    message: "Missing language keys fetched successfully",
    error: null,
  });
});






export default router;
