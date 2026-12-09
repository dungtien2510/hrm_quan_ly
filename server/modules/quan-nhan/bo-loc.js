"use strict";
// bo-loc.js: dinh nghia 15 bo loc cua mo-dun quan-nhan va bien dich "bieu thuc loc" thanh mot menh de SQL.
// Moi bo loc = (1) luoc do zod kiem tra tham so, (2) ham bienDich tra ve { sql, tham } (chi dung dau ? cho gia tri),
// (3) thamSo: mo ta de giao dien tu ve o nhap. Bang quan_nhan trong SQL luon co bi danh "q".
//
// Bieu thuc loc (gui o tham so "loc", dang JSON), nhom MOT cap:
//   { "noi": "va" | "hoac", "dieuKien": [ <dieu kien> | { "noi": "va" | "hoac", "dieuKien": [ <dieu kien>, ... ] } ] }
//   <dieu kien> = { "id": "<ma bo loc>", ...tham so cua bo loc }
const { z } = require("zod");
const { LoiNghiepVu } = require("../tai-khoan/tien-ich");

const TOI_DA_DIEU_KIEN = 20;
const TOI_DA_ID = 100;

function laNgayIsoHopLe(chuoi) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(chuoi)) {
    return false;
  }
  const [n, t, d] = chuoi.split("-").map(Number);
  const x = new Date(Date.UTC(n, t - 1, d));
  return (
    n >= 1900 &&
    n <= 2200 &&
    x.getUTCFullYear() === n &&
    x.getUTCMonth() === t - 1 &&
    x.getUTCDate() === d
  );
}

const dauHoi = (soLuong) =>
  Array.from({ length: soLuong }, () => "?").join(", ");
const danhSachId = z.array(z.number().int().min(1)).min(1).max(TOI_DA_ID);
const tuoi = z.number().int().min(0).max(150);
const nam = z.number().int().min(1900).max(2200);
const ngay = z
  .string()
  .refine(laNgayIsoHopLe, "Ngày phải có dạng yyyy-mm-dd và có thật");
const tuDenHopLe = (d) =>
  d.tu === undefined || d.den === undefined || d.tu <= d.den;
const tuDenNamHopLe = (d) =>
  d.tu_nam === undefined || d.den_nam === undefined || d.tu_nam <= d.den_nam;

const GIA_TRI_CO_KHONG = { ten: "gia_tri", kieu: "co_khong", batBuoc: true };

const CAC_BO_LOC = {
  don_vi: {
    thamSo: [
      {
        ten: "ids",
        kieu: "danh_muc",
        danhMuc: "don_vi",
        nhieu: true,
        batBuoc: true,
        nhan: "Đơn vị",
      },
      {
        ten: "gom_con",
        kieu: "co_khong",
        macDinh: true,
        nhan: "Gồm cả đơn vị cấp dưới",
      },
    ],
    luocDo: z
      .object({
        id: z.literal("don_vi"),
        ids: danhSachId,
        gom_con: z.boolean().optional(),
      })
      .strict(),
    bienDich(d) {
      const dau = dauHoi(d.ids.length);
      if (d.gom_con === false) {
        return { sql: "q.don_vi_id IN (" + dau + ")", tham: d.ids };
      }
      // Cay don vi: lay don vi duoc chon va moi don vi cap duoi (UNION, khong UNION ALL, de khong lap vo han neu du lieu hong).
      return {
        sql:
          "q.don_vi_id IN (WITH RECURSIVE cay(id) AS (SELECT id FROM danh_muc WHERE loai = 'don_vi' AND id IN (" +
          dau +
          ") " +
          "UNION SELECT c.id FROM danh_muc c JOIN cay ON c.cha_id = cay.id) SELECT id FROM cay)",
        tham: d.ids,
      };
    },
  },

  quan_ham: {
    thamSo: [
      {
        ten: "ids",
        kieu: "danh_muc",
        danhMuc: "quan_ham",
        nhieu: true,
        batBuoc: true,
        nhan: "Quân hàm",
      },
    ],
    luocDo: z.object({ id: z.literal("quan_ham"), ids: danhSachId }).strict(),
    bienDich: (d) => ({
      sql: "q.quan_ham_id IN (" + dauHoi(d.ids.length) + ")",
      tham: d.ids,
    }),
  },

  chuc_vu: {
    thamSo: [
      {
        ten: "ids",
        kieu: "danh_muc",
        danhMuc: "chuc_vu",
        nhieu: true,
        batBuoc: true,
        nhan: "Chức vụ",
      },
    ],
    luocDo: z.object({ id: z.literal("chuc_vu"), ids: danhSachId }).strict(),
    bienDich: (d) => ({
      sql: "q.chuc_vu_id IN (" + dauHoi(d.ids.length) + ")",
      tham: d.ids,
    }),
  },

  gioi_tinh: {
    thamSo: [
      {
        ten: "gia_tri",
        kieu: "chon",
        luaChon: [
          { ma: "nam", nhan: "Nam" },
          { ma: "nu", nhan: "Nữ" },
        ],
        batBuoc: true,
        nhan: "Giới tính",
      },
    ],
    luocDo: z
      .object({ id: z.literal("gioi_tinh"), gia_tri: z.enum(["nam", "nu"]) })
      .strict(),
    bienDich: (d) => ({ sql: "q.gioi_tinh = ?", tham: [d.gia_tri] }),
  },

  do_tuoi: {
    thamSo: [
      { ten: "tu", kieu: "so", nhan: "Từ tuổi" },
      { ten: "den", kieu: "so", nhan: "Đến tuổi" },
    ],
    luocDo: z
      .object({
        id: z.literal("do_tuoi"),
        tu: tuoi.optional(),
        den: tuoi.optional(),
      })
      .strict()
      .refine(
        (d) => d.tu !== undefined || d.den !== undefined,
        'Cần nhập "tu" hoặc "den"',
      )
      .refine(tuDenHopLe, '"tu" không được lớn hơn "den"'),
    // Tuoi tinh theo ngay hom nay: tuoi >= tu <=> sinh truoc hoac dung ngay (hom nay - tu nam);
    //                              tuoi <= den <=> sinh SAU (hom nay - (den + 1) nam).
    bienDich(d, nc) {
      const ds = [];
      const tham = [];
      if (d.tu !== undefined) {
        ds.push("q.ngay_sinh <= date(?, ?)");
        tham.push(nc.homNay, "-" + d.tu + " years");
      }
      if (d.den !== undefined) {
        ds.push("q.ngay_sinh > date(?, ?)");
        tham.push(nc.homNay, "-" + (d.den + 1) + " years");
      }
      return { sql: ds.join(" AND "), tham };
    },
  },

  // Sap den tuoi nghi huu: ngay nghi huu tinh tu bang quy_tac (Buoc 9). Gom ca nguoi da qua han. Nguoi khong tinh duoc
  // ngay (khong quy tac nao khop, hoac quy tac mau thuan) khong nam trong ket qua; chua co quy tac nao thi tra loi ro rang.
  sap_nghi_huu: {
    thamSo: [
      {
        ten: "so_thang",
        kieu: "so",
        batBuoc: true,
        nhan: "Trong vòng (tháng)",
      },
    ],
    luocDo: z
      .object({
        id: z.literal("sap_nghi_huu"),
        so_thang: z.number().int().min(1).max(120),
      })
      .strict(),
    bienDich(d, nc) {
      const { tongHopSapNghiHuu } = require("../quy-tac/nghi-huu");
      const kq = tongHopSapNghiHuu(nc.db, d.so_thang, { homNay: nc.homNay });
      if (kq.chuaCoQuyTac) {
        throw new LoiNghiepVu(
          'Bộ lọc "Sắp đến tuổi nghỉ hưu" cần có quy tắc nghỉ hưu còn hiệu lực. Quản trị viên hãy nhập quy tắc ở màn hình Quy tắc.',
          409,
          { ma: "CHUA_CO_QUY_TAC" },
        );
      }
      const ids = kq.danhSach.map((h) => h.id);
      if (ids.length === 0) {
        return { sql: "1 = 0", tham: [] };
      }
      return { sql: "q.id IN (" + dauHoi(ids.length) + ")", tham: ids };
    },
  },

  trang_thai: {
    thamSo: [
      {
        ten: "ids",
        kieu: "danh_muc",
        danhMuc: "trang_thai",
        nhieu: true,
        batBuoc: true,
        nhan: "Trạng thái",
      },
      { ten: "ngay", kieu: "ngay_iso", nhan: "Vào ngày (bỏ trống = hôm nay)" },
    ],
    luocDo: z
      .object({
        id: z.literal("trang_thai"),
        ids: danhSachId,
        ngay: ngay.optional(),
      })
      .strict(),
    // bienDich(d, nc) {
    //   const n = d.ngay || nc.homNay;
    //   let sql =
    //     "EXISTS (SELECT 1 FROM trang_thai_quan_nhan t WHERE t.quan_nhan_id = q.id AND t.trang_thai_id IN (" +
    //     dauHoi(d.ids.length) +
    //     ") AND t.tu_ngay <= ? AND COALESCE(t.den_ngay, '9999-12-31') >= ?)";
    //   const tham = [...d.ids, n, n];
    //   // "Co mat" la trang thai mac dinh: nguoi khong co khoang trang thai nao bao trum ngay do cung la "Co mat".
    //   if (
    //     nc.idCoMat !== null &&
    //     nc.idCoMat !== undefined &&
    //     d.ids.includes(nc.idCoMat)
    //   ) {
    //     sql =
    //       "(" +
    //       sql +
    //       " OR NOT EXISTS (SELECT 1 FROM trang_thai_quan_nhan t2 WHERE t2.quan_nhan_id = q.id AND t2.tu_ngay <= ? AND COALESCE(t2.den_ngay, '9999-12-31') >= ?))";
    //     tham.push(n, n);
    //   }
    //   return { sql, tham };
    // },
    bienDich(d, nc) {
      const n = d.ngay || nc.homNay;
      // Moi nguoi chi co MOT trang thai moi ngay: khoang bao trum ngay do co "tu_ngay" muon nhat (bang nhau thi id lon nhat).
      // Cung quy tac voi trangThaiNgay va the tong quan, de bam vao the ra dung so nguoi ke ca khi du lieu co hai khoang chong nhau.
      let sql =
        "EXISTS (SELECT 1 FROM trang_thai_quan_nhan t WHERE t.quan_nhan_id = q.id AND t.trang_thai_id IN (" +
        dauHoi(d.ids.length) +
        ") AND t.id = (SELECT u.id FROM trang_thai_quan_nhan u WHERE u.quan_nhan_id = q.id AND u.tu_ngay <= ? " +
        "AND COALESCE(u.den_ngay, '9999-12-31') >= ? ORDER BY u.tu_ngay DESC, u.id DESC LIMIT 1))";
      const tham = [...d.ids, n, n];
      // "Co mat" la trang thai mac dinh: nguoi khong co khoang trang thai nao bao trum ngay do cung la "Co mat".
      if (
        nc.idCoMat !== null &&
        nc.idCoMat !== undefined &&
        d.ids.includes(nc.idCoMat)
      ) {
        sql =
          "(" +
          sql +
          " OR NOT EXISTS (SELECT 1 FROM trang_thai_quan_nhan t2 WHERE t2.quan_nhan_id = q.id AND t2.tu_ngay <= ? AND COALESCE(t2.den_ngay, '9999-12-31') >= ?))";
        tham.push(n, n);
      }
      return { sql, tham };
    },
  },

  co_gia_dinh: {
    thamSo: [{ ...GIA_TRI_CO_KHONG, nhan: "Có vợ/chồng hiện tại" }],
    luocDo: z
      .object({ id: z.literal("co_gia_dinh"), gia_tri: z.boolean() })
      .strict(),
    bienDich(d) {
      const co =
        "EXISTS (SELECT 1 FROM than_nhan n WHERE n.quan_nhan_id = q.id AND n.nhom = 'ban_than' AND n.quan_he IN ('vo', 'chong') AND n.tinh_chat IS NULL)";
      return { sql: d.gia_tri ? co : "NOT " + co, tham: [] };
    },
  },

  co_con: {
    thamSo: [{ ...GIA_TRI_CO_KHONG, nhan: "Có con" }],
    luocDo: z
      .object({ id: z.literal("co_con"), gia_tri: z.boolean() })
      .strict(),
    bienDich(d) {
      const co =
        "EXISTS (SELECT 1 FROM than_nhan n WHERE n.quan_nhan_id = q.id AND n.nhom = 'ban_than' AND n.quan_he = 'con')";
      return { sql: d.gia_tri ? co : "NOT " + co, tham: [] };
    },
  },

  con_duoi_n_tuoi: {
    thamSo: [
      { ten: "n", kieu: "so", batBuoc: true, nhan: "Có con dưới N tuổi" },
    ],
    luocDo: z
      .object({
        id: z.literal("con_duoi_n_tuoi"),
        n: z.number().int().min(1).max(30),
      })
      .strict(),
    // Con duoi N tuoi <=> sinh SAU (hom nay - N nam). Con chi biet thang/nam tinh theo ngay 1 cua thang do.
    bienDich: (d, nc) => ({
      sql: "EXISTS (SELECT 1 FROM than_nhan n WHERE n.quan_nhan_id = q.id AND n.nhom = 'ban_than' AND n.quan_he = 'con' AND n.ngay_sinh_chuan > date(?, ?))",
      tham: [nc.homNay, "-" + d.n + " years"],
    }),
  },

  nam_sinh_con: {
    thamSo: [
      { ten: "tu_nam", kieu: "nam", nhan: "Con sinh từ năm" },
      { ten: "den_nam", kieu: "nam", nhan: "đến năm" },
    ],
    luocDo: z
      .object({
        id: z.literal("nam_sinh_con"),
        tu_nam: nam.optional(),
        den_nam: nam.optional(),
      })
      .strict()
      .refine(
        (d) => d.tu_nam !== undefined || d.den_nam !== undefined,
        'Cần nhập "tu_nam" hoặc "den_nam"',
      )
      .refine(tuDenNamHopLe, '"tu_nam" không được lớn hơn "den_nam"'),
    bienDich(d) {
      const ds = [
        "n.quan_nhan_id = q.id",
        "n.nhom = 'ban_than'",
        "n.quan_he = 'con'",
      ];
      const tham = [];
      if (d.tu_nam !== undefined) {
        ds.push("n.ngay_sinh_nam >= ?");
        tham.push(d.tu_nam);
      }
      if (d.den_nam !== undefined) {
        ds.push("n.ngay_sinh_nam <= ?");
        tham.push(d.den_nam);
      }
      return {
        sql:
          "EXISTS (SELECT 1 FROM than_nhan n WHERE " + ds.join(" AND ") + ")",
        tham,
      };
    },
  },

  la_dang_vien: {
    thamSo: [{ ...GIA_TRI_CO_KHONG, nhan: "Là đảng viên" }],
    luocDo: z
      .object({ id: z.literal("la_dang_vien"), gia_tri: z.boolean() })
      .strict(),
    bienDich: (d) => ({ sql: "q.la_dang_vien = ?", tham: [d.gia_tri ? 1 : 0] }),
  },

  hinh_thuc_khen_thuong: {
    thamSo: [
      {
        ten: "ids",
        kieu: "danh_muc",
        danhMuc: "hinh_thuc_khen_thuong",
        nhieu: true,
        nhan: "Hình thức khen thưởng",
      },
      { ten: "tu_nam", kieu: "nam", nhan: "Từ năm" },
      { ten: "den_nam", kieu: "nam", nhan: "Đến năm" },
    ],
    luocDo: z
      .object({
        id: z.literal("hinh_thuc_khen_thuong"),
        ids: danhSachId.optional(),
        tu_nam: nam.optional(),
        den_nam: nam.optional(),
      })
      .strict()
      .refine(
        (d) =>
          d.ids !== undefined ||
          d.tu_nam !== undefined ||
          d.den_nam !== undefined,
        'Cần nhập "ids", "tu_nam" hoặc "den_nam"',
      )
      .refine(tuDenNamHopLe, '"tu_nam" không được lớn hơn "den_nam"'),
    bienDich(d) {
      // const ds = ["k.quan_nhan_id = q.id"];
      const ds = [];
      const tham = [];
      if (d.ids !== undefined) {
        ds.push("k.hinh_thuc_khen_thuong_id IN (" + dauHoi(d.ids.length) + ")");
        tham.push(...d.ids);
      }
      if (d.tu_nam !== undefined) {
        ds.push("k.thoi_diem_nam >= ?");
        tham.push(d.tu_nam);
      }
      if (d.den_nam !== undefined) {
        ds.push("k.thoi_diem_nam <= ?");
        tham.push(d.den_nam);
      }
      // return {
      //   sql:
      //     "EXISTS (SELECT 1 FROM khen_thuong k WHERE " + ds.join(" AND ") + ")",
      //   tham,
      // };
      // Dung "id IN (truy van doc lap)" thay cho EXISTS tuong quan: khi chua co thong ke, SQLite co the chon nham chi muc
      // theo hinh_thuc (it chon loc) roi quet lai cho TUNG ho so (cham ~1,4 giay o 5.000 ho so).
      return {
        sql:
          "q.id IN (SELECT k.quan_nhan_id FROM khen_thuong k WHERE " +
          ds.join(" AND ") +
          ")",
        tham,
      };
    },
  },

  // Chi tinh cac dong loai "ky_luat" (tien an / tien su thuoc muc khac nen khong bao gio duoc loc o day).
  nam_ky_luat: {
    thamSo: [
      { ten: "tu_nam", kieu: "nam", nhan: "Kỷ luật từ năm" },
      { ten: "den_nam", kieu: "nam", nhan: "đến năm" },
      {
        ten: "con_hieu_luc",
        kieu: "co_khong",
        nhan: "Chỉ kỷ luật còn hiệu lực",
      },
    ],
    luocDo: z
      .object({
        id: z.literal("nam_ky_luat"),
        tu_nam: nam.optional(),
        den_nam: nam.optional(),
        con_hieu_luc: z.boolean().optional(),
      })
      .strict()
      .refine(tuDenNamHopLe, '"tu_nam" không được lớn hơn "den_nam"'),
    bienDich(d) {
      // const ds = ["kl.quan_nhan_id = q.id", "kl.loai = 'ky_luat'"];
      const ds = ["kl.loai ='ky_luat'"];
      const tham = [];
      if (d.tu_nam !== undefined) {
        ds.push("kl.thoi_diem_nam >= ?");
        tham.push(d.tu_nam);
      }
      if (d.den_nam !== undefined) {
        ds.push("kl.thoi_diem_nam <= ?");
        tham.push(d.den_nam);
      }
      if (d.con_hieu_luc === true) {
        ds.push("kl.con_hieu_luc = 1");
      }
      // return {
      //   sql:
      //     "EXISTS (SELECT 1 FROM ky_luat_tien_an_tien_su kl WHERE " +
      //     ds.join(" AND ") +
      //     ")",
      //   tham,
      // };
      return {
        sql:
          "q.id IN (SELECT kl.quan_nhan_id FROM ky_luat_tien_an_tien_su kl WHERE " +
          ds.join(" AND ") +
          ")",
        tham,
      };
    },
  },

  trinh_do: {
    thamSo: [
      {
        ten: "ids",
        kieu: "danh_muc",
        danhMuc: "hoc_ham_hoc_vi",
        nhieu: true,
        batBuoc: true,
        nhan: "Học hàm, học vị cao nhất",
      },
    ],
    luocDo: z.object({ id: z.literal("trinh_do"), ids: danhSachId }).strict(),
    bienDich: (d) => ({
      sql: "q.hoc_ham_hoc_vi_cao_nhat_id IN (" + dauHoi(d.ids.length) + ")",
      tham: d.ids,
    }),
  },
};

const laDoiTuong = (x) =>
  x !== null && typeof x === "object" && !Array.isArray(x);
const loiLoc = (thongBao, them = {}) =>
  new LoiNghiepVu(thongBao, 400, Object.assign({ ma: "LOC_SAI" }, them));

// Bien dich bieu thuc loc. kiemTraQuyen(id) phai NEM loi 403 neu tai khoan khong duoc dung bo loc "id".
// Thu tu kiem tra cho tung dieu kien: bo loc co ton tai -> QUYEN -> tham so (nguoi khong co quyen luon nhan 403, khong biet tham so dung hay sai).
// nc = { db, homNay: yyyy-mm-dd, idCoMat: id danh muc "Co mat" hoac null }
// Tra ve { sql, tham, dsBoLoc }; sql la '' neu khong co dieu kien.
function bienDichBieuThuc(bieuThuc, nc, kiemTraQuyen) {
  const dsBoLoc = [];
  let soDieuKien = 0;

  function don(d) {
    if (!laDoiTuong(d) || typeof d.id !== "string") {
      throw loiLoc(
        'Mỗi điều kiện lọc phải là một đối tượng có "id" của bộ lọc (nhóm chỉ được lồng một cấp)',
      );
    }
    const dn = Object.prototype.hasOwnProperty.call(CAC_BO_LOC, d.id)
      ? CAC_BO_LOC[d.id]
      : null;
    if (!dn) {
      throw loiLoc("Bộ lọc không tồn tại: " + d.id.slice(0, 40), {
        ma: "LOC_KHONG_CO",
      });
    }
    soDieuKien += 1;
    if (soDieuKien > TOI_DA_DIEU_KIEN) {
      throw loiLoc("Tối đa " + TOI_DA_DIEU_KIEN + " điều kiện lọc mỗi lần");
    }
    kiemTraQuyen(d.id);
    const kq = dn.luocDo.safeParse(d);
    if (!kq.success) {
      const truong = [
        ...new Set(kq.error.issues.map((v) => v.path.join(".") || "(chung)")),
      ].join(", ");
      throw loiLoc(
        'Tham số của bộ lọc "' + d.id + '" không hợp lệ (' + truong + ")",
        { boLoc: d.id },
      );
    }
    if (!dsBoLoc.includes(d.id)) {
      dsBoLoc.push(d.id);
    }
    const kqSql = dn.bienDich(kq.data, nc);
    return { sql: "(" + kqSql.sql + ")", tham: kqSql.tham };
  }

  function toanTu(noi) {
    if (noi === undefined || noi === "va") {
      return " AND ";
    }
    if (noi === "hoac") {
      return " OR ";
    }
    throw loiLoc('"noi" chỉ nhận "va" hoặc "hoac"');
  }

  function gop(ds, noi) {
    const sql = ds.map((x) => x.sql);
    return {
      sql: sql.length === 1 ? sql[0] : "(" + sql.join(toanTu(noi)) + ")",
      tham: ds.flatMap((x) => x.tham),
    };
  }

  if (
    !laDoiTuong(bieuThuc) ||
    !Array.isArray(bieuThuc.dieuKien) ||
    bieuThuc.dieuKien.length === 0
  ) {
    throw loiLoc('Biểu thức lọc phải có mảng "dieuKien" không rỗng');
  }
  if (bieuThuc.dieuKien.length > TOI_DA_DIEU_KIEN) {
    throw loiLoc("Tối đa " + TOI_DA_DIEU_KIEN + " điều kiện lọc mỗi lần");
  }
  const cacPhan = bieuThuc.dieuKien.map((x) => {
    if (laDoiTuong(x) && x.id === undefined && Array.isArray(x.dieuKien)) {
      if (x.dieuKien.length === 0 || x.dieuKien.length > TOI_DA_DIEU_KIEN) {
        throw loiLoc(
          "Nhóm điều kiện phải có từ 1 đến " + TOI_DA_DIEU_KIEN + " điều kiện",
        );
      }
      return gop(
        x.dieuKien.map((c) => don(c)),
        x.noi,
      );
    }
    return don(x);
  });
  const ketQua = gop(cacPhan, bieuThuc.noi);
  return { sql: ketQua.sql, tham: ketQua.tham, dsBoLoc };
}

module.exports = { CAC_BO_LOC, bienDichBieuThuc, TOI_DA_DIEU_KIEN };
