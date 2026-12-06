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
} from "../queues/airwallexTransactionUpdate.queue.js";
import WorkerErrorLogService from "../services/workerErrorLog.service.js";

const connection = new IORedis({
  ...redisConfig,
  maxRetriesPerRequest: null,
});

function updateWalletTransactions({ userId }) {
  return new Promise((resolve, reject) => {
    AirwallexPaymentService.updateUserTransactionHistoryTable(
      { userId },
      (err, result) => (err ? reject(err) : resolve(result)),
    );
  });
}

export function walletTransactionsUpdateWorker() {
  const worker = new Worker(
    AIRWALLEX_QUEUE_NAME,
    async (job) => {
      const { jobId, userId } = job.data;
      const attempt = job.attemptsMade + 1;

      console.log(`Received job ${job.name} for user ${userId}`);

      await BackgroundJobsService.updateStatus(jobId, {
        status: "PROCESSING",
        attempts: attempt,
      });

      switch (job.name) {
        case JOB_NAMES.UPDATE_WALLET_TRANSACTIONS:
          console.log(
            `🔄 Processing wallet transactions update for user ${userId} (attempt ${attempt})`,
          );
          return updateWalletTransactions({ userId });

        default:
          throw new Error(`Unrecognized job name: ${job.name}`);
      }
    },
    {
      connection,
      concurrency: 4,
    },
  );

  worker.on("completed", (job) => {
    const jobId = job.data?.jobId;
    console.log(
      `✅ ${job.name} completed for user ${job.data.userId} (job ${job.id})`,
    );
    BackgroundJobsService.updateStatus(jobId, { status: "COMPLETED" }).catch(
      (err) => console.error("❌ Failed to mark job COMPLETED:", err?.message || err),
    );
  });

  worker.on("failed", async (job, err) => {
    const jobId = job.data?.jobId;
    const attemptsAllowed = job.opts.attempts ?? 3;
    console.error(
      `❌ ${job.name} attempt ${job.attemptsMade}/${attemptsAllowed} failed for user ${job.data?.userId}:`,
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
        `Failed to log job failure for ${job.name} (job ${job.id}): ${logErr.message}`,
      );
    }

    const exhausted = job.attemptsMade >= attemptsAllowed - 1;
    if (exhausted) {
      BackgroundJobsService.updateStatus(jobId, { status: "FAILED" }).catch(
        (dbErr) => console.error("❌ Failed to mark job FAILED:", dbErr?.message || dbErr),
      );
      process.env.SENTRY_ENABLED === "true" && Sentry.captureException(err);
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
    `👷 Wallet transactions update worker started (queue: ${AIRWALLEX_QUEUE_NAME})`,
  );

  return worker;
}

