export default function AirwallexPaymentIntentRefundBulkRecords(
  sequelize,
  DataTypes,
) {
  const AirwallexPaymentIntentRefundBulkRecords = sequelize.define(
    "AirwallexPaymentIntentRefundBulkRecords",
    {
      id: {
        type: DataTypes.BIGINT,
        autoIncrement: true,
        primaryKey: true,
        allowNull: false,
      },
      userId: { type: DataTypes.BIGINT, allowNull: false },
      refund_amount: {
        type: DataTypes.DECIMAL(18, 2),
        allowNull: false,
        defaultValue: 0,
      },
      refunded_amount: {
        type: DataTypes.DECIMAL(18, 2),
        allowNull: false,
        defaultValue: 0,
      },
      refund_paymentIntent_count: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      refund_paymentIntent_completed_count: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      status: { type: DataTypes.STRING, allowNull: true },
    },
    {
      tableName: "airwallex_payment_intent_refund_bulk_records",
      timestamps: true,
      indexes: [
        {
          name: "idx_airwallex_payment_intent_refund_bulk_records_userId",
          fields: ["userId"],
        },
      ],
    },
  );

  return AirwallexPaymentIntentRefundBulkRecords;
}
