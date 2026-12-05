export async function up(queryInterface, Sequelize) {
  await queryInterface.createTable("webhook_events", {
    id: {
      type: Sequelize.BIGINT,
      primaryKey: true,
      allowNull: false,
      autoIncrement: true,
    },
    event_id: {
      type: Sequelize.STRING(255),
      allowNull: false,
      unique: true,
    },
    payload: {
      type: Sequelize.JSONB,
      allowNull: false,
    },
    // Possible values: PENDING, PROCESSING, COMPLETED, FAILED
    status: {
      type: Sequelize.STRING(30),
      allowNull: true,
      defaultValue: "PENDING",
    },
    attempts: {
      type: Sequelize.INTEGER,
      allowNull: true,
      defaultValue: 0,
    },
    created_at: {
      type: Sequelize.DATE,
      allowNull: false,
      defaultValue: Sequelize.NOW,
    },
    updated_at: {
      type: Sequelize.DATE,
      allowNull: false,
      defaultValue: Sequelize.NOW,
    },
  });
}

export async function down(queryInterface) {
  await queryInterface.dropTable("webhook_events");
}
