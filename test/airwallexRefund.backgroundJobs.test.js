import assert from "node:assert/strict";
import { mock, test } from "node:test";

const rows = [];
const queued = [];
const updates = [];
let worker;
let failQueue = false;
let pollStatus = "PENDING";

class Queue {
  async add(name, data, options) {
    if (failQueue) throw new Error("Redis unavailable");
    const job = { name, data, opts: options };
    queued.push(job);
    return job;
  }
}

class Worker {
  constructor(name, processor) {
    this.processor = processor;
    this.handlers = {};
    worker = this;
  }

  on(event, handler) {
    this.handlers[event] = handler;
  }
}

const backgroundJobs = {
  async createJob({ action, payload }) {
    const row = { id: rows.length + 1, action, payload, created_at: new Date() };
    rows.push(row);
    return row;
  },
  async getPendingJobsByActions(actions) {
    return rows.filter((row) => actions.includes(row.action));
  },
  async updateStatus(id, values) {
    updates.push({ id, ...values });
  },
};

const moduleUrl = (path) => new URL(`../src/${path}`, import.meta.url);
mock.module("bullmq", { namedExports: { Queue, Worker } });
mock.module("ioredis", { defaultExport: class Redis {} });
mock.module("@sentry/node", { namedExports: { captureException() {} } });
mock.module(moduleUrl("config/redis.config.js"), { namedExports: { redisConfig: {} } });
mock.module(moduleUrl("config/environment.js"), {});
mock.module(moduleUrl("databases/models/index.js"), { defaultExport: {} });
mock.module(moduleUrl("services/backgroundJobs.service.js"), { defaultExport: backgroundJobs });
mock.module(moduleUrl("services/airwallexPayment.service.js"), {
  defaultExport: {
    refundPaymentIntent(args, callback) { callback(null, args); },
    getMainPaymentReverseSplitStatusBySplitId(args, callback) {
      callback(null, { data: { status: pollStatus, paymentId: 3, amount: 10 } });
    },
  },
});
mock.module(moduleUrl("services/activeOperations.service.js"), {
  defaultExport: { async end() {} },
  namedExports: { OP_TYPE: { REFUND: "refund" } },
});
mock.module(moduleUrl("services/workerErrorLog.service.js"), {
  defaultExport: { async logJobFailure() {}, async logWorkerError() {} },
});

const queue = await import("../src/queues/airwallexRefund.queue.js");
const { startAirWallexRefundWorker } = await import("../src/workers/airWallexRefundWorker.js");

test("records and enqueues each refund action with its original options", async () => {
  const poll = await queue.enqueueReverseSplitStatusCheck({
    reverseSplitId: "split", userId: 1, mainRecordId: 2,
    opts: { intervalMs: 300000, maxAttempts: 4 },
  });
  assert.equal(poll.name, queue.JOB_NAMES.CHECKING_REVERSE_SPLIT_STATUS);
  assert.equal(poll.data.attempt, 1);
  assert.equal(poll.data.maxAttempts, 4);
  assert.ok(poll.opts.delay <= 300000 && poll.opts.delay > 299000);
  assert.equal(poll.opts.jobId, `job-${poll.data.jobId}`);

  const refund = await queue.enqueueRefundProcess({
    reverseSplitDetails: { id: "split", paymentId: 3, amount: 10 }, userId: 1, mainRecordId: 2,
  });
  const update = await queue.enqueueUpdateReverseSplitRefundPaymentIntentRecord({ paymentId: 3, userId: 1 });
  const deletion = await queue.enqueueDeleteAccountRefund({ userId: 1, amount: 10, paymentId: 3, mainRecordId: 2 });
  assert.deepEqual([refund.name, update.name, deletion.name], [
    queue.JOB_NAMES.REFUND_PAYMENT_INTENT,
    queue.JOB_NAMES.UPDATE_REVERSE_SPLIT_REFUND_PAYMENT_INTENT_RECORD,
    queue.JOB_NAMES.DELETE_ACCOUNT_REFUND,
  ]);
  for (const job of [refund, update, deletion]) {
    assert.equal(job.opts.attempts, 3);
    assert.deepEqual(job.opts.backoff, { type: "exponential", delay: 15000 });
    assert.equal(job.opts.jobId, `job-${job.data.jobId}`);
  }
});

test("recovers pending jobs with stable IDs and remaining polling delay", async () => {
  rows[0].created_at = new Date(Date.now() - 600000);
  queued.length = 0;
  await queue.addAirwallexRefundJobsInQueue();
  assert.equal(queued.length, 4);
  assert.equal(queued[0].opts.delay, 0);
  assert.equal(queued[0].opts.jobId, `job-${rows[0].id}`);
  failQueue = true;
  await assert.rejects(queue.addAirwallexRefundJobsInQueue(), /Redis unavailable/);
  failQueue = false;
});

test("tracks processing, completion and final failure, including legacy jobs", async () => {
  startAirWallexRefundWorker();
  const job = { ...queued[1], id: "job-2", attemptsMade: 0 };
  await worker.processor(job);
  assert.deepEqual(updates.at(-1), { id: 2, status: "PROCESSING", attempts: 1 });
  await worker.handlers.completed(job);
  assert.deepEqual(updates.at(-1), { id: 2, status: "COMPLETED" });
  job.attemptsMade = 2;
  const count = updates.length;
  await worker.handlers.failed(job, new Error("retry"));
  assert.equal(updates.length, count);
  job.attemptsMade = 3;
  await worker.handlers.failed(job, new Error("exhausted"));
  assert.deepEqual(updates.at(-1), { id: 2, status: "FAILED" });
  await worker.processor({ name: job.name, data: { paymentId: 3, userId: 1 }, attemptsMade: 0 });
  assert.equal(updates.length, count + 1);
});

test("schedules the next poll as a separately tracked delayed job", async () => {
  const poll = { ...queued[0], id: "job-1", attemptsMade: 0 };
  const result = await worker.processor(poll);
  assert.equal(result.nextAttempt, 2);
  assert.equal(queued.at(-1).data.attempt, 2);
  assert.notEqual(queued.at(-1).data.jobId, poll.data.jobId);
  assert.ok(queued.at(-1).opts.delay > 299000);
});

test("propagates failure to schedule a refund after settlement", async () => {
  pollStatus = "SETTLED";
  failQueue = true;
  const count = rows.length;
  await assert.rejects(worker.processor({ ...queued[0], id: "job-1", attemptsMade: 0 }), /Redis unavailable/);
  assert.equal(rows.length, count + 1);
  assert.equal(rows.at(-1).action, "AIRWALLEX_REFUND_PROCESS");
  failQueue = false;
});

test("defaults reverse split polling to hourly checks for three days", async () => {
  const poll = await queue.enqueueReverseSplitStatusCheck({
    reverseSplitId: "split",
    userId: 1,
  });

  assert.equal(poll.data.intervalMs, 60 * 60 * 1000);
  assert.equal(poll.data.maxAttempts, 72);
  assert.ok(poll.opts.delay <= poll.data.intervalMs);
  assert.ok(poll.opts.delay > poll.data.intervalMs - 1000);
});
