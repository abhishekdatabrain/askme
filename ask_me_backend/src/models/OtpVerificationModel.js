const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const OtpVerification = sequelize.define(
  'otp_verifications',
  {
    id: {
      type: DataTypes.BIGINT,
      autoIncrement: true,
      primaryKey: true,
    },
    phone: {
      type: DataTypes.STRING(20),
      allowNull: false,
    },
    channel: {
      type: DataTypes.STRING(20),
      allowNull: false,
      defaultValue: 'sms',
    },
    purpose: {
      type: DataTypes.STRING(30),
      allowNull: false,
      defaultValue: 'auth',
    },
    otp_hash: {
      type: DataTypes.STRING(128),
      allowNull: false,
    },
    expires_at: {
      type: DataTypes.DATE,
      allowNull: false,
    },
    attempts: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    is_used: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    is_invalidated: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    last_sent_at: {
      type: DataTypes.DATE,
      allowNull: false,
    },
    client_ip: {
      type: DataTypes.STRING(64),
      allowNull: true,
    },
  },
  {
    tableName: 'otp_verifications',
    schema: process.env.SCHEMA || 'Abhishek',
    timestamps: true,
    underscored: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    indexes: [
      { fields: ['phone', 'channel', 'is_used', 'is_invalidated'] },
      { fields: ['client_ip', 'created_at'] },
      { fields: ['expires_at'] },
    ],
  }
);

OtpVerification.sync({ alter: true }).catch((err) => {
  console.warn('[OtpVerificationModel] Sync notice:', err.message);
});

module.exports = OtpVerification;
