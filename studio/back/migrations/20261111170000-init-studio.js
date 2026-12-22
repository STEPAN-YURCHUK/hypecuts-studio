'use strict';

const { DataTypes } = require('sequelize');

/**
 * Начальная схема HypeCuts Studio (2026-11-11): исходники → клипы → посты → статистика,
 * плюс журнал запусков агентов, идеи аналитика и playbook. Статусы — строки, допустимые
 * значения держат enums в коде.
 */
const timestamps = () => ({
    created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
});
const pk = () => ({ type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true });
const fk = (table, allowNull, onDelete) => ({
    type: DataTypes.INTEGER,
    allowNull,
    references: { model: table, key: 'id' },
    onUpdate: 'CASCADE',
    onDelete,
});

module.exports = {
    async up(queryInterface) {
        await queryInterface.sequelize.transaction(async (transaction) => {
            const t = { transaction };

            await queryInterface.createTable('sources', {
                id: pk(),
                streamer: { type: DataTypes.STRING, allowNull: false },
                platform: { type: DataTypes.STRING, allowNull: false },
                kind: { type: DataTypes.STRING, allowNull: false },
                external_id: { type: DataTypes.STRING, allowNull: true },
                url: { type: DataTypes.TEXT, allowNull: true },
                title: { type: DataTypes.TEXT, allowNull: true },
                local_path: { type: DataTypes.TEXT, allowNull: true },
                duration_sec: { type: DataTypes.FLOAT, allowNull: true },
                recorded_at: { type: DataTypes.DATE, allowNull: true },
                status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'NEW' },
                meta: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
                ...timestamps(),
            }, t);
            await queryInterface.addIndex('sources', ['platform', 'external_id'], {
                unique: true,
                where: { external_id: { [require('sequelize').Op.ne]: null } },
                name: 'sources_platform_external_id_uq',
                ...t,
            });
            await queryInterface.addIndex('sources', ['streamer', 'recorded_at'], t);

            await queryInterface.createTable('clips', {
                id: pk(),
                source_id: fk('sources', true, 'SET NULL'),
                template: { type: DataTypes.STRING, allowNull: false },
                campaign_key: { type: DataTypes.STRING, allowNull: true },
                streamer: { type: DataTypes.STRING, allowNull: true },
                game: { type: DataTypes.STRING, allowNull: true },
                start_sec: { type: DataTypes.FLOAT, allowNull: true },
                length_sec: { type: DataTypes.FLOAT, allowNull: true },
                hook1: { type: DataTypes.TEXT, allowNull: true },
                hook2: { type: DataTypes.TEXT, allowNull: true },
                kill_times: { type: DataTypes.ARRAY(DataTypes.FLOAT), allowNull: false, defaultValue: [] },
                caption: { type: DataTypes.TEXT, allowNull: true },
                youtube_title: { type: DataTypes.TEXT, allowNull: true },
                file_path: { type: DataTypes.TEXT, allowNull: true },
                status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'FOUND' },
                review_comment: { type: DataTypes.TEXT, allowNull: true },
                revision: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
                agent_notes: { type: DataTypes.TEXT, allowNull: true },
                meta: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
                ...timestamps(),
            }, t);
            await queryInterface.addIndex('clips', ['status'], t);
            await queryInterface.addIndex('clips', ['source_id'], t);

            await queryInterface.createTable('posts', {
                id: pk(),
                clip_id: fk('clips', false, 'CASCADE'),
                platform: { type: DataTypes.STRING, allowNull: false },
                channel_id: { type: DataTypes.STRING, allowNull: false },
                scheduled_at: { type: DataTypes.DATE, allowNull: false },
                posted_at: { type: DataTypes.DATE, allowNull: true },
                status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'PLANNED' },
                idempotency_key: { type: DataTypes.UUID, allowNull: false, unique: true },
                posty_post_id: { type: DataTypes.STRING, allowNull: true },
                url: { type: DataTypes.TEXT, allowNull: true },
                caption: { type: DataTypes.TEXT, allowNull: true },
                cr_campaign_id: { type: DataTypes.STRING, allowNull: true },
                cr_submit_status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'NOT_REQUIRED' },
                cr_submitted_at: { type: DataTypes.DATE, allowNull: true },
                last_error: { type: DataTypes.TEXT, allowNull: true },
                meta: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
                ...timestamps(),
            }, t);
            // Клип не уходит на одну площадку дважды
            await queryInterface.addIndex('posts', ['clip_id', 'platform'], { unique: true, ...t });
            await queryInterface.addIndex('posts', ['scheduled_at'], t);
            await queryInterface.addIndex('posts', ['cr_submit_status'], t);

            await queryInterface.createTable('stats', {
                id: pk(),
                post_id: fk('posts', false, 'CASCADE'),
                captured_at: { type: DataTypes.DATE, allowNull: false },
                views: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
                likes: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
                comments: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
                shares: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
                saves: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
                earnings_cents: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
                raw: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
                created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
            }, t);
            await queryInterface.addIndex('stats', ['post_id', 'captured_at'], t);

            await queryInterface.createTable('agent_runs', {
                id: pk(),
                agent: { type: DataTypes.STRING, allowNull: false },
                job_id: { type: DataTypes.STRING, allowNull: true },
                session_id: { type: DataTypes.UUID, allowNull: false },
                resumed_from: { type: DataTypes.UUID, allowNull: true },
                status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'RUNNING' },
                prompt: { type: DataTypes.TEXT, allowNull: false },
                result: { type: DataTypes.JSONB, allowNull: true },
                raw_output: { type: DataTypes.TEXT, allowNull: true },
                error: { type: DataTypes.TEXT, allowNull: true },
                usage: { type: DataTypes.JSONB, allowNull: true },
                cost_usd: { type: DataTypes.DECIMAL(10, 4), allowNull: true },
                num_turns: { type: DataTypes.INTEGER, allowNull: true },
                duration_ms: { type: DataTypes.INTEGER, allowNull: true },
                exit_code: { type: DataTypes.INTEGER, allowNull: true },
                entity_type: { type: DataTypes.STRING, allowNull: true },
                entity_id: { type: DataTypes.INTEGER, allowNull: true },
                started_at: { type: DataTypes.DATE, allowNull: false },
                finished_at: { type: DataTypes.DATE, allowNull: true },
                ...timestamps(),
            }, t);
            await queryInterface.addIndex('agent_runs', ['agent', 'started_at'], t);
            await queryInterface.addIndex('agent_runs', ['entity_type', 'entity_id'], t);

            await queryInterface.createTable('proposals', {
                id: pk(),
                agent_run_id: fk('agent_runs', true, 'SET NULL'),
                title: { type: DataTypes.TEXT, allowNull: false },
                text: { type: DataTypes.TEXT, allowNull: false },
                evidence: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
                playbook_patch: { type: DataTypes.JSONB, allowNull: true },
                status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'PENDING' },
                decision_comment: { type: DataTypes.TEXT, allowNull: true },
                decided_at: { type: DataTypes.DATE, allowNull: true },
                ...timestamps(),
            }, t);

            await queryInterface.createTable('playbook', {
                id: pk(),
                key: { type: DataTypes.STRING, allowNull: false, unique: true },
                value: { type: DataTypes.JSONB, allowNull: false },
                proposal_id: fk('proposals', true, 'SET NULL'),
                version: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
                ...timestamps(),
            }, t);
        });
    },

    async down(queryInterface) {
        await queryInterface.sequelize.transaction(async (transaction) => {
            for (const table of ['playbook', 'proposals', 'agent_runs', 'stats', 'posts', 'clips', 'sources']) {
                await queryInterface.dropTable(table, { transaction });
            }
        });
    },
};
