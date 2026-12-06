import db from "../databases/models/index.js";

export default class BackgroundJobsService {
  static async createJob({ action, payload }) {
    return db.BackgroundJobs.create({
      action,
      payload,
      status: "PENDING",
      attempts: 0,
    });
  }

  static async createJobs(jobs) {
    return db.BackgroundJobs.bulkCreate(
      jobs.map(({ action, payload }) => ({
        action,
        payload,
        status: "PENDING",
        attempts: 0,
      })),
    );
  }

  static async getPendingJobsByActions(actions) {
    return db.BackgroundJobs.findAll({
      where: {
        status: "PENDING",
        action: { [db.Op.in]: actions },
      },
      order: [["created_at", "ASC"]],
      limit: 20
    });
  }

  static async updateStatus(jobId, { status, attempts }) {
    return db.BackgroundJobs.update(
      { status, attempts },
      { where: { id: jobId } }
    );
  }
}
