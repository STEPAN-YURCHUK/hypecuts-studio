'use strict';

const { DataTypes, fn } = require('sequelize');

/**
 * Кампании Content Rewards переезжают из кода в базу (12.11): их можно добавлять, менять,
 * ставить на паузу и удалять из дашборда. Две текущие — переносим как были.
 */
const WZ_RULES = [
    'Only official footage (the trailer), English only. No own music, no AI voice, no clickbait.',
    'Caption: one punchy English line about what is new, then "Season 1 out now." on the same line, then lines: "@callofduty", "🎵 Agust D (Suga from BTS) - \\"Haegeum\\"", "#Ad", and finally 2–3 hashtags like "#Warzone #CallofDuty #MW4". #Ad must be the FIRST hashtag line.',
    'Avoid rating cards (ESRB), black frames, title cards with only logos ("ALL NEW FRONTS", "FREE", "PLAY FREE NOVEMBER 6") — use gameplay/cinematic shots.',
];
const HTG_RULES = [
    'Good vs evil split: TOP = a "good" file, BOTTOM = an "evil" file of a matching place (file names say good/evil and what matches).',
    '"How to God" must be said or shown (the template shows it); caption must include #howtogodvr and a CTA to search How to God on the Meta Quest store. Minimum 7 s.',
    'Caption: one English line (good vs evil hook), then "🔎 Search How to God on the Meta Quest store", then hashtags starting with #howtogodvr (e.g. #howtogodvr #vr #metaquest #vrgaming).',
];

module.exports = {
    async up(queryInterface) {
        await queryInterface.createTable('campaigns', {
            id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
            key: { type: DataTypes.STRING, allowNull: false, unique: true },
            title: { type: DataTypes.STRING, allowNull: false },
            active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
            cr_campaign_id: { type: DataTypes.STRING, allowNull: true },
            platforms: { type: DataTypes.ARRAY(DataTypes.STRING), allowNull: false, defaultValue: ['TIKTOK', 'INSTAGRAM'] },
            // { TIKTOK: { cpmCents, minPayoutCents }, ... }
            rates: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
            layout: { type: DataTypes.STRING, allowNull: false, defaultValue: 'single' },
            // { files?: string[], dir?: string } относительно HYPECUTS_HOME
            sources: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
            overview_fps: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0.5 },
            game: { type: DataTypes.STRING, allowNull: true },
            header: { type: DataTypes.STRING, allowNull: true },
            tagline: { type: DataTypes.STRING, allowNull: false, defaultValue: '' },
            labels: { type: DataTypes.JSONB, allowNull: true },
            cta: { type: DataTypes.JSONB, allowNull: true },
            min_sec: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 15 },
            max_sec: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 30 },
            stock: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 3 },
            rules: { type: DataTypes.ARRAY(DataTypes.TEXT), allowNull: false, defaultValue: [] },
            // слова в подписи, по которым импорт из Posty узнаёт пост этой кампании
            keywords: { type: DataTypes.ARRAY(DataTypes.STRING), allowNull: false, defaultValue: [] },
            notes: { type: DataTypes.TEXT, allowNull: true },
            created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: fn('now') },
            updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: fn('now') },
        });

        await queryInterface.bulkInsert('campaigns', [
            {
                key: 'WARZONE_S1',
                title: 'Call of Duty: Warzone Season 1',
                cr_campaign_id: 'db285bc6-9a06-43ff-ae4b-4b5ebf149b8b',
                platforms: ['TIKTOK', 'INSTAGRAM'],
                rates: JSON.stringify({ TIKTOK: { cpmCents: 200, minPayoutCents: 500 }, INSTAGRAM: { cpmCents: 150, minPayoutCents: 400 } }),
                layout: 'single',
                sources: JSON.stringify({ files: ['исходники/MW4_S1_WARZONE_TRAILER_FULL_COD_Channel_ESRB_16x9_4K_REV01.mp4'] }),
                overview_fps: 0.5,
                game: 'WARZONE',
                header: 'CALL OF DUTY · WARZONE',
                tagline: 'SEASON 1 OUT NOW',
                min_sec: 15,
                max_sec: 30,
                stock: 3,
                rules: WZ_RULES,
                keywords: ['#ad', '@callofduty', 'season 1'],
            },
            {
                key: 'HOW_TO_GOD',
                title: 'How to God (VR, Meta Quest)',
                cr_campaign_id: '1d71fd0f-0620-4927-a48a-11b93a0089f1',
                platforms: ['TIKTOK', 'INSTAGRAM'],
                rates: JSON.stringify({ TIKTOK: { cpmCents: 175, minPayoutCents: 0 }, INSTAGRAM: { cpmCents: 175, minPayoutCents: 0 }, YOUTUBE: { cpmCents: 175, minPayoutCents: 0 } }),
                layout: 'split',
                sources: JSON.stringify({ dir: 'исходники/how_to_god' }),
                overview_fps: 1,
                game: null,
                header: null,
                tagline: 'HOW TO GOD',
                labels: JSON.stringify(['GOOD', 'EVIL']),
                cta: JSON.stringify(['Search HOW TO GOD', 'on the Meta Quest store']),
                min_sec: 12,
                max_sec: 25,
                stock: 3,
                rules: HTG_RULES,
                keywords: ['how to god', '#howtogodvr'],
                notes: 'На YouTube How to God не выкладывать (CLAUDE.md).',
            },
        ]);
    },

    async down(queryInterface) {
        await queryInterface.dropTable('campaigns');
    },
};
