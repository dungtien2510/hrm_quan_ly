import { Navigate } from "react-router-dom";
import TongQuan from "./TongQuan.jsx";

// Mo-dun giao dien "tong-quan": TRANG CHU cua phan mem (duong dan "/"). Dia chi cu "/tong-quan" tu chuyen ve "/".
export default {
  ten: "tong-quan",
  menu: [
    {
      id: "tong-quan",
      nhan: "Tổng quan",
      duongDan: "/",
      thuTu: 5,
      bieuTuong: "trang_chu",
    },
  ],
  routes: [
    { duongDan: "/", phanTu: <TongQuan /> },
    { duongDan: "/tong-quan", phanTu: <Navigate to="/" replace /> },
  ],
};
