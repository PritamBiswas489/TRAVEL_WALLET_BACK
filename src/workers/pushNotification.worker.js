import { Worker } from "bullmq";
import IORedis from "ioredis";
import { redisConfig } from "../config/redis.config.js";
import { PUSH_NOTIFICATION_QUEUE } from "../queues/pushNotification.queue.js";
import PushNotificationService from "../services/pushNotification.service.js";
import BackgroundJobsService from "../services/backgroundJobs.service.js";

const connection = new IORedis({
  ...redisConfig,
  maxRetriesPerRequest: null,
});

function toPromise(fn) {
  return (...args) =>
    new Promise((resolve, reject) => {
      fn(...args, (err, result) => (err ? reject(err) : resolve(result)));
    });
}

const sendNotification = toPromise(PushNotificationService.sendNotification);
const sendNotificationByFcmToken = toPromise(
  PushNotificationService.sendNotificationByFcmToken,
);

async function processJob(job) {
  const { jobId, title, body, data } = job.data;
  const attempt = job.attemptsMade + 1;

  await BackgroundJobsService.updateStatus(jobId, {
    status: "PROCESSING",
    attempts: attempt,
  });

  switch (job.name) {
    case "send-to-user": {
      const { userId } = job.data;
      console.log(`[push] job=${job.id} jobId=${jobId} sending to userId=${userId}`);

      const results = await sendNotification({ userId, title, body, data });

      const failedTokens = results.filter((r) => r.error);
      if (failedTokens.length > 0) {
        console.warn(
          `[push] job=${job.id} ${failedTokens.length}/${results.length} token(s) failed:`,
          failedTokens.map((f) => ({
            token: f.token,
            error: f.error?.message,
          })),
        );
      }

      const sentCount = results.length - failedTokens.length;
      if (sentCount === 0) {
        throw new Error(
          `All ${results.length} token(s) failed for userId=${userId}: ` +
            failedTokens.map((f) => f.error?.message).join("; "),
        );
      }

      return { userId, sent: sentCount, failed: failedTokens.length, results };
    }

    case "send-to-token": {
      const { fcmToken } = job.data;
      console.log(
        `[push] job=${job.id} jobId=${jobId} sending to token=${fcmToken.slice(0, 12)}...`,
      );

      const result = await sendNotificationByFcmToken({
        fcmToken,
        title,
        body,
        data,
      });
      return result;
    }

    default:
      throw new Error(`Unknown job type: ${job.name}`);
  }
}

export function startPushNotificationWorker() {
  const worker = new Worker(PUSH_NOTIFICATION_QUEUE, processJob, {
    connection,
    concurrency: 10,
  });

  worker.on("completed", (job) => {
    const jobId = job.data?.jobId;
    console.log(`[push] job ${job.id} completed`);
    BackgroundJobsService.updateStatus(jobId, { status: "COMPLETED" }).catch(
      (err) => console.error("❌ Failed to mark job COMPLETED:", err?.message || err),
    );
  });

  worker.on("failed", async (job, err) => {
    const jobId = job.data?.jobId;
    const attemptsAllowed = job?.opts?.attempts ?? 3;
    console.error(
      `❌ [push] job ${job?.id} attempt ${job?.attemptsMade}/${attemptsAllowed} failed:`,
      err?.message || err,
    );

    if (job?.attemptsMade >= attemptsAllowed - 1) {
      BackgroundJobsService.updateStatus(jobId, { status: "FAILED" }).catch(
        (dbErr) => console.error("❌ Failed to mark job FAILED:", dbErr?.message || dbErr),
      );
    }
  });

  worker.on("error", (err) => {
    console.error("[push] worker error:", err?.message || err);
  });

  async function shutdown() {
    console.log("\n[push] shutting down...");
    await worker.close();
    await connection.quit();
    process.exit(0);
  }
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  console.log(`👷 [push] worker listening on queue "${PUSH_NOTIFICATION_QUEUE}"`);
  return worker;
}
