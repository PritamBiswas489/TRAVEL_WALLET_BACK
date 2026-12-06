import { addNotificationInQueue } from "./src/queues/pushNotification.queue.js";
import cron from "node-cron";

cron.schedule("* * * * *", async () => {
  console.log("Running background job to add notifications in queue...");
  await addNotificationInQueue();
});