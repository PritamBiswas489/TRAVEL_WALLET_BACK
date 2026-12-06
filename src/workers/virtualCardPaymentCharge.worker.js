import { Worker } from "bullmq";
import IORedis from "ioredis";
import * as Sentry from "@sentry/node";
import "../config/environment.js";
import {
  AIRWALLEX_QUEUE_NAME,
  JOB_NAMES,
} from "../queues/virtualCardDebitCardCharge.queue.js";
import AirwallexPaymentService from "../services/airwallexPayment.service.js";
import BackgroundJobsService from "../services/backgroundJobs.service.js";
import { redisConfig } from "../config/redis.config.js";
import WorkerErrorLogService from "../services/workerErrorLog.service.js";

const connection = new IORedis({
  ...redisConfig,
  maxRetriesPerRequest: null,
});

export function startVirtualCardPaymentChargeWorker() {
  const worker = new Worker(
    AIRWALLEX_QUEUE_NAME,
    async (job) => {
      const { jobId, id } = job.data;
      const attempt = job.attemptsMade + 1;

      await BackgroundJobsService.updateStatus(jobId, {
        status: "PROCESSING",
        attempts: attempt,
      });

      switch (job.name) {
        case JOB_NAMES.APPLY_VIRTUAL_CARD_DEBIT_CARD_CHARGE:
          try {
            console.log(`🔄 Processing virtual card charge for id ${id} (attempt ${attempt})`);
            const result = await new Promise((resolve, reject) => {
              AirwallexPaymentService.chargeUserForDebitVirtualCardPayment(
                { id },
                (error, res) => {
                  if (error) {
                    const sanitizedError = new Error(
                      error?.message || String(error),
                    );
                    sanitizedError.stack = error?.stack;
                    reject(sanitizedError);
                  } else {
                    const safeRes = res?.data || res;
                    resolve(safeRes);
                  }
                },
              );
            });
            return result;
          } catch (error) {
            const sanitizedError = new Error(error?.message || String(error));
            sanitizedError.stack = error?.stack;
            process.env.SENTRY_ENABLED === "true" &&
              Sentry.captureException(sanitizedError);
            throw sanitizedError;
          }
        default:
          throw new Error(`Unknown job name: ${job.name}`);
      }
    },
    {
      connection,
      concurrency: 5,
    },
  );

  worker.on("completed", (job) => {
    const jobId = job.data?.jobId;
    console.log(`✅ Job ${job.id} has completed`);
    BackgroundJobsService.updateStatus(jobId, { status: "COMPLETED" }).catch(
      (err) => console.error("❌ Failed to mark job COMPLETED:", err?.message || err),
    );
  });

  worker.on("failed", async (job, err) => {
    const jobId = job.data?.jobId;
    const attemptsAllowed = job.opts.attempts ?? 3;
    console.error(
      `❌ Job ${job.id} attempt ${job.attemptsMade}/${attemptsAllowed} failed: ${err?.message}`,
    );

    try {
      const sanitizedErr = {
        message: err?.message || String(err),
        stack: err?.stack,
      };
      await WorkerErrorLogService.logJobFailure({
        queue: AIRWALLEX_QUEUE_NAME,
        job,
        err: sanitizedErr,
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
    console.error(`❌ Worker encountered an error: ${err.message}`);
    process.env.SENTRY_ENABLED === "true" && Sentry.captureException(err);
    await WorkerErrorLogService.logWorkerError({
      queue: AIRWALLEX_QUEUE_NAME,
      err,
    });
  });

  console.log(
    `👷 Virtual Card Payment Charge worker started (queue: ${AIRWALLEX_QUEUE_NAME})`,
  );

  return worker;
}

