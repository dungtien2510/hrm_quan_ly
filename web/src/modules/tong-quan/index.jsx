import TongQuan from "./TongQuan.jsx";

// Mo-dun giao dien "tong-quan": the so lieu quan so, dang lam viec, vang hom nay, canh bao sap nghi huu.
export default {
  ten: "tong-quan",
  menu: [
    {
      id: "tong-quan",
      nhan: "Tổng quan",
      duongDan: "/tong-quan",
      thuTu: 5,
      bieuTuong: "lich",
    },
  ],
  routes: [{ duongDan: "/tong-quan", phanTu: <TongQuan /> }],
};
