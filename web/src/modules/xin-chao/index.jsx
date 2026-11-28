import { useEffect, useState } from "react";
import { goiApi } from "../../api.js";
import { dungXacThuc } from "../../xac-thuc.jsx";

function TrangXinChao() {
  const { xuLyLoiApi } = dungXacThuc();
  const [loiChao, setLoiChao] = useState("");
  const [loi, setLoi] = useState("");

  useEffect(() => {
    const huy = new AbortController();
    goiApi("/api/xin-chao", { huy: huy.signal })
      .then((du) => setLoiChao(du.loiChao))
      .catch((e) => {
        if (e.name !== "AbortError") {
          setLoi(e.message);
          xuLyLoiApi(e);
        }
      });
    return () => huy.abort();
  }, [xuLyLoiApi]);

  return (
    <div>
      <div className="hang tieu-de-trang">
        <h1>Xin chào</h1>
      </div>
      <div className="hop-ngang">
        {loi ? (
          <div className="loi">{loi}</div>
        ) : (
          <p style={{ margin: 0 }}>{loiChao || "Đang gọi máy chủ..."}</p>
        )}
        <p className="phu">
          Đây là mô-đun mẫu để kiểm tra khung chương trình: một đường dẫn API,
          một trang và một mục menu.
        </p>
      </div>
    </div>
  );
}

// Mo-dun giao dien tu khai bao muc menu va route cua minh.
export default {
  ten: "xin-chao",
  menu: [
    { id: "xin-chao", nhan: "Xin chào", duongDan: "/xin-chao", thuTu: 100 },
  ],
  routes: [{ duongDan: "/xin-chao", phanTu: <TrangXinChao /> }],
};
