import { useCallback, useEffect, useRef, useState } from "react";
import { goiApi } from "../../api.js";
import { dungXacThuc } from "../../xac-thuc.jsx";
import { HopThoaiXacNhan } from "../../thanh-phan.jsx";
import { ngayDuSangHienThi } from "../../../../shared/bieu-mau.js";

// Man hinh quy tac (chi admin). Cac truong dieu kien / ket qua cua tung loai do MAY CHU mo ta (/api/quy-tac/dinh-nghia),
// giao dien khong tu biet loai nao co truong nao. Phan mem khong co con so nao san: moi con so do admin nhap o day.

const HAU_QUA_THIEU = {
  nghi_huu:
    "Chưa có quy tắc thì phần mềm không tính và không cảnh báo ngày nghỉ hưu.",
  phep_nam:
    "Chưa có quy tắc thì phần mềm không gợi ý số ngày nghỉ phép và không cảnh báo khi vượt phép năm.",
  ngay_di_duong: "Chưa có quy tắc thì phần mềm không gợi ý số ngày đi đường.",
};

const formTrong = () => ({
  ten: "",
  can_cu: "",
  hieu_luc_tu: "",
  hieu_luc_den: "",
  dang_dung: true,
  dk: {},
  kq: {},
});

function formTuQuyTac(q) {
  const chuyen = (o) =>
    Object.fromEntries(
      Object.entries(o).map(([k, v]) => [
        k,
        Array.isArray(v)
          ? v
          : typeof v === "boolean"
            ? v
              ? "co"
              : "khong"
            : String(v),
      ]),
    );
  return {
    ten: q.ten,
    can_cu: q.can_cu || "",
    hieu_luc_tu: ngayDuSangHienThi(q.hieu_luc_tu),
    hieu_luc_den: ngayDuSangHienThi(q.hieu_luc_den),
    dang_dung: q.dang_dung,
    dk: chuyen(q.dieu_kien),
    kq: chuyen(q.ket_qua),
  };
}

// Doi gia tri o nhap thanh gia tri gui len. Tra ve {} (de trong), { gia } hoac { loi }.
function doiGiaTri(t, v) {
  if (t.kieu === "danh_muc") {
    return Array.isArray(v) && v.length > 0 ? { gia: v } : {};
  }
  const chuoi = v === undefined || v === null ? "" : String(v).trim();
  if (chuoi === "") {
    return {};
  }
  if (t.kieu === "logic") {
    return { gia: chuoi === "co" };
  }
  if (t.kieu === "so") {
    const n = Number(chuoi.replace(",", "."));
    return Number.isFinite(n)
      ? { gia: n }
      : { loi: '"' + t.nhan + '" phải là số' };
  }
  return { gia: chuoi };
}

// Quy tac nghi phep cua ha si quan, binh si tinh cong tac theo THANG; cac doi tuong khac theo NAM (xem bo-may.js).
function chonHsq(form, idHsq) {
  const ids = form.dk.doi_tuong_ids;
  return (
    idHsq !== null &&
    idHsq !== undefined &&
    Array.isArray(ids) &&
    ids.includes(idHsq)
  );
}

function hienTruong(loai, t, form, idHsq) {
  if (loai.ma !== "phep_nam") {
    return true;
  }
  if (t.ten.startsWith("nam_cong_tac")) {
    return !chonHsq(form, idHsq);
  }
  if (t.ten.startsWith("thang_cong_tac")) {
    return chonHsq(form, idHsq);
  }
  return true;
}

function taoBody(loai, form, idHsq) {
  const dk = {};
  const kq = {};
  for (const [dsTruong, dich, laKetQua] of [
    [loai.dieuKien, dk, false],
    [loai.ketQua, kq, true],
  ]) {
    for (const t of dsTruong) {
      if (!laKetQua && !hienTruong(loai, t, form, idHsq)) {
        continue; // truong dang an (vd so nam cong tac khi chon ha si quan, binh si) khong gui
      }
      const r = doiGiaTri(t, (laKetQua ? form.kq : form.dk)[t.ten]);
      if (r.loi) {
        return { loi: r.loi };
      }
      if (r.gia === undefined && t.batBuoc) {
        return { loi: 'Hãy nhập "' + t.nhan + '"' };
      }
      if (r.gia !== undefined) {
        dich[t.ten] = r.gia;
      }
    }
  }
  return {
    body: {
      loai: loai.ma,
      ten: form.ten.trim(),
      can_cu: form.can_cu.trim() === "" ? null : form.can_cu.trim(),
      dieu_kien: dk,
      ket_qua: kq,
      hieu_luc_tu:
        form.hieu_luc_tu.trim() === "" ? null : form.hieu_luc_tu.trim(),
      hieu_luc_den:
        form.hieu_luc_den.trim() === "" ? null : form.hieu_luc_den.trim(),
      dang_dung: form.dang_dung,
    },
  };
}

const boChuThich = (nhan) => nhan.replace(/\s*\(.*\)\s*$/, "");

// Mo ta dieu kien cua mot quy tac: moi dieu kien mot dong { khoa, nhan, giaTri }.
function moTaDieuKien(loai, q, tenDm) {
  const ds = [];
  for (const t of loai.dieuKien) {
    const v = q.dieu_kien[t.ten];
    if (v === undefined) {
      continue;
    }
    let giaTri = String(v);
    if (t.kieu === "danh_muc") {
      giaTri = v.map((id) => tenDm[id] || "#" + id).join(", ");
    } else if (t.kieu === "chon") {
      giaTri = (t.luaChon.find((l) => l.ma === v) || { nhan: String(v) }).nhan;
    } else if (t.kieu === "logic") {
      giaTri = v ? "Có" : "Không";
    }
    ds.push({ khoa: t.ten, nhan: boChuThich(t.nhan), giaTri });
  }
  return ds;
}

function moTaKetQua(loai, q) {
  const k = q.ket_qua;
  if (loai.ma === "nghi_huu") {
    const cach = loai.ketQua.find((t) => t.ten === "cach_tinh");
    const ma = k.cach_tinh || "ngay_du_tuoi";
    const nhan = (
      (cach && cach.luaChon.find((l) => l.ma === ma)) || { nhan: ma }
    ).nhan;
    return k.tuoi_nam + " năm " + (k.tuoi_thang || 0) + " tháng; " + nhan;
  }
  return k.so_ngay + " ngày";
}

function OTruong({ t, gia, doi, dm }) {
  if (t.kieu === "danh_muc") {
    const ds = dm[t.danhMuc];
    const chon = Array.isArray(gia) ? gia : [];
    return (
      <div className="goi-y-hang">
        <div className="nhan-tham-so">{t.nhan}</div>
        <div className="chon-nhieu">
          {!ds && <span className="phu">Đang tải...</span>}
          {ds &&
            ds.map((m) => (
              <label key={m.id} className="o-tick">
                <input
                  type="checkbox"
                  checked={chon.includes(m.id)}
                  onChange={(e) =>
                    doi(
                      e.target.checked
                        ? [...chon, m.id]
                        : chon.filter((x) => x !== m.id),
                    )
                  }
                />
                <span>
                  {m.ten}
                  {m.dang_dung === 1 ? "" : " (ngừng dùng)"}
                </span>
              </label>
            ))}
        </div>
        <p className="phu">Bỏ trống = không ràng buộc.</p>
      </div>
    );
  }
  if (t.kieu === "chon" || t.kieu === "logic") {
    return (
      <label>
        <span>{t.nhan}</span>
        <select value={gia || ""} onChange={(e) => doi(e.target.value)}>
          <option value="">
            {t.batBuoc ? "— chọn —" : "— không ràng buộc / mặc định —"}
          </option>
          {t.luaChon.map((l) => (
            <option key={l.ma} value={l.ma}>
              {l.nhan}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <label>
      <span>
        {t.nhan}
        {t.batBuoc ? " *" : ""}
      </span>
      <input
        inputMode="decimal"
        value={gia === undefined ? "" : gia}
        onChange={(e) => doi(e.target.value)}
      />
    </label>
  );
}

export default function QuanLyQuyTac() {
  const { nguoiDung, xuLyLoiApi } = dungXacThuc();
  const laAdmin = nguoiDung.loai === "admin";
  const [dn, setDn] = useState(null);
  const [maHsq, setMaHsq] = useState(null); // ma nhom ha si quan, binh si (tinh cong tac theo thang)
  const [ds, setDs] = useState(null);
  const [dm, setDm] = useState({});
  const [maLoai, setMaLoai] = useState("nghi_huu");
  const [form, setForm] = useState(formTrong());
  const [formGoc, setFormGoc] = useState(""); // anh chup form luc mo, de biet co thay doi chua luu khong
  const [dangSua, setDangSua] = useState(null); // id quy tac dang sua, null = dang them moi
  const [moForm, setMoForm] = useState(false);
  const [loi, setLoi] = useState("");
  const [thongBao, setThongBao] = useState("");
  const [hoiXoa, setHoiXoa] = useState(null);
  const [choDoi, setChoDoi] = useState(null); // thao tac dang cho xac nhan bo thay doi chua luu
  const [dangXuLy, setDangXuLy] = useState(false);
  const formRef = useRef(null);

  const tai = useCallback(async () => {
    try {
      setDs((await goiApi("/api/quy-tac")).quyTac);
    } catch (e) {
      setLoi(e.message);
      xuLyLoiApi(e);
    }
  }, [xuLyLoiApi]);

  useEffect(() => {
    if (!laAdmin) {
      return;
    }
    goiApi("/api/quy-tac/dinh-nghia")
      .then((kq) => {
        setDn(kq.loai);
        setMaHsq(kq.maDoiTuongTinhThang);
      })
      .catch((e) => {
        setLoi(e.message);
        xuLyLoiApi(e);
      });
    tai();
    // Danh muc quan ham, chuc vu (ke ca muc ngung dung, de quy tac cu van hien dung ten)
    for (const loai of ["quan_ham", "chuc_vu", "nhom_doi_tuong"]) {
      goiApi("/api/danh-muc?loai=" + loai + "&tatCa=1")
        .then((kq) => setDm((c) => ({ ...c, [loai]: kq.dong })))
        .catch(() => setDm((c) => ({ ...c, [loai]: [] })));
    }
  }, [laAdmin, tai, xuLyLoiApi]);

  // Mo form (them hoac sua) thi cuon xuong form de khong phai tu tim.
  useEffect(() => {
    if (moForm && formRef.current) {
      formRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [moForm, dangSua]);

  if (!laAdmin) {
    return <h1>Chỉ tài khoản admin được quản lý quy tắc</h1>;
  }

  const loai = dn ? dn.find((l) => l.ma === maLoai) : null;
  const tenDm = {};
  for (const danhSach of Object.values(dm)) {
    for (const m of danhSach) {
      tenDm[m.id] = m.ten;
    }
  }
  const dsLoai = ds ? ds.filter((q) => q.loai === maLoai) : [];
  const nhomHsq = (dm.nhom_doi_tuong || []).find((m) => m.ma === maHsq);
  const idHsq = nhomHsq ? nhomHsq.id : null;
  const coDoi = moForm && JSON.stringify(form) !== formGoc;

  // Chay mot thao tac; neu form dang co thay doi chua luu thi hoi truoc (tranh mat du lieu im lang).
  function chayNeuKhongMat(viec) {
    if (coDoi) {
      setChoDoi(() => viec);
    } else {
      viec();
    }
  }

  function datForm(f) {
    setForm(f);
    setFormGoc(JSON.stringify(f));
  }

  function dongForm() {
    setMoForm(false);
    setDangSua(null);
    setForm(formTrong());
    setFormGoc("");
  }

  function moThem() {
    setLoi("");
    setThongBao("");
    setDangSua(null);
    datForm(formTrong());
    setMoForm(true);
  }

  function moSua(q) {
    setLoi("");
    setThongBao("");
    setDangSua(q.id);
    datForm(formTuQuyTac(q));
    setMoForm(true);
  }

  function nhanLoi(e) {
    const chiTiet =
      e.du && Array.isArray(e.du.truong)
        ? " (" + e.du.truong.join(", ") + ")"
        : "";
    setLoi(e.message + chiTiet);
    xuLyLoiApi(e);
  }

  async function luu(suKien) {
    suKien.preventDefault();
    setLoi("");
    setThongBao("");
    const kq = taoBody(loai, form, idHsq);
    if (kq.loi) {
      setLoi(kq.loi);
      return;
    }
    setDangXuLy(true);
    try {
      if (dangSua) {
        await goiApi("/api/quy-tac/" + dangSua, {
          phuongThuc: "PUT",
          body: kq.body,
        });
      } else {
        await goiApi("/api/quy-tac", { phuongThuc: "POST", body: kq.body });
      }
      setThongBao('Đã lưu quy tắc "' + kq.body.ten + '".');
      dongForm();
      await tai();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      nhanLoi(e);
    } finally {
      setDangXuLy(false);
    }
  }

  async function xoa() {
    const q = hoiXoa;
    setDangXuLy(true);
    setLoi("");
    try {
      await goiApi("/api/quy-tac/" + q.id, { phuongThuc: "DELETE" });
      setThongBao('Đã xóa quy tắc "' + q.ten + '".');
      if (dangSua === q.id) {
        dongForm();
      }
      await tai();
    } catch (e) {
      nhanLoi(e);
    } finally {
      setDangXuLy(false);
      setHoiXoa(null);
    }
  }

  async function batTat(q) {
    setLoi("");
    setThongBao("");
    const kq = taoBody(
      loai,
      { ...formTuQuyTac(q), dang_dung: !q.dang_dung },
      idHsq,
    );
    if (kq.loi) {
      setLoi(kq.loi);
      return;
    }
    try {
      await goiApi("/api/quy-tac/" + q.id, {
        phuongThuc: "PUT",
        body: kq.body,
      });
      await tai();
    } catch (e) {
      nhanLoi(e);
    }
  }

  return (
    <div>
      <div className="hang tieu-de-trang">
        <h1>Quy tắc nghỉ hưu, nghỉ phép</h1>
      </div>
      <div className="canh-bao">
        Phần mềm <strong>không có sẵn con số nào</strong>: tuổi nghỉ hưu, số
        ngày phép, ngày đi đường đều do bạn nhập theo văn bản hiện hành. Ô "Căn
        cứ" chỉ để ghi lại tên văn bản, phần mềm không đối chiếu với văn bản
        gốc, nên người phụ trách chính sách cần rà soát các quy tắc đã nhập.
      </div>

      <div className="cac-tab" role="tablist">
        {(dn || []).map((l) => (
          <button
            type="button"
            key={l.ma}
            role="tab"
            aria-selected={maLoai === l.ma}
            className={"tab" + (maLoai === l.ma ? " tab-chon" : "")}
            onClick={() =>
              chayNeuKhongMat(() => {
                setMaLoai(l.ma);
                dongForm();
                setLoi("");
                setThongBao("");
              })
            }
          >
            {l.nhan}
            {ds ? " (" + ds.filter((q) => q.loai === l.ma).length + ")" : ""}
          </button>
        ))}
      </div>
      {loi && !moForm && (
        <div className="loi" role="alert">
          {loi}
        </div>
      )}
      {thongBao && <div className="thanh-cong">{thongBao}</div>}
      {(!ds || !dn) && !loi && <p className="phu">Đang tải...</p>}

      {ds && loai && (
        <>
          <p className="phu">
            Các điều kiện trong một quy tắc được nối bằng "và"; ô để trống =
            không ràng buộc. Khoảng "từ – đến" tính cả hai đầu. Hai quy tắc cùng
            loại cùng khớp một người sẽ bị báo <strong>mâu thuẫn</strong> (phần
            mềm không tự chọn), nên các khoảng không được chạm nhau.
          </p>

          {dsLoai.length === 0 && (
            <div className="rong">
              <svg
                className="rong-bieu-tuong"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path d="M6 3h9l4 4v14H6zM14 3v5h5" />
              </svg>
              <p className="rong-tieu-de">Chưa có quy tắc "{loai.nhan}"</p>
              <p className="phu">{HAU_QUA_THIEU[loai.ma]}</p>
              {!moForm && (
                <button type="button" className="nut" onClick={moThem}>
                  + Thêm quy tắc "{loai.nhan}"
                </button>
              )}
            </div>
          )}

          {dsLoai.length > 0 && (
            <div className="cuon-ngang">
              <table className="bang">
                <thead>
                  <tr>
                    <th>Tên quy tắc</th>
                    <th>Điều kiện</th>
                    <th>Kết quả</th>
                    <th>Hiệu lực</th>
                    <th>Căn cứ</th>
                    <th>Đang dùng</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {dsLoai.map((q) => {
                    const dk = moTaDieuKien(loai, q, tenDm);
                    return (
                      <tr
                        key={q.id}
                        className={
                          dangSua === q.id
                            ? "dong-chon"
                            : q.dang_dung
                              ? ""
                              : "mo"
                        }
                      >
                        <td>{q.ten}</td>
                        <td>
                          {dk.length === 0 ? (
                            <span className="phu">Mọi người</span>
                          ) : (
                            dk.map((d) => (
                              <div key={d.khoa}>
                                <span className="phu">{d.nhan}:</span>{" "}
                                {d.giaTri}
                              </div>
                            ))
                          )}
                        </td>
                        <td>
                          <strong>{moTaKetQua(loai, q)}</strong>
                        </td>
                        <td>
                          {q.hieu_luc_tu || q.hieu_luc_den ? (
                            (q.hieu_luc_tu
                              ? ngayDuSangHienThi(q.hieu_luc_tu)
                              : "…") +
                            " – " +
                            (q.hieu_luc_den
                              ? ngayDuSangHienThi(q.hieu_luc_den)
                              : "…")
                          ) : (
                            <span className="phu">Không giới hạn</span>
                          )}
                        </td>
                        <td>{q.can_cu}</td>
                        <td>
                          {q.dang_dung ? (
                            <span className="huy-hieu huy-hieu-ok">
                              Đang dùng
                            </span>
                          ) : (
                            <span className="huy-hieu">Ngừng dùng</span>
                          )}
                        </td>
                        <td className="thao-tac">
                          <button
                            type="button"
                            className="nut nut-phu"
                            onClick={() => chayNeuKhongMat(() => moSua(q))}
                          >
                            Sửa
                          </button>
                          <button
                            type="button"
                            className="nut nut-phu"
                            onClick={() => batTat(q)}
                          >
                            {q.dang_dung ? "Ngừng dùng" : "Dùng lại"}
                          </button>
                          <button
                            type="button"
                            className="nut nut-chu-nguy-hiem"
                            onClick={() => setHoiXoa(q)}
                          >
                            Xóa
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {!moForm && dsLoai.length > 0 && (
            <div>
              <button type="button" className="nut" onClick={moThem}>
                + Thêm quy tắc "{loai.nhan}"
              </button>
            </div>
          )}

          {moForm && (
            <form className="hop-ngang" onSubmit={luu} noValidate ref={formRef}>
              <h2>
                {dangSua ? "Sửa quy tắc" : "Thêm quy tắc"} "{loai.nhan}"
              </h2>

              <h3>Thông tin chung</h3>
              <div className="luoi-nhap">
                <label>
                  <span>Tên quy tắc *</span>
                  <input
                    value={form.ten}
                    onChange={(e) => setForm({ ...form, ten: e.target.value })}
                  />
                </label>
                <label>
                  <span>Căn cứ (tên văn bản, điều khoản)</span>
                  <input
                    value={form.can_cu}
                    onChange={(e) =>
                      setForm({ ...form, can_cu: e.target.value })
                    }
                  />
                </label>
                <label>
                  <span>
                    Hiệu lực từ ngày (dd/mm/yyyy, bỏ trống = từ trước đến nay)
                  </span>
                  <input
                    placeholder="dd/mm/yyyy"
                    value={form.hieu_luc_tu}
                    onChange={(e) =>
                      setForm({ ...form, hieu_luc_tu: e.target.value })
                    }
                  />
                </label>
                <label>
                  <span>Hiệu lực đến ngày (bỏ trống = chưa hết hiệu lực)</span>
                  <input
                    placeholder="dd/mm/yyyy"
                    value={form.hieu_luc_den}
                    onChange={(e) =>
                      setForm({ ...form, hieu_luc_den: e.target.value })
                    }
                  />
                </label>
              </div>

              <h3>Áp dụng cho ai (điều kiện)</h3>
              {loai.ma === "phep_nam" && (
                <p className="phu">
                  Hạ sĩ quan, binh sĩ tính công tác theo{" "}
                  <strong>số tháng</strong>; các đối tượng khác theo{" "}
                  <strong>số năm</strong>. Khi bạn tick "
                  {(nhomHsq && nhomHsq.ten) || "Hạ sĩ quan, binh sĩ"}", ô nhập
                  đổi từ số năm sang số tháng; nhóm này cần quy tắc riêng.
                </p>
              )}
              {loai.ma === "phep_nam" &&
                chonHsq(form, idHsq) &&
                (form.dk.doi_tuong_ids || []).length > 1 && (
                  <div className="canh-bao">
                    Đang chọn hạ sĩ quan, binh sĩ cùng đối tượng khác: không lưu
                    được. Hãy bỏ các đối tượng khác, hoặc bỏ hạ sĩ quan, binh sĩ
                    rồi tạo quy tắc riêng cho nhóm này.
                  </div>
                )}
              {loai.ma === "ngay_di_duong" && (
                <p className="phu">
                  Đóng quân ở vùng sâu, vùng xa, vùng biên giới có khoảng cách
                  và số ngày riêng: tạo quy tắc riêng, chọn "Có" ở ô vùng đóng
                  quân; quy tắc thường chọn "Không". Khi nhập đợt nghỉ phép,
                  tick ô "Đóng quân ở vùng sâu, vùng xa, vùng biên giới" để phần
                  mềm chọn đúng quy tắc.
                </p>
              )}
              <div className="luoi-nhap">
                {loai.dieuKien
                  .filter((t) => hienTruong(loai, t, form, idHsq))
                  .map((t) => (
                    <OTruong
                      key={t.ten}
                      t={t}
                      gia={form.dk[t.ten]}
                      doi={(g) =>
                        setForm({ ...form, dk: { ...form.dk, [t.ten]: g } })
                      }
                      dm={dm}
                    />
                  ))}
              </div>

              <h3>Kết quả</h3>
              <div className="luoi-nhap">
                {loai.ketQua.map((t) => (
                  <OTruong
                    key={t.ten}
                    t={t}
                    gia={form.kq[t.ten]}
                    doi={(g) =>
                      setForm({ ...form, kq: { ...form.kq, [t.ten]: g } })
                    }
                    dm={dm}
                  />
                ))}
              </div>

              <label className="o-tick">
                <input
                  type="checkbox"
                  checked={form.dang_dung}
                  onChange={(e) =>
                    setForm({ ...form, dang_dung: e.target.checked })
                  }
                />
                <span>Đang dùng</span>
              </label>

              {loi && (
                <div className="loi" role="alert">
                  {loi}
                </div>
              )}
              <div className="hang thanh-luu">
                <button
                  className="nut"
                  type="submit"
                  disabled={dangXuLy || !form.ten.trim()}
                >
                  {dangXuLy ? "Đang lưu..." : "Lưu quy tắc"}
                </button>
                <button
                  className="nut nut-phu"
                  type="button"
                  onClick={() => chayNeuKhongMat(dongForm)}
                  disabled={dangXuLy}
                >
                  Hủy
                </button>
                {coDoi && <span className="the-vang">chưa lưu</span>}
              </div>
            </form>
          )}
        </>
      )}

      <HopThoaiXacNhan
        mo={hoiXoa !== null}
        tieuDe="Xóa quy tắc?"
        nhanXacNhan="Xóa"
        nguyHiem
        dangXuLy={dangXuLy}
        khiXacNhan={xoa}
        khiHuy={() => setHoiXoa(null)}
      >
        <p>
          Xóa quy tắc <strong>{hoiXoa ? hoiXoa.ten : ""}</strong>.
        </p>
        <p className="phu">
          Sau khi xóa, những người trước đây khớp quy tắc này sẽ không còn gợi ý
          (hiện "chưa có quy tắc"). Nếu chỉ muốn tạm không dùng, hãy bấm "Ngừng
          dùng" thay vì xóa.
        </p>
      </HopThoaiXacNhan>

      <HopThoaiXacNhan
        mo={choDoi !== null}
        tieuDe="Bỏ thay đổi chưa lưu?"
        nhanXacNhan="Bỏ thay đổi"
        nguyHiem
        khiXacNhan={() => {
          const viec = choDoi;
          setChoDoi(null);
          viec();
        }}
        khiHuy={() => setChoDoi(null)}
      >
        <p>
          Bạn đã sửa quy tắc đang mở nhưng chưa bấm "Lưu quy tắc". Tiếp tục thì
          các thay đổi này sẽ mất.
        </p>
      </HopThoaiXacNhan>
    </div>
  );
}
