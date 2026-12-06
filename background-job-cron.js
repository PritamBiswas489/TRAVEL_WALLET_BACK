import { addNotificationInQueue } from "./src/queues/pushNotification.queue.js";
import cron from "node-cron";
import { addAirwallexTransactionsInQueue } from "./src/queues/airwallexTransactionUpdate.queue.js";
import redisClient from "./src/config/redis.config.js";

cron.schedule("* * * * *", async () => {
  if (redisClient.status !== "ready") {
    console.error(
      "Redis client is not ready. Cannot recover pending webhooks.",
    );
    return;
  }
  console.log("Running background job to add notifications in queue...");
  await addNotificationInQueue();
  console.log("Running background job to add airwallex transactions in queue...");
  await addAirwallexTransactionsInQueue();
});

 