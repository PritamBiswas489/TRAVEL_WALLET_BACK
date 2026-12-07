import { Queue } from "bullmq";
import IORedis from "ioredis";
import { redisConfig } from "../config/redis.config.js";
import BackgroundJobsService from "../services/backgroundJobs.service.js";


// BullMQ requires its own connection with maxRetriesPerRequest: null (it
// manages retries itself), so it can't reuse the shared `redisClient`
// instance directly — but it uses the exact same host/port/auth/db as the
// rest of the app via redisConfig.
const connection = new IORedis({
  ...redisConfig,
  maxRetriesPerRequest: null,
});

// Define the Airwallex refund queue using the BullMQ Queue class and the custom connection.
export const AIRWALLEX_QUEUE_NAME = "airwallex-refund-queue";
export const airwallexRefundQueue = new Queue(AIRWALLEX_QUEUE_NAME, {
  connection,
});

// Define job names for the Airwallex refund queue.
export const JOB_NAMES = {
  CHECKING_REVERSE_SPLIT_STATUS: "checking-reverse-split-status",
  REFUND_PAYMENT_INTENT: "refund-payment-intent",
  UPDATE_REVERSE_SPLIT_REFUND_PAYMENT_INTENT_RECORD: "update-reverse-split-refund-payment-intent-record",
  DELETE_ACCOUNT_REFUND: "delete-account-refund",   
};


// Define a separate queue instance for handling reverse split status checks.
export const airWallexQueue = new Queue(AIRWALLEX_QUEUE_NAME, { connection });

const ACTIONS = {
  CHECKING_REVERSE_SPLIT_STATUS: "AIRWALLEX_REFUND_CHECKING_REVERSE_SPLIT_STATUS",
  REFUND_PAYMENT_INTENT: "AIRWALLEX_REFUND_PROCESS",
  UPDATE_REVERSE_SPLIT_REFUND_PAYMENT_INTENT_RECORD: "AIRWALLEX_REFUND_UPDATE_RECORD",
  DELETE_ACCOUNT_REFUND: "AIRWALLEX_REFUND_DELETE_ACCOUNT",
};

// Enqueue a job to check the status of a reverse split.
export const enqueueReverseSplitStatusCheck  =  async ({reverseSplitId, userId, attempt = 1, mainRecordId, opts = {} }) =>{
     const intervalMs = opts.intervalMs ?? 60 * 60 * 1000; // 1 hour
     const maxAttempts = opts.maxAttempts ?? 72; // 3 days

     return createAndQueueJob(ACTIONS.CHECKING_REVERSE_SPLIT_STATUS, {
       reverseSplitId, userId, mainRecordId, attempt, maxAttempts, intervalMs,
     });
}

export const enqueueRefundProcess = async ({ reverseSplitDetails, userId, mainRecordId }) => {
    const { paymentId, amount } = reverseSplitDetails;
    return createAndQueueJob(ACTIONS.REFUND_PAYMENT_INTENT, {
      userId, paymentId, amount, mainRecordId,
    });
}
export const enqueueUpdateReverseSplitRefundPaymentIntentRecord = async ({ paymentId,  userId }) => {
    return createAndQueueJob(ACTIONS.UPDATE_REVERSE_SPLIT_REFUND_PAYMENT_INTENT_RECORD, {
      paymentId, userId,
    });
};
export const enqueueDeleteAccountRefund = async ({ userId , amount, paymentId, mainRecordId }) => {
    return createAndQueueJob(ACTIONS.DELETE_ACCOUNT_REFUND, {
      userId, amount, paymentId, mainRecordId,
    });
};

async function createAndQueueJob(action, payload) {
  const job = await BackgroundJobsService.createJob({ action, payload });
  return addJobToQueue(job);
}

async function addJobToQueue(job) {
  const names = {
    [ACTIONS.CHECKING_REVERSE_SPLIT_STATUS]: JOB_NAMES.CHECKING_REVERSE_SPLIT_STATUS,
    [ACTIONS.REFUND_PAYMENT_INTENT]: JOB_NAMES.REFUND_PAYMENT_INTENT,
    [ACTIONS.UPDATE_REVERSE_SPLIT_REFUND_PAYMENT_INTENT_RECORD]: JOB_NAMES.UPDATE_REVERSE_SPLIT_REFUND_PAYMENT_INTENT_RECORD,
    [ACTIONS.DELETE_ACCOUNT_REFUND]: JOB_NAMES.DELETE_ACCOUNT_REFUND,
  };
  const name = names[job.action];
  if (!name) throw new Error(`Unknown refund background job action: ${job.action}`);

  const options = { jobId: `job-${job.id}` };
  if (job.action === ACTIONS.CHECKING_REVERSE_SPLIT_STATUS) {
    options.delay = Math.max(0, new Date(job.created_at).getTime() + job.payload.intervalMs - Date.now());
  } else {
    options.attempts = 3;
    options.backoff = { type: "exponential", delay: 15000 };
    options.removeOnComplete = 5;
    options.removeOnFail = false;
  }
  return airwallexRefundQueue.add(name, { ...job.payload, jobId: job.id }, options);
}

export async function addAirwallexRefundJobsInQueue() {
  const jobs = await BackgroundJobsService.getPendingJobsByActions(Object.values(ACTIONS));
  for (const job of jobs) {
    await addJobToQueue(job);
  }
}

