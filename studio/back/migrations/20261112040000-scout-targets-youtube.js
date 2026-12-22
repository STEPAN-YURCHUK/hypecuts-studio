'use strict';

const { DataTypes } = require('sequelize');

/** Источники Scout с YouTube (12.11): стример может стримить на Twitch или на YouTube. */
module.exports = {
    async up(queryInterface) {
        await queryInterface.addColumn('scout_targets', 'platform', { type: DataTypes.STRING, allowNull: false, defaultValue: 'TWITCH' });
        await queryInterface.addColumn('scout_targets', 'youtube_handle', { type: DataTypes.STRING, allowNull: true });
    },

    async down(queryInterface) {
        await queryInterface.removeColumn('scout_targets', 'youtube_handle');
        await queryInterface.removeColumn('scout_targets', 'platform');
    },
};
