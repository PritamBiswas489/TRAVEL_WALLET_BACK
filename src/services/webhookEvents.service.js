import { randomUUID } from "crypto";
import db from "../databases/models/index.js";
import redisClient from "../config/redis.config.js";
import { enqueueAirwallexGlobalWebhook } from "../queues/airwallexGlobalWebhook.queue.js";

export default class WebhookEventsService {
  static async saveWebhookEvent(payload) {
   if(payload?.id) {
      const eventId = payload?.id;
      const [webhookEvent] = await db.WebhookEvents.findOrCreate({
        where: { event_id: eventId },
        defaults: {
        event_id: eventId,
        event_name: payload?.name ?? null,
        payload,
        status: "PENDING",
        attempts: 0,
      },
      });
      return webhookEvent;
   }
  }

  static async updateStatus(eventId, fields) {
    if (!eventId) return;
    await db.WebhookEvents.update(fields, { where: { event_id: eventId } });
  }
  static async recoverPendingWebhooks() {
    console.log("Checking Redis client status...",redisClient.status);
    if (redisClient.status !== "ready") {
      console.error("Redis client is not ready. Cannot recover pending webhooks.");
      return;
    } 
    const pendingWebhooks = await db.WebhookEvents.findAll({ where: { status: "PENDING" }, limit : 10, order  : [["created_at", "ASC"]] });
    for (const webhook of pendingWebhooks) {
      // You can implement logic to re-enqueue or process the pending webhook here
      console.log(`Recovering pending webhook: ${webhook.event_id}`);
      await enqueueAirwallexGlobalWebhook({ payload: webhook.payload });
    }
  }
}
