require('dotenv').config();
const { sequelize } = require('../config/db');

async function migrateYoutubeOAuthConnections() {
  const schema = process.env.SCHEMA || 'Abhishek';
  console.log(`[Migration] Starting YouTube OAuth connections migration for schema: "${schema}"...`);

  try {
    // 1. Add google_sub and auth_provider columns to creators table
    await sequelize.query(`
      ALTER TABLE "${schema}".creators
      ADD COLUMN IF NOT EXISTS google_sub VARCHAR(255) DEFAULT NULL;
    `);
    await sequelize.query(`
      ALTER TABLE "${schema}".creators
      ADD COLUMN IF NOT EXISTS auth_provider VARCHAR(50) DEFAULT 'local';
    `);
    console.log('✓ Columns google_sub & auth_provider ensured on creators');

    // 2. Create creator_youtube_connections table
    await sequelize.query(`
      CREATE TABLE IF NOT EXISTS "${schema}".creator_youtube_connections (
        id BIGSERIAL PRIMARY KEY,
        creator_id BIGINT NOT NULL UNIQUE REFERENCES "${schema}".creators(id) ON DELETE CASCADE,
        google_sub VARCHAR(255),
        channel_id VARCHAR(150),
        channel_name VARCHAR(255),
        youtube_handle VARCHAR(150),
        channel_url TEXT,
        thumbnail_url TEXT,
        description TEXT,
        subscriber_count BIGINT DEFAULT 0,
        video_count INTEGER DEFAULT 0,
        uploads_playlist_id VARCHAR(150),
        available_channels_json JSONB,
        encrypted_access_token TEXT,
        encrypted_refresh_token TEXT,
        token_expires_at TIMESTAMP WITH TIME ZONE,
        is_connected BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
      );
    `);
    console.log('✓ Table creator_youtube_connections ensured');

    // 3. Index on channel_id for quick lookup
    await sequelize.query(`
      CREATE INDEX IF NOT EXISTS creator_youtube_connections_channel_id_idx
      ON "${schema}".creator_youtube_connections (channel_id)
      WHERE channel_id IS NOT NULL;
    `);
    console.log('✓ Index creator_youtube_connections_channel_id_idx ensured');

    console.log('[Migration] YouTube OAuth connections migration completed successfully!');
  } catch (err) {
    console.error('[Migration Error]:', err);
    throw err;
  }
}

if (require.main === module) {
  migrateYoutubeOAuthConnections()
    .then(() => {
      console.log('Done.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}

module.exports = migrateYoutubeOAuthConnections;
