import { Queue } from "bullmq";
import IORedis from "ioredis";
import { redisConfig } from "../config/redis.config.js";
import BackgroundJobsService from "../services/backgroundJobs.service.js";

const connection = new IORedis({
  ...redisConfig,
  maxRetriesPerRequest: null,
});

export const AIRWALLEX_QUEUE_NAME = "airwallex-payment-intent";

export const JOB_NAMES = {
  FUND_SPLIT: "fund-split",
  REFUND_PAYMENT_INTENT: "refund-payment-intent"
};

export const airwallexQueue = new Queue(AIRWALLEX_QUEUE_NAME, { connection });

export async function enqueueFundSplit({ intentId, userId, paymentId }) {
  console.log(`Enqueuing fund-split job for intentId: ${intentId}`);
  try {
    const job = await BackgroundJobsService.createJob({
      action: "AIRWALLEX_FUND_SPLIT",
      payload: { intentId, userId, paymentId },
    });
    await addJobToQueue(job, JOB_NAMES.FUND_SPLIT);
  } catch (error) {
    console.error(
      `Failed to enqueue fund-split job for intentId: ${intentId}:`,
      error?.message || error,
    );
    throw error;
  }
}

export async function enqueueRefund({ intentId, userId, paymentId, reason }) {
  console.log(`Enqueuing refund job for intentId: ${intentId}`);
  try {
    const job = await BackgroundJobsService.createJob({
      action: "AIRWALLEX_REFUND_PAYMENT_INTENT",
      payload: { intentId, userId, paymentId, reason },
    });
    await addJobToQueue(job, JOB_NAMES.REFUND_PAYMENT_INTENT);
  } catch (error) {
    console.error(
      `Failed to enqueue refund job for intentId: ${intentId}:`,
      error?.message || error,
    );
    throw error;
  }
}

async function addJobToQueue(jobItem, jobName) {
  return airwallexQueue.add(
    jobName,
    { ...jobItem.payload, jobId: jobItem.id },
    {
      jobId: 'job-' + jobItem.id,
      attempts: jobName === JOB_NAMES.FUND_SPLIT ? 5 : 3,
      backoff: { type: "exponential", delay: jobName === JOB_NAMES.FUND_SPLIT ? 10000 : 15000 },
      removeOnComplete: 5,
      removeOnFail: false,
    },
  );
}

export async function addAirwallexPaymentIntentJobsInQueue() {
  try {
    const jobs = await BackgroundJobsService.getPendingJobsByActions([
      "AIRWALLEX_FUND_SPLIT",
      "AIRWALLEX_REFUND_PAYMENT_INTENT",
    ]);
    for (const jobItem of jobs) {
      const jobName = jobItem.action === "AIRWALLEX_FUND_SPLIT" 
        ? JOB_NAMES.FUND_SPLIT 
        : JOB_NAMES.REFUND_PAYMENT_INTENT;
      await addJobToQueue(jobItem, jobName);
    }
  } catch (err) {
    console.error("Error adding airwallex payment intent jobs in queue:", err);
  }
}

export default airwallexQueue;

