"use strict";
// tim-kiem.js: tim kiem, loc, sap xep danh sach quan nhan, MOI THU duoc kiem tra quyen o may chu.
//   GET /api/quan-nhan/tim-kiem/dinh-nghia   bo loc, cot, pham vi tim ma TAI KHOAN NAY duoc dung (giao dien chi ve cai nay)
//   GET /api/quan-nhan/tim-kiem              ket qua co phan trang
// Tham so cua /tim-kiem (tat ca tuy chon):
//   q         tu khoa khong dau. Khong co "muc": tim nhanh theo ten, ten goi khac, ma (va so dien thoai NEU co muc lien_he).
//             Co "muc": tim tu khoa trong cac truong chu CUA MUC DO.
//   muc       ma muc quyen de tim rieng trong muc do (than_nhan, khen_thuong, ky_luat, qua_trinh_cong_tac...). Can duoc cap muc do.
//   loc       bieu thuc loc dang JSON (xem bo-loc.js). Moi bo loc can quyen rieng.
//   canCuoc   so can cuoc, tim KHOP CHINH XAC. Can muc so_dinh_danh.
//   sapXep    ma cot (ma_quan_nhan, ho_ten_khai_sinh, don_vi_id...). Chi cot thuoc muc duoc cap.
//   huong     tang | giam;  trang, soDong: phan trang o may chu.
// Quy tac: dung thu khong duoc cap thi tra 403 (va ghi nhat ky "tu_choi_quyen"), KHONG tra ket qua rong gia.
const { z } = require("zod");
const {
  MUC,
  TRUONG,
  TRUONG_CHE_SO,
  PHAN_QUYEN_THEO_DONG,
} = require("../../../shared/truong-muc.js");
const { boDau, ngayDuongLich } = require("../../../shared/ngay-chuoi.js");
const {
  trangThaiNhieuNguoi,
  MA_MAC_DINH,
} = require("../trang-thai/trang-thai-ngay");
const {
  phanTich,
  guiLoiDuLieu,
  boc,
  LoiNghiepVu,
} = require("../tai-khoan/tien-ich");
const { CAC_BO_LOC, bienDichBieuThuc } = require("./bo-loc");

// Muc quyen cua tung cot SQL cua bang quan_nhan, lay tu bang khai bao duy nhat (truong-muc.js).
const MUC_CUA_COT = {};
for (const t of TRUONG) {
  if (t.bang === "quan_nhan") {
    for (const c of t.cot) {
      MUC_CUA_COT[c] = t.muc;
    }
  }
}

// Cac cot cua bang ket qua. "bt" la bieu thuc SQL dung de SAP XEP; kieu: chu | so | ten (xep theo ten roi den ho dem).
const CAC_COT = [
  { ma: "ma_quan_nhan", nhan: "Mã", bt: "q.ma_quan_nhan", kieu: "chu" },
  {
    ma: "ho_ten_khai_sinh",
    nhan: "Họ và tên",
    bt: "q.ho_ten_khai_sinh",
    kieu: "ten",
  },
  { ma: "ngay_sinh", nhan: "Ngày sinh", bt: "q.ngay_sinh", kieu: "chu" },
  { ma: "gioi_tinh", nhan: "Giới tính", bt: "q.gioi_tinh", kieu: "chu" },
  {
    ma: "don_vi_id",
    nhan: "Đơn vị",
    bt: "(SELECT d.ten FROM danh_muc d WHERE d.id = q.don_vi_id)",
    kieu: "chu",
    danhMuc: true,
  },
  {
    ma: "quan_ham_id",
    nhan: "Quân hàm",
    bt: "(SELECT d.thu_tu FROM danh_muc d WHERE d.id = q.quan_ham_id)",
    kieu: "so",
    danhMuc: true,
  },
  {
    ma: "chuc_vu_id",
    nhan: "Chức vụ",
    bt: "(SELECT d.thu_tu FROM danh_muc d WHERE d.id = q.chuc_vu_id)",
    kieu: "so",
    danhMuc: true,
  },
  {
    ma: "so_dien_thoai",
    nhan: "Điện thoại",
    bt: "q.so_dien_thoai",
    kieu: "chu",
  },
  { ma: "la_dang_vien", nhan: "Đảng viên", bt: "q.la_dang_vien", kieu: "so" },
];
for (const c of CAC_COT) {
  if (!MUC_CUA_COT[c.ma]) {
    throw new Error(
      'Cot "' +
        c.ma +
        '" khong co trong bang truong-muc.js (loi lap trinh o tim-kiem.js)',
    );
  }
}

const luocDoTruyVan = z
  .object({
    q: z.string().max(100).optional(),
    muc: z.string().max(40).optional(),
    loc: z.string().max(8000).optional(),
    canCuoc: z
      .string()
      .regex(/^\d{6,20}$/)
      .optional(),
    sapXep: z.string().max(40).optional(),
    huong: z.enum(["tang", "giam"]).optional(),
    trang: z.coerce.number().int().min(1).max(100000).default(1),
    soDong: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

// "  Nguyễn  VĂN An " -> ['nguyen', 'van', 'an'] (toi da 6 tu)
function chuanBiTuKhoa(q) {
  return boDau(q || "")
    .split(" ")
    .filter((t) => t !== "")
    .slice(0, 6);
}

// Thoat ky tu dac biet cua LIKE (dung voi ESCAPE '\')
const thoatLike = (chuoi) => chuoi.replace(/[\\%_]/g, (k) => "\\" + k);

// Cac truong CHU co the tim trong mot muc: { nhom: [{ bang, cot: [...], loai: null | [...] }], nhan: [ten truong] }.
// - Chi lay cot THUOC DUNG MUC do (quyen theo tung cot). So can cuoc / BHXH / BHYT khong tim mo duoc (chi tim khop chinh xac qua "canCuoc").
// - Bang phan quyen theo dong (ky luat / tien an / tien su): moi cot dung chung, nhung chi quet cac DONG co "loai" thuoc muc do.
function cotTimTheoMuc(ma) {
  const nhom = new Map();
  const nhan = [];
  for (const t of TRUONG) {
    if (t.kieu !== "chu" || (TRUONG_CHE_SO[t.bang] || []).includes(t.cot[0])) {
      continue;
    }
    let loai = null;
    const theoDong = PHAN_QUYEN_THEO_DONG[t.bang];
    if (theoDong) {
      loai = Object.entries(theoDong.mucTheoGiaTri)
        .filter(([, m]) => m === ma)
        .map(([l]) => l);
      if (loai.length === 0) {
        continue;
      }
    } else if (t.muc !== ma) {
      continue;
    }
    if (!nhom.has(t.bang)) {
      nhom.set(t.bang, { bang: t.bang, cot: [], loai });
    }
    nhom.get(t.bang).cot.push(t.cot[0]);
    nhan.push(t.hienThi);
  }
  return { nhom: [...nhom.values()], nhan: [...new Set(nhan)] };
}

// Tap id quan nhan co it nhat MOT DONG chua tat ca tu khoa trong cac truong cua muc "ma".
// Ten bang va ten cot noi vao SQL deu lay tu bang khai bao co dinh (khong phai du lieu nguoi dung); gia tri di qua dau ?.
// Quet bang JS (boDau) vi cot cua cac bang con khong luu ban khong dau; du nhanh cho vai nghin ho so.
function timTrongMuc(db, ma, tuKhoa) {
  const khop = new Set();
  for (const n of cotTimTheoMuc(ma).nhom) {
    const cotId = n.bang === "quan_nhan" ? "id" : "quan_nhan_id";
    let sql =
      "SELECT " + cotId + " AS qid, " + n.cot.join(", ") + " FROM " + n.bang;
    const tham = [];
    if (n.loai) {
      sql += " WHERE loai IN (" + n.loai.map(() => "?").join(", ") + ")";
      tham.push(...n.loai);
    }
    for (const h of db.prepare(sql).all(...tham)) {
      const vanBan = boDau(
        n.cot
          .map((c) => (h[c] === null || h[c] === undefined ? "" : h[c]))
          .join(" "),
      );
      if (tuKhoa.every((t) => vanBan.includes(t))) {
        khop.add(h.qid);
      }
    }
  }
  return khop;
}

const SO_SANH = new Intl.Collator("vi", { numeric: true });
const trong = (v) => v === null || v === undefined || v === "";

function soSanhTen(a, b) {
  const tach = (s) => {
    const bo = String(s).trim().split(/\s+/);
    return bo[bo.length - 1];
  };
  return (
    SO_SANH.compare(tach(a), tach(b)) || SO_SANH.compare(String(a), String(b))
  );
}

function soSanhGiaTri(a, b, kieu) {
  if (kieu === "so") {
    return a - b;
  }
  return kieu === "ten"
    ? soSanhTen(a, b)
    : SO_SANH.compare(String(a), String(b));
}

// Xep theo cot da chon (o trong luon dung cuoi), cung gia tri thi xep theo ma roi id cho on dinh.
function sapXepDanhSach(ds, cot, huong) {
  const dau = huong === "giam" ? -1 : 1;
  ds.sort((x, y) => {
    const a = x.khoa_sx;
    const b = y.khoa_sx;
    if (trong(a) !== trong(b)) {
      return trong(a) ? 1 : -1;
    }
    const kq = trong(a) ? 0 : dau * soSanhGiaTri(a, b, cot.kieu);
    return kq || SO_SANH.compare(x.ma_quan_nhan, y.ma_quan_nhan) || x.id - y.id;
  });
}

function dangKyTimKiem(router, boiCanh) {
  const { db, xacThuc, locTruong, ghiNhatKy, soDangKy } = boiCanh;
  const dangNhap = xacThuc.yeuCauDangNhap();
  const coBan = xacThuc.yeuCauMuc("thong_tin_co_ban");

  const nhatKy = (req, hanhDong, chiTiet) =>
    ghiNhatKy({
      taiKhoanId: req.nguoiDung.id,
      tenDangNhap: req.nguoiDung.tenDangNhap,
      hanhDong,
      doiTuong: "quan_nhan",
      chiTiet,
      may: xacThuc.layDiaChi(req),
    });

  // Ghi nhat ky "tu_choi_quyen" roi nem loi 403 (cung dang voi bao ve cua loi: { loi, ma, khoa }).
  function thieuQuyen(req, loai, khoa, thongBao) {
    try {
      ghiNhatKy({
        taiKhoanId: req.nguoiDung.id,
        tenDangNhap: req.nguoiDung.tenDangNhap,
        hanhDong: "tu_choi_quyen",
        doiTuong: "GET " + req.baseUrl + req.path,
        chiTiet: { loai, khoa },
        may: xacThuc.layDiaChi(req),
      });
    } catch (loi) {
      console.error("[LOI] Khong ghi duoc nhat ky tu choi: " + loi.message);
    }
    throw new LoiNghiepVu(thongBao + ": " + khoa, 403, {
      ma: "THIEU_QUYEN_" + loai.toUpperCase(),
      khoa,
    });
  }

  const layIdCoMat = () => {
    const h = db
      .prepare("SELECT id FROM danh_muc WHERE loai = 'trang_thai' AND ma = ?")
      .get(MA_MAC_DINH);
    return h ? h.id : null;
  };

  // ---- Dinh nghia: chi liet ke cai tai khoan nay DUOC dung ----
  router.get("/tim-kiem/dinh-nghia", dangNhap, coBan, (req, res) => {
    const duocMuc = new Set(req.quyen.danhSachMuc());
    const boLoc = soDangKy.boLoc
      .filter((b) => CAC_BO_LOC[b.id] && req.quyen.coBoLoc(b.id))
      .map((b) => ({
        id: b.id,
        nhan: b.nhan || b.id,
        muc: b.muc,
        ngoaiMuc: !duocMuc.has(b.muc),
        thamSo: CAC_BO_LOC[b.id].thamSo,
      }));
    const phamViTim = MUC.filter((m) => duocMuc.has(m.ma))
      .map((m) => ({
        muc: m.ma,
        nhan: m.nhan,
        truong: cotTimTheoMuc(m.ma).nhan,
      }))
      .filter((p) => p.truong.length > 0);
    res.json({
      boLoc,
      cot: CAC_COT.filter((c) => duocMuc.has(MUC_CUA_COT[c.ma])).map((c) => ({
        ma: c.ma,
        nhan: c.nhan,
      })),
      phamViTim,
      coTimSoDinhDanh: duocMuc.has("so_dinh_danh"),
      timNhanh: ["họ tên", "tên gọi khác", "mã quân nhân"].concat(
        duocMuc.has("lien_he") ? ["số điện thoại"] : [],
      ),
    });
  });

  // ---- Tim kiem ----
  router.get(
    "/tim-kiem",
    dangNhap,
    coBan,
    boc(async (req, res) => {
      const goi = phanTich(luocDoTruyVan, req.query);
      if (!goi.ok) {
        guiLoiDuLieu(res, goi.truong);
        return;
      }
      const tv = goi.du;
      const dsMuc = req.quyen.danhSachMuc();
      const duocMuc = new Set(dsMuc);
      const homNay = ngayDuongLich();

      // 1. Bo loc: tung bo loc can quyen rieng (403 neu khong duoc cap).
      let loc = { sql: "", tham: [], dsBoLoc: [] };
      if (tv.loc) {
        let bieuThuc;
        try {
          bieuThuc = JSON.parse(tv.loc);
        } catch {
          throw new LoiNghiepVu('Tham số "loc" không phải JSON hợp lệ', 400, {
            ma: "LOC_SAI",
          });
        }
        loc = bienDichBieuThuc(
          bieuThuc,
          { db, homNay, idCoMat: layIdCoMat() },
          (id) => {
            if (!req.quyen.coBoLoc(id)) {
              thieuQuyen(req, "loc", id, "Không có quyền dùng bộ lọc");
            }
          },
        );
      }

      // 2. Cot sap xep: xep theo cot cung tiet lo thu tu gia tri nen cung phai thuoc muc duoc cap.
      const maSapXep = tv.sapXep || "ma_quan_nhan";
      const cotSapXep = CAC_COT.find((c) => c.ma === maSapXep);
      if (!cotSapXep) {
        throw new LoiNghiepVu(
          "Cột sắp xếp không tồn tại: " + maSapXep.slice(0, 40),
          400,
          { ma: "SAP_XEP_SAI" },
        );
      }
      if (!duocMuc.has(MUC_CUA_COT[cotSapXep.ma])) {
        thieuQuyen(req, "cot", cotSapXep.ma, "Không có quyền sắp xếp theo cột");
      }

      // 3. Tim rieng trong mot muc: can duoc cap muc do; chi quet cot thuoc muc do (xem cotTimTheoMuc).
      const tuKhoa = chuanBiTuKhoa(tv.q);
      let phamVi = null;
      if (tv.muc !== undefined) {
        if (!MUC.some((m) => m.ma === tv.muc)) {
          throw new LoiNghiepVu("Mục không tồn tại: " + tv.muc, 400, {
            ma: "MUC_SAI",
          });
        }
        if (!duocMuc.has(tv.muc)) {
          thieuQuyen(req, "muc", tv.muc, "Không có quyền tìm trong mục");
        }
        phamVi = cotTimTheoMuc(tv.muc);
        if (phamVi.nhom.length === 0) {
          throw new LoiNghiepVu("Mục này không có trường chữ để tìm", 400, {
            ma: "MUC_KHONG_TIM_DUOC",
          });
        }
        if (tuKhoa.length === 0) {
          throw new LoiNghiepVu("Tìm trong mục cần nhập từ khóa", 400, {
            ma: "THIEU_TU_KHOA",
          });
        }
      }

      // 4. So can cuoc: tim khop chinh xac, can muc so_dinh_danh.
      if (tv.canCuoc !== undefined && !duocMuc.has("so_dinh_danh")) {
        thieuQuyen(
          req,
          "muc",
          "so_dinh_danh",
          "Không có quyền tìm theo số căn cước",
        );
      }

      // ---- Xay cau SQL (moi gia tri qua dau ?) ----
      const dieuKien = ["q.da_xoa = 0"];
      const tham = [];
      if (loc.sql) {
        dieuKien.push(loc.sql);
        tham.push(...loc.tham);
      }
      if (tv.canCuoc !== undefined) {
        // Buoc 11 se doi sang so sanh bang HMAC khi so can cuoc duoc ma hoa; chi mot cho nay can sua.
        dieuKien.push("q.so_can_cuoc = ?");
        tham.push(tv.canCuoc);
      }
      if (!phamVi) {
        for (const t of tuKhoa) {
          dieuKien.push("q.tim_kiem LIKE ? ESCAPE '\\'");
          tham.push("%" + thoatLike(t) + "%");
        }
      }
      let ds = db
        .prepare(
          "SELECT q.id, q.ma_quan_nhan, q.ho_ten_khai_sinh, q.ten_goi_khac, q.so_dien_thoai, (" +
            cotSapXep.bt +
            ") AS khoa_sx FROM quan_nhan q WHERE " +
            dieuKien.join(" AND "),
        )
        .all(...tham);

      // Tim nhanh: cot tim_kiem co gop ca so dien thoai, nen tai khoan KHONG co muc lien_he phai duoc kiem lai
      // chi tren ten + ma (neu khong, go so dien thoai se cho biet "ai co so nay").
      if (!phamVi && tuKhoa.length > 0 && !duocMuc.has("lien_he")) {
        ds = ds.filter((h) => {
          const vanBan = boDau(
            [h.ho_ten_khai_sinh, h.ten_goi_khac || "", h.ma_quan_nhan].join(
              " ",
            ),
          );
          return tuKhoa.every((t) => vanBan.includes(t));
        });
      }
      if (phamVi) {
        const khop = timTrongMuc(db, tv.muc, tuKhoa);
        ds = ds.filter((h) => khop.has(h.id));
      }
      sapXepDanhSach(ds, cotSapXep, tv.huong);

      // ---- Phan trang, nap dong day du chi cho trang hien tai, loc theo muc/cot duoc cap ----
      const tong = ds.length;
      const trangIds = ds
        .slice((tv.trang - 1) * tv.soDong, tv.trang * tv.soDong)
        .map((h) => h.id);
      const theoId = new Map();
      if (trangIds.length > 0) {
        for (const h of db
          .prepare(
            "SELECT * FROM quan_nhan WHERE id IN (" +
              trangIds.map(() => "?").join(", ") +
              ")",
          )
          .all(...trangIds)) {
          theoId.set(h.id, h);
        }
      }
      const cotHien = CAC_COT.filter((c) => duocMuc.has(MUC_CUA_COT[c.ma]));
      const dong = trangIds.map((id) => {
        const daLoc = locTruong(theoId.get(id), dsMuc, "quan_nhan");
        const kq = { id };
        for (const c of cotHien) {
          if (c.ma in daLoc) {
            kq[c.ma] = daLoc[c.ma];
          }
        }
        return kq;
      });
      const idDanhMuc = new Set();
      for (const d of dong) {
        for (const c of cotHien) {
          if (c.danhMuc && d[c.ma] !== null && d[c.ma] !== undefined) {
            idDanhMuc.add(d[c.ma]);
          }
        }
      }
      const tenDanhMuc = {};
      if (idDanhMuc.size > 0) {
        const dsId = [...idDanhMuc];
        for (const r of db
          .prepare(
            "SELECT id, ten FROM danh_muc WHERE id IN (" +
              dsId.map(() => "?").join(", ") +
              ")",
          )
          .all(...dsId)) {
          tenDanhMuc[r.id] = r.ten;
        }
      }
      const ketQua = {
        tong,
        trang: tv.trang,
        soDong: tv.soDong,
        soTrang: Math.max(1, Math.ceil(tong / tv.soDong)),
        cot: cotHien.map((c) => ({ ma: c.ma, nhan: c.nhan })),
        dong,
        tenDanhMuc,
        sapXep: cotSapXep.ma,
        huong: tv.huong === "giam" ? "giam" : "tang",
        boLocDaDung: loc.dsBoLoc,
        timTrong: phamVi
          ? phamVi.nhan
          : ["họ tên", "tên gọi khác", "mã quân nhân"].concat(
              duocMuc.has("lien_he") ? ["số điện thoại"] : [],
            ),
        homNay,
      };
      if (duocMuc.has("trang_thai")) {
        ketQua.trangThaiHomNay = trangThaiNhieuNguoi(db, trangIds, homNay);
      }

      // Nhat ky: mot dong cho moi lan tim (chi o trang 1). KHONG ghi tu khoa hay gia tri loc (co the la so can cuoc, ten...).
      if (tv.trang === 1 && (tv.q || tv.loc || tv.muc || tv.canCuoc)) {
        nhatKy(req, "tim_kiem", {
          boLoc: loc.dsBoLoc,
          timChu: Boolean(tv.q),
          phamViTim: tv.muc || null,
          timSoDinhDanh: tv.canCuoc !== undefined,
          sapXep: cotSapXep.ma,
          soKetQua: tong,
        });
      }
      res.json(ketQua);
    }),
  );
}

module.exports = {
  dangKyTimKiem,
  chuanBiTuKhoa,
  cotTimTheoMuc,
  thoatLike,
  CAC_COT,
};
