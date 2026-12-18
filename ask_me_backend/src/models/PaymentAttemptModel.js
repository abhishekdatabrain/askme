const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

/**
 * Single logical payment record per checkout attempt across primary (Razorpay)
 * and automatic secondary (Cashfree) gateways.
 */
const PaymentAttempt = sequelize.define(
  "payment_attempts",
  {
    id: {
      type: DataTypes.BIGINT,
      autoIncrement: true,
      primaryKey: true,
    },

    attempt_uuid: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      unique: true,
    },

    idempotency_key: {
      type: DataTypes.STRING(150),
      allowNull: false,
      unique: true,
    },

    verification_token: {
      type: DataTypes.STRING(150),
      allowNull: true,
    },

    session_id: {
      type: DataTypes.BIGINT,
      allowNull: false,
    },

    session_code: {
      type: DataTypes.STRING(150),
      allowNull: true,
    },

    creator_id: {
      type: DataTypes.BIGINT,
      allowNull: false,
    },

    viewer_id: {
      type: DataTypes.BIGINT,
      allowNull: true,
    },

    viewer_name: {
      type: DataTypes.STRING(150),
      allowNull: true,
    },

    viewer_email: {
      type: DataTypes.STRING(150),
      allowNull: true,
    },

    viewer_mobile: {
      type: DataTypes.STRING(30),
      allowNull: true,
    },

    message: {
      type: DataTypes.TEXT,
      allowNull: true,
    },

    anonymous: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },

    is_vip: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },

    agreed_to_consent: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },

    amount: {
      type: DataTypes.DECIMAL(18, 2),
      allowNull: false,
    },

    currency: {
      type: DataTypes.STRING(10),
      allowNull: false,
      defaultValue: "INR",
    },

    active_gateway: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },

    razorpay_order_id: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },

    razorpay_status: {
      type: DataTypes.STRING(50),
      allowNull: false,
      defaultValue: "not_attempted",
    },

    cashfree_order_id: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },

    cashfree_payment_session_id: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },

    cashfree_environment: {
      type: DataTypes.STRING(32),
      allowNull: true,
    },

    cashfree_status: {
      type: DataTypes.STRING(50),
      allowNull: false,
      defaultValue: "not_attempted",
    },

    status: {
      type: DataTypes.STRING(50),
      allowNull: false,
      defaultValue: "initialized",
    },

    gateway_order_refs: {
      type: DataTypes.JSONB,
      allowNull: true,
    },

    donation_id: {
      type: DataTypes.BIGINT,
      allowNull: true,
    },

    payment_transaction_id: {
      type: DataTypes.BIGINT,
      allowNull: true,
    },

    completed_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
  },
  {
    tableName: "payment_attempts",
    schema: process.env.SCHEMA || "Abhishek",
    timestamps: true,
    underscored: true,
    indexes: [
      { unique: true, fields: ["idempotency_key"] },
      { fields: ["razorpay_order_id"] },
      { fields: ["cashfree_order_id"] },
      { fields: ["donation_id"] },
      { fields: ["session_id", "status"] },
    ],
  }
);

PaymentAttempt.sync({ alter: true }).catch((err) => {
  console.warn("PaymentAttemptModel sync alter notice:", err.message);
});

module.exports = PaymentAttempt;
