export async function up(queryInterface, Sequelize) {
  await queryInterface.createTable("airwallex_payment_intent_refund_bulk_records", {
    id: {
      type: Sequelize.BIGINT,
      autoIncrement: true,
      primaryKey: true,
    },
    userId: {
      type: Sequelize.BIGINT,
      allowNull: false,
      references: {
        model: "users",
        key: "id",
      },
      onUpdate: "CASCADE",
      onDelete: "CASCADE",
    },
    refund_amount: {
      type: Sequelize.DECIMAL(18, 2),
      allowNull: false,
      defaultValue: 0,
    },
    refunded_amount: {
      type: Sequelize.DECIMAL(18, 2),
      allowNull: false,
      defaultValue: 0,
    },
    refund_paymentIntent_count: {
      type: Sequelize.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    refund_paymentIntent_completed_count: {
      type: Sequelize.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    status: {
      type: Sequelize.STRING,
      allowNull: true,
    },
    createdAt: {
      allowNull: false,
      type: Sequelize.DATE,
      defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
    },
    updatedAt: {
      allowNull: false,
      type: Sequelize.DATE,
      defaultValue: Sequelize.literal("CURRENT_TIMESTAMP"),
    },
  },
  {
    supportsSearchPath: false,
  });

  await queryInterface.addIndex("airwallex_payment_intent_refund_bulk_records", ["userId"], {
    name: "idx_airwallex_payment_intent_refund_bulk_records_userId",
  });
}

export async function down(queryInterface, Sequelize) {
  await queryInterface.removeIndex("airwallex_payment_intent_refund_bulk_records", "idx_airwallex_payment_intent_refund_bulk_records_userId");
  await queryInterface.dropTable("airwallex_payment_intent_refund_bulk_records", {
    supportsSearchPath: false,
  });
}
