'use strict';

const { DataTypes } = require('sequelize');

/** Когда запись создана в Posty — по ней держим лимит Posty (~19–20 записей за 5 минут). */
module.exports = {
    async up(queryInterface) {
        await queryInterface.addColumn('posts', 'posty_created_at', { type: DataTypes.DATE, allowNull: true });
        await queryInterface.addIndex('posts', ['posty_created_at']);
    },

    async down(queryInterface) {
        await queryInterface.removeColumn('posts', 'posty_created_at');
    },
};
