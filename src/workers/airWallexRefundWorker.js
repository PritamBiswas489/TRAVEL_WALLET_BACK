import { Worker } from "bullmq";
import IORedis from "ioredis";
import * as Sentry from "@sentry/node";
import "../config/environment.js";
import { redisConfig } from "../config/redis.config.js";
import {
  AIRWALLEX_QUEUE_NAME,
  JOB_NAMES,
  enqueueRefundProcess,
  airWallexQueue,
} from "../queues/airwallexRefund.queue.js";
import db from "../databases/models/index.js";
import AirwallexPaymentService from "../services/airwallexPayment.service.js";
import ActiveOperationService, {
  OP_TYPE,
} from "../services/activeOperations.service.js";
import WorkerErrorLogService from "../services/workerErrorLog.service.js";
import BackgroundJobsService from "../services/backgroundJobs.service.js";
import {enqueueReverseSplitStatusCheck} from "../queues/airwallexRefund.queue.js";

const connection = new IORedis({
  ...redisConfig,
  maxRetriesPerRequest: null,
});
// Worker function to update the reverse split refund payment intent record in the background.
async function updateReverseSplitRefundPaymentIntentRecord(job) {
  const { paymentId, userId } = job.data;
  return new Promise((resolve, reject) => {
    AirwallexPaymentService.updatePaymentIntentRefundAndReverseSplitRecord(
      { payload: { paymentId: paymentId }, userId },
      (err, result) => (err ? reject(err) : resolve(result)),
    );
  });
}
// Worker function to process the refund
async function refundProcessExecute(job) {
  const {    userId, paymentId, amount  } = job.data;
  const mainRecordId = job?.data?.mainRecordId;
  return new Promise((resolve, reject) => {
    AirwallexPaymentService.refundPaymentIntent(
      { userId, payload: { paymentId, amount, mainRecordId } },
      (err, result) => (err ? reject(err) : resolve(result)),
    );
  });
}

async function deleteAccountRefund(job) {
  const { userId, amount, paymentId, mainRecordId } = job.data;
  console.log("Main record ID for bulk refund association:", mainRecordId);
  console.dir(job.data);
  return new Promise((resolve, reject) => {
    AirwallexPaymentService.mainPaymentRefundProcessHandle(
      { userId, payload: { refundPaymentAmt: amount, refundPaymentId: paymentId, mainRecordId } },
      (err, result) => (err ? reject(err) : resolve(result)),
    );
  });
}

async function endDeleteAccountRefundOperation(job) {
  const { userId, paymentId } = job.data;
  try {
    await ActiveOperationService.end(
      userId,
      OP_TYPE.REFUND,
      `payment:${paymentId}`,
    );
  } catch (error) {
    console.error(
      `Failed to end active refund operation for payment ${paymentId}:`,
      error?.message || error,
    );
    process.env.SENTRY_ENABLED === "true" && Sentry.captureException(error);
  }
}

//check reverse split status worker function
async function checkReverseSplitStatus(job) {
  const {
     reverseSplitId, 
     userId,  
     mainRecordId,
     attempt, 
     maxAttempts, 
     intervalMs 
  } = job.data;

  console.log(
    `Checking status: reverseSplitId=${reverseSplitId}, attempt=${attempt}`,
  );

  let checkStatusResponse = null;
  let apiError = null;

  try {
    checkStatusResponse = await new Promise((resolve, reject) => {
      AirwallexPaymentService.getMainPaymentReverseSplitStatusBySplitId(
        {
          userId: userId,
          payload: {
            splitId: reverseSplitId,
          },
        },
        (err, result) => {
          if (err) {
            return reject(err);
          }

          resolve(result);
        },
      );
    });
  } catch (error) {
    apiError = error;

    console.error(
      `❌ Error checking reverse split status for reverseSplitId=${reverseSplitId}:`,
      error?.message || error,
    );
  }

  //status of the reverse split
  const status = checkStatusResponse?.data?.status;

  // Settled
  if (status === "SETTLED") {
    console.log(`✅ Reverse split settled: ${reverseSplitId}`);
    //initiate any post-settlement actions if needed
  
     await enqueueRefundProcess({ reverseSplitDetails: checkStatusResponse?.data, userId, mainRecordId });
     

    return {
      reverseSplitId,
      userId,
      status: "settled",
      attempts: attempt,
    };
  }

  // Maximum attempts reached
  if (attempt >= maxAttempts) {
    console.log(
      `[reverse-split-status] reverseSplitId=${reverseSplitId} ` +
        `not settled after ${attempt} attempts. ` +
        `Last status: ${status || "unknown"}`,
    );

    return {
      reverseSplitId,
      userId,
      status: "gave_up",
      lastStatus: status || "unknown",
      attempts: attempt,
      lastError: apiError?.message || null,
    };
  }

  // Continue polling even if API failed
  const nextAttempt = attempt + 1;
  
  // Enqueue the next reverse split status check
  await enqueueReverseSplitStatusCheck({ reverseSplitId, userId, attempt: nextAttempt, mainRecordId, opts: { intervalMs, maxAttempts } });

  return {
    reverseSplitId,
    userId,
    status: "checking",
    attempts: attempt,
    nextAttempt,
    apiError: apiError?.message || null,
  };
}
/**
 * Starts the AirWallex refund worker to process jobs from the AirWallex refund queue.
 * This worker listens for specific job types defined in JOB_NAMES and handles them accordingly.
 * Errors are reported to Sentry for monitoring and debugging.
 */
export function startAirWallexRefundWorker() {
  const worker = new Worker(
    AIRWALLEX_QUEUE_NAME,
    async (job) => {
      if (job.data.jobId != null) {
        await BackgroundJobsService.updateStatus(job.data.jobId, {
          status: "PROCESSING",
          attempts: job.attemptsMade + 1,
        });
      }
      switch (job.name) {
        case JOB_NAMES.CHECKING_REVERSE_SPLIT_STATUS:
          return await checkReverseSplitStatus(job);
        case JOB_NAMES.REFUND_PAYMENT_INTENT:
          return await refundProcessExecute(job);
        case JOB_NAMES.UPDATE_REVERSE_SPLIT_REFUND_PAYMENT_INTENT_RECORD:
          return await updateReverseSplitRefundPaymentIntentRecord(job);
        case JOB_NAMES.DELETE_ACCOUNT_REFUND:
          return await deleteAccountRefund(job);
        default:
          // Unknown job name — fail fast rather than silently no-op-ing.
          throw new Error(`Unrecognized job name: ${job.name}`);
      }
    },
    {
      connection,
      concurrency: 5,
    },
  );
  worker.on("completed", async (job) => {
    console.log(`✅ ${job.name} completed for  (job ${job.id})`);
    if (job.data.jobId != null) {
      try {
        await BackgroundJobsService.updateStatus(job.data.jobId, { status: "COMPLETED" });
      } catch (error) {
        console.error("Failed to mark refund background job COMPLETED:", error);
      }
    }
  });
  worker.on("failed", async (job, err) => {
    if (!job) {
      console.error("❌ Airwallex refund job failed:", err);
      return;
    }
    console.error(`❌ ${job.name} failed for  (job ${job.id}): ${err.message}`);
    if (job.data.jobId != null && job.attemptsMade >= (job.opts.attempts ?? 1)) {
      try {
        await BackgroundJobsService.updateStatus(job.data.jobId, { status: "FAILED" });
      } catch (error) {
        console.error("Failed to mark refund background job FAILED:", error);
      }
    }
    if ( (job.name === JOB_NAMES.DELETE_ACCOUNT_REFUND || job.name === JOB_NAMES.REFUND_PAYMENT_INTENT) && 
      job.attemptsMade >= (job.opts.attempts || 1)
    ) {
      await endDeleteAccountRefundOperation(job);
    }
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
  });
  worker.on("error", async (err) => {
    // Connection-level errors (e.g. Redis dropped), not job failures.
    console.error("❌ Airwallex worker connection error:", err?.message || err);
    await WorkerErrorLogService.logWorkerError({
      queue: AIRWALLEX_QUEUE_NAME,
      err,
    });
    process.env.SENTRY_ENABLED === "true" && Sentry.captureException(err);
  });
   console.log(
      `👷 Airwallex Refund worker started (queue: ${AIRWALLEX_QUEUE_NAME})`,
    );
  return;
}
