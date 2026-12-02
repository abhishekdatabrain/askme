const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const CreatorYouTubeConnection = sequelize.define(
  "creator_youtube_connections",
  {
    id: {
      type: DataTypes.BIGINT,
      autoIncrement: true,
      primaryKey: true,
    },

    creator_id: {
      type: DataTypes.BIGINT,
      allowNull: false,
      unique: true,
    },

    google_sub: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },

    channel_id: {
      type: DataTypes.STRING(150),
      allowNull: true,
    },

    channel_name: {
      type: DataTypes.STRING(255),
      allowNull: true,
    },

    youtube_handle: {
      type: DataTypes.STRING(150),
      allowNull: true,
    },

    channel_url: {
      type: DataTypes.TEXT,
      allowNull: true,
    },

    thumbnail_url: {
      type: DataTypes.TEXT,
      allowNull: true,
    },

    description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },

    subscriber_count: {
      type: DataTypes.BIGINT,
      allowNull: true,
      defaultValue: 0,
    },

    video_count: {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: 0,
    },

    uploads_playlist_id: {
      type: DataTypes.STRING(150),
      allowNull: true,
    },

    available_channels_json: {
      type: DataTypes.JSONB,
      allowNull: true,
    },

    encrypted_access_token: {
      type: DataTypes.TEXT,
      allowNull: true,
    },

    encrypted_refresh_token: {
      type: DataTypes.TEXT,
      allowNull: true,
    },

    token_expires_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },

    is_connected: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },

    created_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },

    updated_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
  },
  {
    tableName: "creator_youtube_connections",
    schema: process.env.SCHEMA || "Abhishek",
    timestamps: true,
    createdAt: "created_at",
    updatedAt: "updated_at",
    freezeTableName: true,
  }
);

module.exports = CreatorYouTubeConnection;
