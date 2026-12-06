import { Queue } from "bullmq";
import IORedis from "ioredis";
import { redisConfig } from "../config/redis.config.js";
import BackgroundJobsService from "../services/backgroundJobs.service.js";
import redisClient from "../config/redis.config.js";

const connection = new IORedis({
  ...redisConfig,
  maxRetriesPerRequest: null,
});

export const AIRWALLEX_QUEUE_NAME = "airwallex-transaction-update";

export const JOB_NAMES = {
  UPDATE_WALLET_TRANSACTIONS: "update-wallet-transactions",
};

export const airwallexUpdateTransactionQueue = new Queue(AIRWALLEX_QUEUE_NAME, { connection });

export const enqueueUpdateTransactions = async ({ userId, updateFunction }) => {
  console.log(`Enqueuing update transactions job for userId: ${userId}`);
  try {
    console.log(`Attempting to enqueue update transactions job for userId: ${userId}`);
    const jobItem = await BackgroundJobsService.createJob({
      action: "AIRWALLEX_UPDATE_WALLET_TRANSACTIONS",
      payload: { userId, updateFunction },
    });
    // await addJobToQueue(jobItem);
  } catch (error) {
    console.error(
      `Failed to enqueue update transactions job for userId: ${userId}:`,
      error?.message || error,
    );
    throw error;
  }
};

async function addJobToQueue(jobItem) {
  return airwallexUpdateTransactionQueue.add(
    JOB_NAMES.UPDATE_WALLET_TRANSACTIONS,
    { ...jobItem.payload, jobId: jobItem.id },
    {
      jobId: "job-" + jobItem.id,
      attempts: 3,
      backoff: { type: "exponential", delay: 15000 },
      removeOnComplete: 5,
      removeOnFail: false,
    },
  );
}

export async function addAirwallexTransactionsInQueue() {
  try {
   
    const jobs = await BackgroundJobsService.getPendingJobsByActions([
      "AIRWALLEX_UPDATE_WALLET_TRANSACTIONS",
    ]);
    if (!jobs || jobs.length === 0) {
      console.log("No pending airwallex update wallet transactions jobs found");
      return;
    }
    for (const jobItem of jobs) {
      await addJobToQueue(jobItem);
    }
  } catch (err) {
    console.error("Error adding airwallex transactions in queue:", err);
  }
}

export default airwallexUpdateTransactionQueue;

