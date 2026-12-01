export async function up(queryInterface, Sequelize) {
  console.log('🟢 Migration running: create_table_airwallex_wallet_amount_track');

  await queryInterface.createTable(
    'airwallex_wallet_amount_track',
    {
      id: {
        type: Sequelize.BIGINT,
        autoIncrement: true,
        primaryKey: true,
        allowNull: false,
      },
      userId: {
        type: Sequelize.BIGINT,
        allowNull: false,
        references: {
          model: 'users',
          key: 'id',
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      creditCardRechargeAmt: {
        type: Sequelize.DECIMAL(15, 2),
        allowNull: false,
        defaultValue: 0.0,
      },
      p2pAmt: {
        type: Sequelize.DECIMAL(15, 2),
        allowNull: false,
        defaultValue: 0.0,
      },
      bankRechargeAmt: {
        type: Sequelize.DECIMAL(15, 2),
        allowNull: false,
        defaultValue: 0.0,
      },
      refundCreditCardRechargeAmt: {
        type: Sequelize.DECIMAL(15, 2),
        allowNull: false,
        defaultValue: 0.0,
      },
      refundBankRechargeAmt: {
        type: Sequelize.DECIMAL(15, 2),
        allowNull: false,
        defaultValue: 0.0,
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
    },
    {
      supportsSearchPath: false,
    }
  );

  await queryInterface.addIndex('airwallex_wallet_amount_track', ['userId'], {
    name: 'idx_airwallex_wallet_amount_track_userId',
  });
}

export async function down(queryInterface) {
  await queryInterface.removeIndex('airwallex_wallet_amount_track', 'idx_airwallex_wallet_amount_track_userId');
  await queryInterface.dropTable('airwallex_wallet_amount_track', {
    supportsSearchPath: false,
  });
}
