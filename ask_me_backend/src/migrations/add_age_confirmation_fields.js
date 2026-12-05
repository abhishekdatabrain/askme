require('dotenv').config();
const { sequelize } = require('../config/db');

/**
 * Add mandatory 18+ age-confirmation tracking columns to users and creators tables.
 */
async function migrateAgeConfirmationFields() {
  const schema = process.env.SCHEMA || 'Abhishek';
  console.log(`[Migration] Starting 18+ age confirmation fields migration for schema: "${schema}"...`);

  try {
    await sequelize.query(`
      ALTER TABLE "${schema}".users
      ADD COLUMN IF NOT EXISTS is_age_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS age_confirmed_at TIMESTAMP WITH TIME ZONE DEFAULT NULL;
    `);
    console.log('✓ Columns is_age_confirmed and age_confirmed_at ensured on users');

    await sequelize.query(`
      ALTER TABLE "${schema}".creators
      ADD COLUMN IF NOT EXISTS is_age_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS age_confirmed_at TIMESTAMP WITH TIME ZONE DEFAULT NULL;
    `);
    console.log('✓ Columns is_age_confirmed and age_confirmed_at ensured on creators');

    console.log('[Migration] 18+ age confirmation fields migration completed successfully!');
  } catch (err) {
    console.error('[Migration Error]:', err);
    throw err;
  }
}

if (require.main === module) {
  migrateAgeConfirmationFields()
    .then(() => {
      console.log('Done.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}

module.exports = migrateAgeConfirmationFields;
