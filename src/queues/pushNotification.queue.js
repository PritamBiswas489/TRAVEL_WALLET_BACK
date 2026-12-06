// queues/pushNotification.queue.js
import { Queue } from "bullmq";
import IORedis from "ioredis";
import { redisConfig } from "../config/redis.config.js";
import BackgroundJobsService from "../services/backgroundJobs.service.js";
import redisClient from "../config/redis.config.js";

export const PUSH_NOTIFICATION_QUEUE = "push-notification-queue";

const connection = new IORedis({
  ...redisConfig,
  maxRetriesPerRequest: null,
});

export const pushNotificationQueue = new Queue(PUSH_NOTIFICATION_QUEUE, {
  connection,
  defaultJobOptions: {
    attempts: 3, // retry transient FCM/network failures
    backoff: { type: "exponential", delay: 2000 },
    removeOnComplete: { count: 5 },
    removeOnFail: { count: 5000 },
  },
});

/**
 * Enqueue a notification to every FCM token on file for a user
 * (mirrors PushNotificationService.sendNotification).
 */
export async function enqueueUserNotification({
  userId,
  title,
  body,
  data = {},
}) {
  const job = await BackgroundJobsService.createJob({
    action: "send-to-user",
    payload: { userId, title, body, data },
    status: "PENDING",
  });
  await addToQueue(job);
  return job;
}

/**
 * Enqueue a notification to a single, specific FCM token
 * (mirrors PushNotificationService.sendNotificationByFcmToken).
 */
export async function enqueueTokenNotification({
  fcmToken,
  title,
  body,
  data = {},
}) {
  const job = await BackgroundJobsService.createJob({
    action: "send-to-token",
    payload: { fcmToken, title, body, data },
    status: "PENDING",
  });
  await addToQueue(job);
  return job;
}

/**
 * Enqueue the same notification to many users at once, in a single
 * round trip to Redis.
 */
export async function enqueueBulkUserNotifications(
  users,
  { title, body, data = {} },
) {
  if (!users || users.length === 0) {
    return;
  }
  const jobs = await BackgroundJobsService.createJobs(
    users.map(({ userId }) => ({
      action: "send-to-user",
      payload: { userId, title, body, data },
      status: "PENDING",
    })),
  );
  for (const jobItem of jobs) {
    await addToQueue(jobItem);
  }
  return jobs;
}
async function addToQueue(jobItem) {
  return await pushNotificationQueue.add(
    jobItem.action,
    { ...jobItem.payload, jobId: jobItem.id },
    {
      jobId: "push-" + jobItem.id,
      attempts: 3,
      backoff: { type: "exponential", delay: 2000 },
      removeOnComplete: 5,
      removeOnFail: true,
    },
  );
}
export async function addNotificationInQueue() {
  try {
    if (redisClient.status !== "ready") {
      console.error(
        "Redis client is not ready. Cannot recover pending webhooks.",
      );
      return;
    }
    console.log("Redis client is ready. Recovering pending notifications...");
    const job = await BackgroundJobsService.getPendingJobsByActions([
      "send-to-user",
      "send-to-token",
    ]);
    if (!job || job.length === 0) {
      console.log("No pending notifications found.");
      return;
    }
    for (const jobItem of job) {
      await addToQueue(jobItem);
    }
  } catch (err) {
    console.error("Error adding notification in queue:", err);
  }
}
