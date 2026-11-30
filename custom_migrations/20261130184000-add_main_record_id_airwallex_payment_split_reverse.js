export async function up(queryInterface, Sequelize) {
  await queryInterface.addColumn("airwallex_payment_split_reverse", "mainRecordId", {
    type: Sequelize.BIGINT,
    allowNull: true,
    references: {
      model: "airwallex_payment_intent_refund_bulk_records",
      key: "id",
    },
    onUpdate: "CASCADE",
    onDelete: "SET NULL",
  });

  await queryInterface.addIndex("airwallex_payment_split_reverse", ["mainRecordId"], {
    name: "idx_airwallex_payment_split_reverse_mainRecordId",
  });
}

export async function down(queryInterface, Sequelize) {
  await queryInterface.removeIndex(
    "airwallex_payment_split_reverse",
    "idx_airwallex_payment_split_reverse_mainRecordId",
  );
  await queryInterface.removeColumn("airwallex_payment_split_reverse", "mainRecordId");
}
