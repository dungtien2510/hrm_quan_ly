'use strict';
// tro-giup-db.js: tao CSDL tam trong bo nho (da migration + 100 ho so gia, ngay co dinh 11/11/2026), khong can may chu.
const path = require('path');
const { moCsdl, chayMigrations, nguonMigration } = require('../loi/csdl');
const { napMoDun } = require('../loi/nap-mo-dun');
const { taoDuLieuGia } = require('../scripts/tao-du-lieu-gia');

function taoDbThu() {
  const db = moCsdl(':memory:');
  const { dsMoDun } = napMoDun(path.join(__dirname, '..', 'modules'));
  chayMigrations(db, nguonMigration(dsMoDun));
  taoDuLieuGia(db, { homNay: new Date(2026, 10, 11) });
  return db;
}

module.exports = { taoDbThu };
