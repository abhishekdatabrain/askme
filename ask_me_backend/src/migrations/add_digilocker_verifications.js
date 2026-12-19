require('dotenv').config();
const { sequelize } = require('../config/db');

/**
 * Migration: Create the digilocker_verifications table and lookup indexes.
 */
async function migrateDigiLockerVerifications() {
  const schema = process.env.SCHEMA || 'Abhishek';
  console.log(`[Migration] Ensuring "${schema}".digilocker_verifications table...`);

  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS "${schema}".digilocker_verifications (
      id BIGSERIAL PRIMARY KEY,
      transaction_uuid UUID UNIQUE,
      creator_id BIGINT NOT NULL,
      provider VARCHAR(60) NOT NULL DEFAULT 'digilocker_meripehchaan',
      state VARCHAR(128) NOT NULL UNIQUE,
      code_verifier_encrypted TEXT NOT NULL,
      consent_accepted BOOLEAN NOT NULL DEFAULT FALSE,
      consent_accepted_at TIMESTAMP WITH TIME ZONE,
      status VARCHAR(32) NOT NULL DEFAULT 'initiated',
      consumed_at TIMESTAMP WITH TIME ZONE,
      expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
      acr_value VARCHAR(150),
      amr_value VARCHAR(150),
      id_token_sub VARCHAR(255),
      verified_attributes JSONB,
      error_code VARCHAR(100),
      error_message TEXT,
      verified_at TIMESTAMP WITH TIME ZONE,
      created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
    );
  `);

  await sequelize.query(`
    CREATE INDEX IF NOT EXISTS idx_digilocker_verifications_creator_status
    ON "${schema}".digilocker_verifications (creator_id, status);
  `);

  await sequelize.query(`
    CREATE INDEX IF NOT EXISTS idx_digilocker_verifications_tx_uuid
    ON "${schema}".digilocker_verifications (transaction_uuid);
  `);

  console.log(`[Migration] "${schema}".digilocker_verifications is ready.`);
}

if (require.main === module) {
  migrateDigiLockerVerifications()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[Migration Error]:', err);
      process.exit(1);
    });
}

module.exports = migrateDigiLockerVerifications;
