"use strict";
// routes.js: GET /api/tong-quan tra cac "the" cua man hinh tong quan.
// Moi the khai bao "mucCan" (cac muc quyen no dua vao). May chu CHI tra the khi tai khoan co DU cac muc do;
// the khong du quyen khong xuat hien trong phan hoi (khong co ca khoa, khong co so lieu).
// Moi the co "lienKet" de giao dien mo trang ho so voi bo loc dat san; lienKet chi co "loc" khi tai khoan duoc dung bo loc
// "trang_thai" (neu khong, bam vao se bi 403), con khong thi lienKet = null.
// "Vang hom nay" = nguoi co khoang trang thai bao trum hom nay ma loai trang thai co co tinh_la_vang. Moi nguoi chi tinh MOT trang thai
// (khoang bat dau muon nhat, cung quy tac voi trangThaiNgay) nen tong cac ly do vang luon bang so vang.
const { ngayDuongLich } = require("../../../shared/ngay-chuoi.js");

const KHOA_THANG_CANH_BAO = "canh_bao_nghi_huu_thang";
// Chi la cai dat mac dinh cua CUA SO canh bao (bao truoc may thang), KHONG phai tuoi nghi huu. Tuoi nghi huu lay tu bang quy_tac (Buoc 9).
const SO_THANG_MAC_DINH = 6;
const TOI_DA_DONG_NGHI_HUU = 50;

function docSoThangCanhBao(db) {
  const h = db
    .prepare("SELECT gia_tri FROM cau_hinh WHERE khoa = ?")
    .get(KHOA_THANG_CANH_BAO);
  const n = h ? Number.parseInt(h.gia_tri, 10) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= 120 ? n : SO_THANG_MAC_DINH;
}

// Hop dong voi Buoc 9: server/modules/quy-tac/nghi-huu.js xuat ra tongHopSapNghiHuu(db, soThang) tra ve
// { danhSach: [{ id, ma_quan_nhan, ho_ten_khai_sinh, ngay_nghi_huu, qua_han }], chuaCoQuyTac, soChuaXacDinh }.
// Chua co file do thi coi nhu chua co quy tac (danh sach rong, khong loi).
function layDanhSachSapNghiHuu(db, soThang) {
  let mod;
  try {
    mod = require("../quy-tac/nghi-huu");
  } catch (loi) {
    if (
      loi.code === "MODULE_NOT_FOUND" &&
      /quy-tac[\\/]nghi-huu/.test(loi.message)
    ) {
      return { danhSach: [], chuaCoQuyTac: true, soChuaXacDinh: 0 };
    }
    throw loi;
  }
  const kq = mod.tongHopSapNghiHuu(db, soThang);
  // Chi giu dung cac truong cho phep, khong tin mo-dun kia tra gi thi gui nguyen.
  const danhSach = kq.danhSach.slice(0, TOI_DA_DONG_NGHI_HUU).map((h) => ({
    id: h.id,
    ma_quan_nhan: h.ma_quan_nhan,
    ho_ten_khai_sinh: h.ho_ten_khai_sinh,
    ngay_nghi_huu: h.ngay_nghi_huu,
    qua_han: h.qua_han === true,
  }));
  return {
    danhSach,
    tongSo: kq.danhSach.length,
    chuaCoQuyTac: kq.chuaCoQuyTac,
    soChuaXacDinh: kq.soChuaXacDinh,
  };
}

// Tong hop trang thai cua moi nguoi (chua xoa mem) vao ngay "homNay".
function tongHopTrangThai(db, homNay) {
  const dsLoai = db
    .prepare(
      "SELECT id, ma, ten, mau, tinh_la_vang, dang_dung FROM danh_muc WHERE loai = 'trang_thai' ORDER BY thu_tu, id",
    )
    .all();
  const laVang = new Map(dsLoai.map((d) => [d.id, d.tinh_la_vang === 1]));
  const hang = db
    .prepare(
      `SELECT t.quan_nhan_id, t.trang_thai_id
         FROM trang_thai_quan_nhan t JOIN quan_nhan q ON q.id = t.quan_nhan_id
        WHERE q.da_xoa = 0 AND t.tu_ngay <= ? AND COALESCE(t.den_ngay, '9999-12-31') >= ?
        ORDER BY t.quan_nhan_id, t.tu_ngay DESC, t.id DESC`,
    )
    .all(homNay, homNay);
  const moiNguoi = new Map(); // quan_nhan_id -> trang_thai_id (chi giu khoang dau tien = bat dau muon nhat)
  for (const h of hang) {
    if (!moiNguoi.has(h.quan_nhan_id)) {
      moiNguoi.set(h.quan_nhan_id, h.trang_thai_id);
    }
  }
  const soTheoLoai = new Map();
  let soVang = 0;
  for (const idTT of moiNguoi.values()) {
    if (laVang.get(idTT) === true) {
      soVang += 1;
      soTheoLoai.set(idTT, (soTheoLoai.get(idTT) || 0) + 1);
    }
  }
  // Moi loai tinh la vang dang dung hien ra (ke ca 0 nguoi); loai da ngung dung chi hien neu con nguoi (de tong khop).
  const dong = dsLoai
    .filter(
      (d) =>
        d.tinh_la_vang === 1 && (d.dang_dung === 1 || soTheoLoai.has(d.id)),
    )
    .map((d) => ({
      id: d.id,
      ma: d.ma,
      ten: d.ten,
      mau: d.mau,
      so: soTheoLoai.get(d.id) || 0,
    }));
  return {
    soVang,
    dong,
    idVang: dsLoai.filter((d) => d.tinh_la_vang === 1).map((d) => d.id),
    idKhongVang: dsLoai.filter((d) => d.tinh_la_vang !== 1).map((d) => d.id),
  };
}

// Cac the theo thu tu hien thi. tao(b) tra ve phan noi dung rieng cua the; b la cac ham tinh (co nho ket qua).
const CAC_THE = [
  {
    id: "quan_so",
    mucCan: ["thong_tin_co_ban"],
    tao: (b) => ({
      nhan: "Quân số",
      giaTri: b.quanSo(),
      lienKet: { duongDan: "/quan-nhan" },
    }),
  },
  {
    // Dang lam viec = quan so tru so vang; can ca hai muc (neu khong, hai so nay cho phep suy ra quan so).
    id: "dang_lam_viec",
    mucCan: ["thong_tin_co_ban", "trang_thai"],
    tao: (b) => ({
      nhan: "Đang làm việc",
      giaTri: b.quanSo() - b.trangThai().soVang,
      lienKet: b.lienKetLoc(b.trangThai().idKhongVang),
    }),
  },
  {
    id: "vang_hom_nay",
    mucCan: ["trang_thai"],
    tao: (b) => ({
      nhan: "Vắng hôm nay",
      giaTri: b.trangThai().soVang,
      lienKet: b.lienKetLoc(b.trangThai().idVang),
    }),
  },
  {
    id: "vang_theo_ly_do",
    mucCan: ["trang_thai"],
    tao: (b) => ({
      nhan: "Vắng hôm nay theo lý do",
      tongSo: b.trangThai().soVang,
      dong: b
        .trangThai()
        .dong.map((d) => ({ ...d, lienKet: b.lienKetLoc([d.id]) })),
    }),
  },
  {
    id: "sap_nghi_huu",
    mucCan: ["thong_tin_co_ban"],
    tao: (b) => {
      const soThang = docSoThangCanhBao(b.db);
      return {
        nhan: "Sắp đến tuổi nghỉ hưu",
        soThang,
        ...layDanhSachSapNghiHuu(b.db, soThang),
      };
    },
  },
];

function dangKyTongQuan(router, boiCanh) {
  const { db, xacThuc } = boiCanh;

  router.get("/", xacThuc.yeuCauDangNhap(), (req, res) => {
    const homNay = ngayDuongLich();
    const quyen = req.quyen;
    const nho = {};
    const lay = (khoa, ham) => (khoa in nho ? nho[khoa] : (nho[khoa] = ham()));
    const boi = {
      db,
      quanSo: () =>
        lay(
          "quanSo",
          () =>
            db
              .prepare("SELECT COUNT(*) AS n FROM quan_nhan WHERE da_xoa = 0")
              .get().n,
        ),
      trangThai: () => lay("trangThai", () => tongHopTrangThai(db, homNay)),
      // Lien ket mo danh sach da loc theo trang thai; null neu tai khoan khong duoc dung bo loc "trang_thai" (hoac khong co gi de loc).
      lienKetLoc: (ids) =>
        quyen.coBoLoc("trang_thai") && ids.length >= 1 && ids.length <= 100
          ? {
              duongDan: "/quan-nhan",
              loc: { noi: "va", dieuKien: [{ id: "trang_thai", ids }] },
            }
          : null,
    };
    const the = [];
    for (const d of CAC_THE) {
      if (!d.mucCan.every((m) => quyen.coMuc(m))) {
        continue;
      }
      the.push({ id: d.id, mucCan: d.mucCan, ...d.tao(boi) });
    }
    res.json({ homNay, the });
  });
}

module.exports = {
  dangKyTongQuan,
  CAC_THE,
  KHOA_THANG_CANH_BAO,
  SO_THANG_MAC_DINH,
};
