import WebhookEventsService from "./src/services/webhookEvents.service.js";
import cron from "node-cron";
import redisClient from "./src/config/redis.config.js";

cron.schedule("* * * * *", async () => {
    await WebhookEventsService.recoverPendingWebhooks();
});

