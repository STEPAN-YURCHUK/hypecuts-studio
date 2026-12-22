'use strict';

const { DataTypes, fn } = require('sequelize');

/**
 * Источники Scout в базе (12.11): стримеры и игры. Раньше стримеры были константой в коде.
 * STREAMER — свежие VOD канала (пики чата + клипы зрителей); GAME — топ-клипы категории Twitch
 * от любых стримеров (например, GTA VI после выхода).
 */
module.exports = {
    async up(queryInterface) {
        await queryInterface.createTable('scout_targets', {
            id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
            kind: { type: DataTypes.STRING, allowNull: false },
            title: { type: DataTypes.STRING, allowNull: false },
            twitch_login: { type: DataTypes.STRING, allowNull: true },
            twitch_game: { type: DataTypes.STRING, allowNull: true },
            // STREAMER: брать только VOD этих игр (пусто — любые)
            game_filter: { type: DataTypes.ARRAY(DataTypes.STRING), allowNull: false, defaultValue: [] },
            // Пилюля игры на клипе; null — WARZONE/DMZ по игре VOD (как было)
            label: { type: DataTypes.STRING, allowNull: true },
            min_views: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
            languages: { type: DataTypes.ARRAY(DataTypes.STRING), allowNull: false, defaultValue: ['EN'] },
            // Вебка "w:h:x:y" в кадре 1920x1080; null — искать автоматически по лицу
            cam: { type: DataTypes.STRING, allowNull: true },
            // Затирка вшитых субтитров "x:y:w:h"; null — не затирать
            delogo: { type: DataTypes.STRING, allowNull: true },
            image_url: { type: DataTypes.STRING, allowNull: true },
            active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
            notes: { type: DataTypes.TEXT, allowNull: true },
            created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: fn('now') },
            updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: fn('now') },
        });
        await queryInterface.addIndex('scout_targets', ['kind', 'twitch_login'], { unique: true, where: { kind: 'STREAMER' } });
        await queryInterface.addIndex('scout_targets', ['kind', 'twitch_game'], { unique: true, where: { kind: 'GAME' } });

        const cod = ['Call of Duty', 'Warzone', 'Modern Warfare', 'DMZ'];
        await queryInterface.bulkInsert('scout_targets', [
            {
                kind: 'STREAMER',
                title: 'JoeWo',
                twitch_login: 'joewo',
                game_filter: cod,
                cam: '482:230:1438:354',
                delogo: '540:968:840:78',
                image_url: 'https://static-cdn.jtvnw.net/jtv_user_pictures/4170045c-f7f3-4dde-ad0b-346a39cbbe92-profile_image-70x70.png',
                notes: 'Warzone/DMZ.',
            },
            {
                kind: 'STREAMER',
                title: 'DiazBiffle',
                twitch_login: 'diazbiffle',
                game_filter: cod,
                image_url: 'https://static-cdn.jtvnw.net/jtv_user_pictures/1cfee567-0b9c-4428-8281-c94f397a5cea-profile_image-70x70.png',
                notes: 'CoD.',
            },
        ]);
    },

    async down(queryInterface) {
        await queryInterface.dropTable('scout_targets');
    },
};
