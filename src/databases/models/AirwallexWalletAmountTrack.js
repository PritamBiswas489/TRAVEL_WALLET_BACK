export default function AirwallexWalletAmountTrack(sequelize, DataTypes) {
	const AirwallexWalletAmountTrack = sequelize.define(
		"AirwallexWalletAmountTrack",
		{
			id: {
				type: DataTypes.BIGINT,
				primaryKey: true,
				allowNull: false,
				autoIncrement: true,
			},
			userId: {
				type: DataTypes.BIGINT,
				allowNull: false,
				references: {
					model: "users",
					key: "id",
				},
				onUpdate: "CASCADE",
				onDelete: "CASCADE",
			},
			creditCardRechargeAmt: {
				type: DataTypes.DECIMAL(15, 2),
				allowNull: false,
				defaultValue: 0.0,
				 
			},
			p2pAmt: {
				type: DataTypes.DECIMAL(15, 2),
				allowNull: false,
				defaultValue: 0.0,
			},
			p2pAmtSent: {
				type: DataTypes.DECIMAL(15, 2),
				allowNull: false,
				defaultValue: 0.0,
			},
			bankRechargeAmt: {
				type: DataTypes.DECIMAL(15, 2),
				allowNull: false,
				defaultValue: 0.0,
			},
			refundCreditCardRechargeAmt: {
				type: DataTypes.DECIMAL(15, 2),
				allowNull: false,
				defaultValue: 0.0,
			},
			refundBankRechargeAmt: {
				type: DataTypes.DECIMAL(15, 2),
				allowNull: false,
				defaultValue: 0.0,
			},
		},
		{
			tableName: "airwallex_wallet_amount_track",
			timestamps: true,
			indexes: [
				{
					name: "idx_airwallex_wallet_amount_track_userId",
					fields: ["user_id"],
				},
			],
		},
	);

	return AirwallexWalletAmountTrack;
}
