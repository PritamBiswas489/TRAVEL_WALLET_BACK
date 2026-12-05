export async function up(queryInterface, Sequelize) {
  await queryInterface.addColumn("webhook_events", "event_name", {
    type: Sequelize.STRING(255),
    allowNull: true,
  });
}

export async function down(queryInterface) {
  await queryInterface.removeColumn("webhook_events", "event_name");
}
