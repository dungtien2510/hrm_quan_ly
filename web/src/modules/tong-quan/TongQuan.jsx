import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { goiApi } from "../../api.js";
import { dungXacThuc } from "../../xac-thuc.jsx";
import { ngayDuSangHienThi } from "../../../../shared/bieu-mau.js";

// Doi "lienKet" do may chu gui ve thanh dia chi trang: /quan-nhan?loc=<bieu thuc loc dang JSON>.
// Trang danh sach (Buoc 7) da doc san tham so "loc". Khong co lienKet (tai khoan khong duoc dung bo loc) thi the khong bam duoc.
function duongDanTu(lienKet) {
  if (!lienKet) {
    return null;
  }
  if (!lienKet.loc) {
    return lienKet.duongDan;
  }
  return {
    pathname: lienKet.duongDan,
    search: "?loc=" + encodeURIComponent(JSON.stringify(lienKet.loc)),
  };
}

function KhoiLienKet({ lienKet, className, children }) {
  const to = duongDanTu(lienKet);
  if (to) {
    return (
      <Link className={className + " co-lien-ket"} to={to}>
        {children}
      </Link>
    );
  }
  return <div className={className}>{children}</div>;
}

function TheSo({ the }) {
  return (
    <KhoiLienKet className="the-so" lienKet={the.lienKet}>
      <div className="the-so-gia-tri">{the.giaTri}</div>
      <div className="the-so-nhan">{the.nhan}</div>
      {the.lienKet && <div className="the-so-xem">Xem danh sách →</div>}
    </KhoiLienKet>
  );
}

function VangTheoLyDo({ the }) {
  const lonNhat = Math.max(1, ...the.dong.map((d) => d.so));
  return (
    <section className="hop-ngang">
      <h2>
        {the.nhan} <span className="phu">({the.tongSo} người)</span>
      </h2>
      {the.dong.length === 0 && (
        <p className="phu">
          Chưa có trạng thái nào được tính là vắng. Đánh dấu "Tính là vắng" ở
          màn hình Danh mục (tab Trạng thái).
        </p>
      )}
      <ul className="vang-ly-do">
        {the.dong.map((d) => (
          <li key={d.id}>
            <KhoiLienKet className="dong-vang" lienKet={d.lienKet}>
              <span className="dong-vang-ten">
                <span
                  className="cham-mau"
                  style={{ "--mau": d.mau || undefined }}
                  aria-hidden="true"
                />
                {d.ten}
              </span>
              <span className="thanh-ngang" aria-hidden="true">
                <span
                  style={{
                    width: Math.round((d.so / lonNhat) * 100) + "%",
                    "--mau": d.mau || undefined,
                  }}
                />
              </span>
              <span className="dong-vang-so">{d.so}</span>
            </KhoiLienKet>
          </li>
        ))}
      </ul>
    </section>
  );
}

function SapNghiHuu({ the }) {
  const ds = the.danhSach;
  return (
    <section className="hop-ngang">
      <h2>
        {the.nhan} <span className="phu">(trong {the.soThang} tháng tới)</span>
      </h2>
      {the.chuaCoQuyTac && (
        <p className="phu">
          Chưa có quy tắc nghỉ hưu nên chưa có cảnh báo. Cảnh báo sẽ hiện khi
          quản trị viên nhập quy tắc nghỉ hưu.
        </p>
      )}
      {!the.chuaCoQuyTac && ds.length === 0 && (
        <p className="phu">
          Không có ai sắp đến tuổi nghỉ hưu trong {the.soThang} tháng tới.
        </p>
      )}
      {ds.length > 0 && (
        <div className="cuon-ngang">
          <table className="bang">
            <thead>
              <tr>
                <th>Mã</th>
                <th>Họ và tên</th>
                <th>Ngày nghỉ hưu dự kiến</th>
              </tr>
            </thead>
            <tbody>
              {ds.map((h) => (
                <tr key={h.id}>
                  <td className="ma-so">{h.ma_quan_nhan}</td>
                  <td>
                    <Link to={"/quan-nhan/" + h.id}>{h.ho_ten_khai_sinh}</Link>
                  </td>
                  <td>
                    {ngayDuSangHienThi(h.ngay_nghi_huu)}
                    {h.qua_han && <span className="the-vang">đã quá hạn</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {the.tongSo > ds.length && (
        <p className="phu">
          Có {the.tongSo} người, chỉ hiện {ds.length} người đầu tiên.
        </p>
      )}
      {!the.chuaCoQuyTac && the.soChuaXacDinh > 0 && (
        <p className="phu">
          {the.soChuaXacDinh} quân nhân chưa tính được ngày nghỉ hưu (chưa có
          quy tắc khớp, hoặc có nhiều quy tắc cùng khớp). Kiểm tra ở màn hình
          Quy tắc.
        </p>
      )}
    </section>
  );
}

export default function TongQuan() {
  const { xuLyLoiApi } = dungXacThuc();
  const [du, setDu] = useState(null);
  const [loi, setLoi] = useState("");
  const [dangTai, setDangTai] = useState(false);
  const [lanTai, setLanTai] = useState(0);

  useEffect(() => {
    let huy = false;
    setDangTai(true);
    setLoi("");
    goiApi("/api/tong-quan")
      .then((kq) => {
        if (!huy) {
          setDu(kq);
        }
      })
      .catch((e) => {
        if (!huy) {
          setLoi(e.message);
          xuLyLoiApi(e);
        }
      })
      .finally(() => {
        if (!huy) {
          setDangTai(false);
        }
      });
    return () => {
      huy = true;
    };
  }, [lanTai, xuLyLoiApi]);

  const lay = (id) => (du ? du.the.find((t) => t.id === id) : undefined);
  const theSo = ["quan_so", "dang_lam_viec", "vang_hom_nay"]
    .map(lay)
    .filter(Boolean);
  const vang = lay("vang_theo_ly_do");
  const nghiHuu = lay("sap_nghi_huu");

  return (
    <div>
      <div className="hang tieu-de-trang">
        <h1>Tổng quan</h1>
        {du && (
          <span className="phu">
            Số liệu ngày {ngayDuSangHienThi(du.homNay)}
          </span>
        )}
        <button
          type="button"
          className="nut nut-phu"
          onClick={() => setLanTai(lanTai + 1)}
          disabled={dangTai}
        >
          {dangTai ? "Đang tải..." : "Tải lại"}
        </button>
      </div>
      {loi && (
        <div className="loi" role="alert">
          {loi}
        </div>
      )}
      {!du && !loi && <p className="phu">Đang tải...</p>}

      {du && du.the.length === 0 && (
        <div className="rong">
          <p className="rong-tieu-de">Chưa có số liệu nào để hiển thị</p>
          <p className="phu">
            Tài khoản của bạn chưa được cấp mục dữ liệu nào dùng cho màn hình
            tổng quan. Liên hệ quản trị viên.
          </p>
        </div>
      )}

      {theSo.length > 0 && (
        <div className="luoi-the-so">
          {theSo.map((t) => (
            <TheSo key={t.id} the={t} />
          ))}
        </div>
      )}
      {vang && <VangTheoLyDo the={vang} />}
      {nghiHuu && <SapNghiHuu the={nghiHuu} />}
    </div>
  );
}
