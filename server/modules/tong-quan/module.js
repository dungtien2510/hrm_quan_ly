"use strict";
// Mo-dun "tong-quan": man hinh tong quan (quan so, dang lam viec, vang hom nay theo ly do, canh bao sap nghi huu).
// Chi doc du lieu; khong co bang rieng. Moi the khai bao muc quyen no dua vao (xem routes.js).
const { dangKyTongQuan } = require("./routes");

module.exports = {
  ten: "tong-quan",
  migrations: null,
  dangKyRoute: dangKyTongQuan,
  muc: [],
  boLoc: [],
  baoCao: [],
  xuat: [],
  menu: [],
};
