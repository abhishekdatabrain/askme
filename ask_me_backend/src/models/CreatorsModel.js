const { DataTypes } = require("sequelize");
const sequelize = require("../config/database");

const User = sequelize.define(
    "creators",
    {
        id: {
            type: DataTypes.BIGINT,
            autoIncrement: true,
            primaryKey: true,
        },

        role: {
            type: DataTypes.ENUM("creator", "admin"),
            defaultValue: "creator",
            allowNull: false,
        },

        full_name: {
            type: DataTypes.STRING(150),
            allowNull: false,
        },

        username: {
            type: DataTypes.STRING(100),
            allowNull: true,
            unique: true,
        },

        email: {
            type: DataTypes.STRING(150),
            allowNull: false,
            unique: true,
        },

        mobile: {
            type: DataTypes.STRING(20),
            unique: true,
        },

        password: {
            type: DataTypes.TEXT,
            allowNull: false,
        },

        profile_image: {
            type: DataTypes.TEXT,
        },

        country: {
            type: DataTypes.STRING(100),
        },

        status: {
            type: DataTypes.ENUM(
                "pending",
                "active",
                "blocked",
                "suspended",
                "deleted"
            ),
            defaultValue: "pending",
        },

        email_verified_at: {
            type: DataTypes.DATE,
        },

        mobile_verified_at: {
            type: DataTypes.DATE,
        },

        last_login_at: {
            type: DataTypes.DATE,
        },

        is_trial: {
            type: DataTypes.BOOLEAN,
            defaultValue: false,
        },

        account_type: {
            type: DataTypes.STRING(50),
            defaultValue: "regular",
        },

        trial_session_id: {
            type: DataTypes.STRING(150),
            allowNull: true,
        },

        trial_expires_at: {
            type: DataTypes.DATE,
            allowNull: true,
        },

        trial_completed: {
            type: DataTypes.BOOLEAN,
            defaultValue: false,
        },

        is_deleted: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false,
        },

        deleted_at: {
            type: DataTypes.DATE,
            allowNull: true,
        },

        scheduled_permanent_deletion_at: {
            type: DataTypes.DATE,
            allowNull: true,
        },

        google_sub: {
            type: DataTypes.STRING(255),
            allowNull: true,
        },

        auth_provider: {
            type: DataTypes.STRING(50),
            allowNull: true,
            defaultValue: "local",
        },

        is_age_confirmed: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false,
        },

        age_confirmed_at: {
            type: DataTypes.DATE,
            allowNull: true,
        },
    },
    {
        tableName: "creators",
        timestamps: true,
        underscored: true,
    }
);

module.exports = User;