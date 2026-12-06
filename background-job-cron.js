import { addNotificationInQueue } from "./src/queues/pushNotification.queue.js";
import cron from "node-cron";
import { addAirwallexTransactionsInQueue } from "./src/queues/airwallexTransactionUpdate.queue.js";
import redisClient from "./src/config/redis.config.js";
import { addVirtualCardChargeInQueue } from "./src/queues/virtualCardDebitCardCharge.queue.js";
import { addAirwallexPaymentIntentJobsInQueue } from "./src/queues/airwallexPaymentIntent.queue.js";
import { addAirwallexRefundJobsInQueue } from "./src/queues/airwallexRefund.queue.js";

cron.schedule("* * * * *", async () => {
  if (redisClient.status !== "ready") {
    console.error(
      "Redis client is not ready. Cannot recover pending webhooks.",
    );
    return;
  }
  console.log("Running background job to add airwallex payment intent jobs in queue...");
  await addAirwallexPaymentIntentJobsInQueue();
  console.log("Running background job to add airwallex refund jobs in queue...");
  await addAirwallexRefundJobsInQueue();
  console.log("Running background job to add virtual card charges in queue...");
  await addVirtualCardChargeInQueue();
  console.log("Running background job to add notifications in queue...");
  await addNotificationInQueue();
  console.log("Running background job to add airwallex transactions in queue...");
  await addAirwallexTransactionsInQueue();
});

 