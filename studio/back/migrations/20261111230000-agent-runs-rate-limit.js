'use strict';

const { DataTypes } = require('sequelize');

/**
 * Лимиты подписки Claude на момент запуска (rate_limit_event из stream-json):
 * загрузка 5-часового и недельного окна, время сброса. Последний снимок = «сколько осталось».
 */
module.exports = {
    async up(queryInterface) {
        await queryInterface.addColumn('agent_runs', 'rate_limit', { type: DataTypes.JSONB, allowNull: true });
        await queryInterface.addIndex('agent_runs', ['finished_at']);
    },

    async down(queryInterface) {
        await queryInterface.removeColumn('agent_runs', 'rate_limit');
    },
};
