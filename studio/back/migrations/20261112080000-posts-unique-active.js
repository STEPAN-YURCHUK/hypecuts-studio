'use strict';

/**
 * Клип, снятый с расписания, можно поставить снова: уникальность (clip_id, platform)
 * только среди неотменённых постов. Отменённые остаются в истории.
 */
module.exports = {
    async up(queryInterface) {
        await queryInterface.sequelize.query('DROP INDEX IF EXISTS posts_clip_id_platform');
        await queryInterface.sequelize.query(
            `CREATE UNIQUE INDEX posts_clip_id_platform ON posts (clip_id, platform) WHERE status <> 'CANCELLED'`,
        );
    },

    async down(queryInterface) {
        await queryInterface.sequelize.query('DROP INDEX IF EXISTS posts_clip_id_platform');
        await queryInterface.sequelize.query('CREATE UNIQUE INDEX posts_clip_id_platform ON posts (clip_id, platform)');
    },
};
