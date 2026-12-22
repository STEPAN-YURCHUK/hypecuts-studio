'use strict';

const { DataTypes, fn } = require('sequelize');

/**
 * Запуски Scout (2026-11-11): параметры (подсказки из UI или крон), найденные моменты,
 * выбор агента и результат скачивания. Нужны странице «Источники» и разбору «почему он это взял».
 */
module.exports = {
    async up(queryInterface) {
        await queryInterface.createTable('scout_runs', {
            id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
            trigger: { type: DataTypes.STRING, allowNull: false },
            status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'SCANNING' },
            params: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
            needed: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
            moments: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
            picks: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
            agent_run_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'agent_runs', key: 'id' }, onDelete: 'SET NULL' },
            error: { type: DataTypes.TEXT, allowNull: true },
            finished_at: { type: DataTypes.DATE, allowNull: true },
            created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: fn('now') },
            updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: fn('now') },
        });
        await queryInterface.addIndex('scout_runs', ['created_at']);
    },

    async down(queryInterface) {
        await queryInterface.dropTable('scout_runs');
    },
};
