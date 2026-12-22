'use strict';

const { DataTypes, fn } = require('sequelize');

/**
 * Дизайны оболочки клипа (12.11): фон, раскладка, вебка, пилюли, субтитры — JSON для _work/design_clip.py.
 * «HypeCuts Classic» — утверждённый шаблон, рендерится clip_v3.py и не редактируется (можно скопировать).
 * default_for: 'webcam' — дизайн по умолчанию, когда вебка есть; 'no_webcam' — когда вебки нет.
 */
module.exports = {
    async up(queryInterface) {
        await queryInterface.createTable('designs', {
            id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
            name: { type: DataTypes.STRING, allowNull: false },
            description: { type: DataTypes.TEXT, allowNull: true },
            renderer: { type: DataTypes.STRING, allowNull: false, defaultValue: 'design' },
            spec: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
            builtin: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
            default_for: { type: DataTypes.STRING, allowNull: true },
            chat: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
            created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: fn('now') },
            updated_at: { type: DataTypes.DATE, allowNull: false, defaultValue: fn('now') },
        });
        await queryInterface.bulkInsert('designs', [
            ['HypeCuts Classic', 'Утверждённый шаблон: панель с хуком, вебка слева, ник и HypeCuts справа, геймплей ниже.', 'classic', {}, true, 'webcam'],
            ['Панель без вебки', 'Та же панель, но без вебки — для стримеров без камеры и VTuber.', 'design', { webcam: { enabled: false } }, false, 'no_webcam'],
            ['Полный экран', 'Геймплей на весь кадр, хук и вебка поверх.', 'design', { layout: 'full', webcam: { position: 'right', scale: 0.8 } }, false, null],
            ['Полный экран без вебки', 'Геймплей на весь кадр, только хук и субтитры.', 'design', { layout: 'full', webcam: { enabled: false } }, false, null],
        ].map(([name, description, renderer, spec, builtin, default_for]) => ({ name, description, renderer, spec: JSON.stringify(spec), builtin, default_for, chat: '[]' })));
        await queryInterface.addColumn('clips', 'design_id', { type: DataTypes.INTEGER, allowNull: true });
        await queryInterface.addColumn('scout_targets', 'design_id', { type: DataTypes.INTEGER, allowNull: true });
    },

    async down(queryInterface) {
        await queryInterface.removeColumn('scout_targets', 'design_id');
        await queryInterface.removeColumn('clips', 'design_id');
        await queryInterface.dropTable('designs');
    },
};
