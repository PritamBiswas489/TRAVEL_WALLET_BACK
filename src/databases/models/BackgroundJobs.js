export default function BackgroundJobs(sequelize, DataTypes) {
  return sequelize.define(
    "BackgroundJobs",
    {
      id: {
        type: DataTypes.BIGINT,
        autoIncrement: true,
        primaryKey: true,
        allowNull: false,
      },
      payload: {
        type: DataTypes.JSONB,
        allowNull: false,
      },
      action: {
        type: DataTypes.STRING(100),
        allowNull: false,
      },
      // PENDING, PROCESSING, COMPLETED, FAILED
      status: {
        type: DataTypes.STRING(30),
        allowNull: false,
        defaultValue: "PENDING",
      },
      attempts: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
    },
    {
      tableName: "background_jobs",
      timestamps: true,
      createdAt: "created_at",
      updatedAt: "updated_at",
      indexes: [{ name: "idx_background_jobs_status", fields: ["status", "created_at"] }],
    },
  );
}
