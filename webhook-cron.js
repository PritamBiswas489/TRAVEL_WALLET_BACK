import WebhookEventsService from "./src/services/webhookEvents.service.js";
import cron from "node-cron";
import redisClient from "./src/config/redis.config.js";

cron.schedule("* * * * *", async () => {
    console.log("Adding recovery webhooks to the queue");
    await WebhookEventsService.recoverPendingWebhooks();
});

