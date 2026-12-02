export async function up(queryInterface, Sequelize) {
  await queryInterface.addColumn(
    "airwallex_wallet_amount_track",
    "p2pAmtSent",
    {
      type: Sequelize.DECIMAL(15, 2),
      allowNull: false,
      defaultValue: 0.0,
    },
    {
      supportsSearchPath: false,
    },
  );
}

export async function down(queryInterface) {
  await queryInterface.removeColumn(
    "airwallex_wallet_amount_track",
    "p2pAmtSent",
    {
      supportsSearchPath: false,
    },
  );
}
