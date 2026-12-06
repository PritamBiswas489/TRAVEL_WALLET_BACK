import { Worker } from "bullmq";
import IORedis from "ioredis";
import * as Sentry from "@sentry/node";
import "../config/environment.js";

import AirwallexPaymentService from "../services/airwallexPayment.service.js";
import BackgroundJobsService from "../services/backgroundJobs.service.js";
import { redisConfig } from "../config/redis.config.js";
import {
  AIRWALLEX_QUEUE_NAME,
  JOB_NAMES,
  enqueueRefund,
} from "../queues/airwallexPaymentIntent.queue.js";

import WorkerErrorLogService from "../services/workerErrorLog.service.js";

import db from "../databases/models/index.js";
const { AirwallexPaymentIntent } = db;

const connection = new IORedis({
  ...redisConfig,
  maxRetriesPerRequest: null,
});

function fundSplit({ userId, paymentId }) {
  return new Promise((resolve, reject) => {
    AirwallexPaymentService.fundSplitWithConnectedAccount(
      { userId, payload: { paymentId } },
      (err, result) => (err ? reject(err) : resolve(result)),
    );
  });
}

function refund({ userId, paymentId }) {
  return new Promise((resolve, reject) => {
    AirwallexPaymentService.refundPaymentIntent(
      { userId, payload: { paymentId } },
      (err, result) => (err ? reject(err) : resolve(result)),
    );
  });
}

export function startAirwallexPaymentIntentWorker() {
  const worker = new Worker(
    AIRWALLEX_QUEUE_NAME,
    async (job) => {
      const { jobId, intentId } = job.data;
      const attempt = job.attemptsMade + 1;

      await BackgroundJobsService.updateStatus(jobId, {
        status: "PROCESSING",
        attempts: attempt,
      });

      switch (job.name) {
        case JOB_NAMES.FUND_SPLIT:
          console.log(
            `🔄 Processing fund-split for intent ${intentId} (attempt ${attempt})`,
          );
          return fundSplit(job.data);

        case JOB_NAMES.REFUND_PAYMENT_INTENT:
          console.log(
            `🔄 Processing refund for intent ${intentId} (reason: ${job.data.reason || "n/a"}, attempt ${attempt})`,
          );
          return refund(job.data);

        default:
          throw new Error(`Unrecognized job name: ${job.name}`);
      }
    },
    {
      connection,
      concurrency: 5,
    },
  );

  worker.on("completed", (job) => {
    const jobId = job.data?.jobId;
    console.log(
      `✅ ${job.name} completed for intent ${job.data.intentId} (job ${job.id})`,
    );
    BackgroundJobsService.updateStatus(jobId, { status: "COMPLETED" }).catch(
      (err) => console.error("❌ Failed to mark job COMPLETED:", err?.message || err),
    );
  });

  worker.on("failed", async (job, err) => {
    const jobId = job.data?.jobId;
    const attemptsAllowed = job.opts.attempts ?? 1;
    console.error(
      `❌ ${job.name} attempt ${job.attemptsMade}/${attemptsAllowed} failed for intent ${job.data?.intentId}:`,
      err?.message || err,
    );

    try {
      await WorkerErrorLogService.logJobFailure({
        queue: AIRWALLEX_QUEUE_NAME,
        job,
        err,
      });
    } catch (logErr) {
      console.error(
        `❌ Failed to log job failure for intent ${job.data?.intentId}:`,
        logErr?.message || logErr,
      );
    }

    const exhausted = job.attemptsMade >= attemptsAllowed - 1;
    if (!exhausted) return;

    BackgroundJobsService.updateStatus(jobId, { status: "FAILED" }).catch(
      (dbErr) => console.error("❌ Failed to mark job FAILED:", dbErr?.message || dbErr),
    );

    process.env.SENTRY_ENABLED === "true" && Sentry.captureException(err);

    if (job.name === JOB_NAMES.FUND_SPLIT) {
      console.error(
        `❌ Fund split permanently failed for intent ${job.data.intentId} after ${attemptsAllowed} attempts — enqueueing refund`,
      );
      try {
        await enqueueRefund({
          intentId: job.data.intentId,
          userId: job.data.userId,
          paymentId: job.data.paymentId,
          reason: "FUND_SPLIT_EXHAUSTED_RETRIES",
        });

        const [updatedRows] = await AirwallexPaymentIntent.update(
          {
            rechargeStatus: "FAILED",
            paymentRefundStatus: "INITIATED",
          },
          { where: { id: job.data.paymentId } },
        );

        if (!updatedRows) {
          console.warn(
            `⚠️ Refund enqueued for intent ${job.data.intentId}, but payment row ${job.data.paymentId} was not updated`,
          );
        }
      } catch (enqueueErr) {
        console.error(
          `❌ Failed to enqueue refund fallback for intent ${job.data.intentId}:`,
          enqueueErr?.message || enqueueErr,
        );
        process.env.SENTRY_ENABLED === "true" &&
          Sentry.captureException(enqueueErr);
      }
    }

    if (job.name === JOB_NAMES.REFUND_PAYMENT_INTENT) {
      console.error(
        `❌ Refund permanently failed for intent ${job.data.intentId} — manual review required (this payment succeeded but neither split nor refund completed)`,
      );
    }
  });

  worker.on("error", async (err) => {
    console.error("❌ Airwallex worker connection error:", err?.message || err);
    await WorkerErrorLogService.logWorkerError({
      queue: AIRWALLEX_QUEUE_NAME,
      err,
    });
    process.env.SENTRY_ENABLED === "true" && Sentry.captureException(err);
  });

  console.log(
    `👷 Airwallex PaymentIntent worker started (queue: ${AIRWALLEX_QUEUE_NAME})`,
  );

  return worker;
}
