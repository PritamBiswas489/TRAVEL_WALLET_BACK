export async function up(queryInterface, Sequelize) {
  await queryInterface.createTable("background_jobs", {
    id: {
      type: Sequelize.BIGINT,
      primaryKey: true,
      allowNull: false,
      autoIncrement: true,
    },
    payload: {
      type: Sequelize.JSONB,
      allowNull: false,
    },
    action: {
      type: Sequelize.STRING(100),
      allowNull: false,
    },
    status: {
      type: Sequelize.STRING(30),
      allowNull: false,
      defaultValue: "PENDING",
    },
    attempts: {
      type: Sequelize.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    created_at: {
      type: Sequelize.DATE,
      allowNull: true,
      defaultValue: Sequelize.NOW,
    },
    updated_at: {
      type: Sequelize.DATE,
      allowNull: true,
      defaultValue: Sequelize.NOW,
    },
  });

  await queryInterface.addIndex("background_jobs", ["status", "created_at"], {
    name: "idx_background_jobs_status",
  });
}

export async function down(queryInterface) {
  await queryInterface.dropTable("background_jobs");
}
