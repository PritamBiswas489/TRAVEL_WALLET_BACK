import { Queue } from "bullmq";
import IORedis from "ioredis";
import { redisConfig } from "../config/redis.config.js";
import BackgroundJobsService from "../services/backgroundJobs.service.js";

const connection = new IORedis({
  ...redisConfig,
  maxRetriesPerRequest: null,
});

export const AIRWALLEX_QUEUE_NAME = "virtual_card_debit_card_charge";

export const JOB_NAMES = {
  APPLY_VIRTUAL_CARD_DEBIT_CARD_CHARGE: "apply-virtual-card-debit-card-charge",
};

export const airwallexVirtualCardChargeQueue = new Queue(AIRWALLEX_QUEUE_NAME, { connection });

export async function enqueueApplyVirtualCardDebitCardChargeJob(virtualCardPaymentId) {
  console.log(`Enqueuing virtual card charge job for paymentId: ${virtualCardPaymentId}`);
  try {
    const job = await BackgroundJobsService.createJob({
      action: "VIRTUAL_CARD_DEBIT_CARD_CHARGE",
      payload: { id: virtualCardPaymentId },
    });
    // await addJobToQueue(job);
  } catch (error) {
    console.error(
      `Failed to enqueue virtual card charge job for paymentId: ${virtualCardPaymentId}:`,
      error?.message || error,
    );
    throw error;
  }
}

async function addJobToQueue(jobItem) {
  return airwallexVirtualCardChargeQueue.add(
    JOB_NAMES.APPLY_VIRTUAL_CARD_DEBIT_CARD_CHARGE,
    { ...jobItem.payload, jobId: jobItem.id },
    {
      jobId: 'job-' + jobItem.id,
      attempts: 3,
      backoff: { type: "exponential", delay: 10000 },
      removeOnComplete: 5,
      removeOnFail: false,
    },
  );
}

export async function addVirtualCardChargeInQueue() {
  try {
    const jobs = await BackgroundJobsService.getPendingJobsByActions([
      "VIRTUAL_CARD_DEBIT_CARD_CHARGE",
    ]);
    for (const jobItem of jobs) {
      await addJobToQueue(jobItem);
    }
  } catch (err) {
    console.error("Error adding virtual card charge in queue:", err);
  }
}

export default airwallexVirtualCardChargeQueue;

