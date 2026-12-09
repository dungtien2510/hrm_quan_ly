'use strict';
// nghi-huu.js: cua vao cho man hinh tong quan (Buoc 8) va bo loc "sap_nghi_huu".
// Hop dong: danhSachSapNghiHuu(db, soThang) tra ve [{ id, ma_quan_nhan, ho_ten_khai_sinh, ngay_nghi_huu, qua_han }].
// Moi tinh toan nam trong ./bo-may.js; ngay nghi huu lay tu bang quy_tac (khong co con so nao trong ma).
const { tongHopSapNghiHuu, danhSachSapNghiHuu } = require('./bo-may');

module.exports = { tongHopSapNghiHuu, danhSachSapNghiHuu };
