import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { goiApi } from "../../api.js";
import { dungXacThuc } from "../../xac-thuc.jsx";
import { ngayDuSangHienThi } from "../../../../shared/bieu-mau.js";
import { TheTrangThai } from "./hien-thi.jsx";
import BoLocNhap, {
  bieuThucTuNhap,
  demDieuKien,
  docBieuThuc,
  nhapTrong,
} from "./BoLoc.jsx";

const CAC_THAM_SO_URL = [
  "q",
  "muc",
  "loc",
  "sapXep",
  "huong",
  "trang",
  "soDong",
];
const GIOI_HAN_LOC = 8000; // phai khop voi loc: z.string().max(8000) o server/modules/quan-nhan/tim-kiem.js
const GIOI_HAN_LOC_TREN_URL = 12000; // do dai sau khi ma hoa de nam tren dia chi trang (Node gioi han khoang 16 KB cho phan dau yeu cau)
const GIOI_HAN_TU_KHOA = 200; // khop voi q: z.string().max(100)
const NHAN_QUYEN = { loc: "bộ lọc", muc: "mục tìm kiếm", cot: "cột sắp xếp" };

// Trang thai rong: bieu tuong nho + cau giai thich + (tuy chon) nut hanh dong.
function TrangThaiRong({ tieuDe, moTa, children }) {
  return (
    <div className="rong">
      <svg className="rong-bieu-tuong" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M6 3h9l4 4v14H6zM14 3v5h5" />
      </svg>
      <p className="rong-tieu-de">{tieuDe}</p>
      {moTa && <p className="phu">{moTa}</p>}
      {children}
    </div>
  );
}

// Gia tri hien thi cua mot o trong bang ket qua (may chu chi gui cot tai khoan duoc xem).
function oCot(ma, d, tenDm) {
  const v = d[ma];
  if (v === null || v === undefined || v === "") {
    return "";
  }
  switch (ma) {
    case "ngay_sinh":
      return ngayDuSangHienThi(v);
    case "gioi_tinh":
      return v === "nu" ? "Nữ" : "Nam";
    case "la_dang_vien":
      return v === 1 ? "Có" : "Không";
    case "don_vi_id":
    case "quan_ham_id":
    case "chuc_vu_id":
      return tenDm[v] || "#" + v;
    default:
      return String(v);
  }
}

export default function DanhSach() {
  const { nguoiDung, xuLyLoiApi } = dungXacThuc();
  const laAdmin = nguoiDung.loai === "admin";
  const [tham, setTham] = useSearchParams();
  // const qUrl = tham.get("q") || "";
  const qUrl = (tham.get("q") || "").slice(0, GIOI_HAN_TU_KHOA); // dia chi co the bi go tay, khong chi co o nhap
  const mucUrl = tham.get("muc") || "";
  const locUrl = tham.get("loc") || "";

  const [dn, setDn] = useState(null); // dinh nghia: bo loc, cot, pham vi tim ma tai khoan nay duoc dung
  const [du, setDu] = useState(null);
  const [loi, setLoi] = useState("");
  const [loiQuyen, setLoiQuyen] = useState(null); // { loai, khoa }: dia chi trang dung thu tai khoan nay khong duoc dung
  const [loiForm, setLoiForm] = useState("");
  const [q, setQ] = useState(qUrl);
  const [muc, setMuc] = useState(mucUrl);
  const [soCC, setSoCC] = useState(""); // so can cuoc dang go
  const [canCuoc, setCanCuoc] = useState(""); // so can cuoc DA ap dung (khong dua vao dia chi trang)
  const [nhapLoc, setNhapLoc] = useState(nhapTrong());
  const [moLoc, setMoLoc] = useState(Boolean(locUrl));

  // 1) Dinh nghia theo quyen cua tai khoan
  useEffect(() => {
    let huy = false;
    goiApi("/api/quan-nhan/tim-kiem/dinh-nghia")
      .then((kq) => {
        if (!huy) {
          setDn(kq);
        }
      })
      .catch((e) => {
        if (!huy) {
          setLoi(e.message);
          xuLyLoiApi(e);
        }
      });
    return () => {
      huy = true;
    };
  }, [xuLyLoiApi]);

  // 2) Dia chi trang doi (vd bam Quay lai) thi o nhap va bo loc doi theo
  useEffect(() => {
    setQ(qUrl);
    setMuc(mucUrl);
  }, [qUrl, mucUrl]);
  useEffect(() => {
    if (dn) {
      setNhapLoc(docBieuThuc(locUrl, dn.boLoc));
    }
  }, [dn, locUrl]);

  // 3) Goi tim kiem moi khi dia chi trang (hoac so can cuoc) doi
  const chuoiTham = tham.toString();
  useEffect(() => {
    if (!dn) {
      return undefined;
    }
    let huy = false;
    const p = new URLSearchParams();
    // for (const k of CAC_THAM_SO_URL) {
    //   const v = tham.get(k);
    //   if (v) {
    //     p.set(k, v);
    //   }
    // }
    for (const k of CAC_THAM_SO_URL) {
      let v = tham.get(k);
      if (k === "q" && v) {
        v = v.slice(0, GIOI_HAN_TU_KHOA); // khop gioi han 100 ky tu cua may chu
      }
      if (v) {
        p.set(k, v);
      }
    }
    if (canCuoc) {
      p.set("canCuoc", canCuoc);
    }
    setLoi("");
    setLoiQuyen(null);
    goiApi("/api/quan-nhan/tim-kiem?" + p.toString())
      .then((kq) => {
        if (!huy) {
          setDu(kq);
        }
      })
      .catch((e) => {
        if (!huy) {
          setDu(null);
          if (
            e.trangThai === 403 &&
            e.du &&
            /^THIEU_QUYEN_/.test(e.du.ma || "")
          ) {
            // May chu van tu choi dung nhu cu; chi doi cach noi cho de hieu.
            setLoiQuyen({
              loai: e.du.ma.slice("THIEU_QUYEN_".length).toLowerCase(),
              khoa: e.du.khoa,
            });
          } else {
            setLoi(e.message);
          }
          xuLyLoiApi(e);
        }
      });
    return () => {
      huy = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dn, chuoiTham, canCuoc, xuLyLoiApi]);

  // thay = true: thay muc lich su hien tai (dung cho sap xep, doi trang, doi so dong) de nut Quay lai khong bi "ngap".
  const capNhatUrl = (viec, thay = false) => {
    const p = new URLSearchParams(tham);
    viec(p);
    setTham(p, { replace: thay });
  };

  function apDung(suKien) {
    if (suKien) {
      suKien.preventDefault();
    }
    setLoiForm("");
    const tuKhoa = q.trim();
    if (muc && !tuKhoa) {
      setLoiForm("Nhập từ khóa để tìm trong mục đã chọn.");
      return;
    }
    const cc = soCC.trim();
    if (cc && !/^\d{6,20}$/.test(cc)) {
      setLoiForm("Số căn cước gồm 6 đến 20 chữ số.");
      return;
    }
    const kq = bieuThucTuNhap(nhapLoc, dn.boLoc);
    if (kq.loi) {
      setLoiForm(kq.loi);
      setMoLoc(true);
      return;
    }
    const chuoiLoc = kq.bieuThuc ? JSON.stringify(kq.bieuThuc) : "";
    if (
      chuoiLoc.length > GIOI_HAN_LOC ||
      encodeURIComponent(chuoiLoc).length > GIOI_HAN_LOC_TREN_URL
    ) {
      setLoiForm(
        "Bộ lọc quá dài để gửi đi. Hãy bớt điều kiện, hoặc bớt các giá trị đã tick trong một điều kiện, rồi thử lại.",
      );
      setMoLoc(true);
      return;
    }
    setCanCuoc(cc);
    capNhatUrl((p) => {
      if (tuKhoa) {
        p.set("q", tuKhoa);
      } else {
        p.delete("q");
      }
      if (muc) {
        p.set("muc", muc);
      } else {
        p.delete("muc");
      }
      if (chuoiLoc) {
        p.set("loc", chuoiLoc);
      } else {
        p.delete("loc");
      }
      p.delete("trang");
    });
  }

  function xoaTatCa() {
    setQ("");
    setMuc("");
    setSoCC("");
    setCanCuoc("");
    setNhapLoc(nhapTrong());
    setLoiForm("");
    capNhatUrl((p) => {
      for (const k of ["q", "muc", "loc", "trang"]) {
        p.delete(k);
      }
    });
  }

  // Dung khi dia chi trang chua thu tai khoan nay khong duoc dung: bo ca sap xep, thay muc lich su de Quay lai khong ve dia chi loi.
  function boThamSoSai() {
    setQ("");
    setMuc("");
    setSoCC("");
    setCanCuoc("");
    setNhapLoc(nhapTrong());
    setLoiForm("");
    capNhatUrl((p) => {
      for (const k of ["q", "muc", "loc", "sapXep", "huong", "trang"]) {
        p.delete(k);
      }
    }, true);
  }

  function sapXepTheo(ma) {
    capNhatUrl((p) => {
      if (du && du.sapXep === ma) {
        p.set("huong", du.huong === "tang" ? "giam" : "tang");
      } else {
        p.set("sapXep", ma);
        p.set("huong", "tang");
      }
      p.delete("trang");
    }, true);
  }

  const chuyenTrang = (t) => capNhatUrl((p) => p.set("trang", String(t)), true);
  const doiSoDong = (n) =>
    capNhatUrl((p) => {
      p.set("soDong", n);
      p.delete("trang");
    }, true);

  const dangLoc = Boolean(qUrl || mucUrl || locUrl || canCuoc);
  const phamViChon = dn && muc ? dn.phamViTim.find((x) => x.muc === muc) : null;
  const tenBoLoc = dn
    ? Object.fromEntries(dn.boLoc.map((b) => [b.id, b.nhan]))
    : {};

  return (
    <div>
      <div className="hang tieu-de-trang">
        <h1>Hồ sơ quân nhân</h1>
        {laAdmin && (
          <Link className="nut" to="/quan-nhan/them">
            + Thêm hồ sơ
          </Link>
        )}
      </div>
      {/* Vung doc cho trinh doc man hinh: bao ket qua moi moi khi tim/loc/doi trang xong. */}
      <p className="chi-doc-man-hinh" role="status">
        {du
          ? "Tìm thấy " +
            du.tong +
            " hồ sơ. Trang " +
            du.trang +
            " trên " +
            du.soTrang +
            "."
          : ""}
      </p>

      {dn && (
        <form className="hop-ngang thanh-tim" onSubmit={apDung}>
          <div className="thanh-tim-dong">
            <input
              className="o-tim-chinh"
              type="search"
              value={q}
              maxLength={GIOI_HAN_TU_KHOA}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Từ khóa tìm kiếm"
              placeholder={
                muc
                  ? "Từ khóa trong mục đã chọn"
                  : "Tìm theo " + dn.timNhanh.join(", ")
              }
            />
            <select
              aria-label="Phạm vi tìm"
              value={muc}
              onChange={(e) => setMuc(e.target.value)}
            >
              <option value="">Tìm nhanh (hồ sơ)</option>
              {dn.phamViTim.map((p) => (
                <option key={p.muc} value={p.muc}>
                  Trong mục: {p.nhan}
                </option>
              ))}
            </select>
            <button className="nut" type="submit">
              Tìm
            </button>
          </div>
          {q.length >= GIOI_HAN_TU_KHOA && (
            <p className="phu">
              Từ khóa tối đa {GIOI_HAN_TU_KHOA} ký tự: phần dài hơn đã bị cắt.
            </p>
          )}
          {phamViChon && (
            <p className="phu">
              Tìm trong các trường: {phamViChon.truong.join(", ")}. Không phân
              biệt hoa thường và dấu.
            </p>
          )}

          <div className="hang">
            <button
              type="button"
              className="nut nut-phu"
              aria-expanded={moLoc}
              onClick={() => setMoLoc(!moLoc)}
            >
              Bộ lọc
              {demDieuKien(nhapLoc) > 0
                ? " (" + demDieuKien(nhapLoc) + ")"
                : ""}{" "}
              {moLoc ? "▲" : "▼"}
            </button>
            {dn.coTimSoDinhDanh && (
              <input
                className="o-can-cuoc"
                value={soCC}
                onChange={(e) => setSoCC(e.target.value)}
                inputMode="numeric"
                autoComplete="off"
                aria-label="Số căn cước (khớp chính xác)"
                placeholder="Số căn cước (khớp chính xác)"
              />
            )}
            {dangLoc && (
              <button type="button" className="nut nut-chu" onClick={xoaTatCa}>
                Xóa tìm kiếm và bộ lọc
              </button>
            )}
          </div>

          {moLoc && (
            <div className="bang-loc">
              <BoLocNhap defs={dn.boLoc} nhap={nhapLoc} doi={setNhapLoc} />
              <div className="hang">
                <button className="nut" type="submit">
                  Áp dụng bộ lọc
                </button>
              </div>
            </div>
          )}
          {loiForm && (
            <div className="loi" role="alert">
              {loiForm}
            </div>
          )}
        </form>
      )}

      {loi && (
        <div className="loi" role="alert">
          {loi}
        </div>
      )}
      {loiQuyen && (
        <div className="canh-bao" role="alert">
          <span>
            Tài khoản của bạn không được dùng{" "}
            {NHAN_QUYEN[loiQuyen.loai] || "chức năng"} có trong đường dẫn này
            {loiQuyen.khoa ? " (mã: " + loiQuyen.khoa + ")" : ""}.
          </span>
          <p className="phu">
            Thường gặp khi mở đường dẫn do tài khoản khác gửi, vì mỗi tài khoản
            có quyền riêng. Bỏ tìm kiếm, bộ lọc và sắp xếp trong đường dẫn để
            xem danh sách bình thường.
          </p>
          <div>
            <button type="button" className="nut" onClick={boThamSoSai}>
              Xem danh sách bình thường
            </button>
          </div>
        </div>
      )}
      {!du && !loi && !loiQuyen && <p className="phu">Đang tải...</p>}

      {du && (
        <>
          <div className="hang ket-qua-dau">
            <div className="hang">
              <strong>Tìm thấy {du.tong} hồ sơ</strong>
              {du.boLocDaDung.map((id) => (
                <span key={id} className="chip-loc">
                  {tenBoLoc[id] || id}
                </span>
              ))}
              {(qUrl || mucUrl) && (
                <span className="phu">Tìm trong: {du.timTrong.join(", ")}</span>
              )}
            </div>
            <div className="hang">
              <label className="o-tick">
                <span>Số dòng</span>
                <select
                  value={du.soDong}
                  onChange={(e) => doiSoDong(e.target.value)}
                >
                  <option value="20">20</option>
                  <option value="50">50</option>
                  <option value="100">100</option>
                </select>
              </label>
              <button
                type="button"
                className="nut nut-phu"
                disabled
                title="Sẽ có ở Bước 10 (xuất báo cáo)"
              >
                Xuất kết quả này
              </button>
            </div>
          </div>

          {du.tong === 0 && !dangLoc && (
            <TrangThaiRong
              tieuDe="Chưa có hồ sơ nào"
              moTa={
                laAdmin
                  ? "Thêm hồ sơ đầu tiên, hoặc nhập nhiều hồ sơ một lần từ Excel."
                  : "Liên hệ quản trị viên để được nhập hồ sơ."
              }
            >
              {laAdmin && (
                <Link className="nut" to="/quan-nhan/them">
                  + Thêm hồ sơ đầu tiên
                </Link>
              )}
            </TrangThaiRong>
          )}
          {du.tong === 0 && dangLoc && (
            <TrangThaiRong
              tieuDe="Không có hồ sơ nào khớp"
              moTa="Thử bỏ bớt điều kiện lọc hoặc đổi từ khóa."
            >
              <button className="nut nut-phu" onClick={xoaTatCa}>
                Xóa tìm kiếm và bộ lọc
              </button>
            </TrangThaiRong>
          )}
          {du.tong > 0 && du.dong.length === 0 && (
            <TrangThaiRong
              tieuDe="Không có hồ sơ nào ở trang này"
              moTa={
                "Tổng cộng có " + du.tong + " hồ sơ, " + du.soTrang + " trang."
              }
            >
              <button className="nut nut-phu" onClick={() => chuyenTrang(1)}>
                Về trang đầu
              </button>
            </TrangThaiRong>
          )}

          {du.dong.length > 0 && (
            <>
              <div className="cuon-ngang">
                <table className="bang">
                  <thead>
                    <tr>
                      {du.cot.map((c) => (
                        <th
                          key={c.ma}
                          aria-sort={
                            du.sapXep === c.ma
                              ? du.huong === "giam"
                                ? "descending"
                                : "ascending"
                              : undefined
                          }
                        >
                          <button
                            type="button"
                            className="nut-sap-xep"
                            onClick={() => sapXepTheo(c.ma)}
                            title="Bấm để sắp xếp"
                          >
                            {c.nhan}
                            {du.sapXep === c.ma && (
                              <span aria-hidden="true">
                                {du.huong === "giam" ? "↓" : "↑"}
                              </span>
                            )}
                          </button>
                        </th>
                      ))}
                      {du.trangThaiHomNay && <th>Hôm nay</th>}
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {du.dong.map((d) => (
                      <tr key={d.id}>
                        {du.cot.map((c) => (
                          <td
                            key={c.ma}
                            className={
                              c.ma === "ma_quan_nhan" ? "ma-so" : undefined
                            }
                          >
                            {c.ma === "ho_ten_khai_sinh" ? (
                              <Link to={"/quan-nhan/" + d.id}>
                                {d.ho_ten_khai_sinh}
                              </Link>
                            ) : (
                              oCot(c.ma, d, du.tenDanhMuc)
                            )}
                          </td>
                        ))}
                        {du.trangThaiHomNay && (
                          <td>
                            <TheTrangThai
                              trangThai={du.trangThaiHomNay[d.id]}
                            />
                          </td>
                        )}
                        <td className="hanh-dong">
                          <Link to={"/quan-nhan/" + d.id}>Xem</Link>
                          {laAdmin && (
                            <Link to={"/quan-nhan/" + d.id + "/sua"}>Sửa</Link>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="phan-trang">
                <span>
                  Hiển thị {(du.trang - 1) * du.soDong + 1}–
                  {(du.trang - 1) * du.soDong + du.dong.length} trên {du.tong}{" "}
                  hồ sơ
                </span>
                <div className="phan-trang-nut">
                  <button
                    className="nut nut-phu"
                    disabled={du.trang <= 1}
                    onClick={() => chuyenTrang(du.trang - 1)}
                  >
                    ← Trang trước
                  </button>
                  <span>
                    Trang {du.trang} / {du.soTrang}
                  </span>
                  <button
                    className="nut nut-phu"
                    disabled={du.trang >= du.soTrang}
                    onClick={() => chuyenTrang(du.trang + 1)}
                  >
                    Trang sau →
                  </button>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
