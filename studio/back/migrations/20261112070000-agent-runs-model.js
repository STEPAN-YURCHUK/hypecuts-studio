'use strict';

const { DataTypes } = require('sequelize');

/** Модель Claude, которой реально работал запуск (из потока claude -p) — для страницы «Агенты». */
module.exports = {
    async up(queryInterface) {
        await queryInterface.addColumn('agent_runs', 'model', { type: DataTypes.STRING, allowNull: true });
    },
    async down(queryInterface) {
        await queryInterface.removeColumn('agent_runs', 'model');
    },
};
