import { useEffect, useRef, useState } from "react";
import { goiApi } from "../../api.js";

// BoLoc.jsx: giao dien dung "bieu thuc loc" (nhieu dieu kien, noi va/hoac, nhom mot cap) cho API tim-kiem.
// Cac bo loc va tham so cua chung do MAY CHU gui ve (/tim-kiem/dinh-nghia), giao dien khong tu biet bo loc nao co.

// Bo loc may chu chua cho dung (hien khong co). "sap_nghi_huu" da dung duoc tu Buoc 9; chua co quy tac thi may chu tra 409 va giao dien hien loi.
const CHUA_DUNG = new Set();

let boDem = 0;
const khoaMoi = () => {
  boDem += 1;
  return "k" + boDem;
};

// Trang thai "dang nhap": { noi: 'va' | 'hoac', muc: [ { khoa, loai: 'dk', id, tham } | { khoa, loai: 'nhom', noi, ds: [dk...] } ] }
export const nhapTrong = () => ({ noi: "va", muc: [] });

const tatCaDieuKien = (nhap) =>
  nhap.muc.flatMap((m) => (m.loai === "nhom" ? m.ds : [m]));
export const demDieuKien = (nhap) => tatCaDieuKien(nhap).length;

// Gia tri mac dinh cua cac tham so cua mot bo loc.
function thamMacDinh(def) {
  const tham = {};
  for (const p of def.thamSo) {
    if (p.kieu === "co_khong") {
      tham[p.ten] = p.macDinh === true || p.batBuoc === true;
    } else if (p.kieu === "chon") {
      tham[p.ten] =
        p.batBuoc && p.luaChon && p.luaChon.length > 0 ? p.luaChon[0].ma : "";
    } else if (p.kieu === "danh_muc") {
      tham[p.ten] = [];
    } else {
      tham[p.ten] = "";
    }
  }
  return tham;
}

// Doi chuoi JSON trong dia chi trang thanh trang thai dang nhap (bo qua bo loc ma tai khoan khong co).
export function docBieuThuc(chuoi, defs) {
  const nhap = nhapTrong();
  if (!chuoi) {
    return nhap;
  }
  let bt;
  try {
    bt = JSON.parse(chuoi);
  } catch {
    return nhap;
  }
  if (!bt || !Array.isArray(bt.dieuKien)) {
    return nhap;
  }
  const theoId = Object.fromEntries(defs.map((d) => [d.id, d]));
  const doiDk = (o) => {
    const def = o && theoId[o.id];
    if (!def) {
      return null;
    }
    const tham = thamMacDinh(def);
    for (const p of def.thamSo) {
      const v = o[p.ten];
      if (v === undefined) {
        continue;
      }
      tham[p.ten] = p.kieu === "so" || p.kieu === "nam" ? String(v) : v;
    }
    return { khoa: khoaMoi(), loai: "dk", id: o.id, tham };
  };
  nhap.noi = bt.noi === "hoac" ? "hoac" : "va";
  for (const x of bt.dieuKien) {
    if (x && x.id === undefined && Array.isArray(x.dieuKien)) {
      nhap.muc.push({
        khoa: khoaMoi(),
        loai: "nhom",
        noi: x.noi === "hoac" ? "hoac" : "va",
        ds: x.dieuKien.map(doiDk).filter(Boolean),
      });
    } else {
      const dk = doiDk(x);
      if (dk) {
        nhap.muc.push(dk);
      }
    }
  }
  return nhap;
}

// Doi MOT dieu kien thanh doi tuong gui len may chu. Tra ve { dieuKien } hoac { loi }.
function dieuKienTuNhap(dk, def) {
  const loi = (thongBao) => ({ loi: '"' + def.nhan + '": ' + thongBao });
  const o = { id: def.id };
  for (const p of def.thamSo) {
    const v = dk.tham[p.ten];
    switch (p.kieu) {
      case "danh_muc":
        if (v.length > 0) {
          o[p.ten] = v;
        } else if (p.batBuoc) {
          return loi('chọn ít nhất một giá trị ở mục "' + p.nhan + '".');
        }
        break;
      case "co_khong":
        if (p.batBuoc || p.macDinh === true) {
          o[p.ten] = Boolean(v);
        } else if (v) {
          o[p.ten] = true;
        }
        break;
      case "chon":
        if (v !== "") {
          o[p.ten] = v;
        } else if (p.batBuoc) {
          return loi('hãy chọn "' + p.nhan + '".');
        }
        break;
      case "so":
      case "nam":
        if (v !== "") {
          const n = Number(v);
          if (!Number.isInteger(n)) {
            return loi('"' + p.nhan + '" phải là số nguyên.');
          }
          o[p.ten] = n;
        } else if (p.batBuoc) {
          return loi('hãy nhập "' + p.nhan + '".');
        }
        break;
      case "ngay_iso":
        if (v) {
          o[p.ten] = v;
        } else if (p.batBuoc) {
          return loi('hãy chọn "' + p.nhan + '".');
        }
        break;
      default:
        break;
    }
  }
  return { dieuKien: o };
}

// Doi trang thai dang nhap thanh bieu thuc loc. Tra ve { bieuThuc } (null neu khong co dieu kien) hoac { loi }.
export function bieuThucTuNhap(nhap, defs) {
  const theoId = Object.fromEntries(defs.map((d) => [d.id, d]));
  const cacPhan = [];
  for (const m of nhap.muc) {
    if (m.loai === "nhom") {
      const con = [];
      for (const dk of m.ds) {
        const kq = dieuKienTuNhap(dk, theoId[dk.id]);
        if (kq.loi) {
          return { loi: kq.loi };
        }
        con.push(kq.dieuKien);
      }
      if (con.length > 0) {
        cacPhan.push({ noi: m.noi, dieuKien: con });
      }
    } else {
      const kq = dieuKienTuNhap(m, theoId[m.id]);
      if (kq.loi) {
        return { loi: kq.loi };
      }
      cacPhan.push(kq.dieuKien);
    }
  }
  return {
    bieuThuc:
      cacPhan.length === 0 ? null : { noi: nhap.noi, dieuKien: cacPhan },
  };
}

// Thu tu hien thi dang cay (cha truoc, con thut vao) cho danh muc co cap cha-con (don vi).
function xepCay(ds) {
  const theoCha = new Map();
  for (const m of ds) {
    const k = m.cha_id && ds.some((x) => x.id === m.cha_id) ? m.cha_id : 0;
    if (!theoCha.has(k)) {
      theoCha.set(k, []);
    }
    theoCha.get(k).push(m);
  }
  const ketQua = [];
  const duyet = (k, sau) => {
    for (const m of theoCha.get(k) || []) {
      ketQua.push({ ...m, sau });
      duyet(m.id, sau + 1);
    }
  };
  duyet(0, 0);
  return ketQua;
}

// O nhap cua mot tham so, theo "kieu" do may chu mo ta.
function OThamSo({ p, gia, doi, dm }) {
  if (p.kieu === "danh_muc") {
    const ds = dm[p.danhMuc];
    return (
      <div>
        <div className="nhan-tham-so">{p.nhan}</div>
        <div className="chon-nhieu">
          {!ds && <span className="phu">Đang tải...</span>}
          {ds && ds.length === 0 && (
            <span className="phu">Danh mục trống.</span>
          )}
          {ds &&
            xepCay(ds).map((m) => (
              <label
                key={m.id}
                className="o-tick"
                style={{ paddingLeft: (m.sau || 0) * 16 }}
              >
                <input
                  type="checkbox"
                  checked={gia.includes(m.id)}
                  onChange={(e) =>
                    doi(
                      e.target.checked
                        ? [...gia, m.id]
                        : gia.filter((x) => x !== m.id),
                    )
                  }
                />
                <span>{m.ten}</span>
              </label>
            ))}
        </div>
      </div>
    );
  }
  if (p.kieu === "co_khong") {
    if (p.batBuoc) {
      return (
        <label>
          <span>{p.nhan}</span>
          <select
            value={gia ? "1" : "0"}
            onChange={(e) => doi(e.target.value === "1")}
          >
            <option value="1">Có</option>
            <option value="0">Không</option>
          </select>
        </label>
      );
    }
    return (
      <label className="o-tick">
        <input
          type="checkbox"
          checked={Boolean(gia)}
          onChange={(e) => doi(e.target.checked)}
        />
        <span>{p.nhan}</span>
      </label>
    );
  }
  if (p.kieu === "chon") {
    return (
      <label>
        <span>{p.nhan}</span>
        <select value={gia} onChange={(e) => doi(e.target.value)}>
          {!p.batBuoc && <option value="">— không chọn —</option>}
          {(p.luaChon || []).map((l) => (
            <option key={l.ma} value={l.ma}>
              {l.nhan}
            </option>
          ))}
        </select>
      </label>
    );
  }
  if (p.kieu === "ngay_iso") {
    return (
      <label>
        <span>{p.nhan}</span>
        <input type="date" value={gia} onChange={(e) => doi(e.target.value)} />
      </label>
    );
  }
  return (
    <label>
      <span>{p.nhan}</span>
      <input
        type="number"
        min="0"
        value={gia}
        placeholder={p.kieu === "nam" ? "vd 2024" : ""}
        onChange={(e) => doi(e.target.value)}
      />
    </label>
  );
}

function HangDieuKien({ dk, def, dm, doiTham, xoa }) {
  if (!def) {
    return null;
  }
  return (
    <div className="dieu-kien">
      <div className="dieu-kien-dau">
        <strong>{def.nhan}</strong>
        {def.ngoaiMuc && <span className="the-vang">ngoài mục được xem</span>}
        <button type="button" className="nut nut-chu-nguy-hiem" onClick={xoa}>
          Xóa
        </button>
      </div>
      <div className="luoi-tham-so">
        {def.thamSo.map((p) => (
          <OThamSo
            key={p.ten}
            p={p}
            gia={dk.tham[p.ten]}
            doi={(g) => doiTham(dk.khoa, p.ten, g)}
            dm={dm}
          />
        ))}
      </div>
    </div>
  );
}

function ThemDieuKien({ defs, khiChon, nhan }) {
  return (
    <select
      className="chon-them"
      aria-label={nhan}
      value=""
      onChange={(e) => e.target.value && khiChon(e.target.value)}
    >
      <option value="">{nhan}</option>
      {defs.map((d) => (
        <option key={d.id} value={d.id} disabled={CHUA_DUNG.has(d.id)}>
          {d.nhan}
          {d.ngoaiMuc ? " (ngoài mục được xem)" : ""}
          {CHUA_DUNG.has(d.id) ? " (chưa dùng được)" : ""}
        </option>
      ))}
    </select>
  );
}

// defs: danh sach bo loc tai khoan duoc dung (tu /dinh-nghia). nhap/doi: trang thai dang nhap do trang cha giu.
export default function BoLocNhap({ defs, nhap, doi }) {
  const [dm, setDm] = useState({});
  const dangTai = useRef(new Set());
  const theoId = Object.fromEntries(defs.map((d) => [d.id, d]));

  // Tai danh muc (don vi, quan ham...) khi mot dieu kien can den.
  useEffect(() => {
    const can = new Set();
    for (const dk of tatCaDieuKien(nhap)) {
      const def = theoId[dk.id];
      for (const p of def ? def.thamSo : []) {
        if (p.kieu === "danh_muc") {
          can.add(p.danhMuc);
        }
      }
    }
    for (const loai of can) {
      if (dangTai.current.has(loai)) {
        continue;
      }
      dangTai.current.add(loai);
      goiApi("/api/danh-muc?loai=" + loai)
        .then((kq) => setDm((c) => ({ ...c, [loai]: kq.dong })))
        .catch(() => setDm((c) => ({ ...c, [loai]: [] })));
    }
  }, [nhap, defs]); // eslint-disable-line react-hooks/exhaustive-deps

  function themDieuKien(khoaNhom, id) {
    const dk = {
      khoa: khoaMoi(),
      loai: "dk",
      id,
      tham: thamMacDinh(theoId[id]),
    };
    if (!khoaNhom) {
      doi({ ...nhap, muc: [...nhap.muc, dk] });
    } else {
      doi({
        ...nhap,
        muc: nhap.muc.map((m) =>
          m.khoa === khoaNhom ? { ...m, ds: [...m.ds, dk] } : m,
        ),
      });
    }
  }
  const themNhom = () =>
    doi({
      ...nhap,
      muc: [
        ...nhap.muc,
        { khoa: khoaMoi(), loai: "nhom", noi: "hoac", ds: [] },
      ],
    });
  const xoa = (khoa) =>
    doi({
      ...nhap,
      muc: nhap.muc
        .filter((m) => m.khoa !== khoa)
        .map((m) =>
          m.loai === "nhom"
            ? { ...m, ds: m.ds.filter((d) => d.khoa !== khoa) }
            : m,
        ),
    });
  const doiTham = (khoa, ten, gia) => {
    const sua = (dk) =>
      dk.khoa === khoa ? { ...dk, tham: { ...dk.tham, [ten]: gia } } : dk;
    doi({
      ...nhap,
      muc: nhap.muc.map((m) =>
        m.loai === "nhom" ? { ...m, ds: m.ds.map(sua) } : sua(m),
      ),
    });
  };
  const doiNoiNhom = (khoa, noi) =>
    doi({
      ...nhap,
      muc: nhap.muc.map((m) => (m.khoa === khoa ? { ...m, noi } : m)),
    });

  if (defs.length === 0) {
    return (
      <p className="phu">
        Tài khoản này chưa được cấp bộ lọc nào. Liên hệ quản trị viên.
      </p>
    );
  }

  return (
    <div className="bo-loc">
      <div className="bang-loc-dau">
        <label className="o-tick">
          <span>Kết quả phải thỏa</span>
          <select
            value={nhap.noi}
            onChange={(e) => doi({ ...nhap, noi: e.target.value })}
          >
            <option value="va">tất cả các điều kiện (và)</option>
            <option value="hoac">một trong các điều kiện (hoặc)</option>
          </select>
        </label>
      </div>

      {nhap.muc.length === 0 && (
        <p className="phu">
          Chưa có điều kiện nào. Chọn một bộ lọc ở dưới để thêm.
        </p>
      )}
      {nhap.muc.map((m, i) => (
        <div key={m.khoa}>
          {i > 0 && (
            <div className="noi-loc">{nhap.noi === "va" ? "và" : "hoặc"}</div>
          )}
          {m.loai === "nhom" ? (
            <div className="nhom-loc">
              <div className="dieu-kien-dau">
                <strong>Nhóm điều kiện</strong>
                <label className="o-tick">
                  <span>thỏa</span>
                  <select
                    value={m.noi}
                    onChange={(e) => doiNoiNhom(m.khoa, e.target.value)}
                  >
                    <option value="va">tất cả (và)</option>
                    <option value="hoac">một trong (hoặc)</option>
                  </select>
                </label>
                <button
                  type="button"
                  className="nut nut-chu-nguy-hiem"
                  onClick={() => xoa(m.khoa)}
                >
                  Xóa nhóm
                </button>
              </div>
              {m.ds.length === 0 && (
                <p className="phu">
                  Nhóm trống: thêm điều kiện bên dưới (nhóm trống sẽ bị bỏ qua
                  khi lọc).
                </p>
              )}
              {m.ds.map((dk, j) => (
                <div key={dk.khoa}>
                  {j > 0 && (
                    <div className="noi-loc">
                      {m.noi === "va" ? "và" : "hoặc"}
                    </div>
                  )}
                  <HangDieuKien
                    dk={dk}
                    def={theoId[dk.id]}
                    dm={dm}
                    doiTham={doiTham}
                    xoa={() => xoa(dk.khoa)}
                  />
                </div>
              ))}
              <ThemDieuKien
                defs={defs}
                khiChon={(id) => themDieuKien(m.khoa, id)}
                nhan="+ Thêm điều kiện vào nhóm"
              />
            </div>
          ) : (
            <HangDieuKien
              dk={m}
              def={theoId[m.id]}
              dm={dm}
              doiTham={doiTham}
              xoa={() => xoa(m.khoa)}
            />
          )}
        </div>
      ))}

      <div className="hang">
        <ThemDieuKien
          defs={defs}
          khiChon={(id) => themDieuKien(null, id)}
          nhan="+ Thêm điều kiện"
        />
        <button type="button" className="nut nut-phu" onClick={themNhom}>
          + Thêm nhóm (và/hoặc)
        </button>
      </div>
    </div>
  );
}
