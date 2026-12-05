export async function up(queryInterface, Sequelize) {
  return queryInterface.sequelize.transaction(async (transaction) => {
    await queryInterface.addColumn(
      "controlled_profiles",
      "last_login",
      { type: Sequelize.DATE, allowNull: true },
      { transaction },
    );
    await queryInterface.addColumn(
      "controlled_profiles",
      "avatar",
      { type: Sequelize.STRING, allowNull: true },
      { transaction },
    );
  });
}

export async function down(queryInterface) {
  return queryInterface.sequelize.transaction(async (transaction) => {
    await queryInterface.removeColumn("controlled_profiles", "avatar", { transaction });
    await queryInterface.removeColumn("controlled_profiles", "last_login", { transaction });
  });
}
