'use strict';

const { DataTypes, fn } = require('sequelize');

/** Вопросы модератора к Editor по клипу и ответы (12.11). Только разговор — клип не меняется. */
module.exports = {
    async up(queryInterface) {
        await queryInterface.createTable('clip_questions', {
            id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
            clip_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'clips', key: 'id' }, onDelete: 'CASCADE' },
            question: { type: DataTypes.TEXT, allowNull: false },
            answer: { type: DataTypes.TEXT, allowNull: true },
            status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'PENDING' },
            // откуда спросили: dashboard | telegram — туда же и ответ
            channel: { type: DataTypes.STRING, allowNull: false, defaultValue: 'dashboard' },
            agent_run_id: { type: DataTypes.INTEGER, allowNull: true, references: { model: 'agent_runs', key: 'id' }, onDelete: 'SET NULL' },
            answered_at: { type: DataTypes.DATE, allowNull: true },
            created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: fn('now') },
            updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: fn('now') },
        });
        await queryInterface.addIndex('clip_questions', ['clip_id', 'created_at']);
    },

    async down(queryInterface) {
        await queryInterface.dropTable('clip_questions');
    },
};
