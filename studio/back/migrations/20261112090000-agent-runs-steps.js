'use strict';

/** Шаги агента по ходу запуска (что открыл, что подумал) — для «что он сейчас делает» на дашборде. */
module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.addColumn('agent_runs', 'steps', { type: Sequelize.JSONB, allowNull: false, defaultValue: [] });
    },
    async down(queryInterface) {
        await queryInterface.removeColumn('agent_runs', 'steps');
    },
};
