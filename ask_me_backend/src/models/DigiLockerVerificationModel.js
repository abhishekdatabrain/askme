const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

/**
 * Tracks one-time DigiLocker / MeriPehchaan OAuth 2.0 + PKCE verification transactions.
 * Does NOT store raw Aadhaar numbers or OAuth access/ID tokens.
 */
const DigiLockerVerification = sequelize.define(
  "digilocker_verifications",
  {
    id: {
      type: DataTypes.BIGINT,
      autoIncrement: true,
      primaryKey: true,
    },

    transaction_uuid: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      unique: true,
    },

    creator_id: {
      type: DataTypes.BIGINT,
      allowNull: false,
    },

    provider: {
      type: DataTypes.STRING(60),
      allowNull: false,
      defaultValue: "digilocker_meripehchaan",
    },

    state: {
      type: DataTypes.STRING(128),
      allowNull: false,
      unique: true,
    },

    code_verifier_encrypted: {
      type: DataTypes.TEXT,
      allowNull: false,
    },

    consent_accepted: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },

    consent_accepted_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },

    status: {
      type: DataTypes.STRING(32),
      allowNull: false,
      defaultValue: "initiated",
    },

    consumed_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },

    expires_at: {
      type: DataTypes.DATE,
      allowNull: false,
    },

    acr_value: {
      type: DataTypes.STRING(150),
      allowNull: true,
    },

    amr_value: {
      type: DataTypes.STRING(150),
      allowNull: true,
    },

    id_token_sub: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },

    verified_attributes: {
      type: DataTypes.JSONB,
      allowNull: true,
    },

    error_code: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },

    error_message: {
      type: DataTypes.TEXT,
      allowNull: true,
    },

    verified_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
  },
  {
    tableName: "digilocker_verifications",
    schema: process.env.SCHEMA || "Abhishek",
    timestamps: true,
    underscored: true,
    createdAt: "created_at",
    updatedAt: "updated_at",
    freezeTableName: true,
  }
);

module.exports = DigiLockerVerification;
