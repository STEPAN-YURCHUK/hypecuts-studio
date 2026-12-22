'use strict';

const { DataTypes, fn } = require('sequelize');

/**
 * Guardian (2026-11-12): инциденты (что нашёл, диагноз, что сделал) и системные настройки
 * (режим Guardian, пауза агентов при лимите подписки).
 */
module.exports = {
    async up(queryInterface) {
        await queryInterface.sequelize.transaction(async (transaction) => {
            const t = { transaction };
            await queryInterface.createTable('incidents', {
                id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
                kind: { type: DataTypes.STRING, allowNull: false },
                // Одна и та же проблема не заводится дважды
                dedupe_key: { type: DataTypes.STRING, allowNull: false, unique: true },
                entity_type: { type: DataTypes.STRING, allowNull: true },
                entity_id: { type: DataTypes.INTEGER, allowNull: true },
                status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'OPEN' },
                severity: { type: DataTypes.STRING, allowNull: false, defaultValue: 'warning' },
                summary: { type: DataTypes.TEXT, allowNull: false },
                details: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
                diagnosis: { type: DataTypes.TEXT, allowNull: true },
                confidence: { type: DataTypes.FLOAT, allowNull: true },
                action: { type: DataTypes.STRING, allowNull: true },
                action_result: { type: DataTypes.JSONB, allowNull: true },
                agent_run_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'agent_runs', key: 'id' }, onDelete: 'SET NULL' },
                resolved_at: { type: DataTypes.DATE, allowNull: true },
                created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: fn('now') },
                updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: fn('now') },
            }, t);
            await queryInterface.addIndex('incidents', ['status', 'created_at'], t);

            await queryInterface.createTable('settings', {
                key: { type: DataTypes.STRING, primaryKey: true },
                value: { type: DataTypes.JSONB, allowNull: false },
                updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: fn('now') },
            }, t);
        });
    },

    async down(queryInterface) {
        await queryInterface.dropTable('incidents');
        await queryInterface.dropTable('settings');
    },
};
