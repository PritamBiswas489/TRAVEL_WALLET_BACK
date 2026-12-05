export default function WebhookEvents(sequelize, DataTypes) {
  return sequelize.define(
    "WebhookEvents",
    {
      id: {
        type: DataTypes.BIGINT,
        autoIncrement: true,
        primaryKey: true,
        allowNull: false,
      },
      event_id: {
        type: DataTypes.STRING(255),
        allowNull: false,
        unique: true,
      },
      event_name: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
      payload: {
        type: DataTypes.JSONB,
        allowNull: false,
      },
      // PENDING, PROCESSING, COMPLETED, FAILED
      status: {
        type: DataTypes.STRING(30),
        allowNull: true,
        defaultValue: "PENDING",
      },
      attempts: {
        type: DataTypes.INTEGER,
        allowNull: true,
        defaultValue: 0,
      },
    },
    {
      tableName: "webhook_events",
      timestamps: true,
      createdAt: "created_at",
      updatedAt: "updated_at",
    },
  );
}
