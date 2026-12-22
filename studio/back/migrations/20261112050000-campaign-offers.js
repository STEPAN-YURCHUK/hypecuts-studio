'use strict';

const { DataTypes, fn } = require('sequelize');

/**
 * Найденные Scout кампании Content Rewards (12.11): что нашёл, подходит ли, как настроить.
 * NEW → (агент) PROPOSED / SKIPPED → (человек или авто) JOINING → ACTIVE | FAILED; REJECTED — отказ человека.
 */
module.exports = {
    async up(queryInterface) {
        await queryInterface.createTable('campaign_offers', {
            id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
            cr_campaign_id: { type: DataTypes.STRING, allowNull: false, unique: true },
            name: { type: DataTypes.STRING, allowNull: false },
            organization: { type: DataTypes.STRING, allowNull: true },
            status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'NEW' },
            // footage | streamer | other
            kind: { type: DataTypes.STRING, allowNull: true },
            fit: { type: DataTypes.BOOLEAN, allowNull: true },
            score: { type: DataTypes.INTEGER, allowNull: true },
            reason: { type: DataTypes.TEXT, allowNull: true },
            // Сводка CR: ставки, бюджет, площадки, правила, текст брифа, ссылки
            data: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
            // Настройка кампании от агента (как в таблице campaigns)
            config: { type: DataTypes.JSONB, allowNull: true },
            campaign_key: { type: DataTypes.STRING, allowNull: true },
            error: { type: DataTypes.TEXT, allowNull: true },
            agent_run_id: { type: DataTypes.INTEGER, allowNull: true },
            created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: fn('now') },
            updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: fn('now') },
        });
        await queryInterface.addIndex('campaign_offers', ['status']);
    },

    async down(queryInterface) {
        await queryInterface.dropTable('campaign_offers');
    },
};
