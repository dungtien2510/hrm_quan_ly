import { useCallback, useEffect, useState } from "react";
import { goiApi } from "../../api.js";
import { dungXacThuc } from "../../xac-thuc.jsx";
import { HopThoaiXacNhan } from "../../thanh-phan.jsx";
import { ngayDuSangHienThi } from "../../../../shared/bieu-mau.js";
import { TheTrangThai } from "./hien-thi.jsx";

const FORM_TRONG = {
  trang_thai_id: "",
  tu_ngay: "",
  den_ngay: "",
  ly_do_hoac_noi: "",
};

const MAU_NGAY = /^\d{1,2}\/\d{1,2}\/\d{4}$/;
const NHAN_THIEU = {
  nam_cong_tac: "ngày bắt đầu tính thâm niên trong hồ sơ",
  thang_cong_tac: "ngày bắt đầu tính thâm niên trong hồ sơ",
  nhom_doi_tuong: "đối tượng (sĩ quan, QNCN, CN-VCQP, HSQ-BS) trong hồ sơ",
  khoang_cach_km: "khoảng cách (km)",
};

// Cac ly do chua co goi y cho phep nam / ngay di duong (de admin biet can nhap them gi, hoac sua quy tac o dau).
function lyDoKhongGoiY(g) {
  const ds = [];
  for (const [ten, p] of [
    ["Nghỉ phép", g.phepNam],
    ["Ngày đi đường", g.diDuong],
  ]) {
    if (p.trangThai === "chua_co_quy_tac") {
      if (!(ten === "Ngày đi đường" && p.soQuyTac === 0)) {
        ds.push(ten + ": chưa có quy tắc phù hợp với người này");
      }
    } else if (p.trangThai === "thieu_du_lieu") {
      ds.push(
        ten +
          ": thiếu " +
          [...new Set((p.thieuGi || []).map((k) => NHAN_THIEU[k] || k))].join(
            ", ",
          ),
      );
    } else if (p.trangThai === "mau_thuan") {
      ds.push(
        ten +
          ": có nhiều quy tắc cùng khớp (mâu thuẫn), cần sửa ở màn hình Quy tắc",
      );
    }
  }
  return ds;
}

// Goi y phep theo bang quy tac (Buoc 9): phep nam, ngay di duong, phep da di trong nam, con lai, vuot hay khong.
// May chu moi la noi quyet dinh co bat ghi ly do hay khong (khi luu).
function KhoiGoiYPhep({ goiY, lyDo, doiLyDo, hienLyDo, dangSua }) {
  if (!goiY) {
    return (
      <p className="phu goi-y-hang">
        Nhập "Từ ngày" (dd/mm/yyyy) để xem gợi ý số ngày phép theo quy tắc.
      </p>
    );
  }
  const g = goiY.goiY;
  const lyDoThieu = lyDoKhongGoiY(g);
  return (
    <div className="goi-y-hang">
      {goiY.coQuyPhep ? (
        <div className="thanh-cong">
          Nghỉ phép năm: <strong>{goiY.tongPhepNam} ngày</strong> (quy tắc:{" "}
          {g.phepNam.quyTac.ten}).
          {g.diDuong.trangThai === "ok" && (
            <>
              {" "}
              Ngày đi đường: <strong>{goiY.soNgayDiDuong} ngày</strong> (quy
              tắc: {g.diDuong.quyTac.ten}), tính riêng, không trừ vào phép năm.
            </>
          )}
        </div>
      ) : null}
      {lyDoThieu.length > 0 && (
        <div className="canh-bao">
          {goiY.coQuyPhep
            ? "Chưa có gợi ý ngày đi đường:"
            : "Chưa có gợi ý số ngày phép:"}
          <ul>
            {lyDoThieu.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        </div>
      )}
      <p className="phu">
        Năm {goiY.daNghi.nam}: phép đã đi {goiY.daNghi.daNghi} ngày (đến hôm
        nay), tổng đã đăng ký {goiY.daNghi.daDangKy} ngày
        {dangSua ? " (không tính đợt đang sửa)" : ""}
        {goiY.coQuyPhep && (
          <>
            ; còn lại <strong>{Math.max(0, goiY.conLai)} ngày</strong> (chưa
            tính đợt này)
          </>
        )}
        .
      </p>
      {goiY.soNgayNhap !== null && (
        <p className="phu">
          Đợt này {goiY.soNgayNhapTrongNam} ngày trong năm {goiY.daNghi.nam}
          {goiY.soNgayNhapTrongNam !== goiY.soNgayNhap
            ? " (cả đợt " +
              goiY.soNgayNhap +
              " ngày, phần sang năm sau tính vào phép năm sau)"
            : ""}
          {goiY.coQuyPhep && goiY.conLaiSauDotNay !== null && (
            <>
              {goiY.vuot ? "; " : "; sau đợt này còn "}
              {goiY.vuot ? (
                <strong>vượt phép năm {goiY.soNgayVuot} ngày</strong>
              ) : (
                <strong>{goiY.conLaiSauDotNay} ngày</strong>
              )}
            </>
          )}
          .
        </p>
      )}
      {(goiY.vuot || hienLyDo) && (
        <>
          <div className="canh-bao">
            Số ngày đăng ký cộng với phép đã đăng ký trong năm vượt tổng phép
            năm theo quy tắc. Nếu đúng như vậy, hãy ghi lý do (bắt buộc); lý do
            được ghi vào nhật ký.
          </div>
          <label>
            Lý do khi vượt phép năm *
            <input value={lyDo} onChange={(e) => doiLyDo(e.target.value)} />
          </label>
        </>
      )}
    </div>
  );
}

// Trang thai hang ngay cua mot quan nhan theo khoang thoi gian. Admin them / sua / xoa; may chu khong cho chong nhau.
export default function TrangThaiHangNgay({ quanNhanId, laAdmin, khiThayDoi }) {
  const { xuLyLoiApi } = dungXacThuc();
  const [du, setDu] = useState(null);
  const [loai, setLoai] = useState([]);
  const [form, setForm] = useState(FORM_TRONG);
  const [dangSua, setDangSua] = useState(null);
  const [loi, setLoi] = useState("");
  const [hoiXoa, setHoiXoa] = useState(null); // dong dang hoi xoa (null = khong hoi)
  const [dangXoa, setDangXoa] = useState(false);
  const [km, setKm] = useState(""); // khoang cach (km) de goi y ngay di duong; KHONG luu vao ho so
  const [vung, setVung] = useState(false); // dong quan o vung sau, vung xa, vung bien gioi (khong luu vao ho so)
  const [lyDoLech, setLyDoLech] = useState("");
  const [goiY, setGoiY] = useState(null);
  const [hienLyDo, setHienLyDo] = useState(false);

  const tai = useCallback(async () => {
    try {
      setDu(await goiApi("/api/trang-thai/quan-nhan/" + quanNhanId));
    } catch (e) {
      setLoi(e.message);
      xuLyLoiApi(e);
    }
  }, [quanNhanId, xuLyLoiApi]);

  useEffect(() => {
    tai();
    goiApi("/api/danh-muc?loai=trang_thai")
      .then((kq) => setLoai(kq.dong))
      .catch(() => setLoai([]));
  }, [tai]);

  async function gui(suKien) {
    suKien.preventDefault();
    setLoi("");
    const body = {
      trang_thai_id: Number(form.trang_thai_id),
      tu_ngay: form.tu_ngay,
      den_ngay: form.den_ngay.trim() === "" ? null : form.den_ngay,
      ly_do_hoac_noi:
        form.ly_do_hoac_noi.trim() === "" ? null : form.ly_do_hoac_noi,
    };
    if (laNghiPhep) {
      if (km.trim() !== "") {
        const n = Number(km.trim().replace(",", "."));
        if (!Number.isFinite(n) || n < 0) {
          setLoi("Khoảng cách phải là số km hợp lệ");
          return;
        }
        body.khoang_cach_km = n;
      }
      body.vung_dong_quan = vung;
      if (lyDoLech.trim() !== "") {
        body.ly_do_vuot_phep = lyDoLech.trim();
      }
    }
    try {
      if (dangSua) {
        await goiApi("/api/trang-thai/" + dangSua, { phuongThuc: "PUT", body });
      } else {
        await goiApi("/api/trang-thai/quan-nhan/" + quanNhanId, {
          phuongThuc: "POST",
          body,
        });
      }
      setForm(FORM_TRONG);
      setDangSua(null);
      datLaiPhuNghiPhep();
      await tai();
      if (khiThayDoi) {
        khiThayDoi();
      }
    } catch (e) {
      if (e.trangThai === 409 && e.du && e.du.ma === "CAN_LY_DO_VUOT_PHEP") {
        setHienLyDo(true);
      }
      setLoi(e.message);
      xuLyLoiApi(e);
    }
  }

  async function xoa() {
    const dong = hoiXoa;
    setDangXoa(true);
    setLoi("");
    try {
      await goiApi("/api/trang-thai/" + dong.id, { phuongThuc: "DELETE" });
      setHoiXoa(null);
      if (dangSua === dong.id) {
        setDangSua(null);
        setForm(FORM_TRONG);
      }
      await tai();
      if (khiThayDoi) {
        khiThayDoi();
      }
    } catch (e) {
      setHoiXoa(null);
      setLoi(e.message);
      xuLyLoiApi(e);
    } finally {
      setDangXoa(false);
    }
  }

  function batDauSua(dong) {
    setDangSua(dong.id);
    setForm({
      trang_thai_id: String(dong.trang_thai_id),
      tu_ngay: ngayDuSangHienThi(dong.tu_ngay),
      den_ngay: ngayDuSangHienThi(dong.den_ngay),
      ly_do_hoac_noi: dong.ly_do_hoac_noi || "",
    });
    datLaiPhuNghiPhep();
    setLoi("");
  }

  const chonLoai = loai.find(
    (l) => String(l.id) === String(form.trang_thai_id),
  );
  const laNghiPhep = Boolean(chonLoai) && chonLoai.ma === "nghi_phep";
  const tuNgayGoc = form.tu_ngay.trim();
  const denNgayGoc = form.den_ngay.trim();
  useEffect(() => {
    if (!laAdmin || !laNghiPhep || !MAU_NGAY.test(tuNgayGoc)) {
      setGoiY(null);
      return undefined;
    }
    let huy = false;
    const p = new URLSearchParams({
      quan_nhan_id: String(quanNhanId),
      tu_ngay: tuNgayGoc,
    });
    if (MAU_NGAY.test(denNgayGoc)) {
      p.set("den_ngay", denNgayGoc);
    }
    if (km.trim() !== "") {
      p.set("khoang_cach_km", km.trim());
    }
    if (vung) {
      p.set("vung_dong_quan", "1");
    }
    if (dangSua) {
      p.set("bo_qua_dong", String(dangSua));
    }
    const hen = setTimeout(() => {
      goiApi("/api/quy-tac/goi-y-phep?" + p.toString())
        .then((kq) => {
          if (!huy) {
            setGoiY(kq);
          }
        })
        .catch((e) => {
          if (!huy) {
            setGoiY(null); // ngay chua hop le / khoang cach chua hop le: chua co goi y
            xuLyLoiApi(e);
          }
        });
    }, 400);
    return () => {
      huy = true;
      clearTimeout(hen);
    };
  }, [
    laAdmin,
    laNghiPhep,
    tuNgayGoc,
    denNgayGoc,
    km,
    vung,
    dangSua,
    quanNhanId,
    xuLyLoiApi,
  ]);

  function datLaiPhuNghiPhep() {
    setKm("");
    setVung(false);
    setLyDoLech("");
    setHienLyDo(false);
  }

  if (!du) {
    return loi ? (
      <div className="loi">{loi}</div>
    ) : (
      <p className="phu">Đang tải trạng thái...</p>
    );
  }
  const dongXoa = hoiXoa || {};
  return (
    <div>
      <p>
        Hôm nay: <TheTrangThai trangThai={du.homNay} />{" "}
        {du.homNay.macDinh && (
          <span className="phu">
            (không có khoảng nào bao trùm hôm nay nên mặc định là Có mặt)
          </span>
        )}
      </p>
      {loi && <div className="loi">{loi}</div>}
      <div className="cuon-ngang">
        <table className="bang">
          <thead>
            <tr>
              <th>Trạng thái</th>
              <th>Từ ngày</th>
              <th>Đến ngày</th>
              <th>Lý do / nơi</th>
              {laAdmin && <th>Thao tác</th>}
            </tr>
          </thead>
          <tbody>
            {du.dong.length === 0 && (
              <tr>
                <td colSpan={laAdmin ? 5 : 4} className="phu">
                  Chưa có khoảng trạng thái nào (luôn là Có mặt).
                </td>
              </tr>
            )}
            {du.dong.map((d) => (
              <tr key={d.id}>
                <td>
                  <TheTrangThai
                    trangThai={{ mau: d.mau, ten: d.ten_trang_thai }}
                  />
                </td>
                <td>{ngayDuSangHienThi(d.tu_ngay)}</td>
                <td>
                  {d.den_ngay ? (
                    ngayDuSangHienThi(d.den_ngay)
                  ) : (
                    <span className="phu">chưa kết thúc</span>
                  )}
                </td>
                <td>{d.ly_do_hoac_noi}</td>
                {laAdmin && (
                  <td className="thao-tac">
                    <button
                      className="nut nut-phu"
                      onClick={() => batDauSua(d)}
                    >
                      Sửa
                    </button>
                    <button
                      className="nut nut-chu-nguy-hiem"
                      onClick={() => setHoiXoa(d)}
                    >
                      Xóa
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {laAdmin && (
        <form className="hang-form" onSubmit={gui}>
          <strong>
            {dangSua ? "Sửa khoảng trạng thái" : "Thêm khoảng trạng thái"}
          </strong>
          <label>
            Trạng thái
            <select
              value={form.trang_thai_id}
              onChange={(e) =>
                setForm({ ...form, trang_thai_id: e.target.value })
              }
            >
              <option value="">— chọn —</option>
              {loai.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.ten}
                </option>
              ))}
            </select>
          </label>
          {chonLoai && (
            <p className="phu goi-y-hang">
              {chonLoai.cho_dang_ky_truoc === 1
                ? "Loại này đăng ký trước được: có thể chọn ngày ở tương lai."
                : 'Loại này chỉ ghi việc đã hoặc đang xảy ra: không chọn ngày ở tương lai. Nếu vẫn đang ở trạng thái này thì để trống "Đến ngày".'}
            </p>
          )}
          <label>
            Từ ngày
            <input
              placeholder="dd/mm/yyyy"
              value={form.tu_ngay}
              onChange={(e) => setForm({ ...form, tu_ngay: e.target.value })}
            />
          </label>
          <label>
            Đến ngày (bỏ trống nếu chưa kết thúc)
            <input
              placeholder="dd/mm/yyyy"
              value={form.den_ngay}
              onChange={(e) => setForm({ ...form, den_ngay: e.target.value })}
            />
          </label>
          <label>
            Lý do hoặc nơi
            <input
              value={form.ly_do_hoac_noi}
              onChange={(e) =>
                setForm({ ...form, ly_do_hoac_noi: e.target.value })
              }
            />
          </label>
          {laNghiPhep && (
            <>
              <label className="o-tick">
                <input
                  type="checkbox"
                  checked={vung}
                  onChange={(e) => setVung(e.target.checked)}
                />
                <span>Đóng quân ở vùng sâu, vùng xa, vùng biên giới</span>
              </label>
              <label>
                Khoảng cách từ nơi đóng quân đến nơi nghỉ phép (km, để gợi ý
                ngày đi đường)
                <input
                  inputMode="decimal"
                  value={km}
                  onChange={(e) => setKm(e.target.value)}
                />
              </label>
              {dangSua && (
                <p className="phu goi-y-hang">
                  Khoảng cách và vùng đóng quân không được lưu trong hồ sơ: khi
                  sửa đợt phép, hãy nhập lại để gợi ý ngày đi đường đúng.
                </p>
              )}
              <KhoiGoiYPhep
                goiY={goiY}
                lyDo={lyDoLech}
                doiLyDo={setLyDoLech}
                hienLyDo={hienLyDo}
                dangSua={dangSua}
              />
            </>
          )}
          <div className="hang">
            <button
              className="nut"
              type="submit"
              disabled={!form.trang_thai_id || !form.tu_ngay}
            >
              {dangSua ? "Lưu thay đổi" : "Thêm"}
            </button>
            {dangSua && (
              <button
                className="nut nut-phu"
                type="button"
                onClick={() => {
                  setDangSua(null);
                  setForm(FORM_TRONG);
                  datLaiPhuNghiPhep();
                  setLoi("");
                }}
              >
                Hủy sửa
              </button>
            )}
          </div>
        </form>
      )}

      <HopThoaiXacNhan
        mo={hoiXoa !== null}
        tieuDe="Xóa khoảng trạng thái?"
        nhanXacNhan="Xóa"
        nguyHiem
        dangXuLy={dangXoa}
        khiXacNhan={xoa}
        khiHuy={() => setHoiXoa(null)}
      >
        <p>
          Trạng thái <strong>{dongXoa.ten_trang_thai}</strong>, từ{" "}
          {ngayDuSangHienThi(dongXoa.tu_ngay)}{" "}
          {dongXoa.den_ngay
            ? "đến " + ngayDuSangHienThi(dongXoa.den_ngay)
            : "(chưa kết thúc)"}
          .
        </p>
        <p className="phu">
          Sau khi xóa, những ngày này sẽ trở về "Có mặt" nếu không có khoảng nào
          khác bao trùm.
        </p>
      </HopThoaiXacNhan>
    </div>
  );
}
