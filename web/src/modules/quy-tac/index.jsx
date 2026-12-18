import QuanLyQuyTac from "./QuanLyQuyTac.jsx";

// Mo-dun giao dien "quy-tac": man hinh nhap quy tac nghi huu, phep nam, ngay di duong (chi admin).
export default {
  ten: "quy-tac",
  menu: [
    {
      id: "quy-tac",
      nhan: "Quy tắc nghỉ hưu, nghỉ phép",
      duongDan: "/quy-tac",
      thuTu: 820,
      chiAdmin: true,
      bieuTuong: "chung",
    },
  ],
  routes: [{ duongDan: "/quy-tac", phanTu: <QuanLyQuyTac /> }],
};
