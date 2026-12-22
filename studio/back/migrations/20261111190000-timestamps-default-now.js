'use strict';

/**
 * DataTypes.NOW в createTable не превращается в DEFAULT — created_at/updated_at заполнял только
 * Sequelize. Ставим DEFAULT now(), чтобы ручные INSERT (отладка, сиды) тоже работали.
 */
const TABLES = {
    sources: ['created_at', 'updated_at'],
    clips: ['created_at', 'updated_at'],
    posts: ['created_at', 'updated_at'],
    stats: ['created_at'],
    agent_runs: ['created_at', 'updated_at'],
    proposals: ['created_at', 'updated_at'],
    playbook: ['created_at', 'updated_at'],
};

module.exports = {
    async up(queryInterface) {
        for (const [table, columns] of Object.entries(TABLES)) {
            for (const column of columns) {
                await queryInterface.sequelize.query(`ALTER TABLE "${table}" ALTER COLUMN "${column}" SET DEFAULT now()`);
            }
        }
    },

    async down(queryInterface) {
        for (const [table, columns] of Object.entries(TABLES)) {
            for (const column of columns) {
                await queryInterface.sequelize.query(`ALTER TABLE "${table}" ALTER COLUMN "${column}" DROP DEFAULT`);
            }
        }
    },
};
