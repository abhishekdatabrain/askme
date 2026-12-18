require('dotenv').config();
const { sequelize } = require('../config/db');

/**
 * Ensure the payment_attempts table and gateway-reference indexes exist.
 */
async function migratePaymentAttempts() {
  const schema = process.env.SCHEMA || 'Abhishek';
  console.log(`[Migration] Ensuring "${schema}".payment_attempts table...`);

  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS "${schema}".payment_attempts (
      id BIGSERIAL PRIMARY KEY,
      attempt_uuid UUID UNIQUE,
      idempotency_key VARCHAR(150) NOT NULL UNIQUE,
      verification_token VARCHAR(150),
      session_id BIGINT NOT NULL,
      session_code VARCHAR(150),
      creator_id BIGINT NOT NULL,
      viewer_id BIGINT,
      viewer_name VARCHAR(150),
      viewer_email VARCHAR(150),
      viewer_mobile VARCHAR(30),
      message TEXT,
      anonymous BOOLEAN NOT NULL DEFAULT FALSE,
      is_vip BOOLEAN NOT NULL DEFAULT FALSE,
      agreed_to_consent BOOLEAN NOT NULL DEFAULT FALSE,
      amount NUMERIC(18, 2) NOT NULL,
      currency VARCHAR(10) NOT NULL DEFAULT 'INR',
      active_gateway VARCHAR(50),
      razorpay_order_id VARCHAR(255),
      razorpay_status VARCHAR(50) NOT NULL DEFAULT 'not_attempted',
      cashfree_order_id VARCHAR(255),
      cashfree_payment_session_id VARCHAR(255),
      cashfree_environment VARCHAR(32),
      cashfree_status VARCHAR(50) NOT NULL DEFAULT 'not_attempted',
      status VARCHAR(50) NOT NULL DEFAULT 'initialized',
      gateway_order_refs JSONB,
      donation_id BIGINT,
      payment_transaction_id BIGINT,
      completed_at TIMESTAMP WITH TIME ZONE,
      created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
    );
  `);

  await sequelize.query(`
    CREATE INDEX IF NOT EXISTS payment_attempts_razorpay_order_idx
    ON "${schema}".payment_attempts (razorpay_order_id)
    WHERE razorpay_order_id IS NOT NULL;
  `);

  await sequelize.query(`
    CREATE INDEX IF NOT EXISTS payment_attempts_cashfree_order_idx
    ON "${schema}".payment_attempts (cashfree_order_id)
    WHERE cashfree_order_id IS NOT NULL;
  `);

  await sequelize.query(`
    CREATE INDEX IF NOT EXISTS payment_attempts_donation_idx
    ON "${schema}".payment_attempts (donation_id)
    WHERE donation_id IS NOT NULL;
  `);

  console.log('[Migration] payment_attempts table and indexes ready.');
}

if (require.main === module) {
  migratePaymentAttempts()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}

module.exports = migratePaymentAttempts;
