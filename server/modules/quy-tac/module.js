'use strict';
// Mo-dun "quy-tac": quan ly bang quy_tac (nghi huu, phep nam, ngay di duong) - CHI admin - va cac API goi y.
//   GET    /api/quy-tac/dinh-nghia          loai quy tac, cac truong dieu kien / ket qua (giao dien tu ve form)
//   GET    /api/quy-tac                     danh sach quy tac
//   POST   /api/quy-tac                     them
//   PUT    /api/quy-tac/:id                 sua (thay toan bo noi dung)
//   DELETE /api/quy-tac/:id                 xoa
//   GET    /api/quy-tac/goi-y-phep          ?quan_nhan_id=&tu_ngay=dd/mm/yyyy[&den_ngay=][&khoang_cach_km=][&vung_dong_quan=1]  goi y phep, phep da di, con lai, vuot hay khong
//   GET    /api/quy-tac/nghi-huu?so_thang=  danh sach sap nghi huu + nguoi chua xac dinh duoc ngay nghi huu
// Logic tinh nam trong ./bo-may.js. Khong co con so tuoi nghi huu / so ngay phep nao trong ma.
const { z } = require('zod');
const { chuanHoaNgayDu } = require('../../../shared/ngay-chuoi.js');
const { phanTich, guiLoiDuLieu, boc, LoiNghiepVu } = require('../tai-khoan/tien-ich');
const {
  LOAI_QUY_TAC, CACH_TINH, MA_DOI_TUONG_TINH_THANG, luocDoDieuKien, luocDoKetQua, tongHopSapNghiHuu, kiemTraQuyPhep, kiemTraDoiTuongThamNien,
} = require('./bo-may');

const NHAN_LOAI = { nghi_huu: 'Nghỉ hưu', phep_nam: 'Nghỉ phép', ngay_di_duong: 'Ngày đi đường' };
const NHAN_CACH_TINH = {
  ngay_du_tuoi: 'Đúng ngày đủ tuổi (theo ngày sinh)',
  dau_thang_sau: 'Ngày 1 của tháng sau tháng đủ tuổi',
  cuoi_thang: 'Ngày cuối của tháng đủ tuổi',
};
const TRUONG_DIEU_KIEN = {
  gioi_tinh: { kieu: 'chon', nhan: 'Giới tính', luaChon: [{ ma: 'nam', nhan: 'Nam' }, { ma: 'nu', nhan: 'Nữ' }] },
  quan_ham_ids: { kieu: 'danh_muc', danhMuc: 'quan_ham', nhan: 'Quân hàm (chọn nhiều)' },
  chuc_vu_ids: { kieu: 'danh_muc', danhMuc: 'chuc_vu', nhan: 'Chức vụ (chọn nhiều)' },
  nam_sinh_tu: { kieu: 'so', nhan: 'Năm sinh từ (gồm)' },
  nam_sinh_den: { kieu: 'so', nhan: 'Năm sinh đến (gồm)' },
  doi_tuong_ids: { kieu: 'danh_muc', danhMuc: 'nhom_doi_tuong', nhan: 'Đối tượng (chọn nhiều)' },
  nam_cong_tac_tu: { kieu: 'so', nhan: 'Số năm công tác từ (năm tròn, gồm)' },
  nam_cong_tac_den: { kieu: 'so', nhan: 'Số năm công tác đến (năm tròn, gồm)' },
  thang_cong_tac_tu: { kieu: 'so', nhan: 'Số tháng công tác từ (tháng tròn, gồm)' },
  thang_cong_tac_den: { kieu: 'so', nhan: 'Số tháng công tác đến (tháng tròn, gồm)' },
  vung_dong_quan: {
    kieu: 'logic',
    nhan: 'Đóng quân ở vùng sâu, vùng xa, vùng biên giới',
    luaChon: [{ ma: 'co', nhan: 'Có' }, { ma: 'khong', nhan: 'Không' }],
  },
  khoang_cach_tu: { kieu: 'so', nhan: 'Khoảng cách từ nơi đóng quân đến nơi nghỉ phép: từ (km, gồm)' },
  khoang_cach_den: { kieu: 'so', nhan: 'Khoảng cách từ nơi đóng quân đến nơi nghỉ phép: đến (km, gồm)' },
};
const DIEU_KIEN_THEO_LOAI = {
  nghi_huu: ['gioi_tinh', 'quan_ham_ids', 'chuc_vu_ids', 'nam_sinh_tu', 'nam_sinh_den'],
  phep_nam: ['doi_tuong_ids', 'gioi_tinh', 'nam_cong_tac_tu', 'nam_cong_tac_den', 'thang_cong_tac_tu', 'thang_cong_tac_den'],
  ngay_di_duong: ['doi_tuong_ids', 'vung_dong_quan', 'khoang_cach_tu', 'khoang_cach_den'],
};
const KET_QUA_THEO_LOAI = {
  nghi_huu: [
    { ten: 'tuoi_nam', kieu: 'so', nhan: 'Tuổi nghỉ hưu: số năm', batBuoc: true },
    { ten: 'tuoi_thang', kieu: 'so', nhan: 'Tuổi nghỉ hưu: số tháng lẻ (0 đến 11)' },
    { ten: 'cach_tinh', kieu: 'chon', nhan: 'Cách tính ngày nghỉ hưu', luaChon: CACH_TINH.map((ma) => ({ ma, nhan: NHAN_CACH_TINH[ma] })) },
  ],
  phep_nam: [{ ten: 'so_ngay', kieu: 'so', nhan: 'Số ngày nghỉ phép năm', batBuoc: true }],
  ngay_di_duong: [{ ten: 'so_ngay', kieu: 'so', nhan: 'Số ngày đi đường', batBuoc: true }],
};

const luocDoQuyTac = z
  .object({
    loai: z.enum(LOAI_QUY_TAC),
    ten: z.string().trim().min(1).max(200),
    can_cu: z.string().trim().max(500).nullable().optional(),
    dieu_kien: z.record(z.string(), z.unknown()).default({}),
    ket_qua: z.record(z.string(), z.unknown()),
    hieu_luc_tu: z.string().max(20).nullable().optional(),
    hieu_luc_den: z.string().max(20).nullable().optional(),
    dang_dung: z.boolean().optional(),
  })
  .strict();

const luocDoGoiY = z
  .object({
    quan_nhan_id: z.coerce.number().int().min(1),
    tu_ngay: z.string().max(20),
    den_ngay: z.string().max(20).optional(),
    khoang_cach_km: z.string().max(20).optional(),
    vung_dong_quan: z.enum(['0', '1']).optional(),
    bo_qua_dong: z.coerce.number().int().min(1).optional(),
  })
  .strict();
const luocDoNghiHuu = z.object({ so_thang: z.coerce.number().int().min(1).max(120) }).strict();

function moTaLoiZod(loi) {
  return loi.issues
    .map((v) => (v.code === 'unrecognized_keys' ? 'không dùng được cho loại này: ' + v.keys.join(', ') : (v.path.length > 0 ? v.path.join('.') + ': ' : '') + v.message))
    .join('; ');
}

function docNgay(giaTri, ten) {
  if (giaTri === undefined || giaTri === null || String(giaTri).trim() === '') {
    return null;
  }
  try {
    return chuanHoaNgayDu(String(giaTri).trim());
  } catch (e) {
    throw new LoiNghiepVu(ten + ': ' + e.message);
  }
}

function dangKyQuyTac(router, boiCanh) {
  const { db, xacThuc, ghiNhatKy } = boiCanh;
  const chiAdmin = xacThuc.yeuCauAdmin;

  const nhatKy = (req, hanhDong, id, chiTiet) =>
    ghiNhatKy({
      taiKhoanId: req.nguoiDung.id,
      tenDangNhap: req.nguoiDung.tenDangNhap,
      hanhDong,
      doiTuong: 'quy_tac',
      doiTuongId: id,
      chiTiet,
      may: xacThuc.layDiaChi(req),
    });

  function kiemTraDanhMuc(loai, ids, nhan) {
    const duy = [...new Set(ids)];
    const co = db.prepare('SELECT id FROM danh_muc WHERE loai = ? AND id IN (' + duy.map(() => '?').join(', ') + ')').all(loai, ...duy);
    if (co.length !== duy.length) {
      throw new LoiNghiepVu(nhan + ': có mục không có trong danh mục');
    }
  }

  // Kiem tra toan bo noi dung mot quy tac; tra ve cac cot san sang ghi vao bang.
  function chuanBi(d) {
    const dk = luocDoDieuKien(d.loai).safeParse(d.dieu_kien);
    if (!dk.success) {
      throw new LoiNghiepVu('Điều kiện không hợp lệ (' + moTaLoiZod(dk.error) + ')');
    }
    const kq = luocDoKetQua(d.loai).safeParse(d.ket_qua);
    if (!kq.success) {
      throw new LoiNghiepVu('Kết quả không hợp lệ (' + moTaLoiZod(kq.error) + ')');
    }
    if (dk.data.doi_tuong_ids) {
      kiemTraDanhMuc('nhom_doi_tuong', dk.data.doi_tuong_ids, 'Đối tượng');
    }
    if (d.loai === 'phep_nam') {
      const hsq = db.prepare("SELECT id FROM danh_muc WHERE loai = 'nhom_doi_tuong' AND ma = ?").get(MA_DOI_TUONG_TINH_THANG);
      const loiDt = kiemTraDoiTuongThamNien(dk.data, hsq ? hsq.id : null);
      if (loiDt) {
        throw new LoiNghiepVu(loiDt);
      }
    }
    if (dk.data.quan_ham_ids) {
      kiemTraDanhMuc('quan_ham', dk.data.quan_ham_ids, 'Quân hàm');
    }
    if (dk.data.chuc_vu_ids) {
      kiemTraDanhMuc('chuc_vu', dk.data.chuc_vu_ids, 'Chức vụ');
    }
    const tu = docNgay(d.hieu_luc_tu, 'Hiệu lực từ');
    const den = docNgay(d.hieu_luc_den, 'Hiệu lực đến');
    if (tu && den && den < tu) {
      throw new LoiNghiepVu('"Hiệu lực đến" không được trước "hiệu lực từ"');
    }
    return {
      loai: d.loai,
      ten: d.ten,
      can_cu: d.can_cu || null,
      dieu_kien: JSON.stringify(dk.data),
      ket_qua: JSON.stringify(kq.data),
      hieu_luc_tu: tu,
      hieu_luc_den: den,
      dang_dung: d.dang_dung === false ? 0 : 1,
    };
  }

  function layQuyTac(chuoiId) {
    const id = Number(chuoiId);
    if (!Number.isInteger(id) || id < 1) {
      throw new LoiNghiepVu('Mã quy tắc không hợp lệ');
    }
    const hang = db.prepare('SELECT * FROM quy_tac WHERE id = ?').get(id);
    if (!hang) {
      throw new LoiNghiepVu('Không tìm thấy quy tắc', 404);
    }
    return hang;
  }

  const hienThiQuyTac = (h) => ({
    id: h.id,
    loai: h.loai,
    ten: h.ten,
    can_cu: h.can_cu,
    dieu_kien: JSON.parse(h.dieu_kien),
    ket_qua: JSON.parse(h.ket_qua),
    hieu_luc_tu: h.hieu_luc_tu,
    hieu_luc_den: h.hieu_luc_den,
    dang_dung: h.dang_dung === 1,
  });

  router.get('/dinh-nghia', chiAdmin, (req, res) => {
    res.json({
      maDoiTuongTinhThang: MA_DOI_TUONG_TINH_THANG, // nhom nay tinh cong tac theo THANG; cac nhom khac theo NAM
      loai: LOAI_QUY_TAC.map((ma) => ({
        ma,
        nhan: NHAN_LOAI[ma],
        dieuKien: DIEU_KIEN_THEO_LOAI[ma].map((ten) => ({ ten, ...TRUONG_DIEU_KIEN[ten] })),
        ketQua: KET_QUA_THEO_LOAI[ma],
      })),
    });
  });

  router.get('/', chiAdmin, (req, res) => {
    res.json({ quyTac: db.prepare('SELECT * FROM quy_tac ORDER BY loai, id').all().map(hienThiQuyTac) });
  });

  router.post(
    '/',
    chiAdmin,
    boc(async (req, res) => {
      const goi = phanTich(luocDoQuyTac, req.body);
      if (!goi.ok) {
        guiLoiDuLieu(res, goi.truong);
        return;
      }
      const c = chuanBi(goi.du);
      const id = Number(
        db
          .prepare('INSERT INTO quy_tac (loai, ten, can_cu, dieu_kien, ket_qua, hieu_luc_tu, hieu_luc_den, dang_dung) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .run(c.loai, c.ten, c.can_cu, c.dieu_kien, c.ket_qua, c.hieu_luc_tu, c.hieu_luc_den, c.dang_dung).lastInsertRowid
      );
      nhatKy(req, 'them_quy_tac', id, { loai: c.loai, ten: c.ten });
      res.status(201).json({ id });
    })
  );

  router.put(
    '/:id',
    chiAdmin,
    boc(async (req, res) => {
      const cu = layQuyTac(req.params.id);
      const goi = phanTich(luocDoQuyTac, req.body);
      if (!goi.ok) {
        guiLoiDuLieu(res, goi.truong);
        return;
      }
      const c = chuanBi(goi.du);
      db.prepare(
        "UPDATE quy_tac SET loai = ?, ten = ?, can_cu = ?, dieu_kien = ?, ket_qua = ?, hieu_luc_tu = ?, hieu_luc_den = ?, dang_dung = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?"
      ).run(c.loai, c.ten, c.can_cu, c.dieu_kien, c.ket_qua, c.hieu_luc_tu, c.hieu_luc_den, c.dang_dung, cu.id);
      nhatKy(req, 'sua_quy_tac', cu.id, { loai: c.loai, ten: c.ten });
      res.json({ ok: true });
    })
  );

  router.delete(
    '/:id',
    chiAdmin,
    boc(async (req, res) => {
      const cu = layQuyTac(req.params.id);
      db.prepare('DELETE FROM quy_tac WHERE id = ?').run(cu.id);
      nhatKy(req, 'xoa_quy_tac', cu.id, { loai: cu.loai, ten: cu.ten });
      res.json({ ok: true });
    })
  );

  router.get(
    '/goi-y-phep',
    chiAdmin,
    boc(async (req, res) => {
      const goi = phanTich(luocDoGoiY, req.query);
      if (!goi.ok) {
        guiLoiDuLieu(res, goi.truong);
        return;
      }
      const q = goi.du;
      const tu = docNgay(q.tu_ngay, 'Từ ngày');
      const den = docNgay(q.den_ngay, 'Đến ngày');
      if (!tu) {
        throw new LoiNghiepVu('Cần nhập "từ ngày"');
      }
      if (den && den < tu) {
        throw new LoiNghiepVu('"Đến ngày" không được trước "từ ngày"');
      }
      let km = null;
      if (q.khoang_cach_km !== undefined && q.khoang_cach_km.trim() !== '') {
        km = Number(q.khoang_cach_km.trim().replace(',', '.'));
        if (!Number.isFinite(km) || km < 0 || km > 100000) {
          throw new LoiNghiepVu('Khoảng cách phải là số km hợp lệ');
        }
      }
      const kq = kiemTraQuyPhep(db, {
        quanNhanId: q.quan_nhan_id,
        tuNgay: tu,
        denNgay: den,
        khoangCachKm: km,
        vungDongQuan: q.vung_dong_quan === '1',
        boQuaDongId: q.bo_qua_dong === undefined ? null : q.bo_qua_dong,
      });
      if (!kq) {
        throw new LoiNghiepVu('Không tìm thấy hồ sơ', 404);
      }
      res.json(kq);
    })
  );

  router.get(
    '/nghi-huu',
    chiAdmin,
    boc(async (req, res) => {
      const goi = phanTich(luocDoNghiHuu, req.query);
      if (!goi.ok) {
        guiLoiDuLieu(res, goi.truong);
        return;
      }
      res.json(tongHopSapNghiHuu(db, goi.du.so_thang));
    })
  );
}

module.exports = {
  ten: 'quy-tac',
  migrations: null,
  dangKyRoute: dangKyQuyTac,
  muc: [],
  boLoc: [],
  baoCao: [],
  xuat: [],
  menu: [],
};
