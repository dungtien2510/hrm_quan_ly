'use strict';
// Mo-dun "quy-tac": quan ly bang quy_tac (nghi huu, phep nam, ngay di duong) - CHI admin - va cac API goi y.
//   GET    /api/quy-tac/dinh-nghia          loai quy tac, cac truong dieu kien / ket qua (giao dien tu ve form)
//   GET    /api/quy-tac                     danh sach quy tac
//   POST   /api/quy-tac                     them
//   PUT    /api/quy-tac/:id                 sua (thay toan bo noi dung)
//   DELETE /api/quy-tac/:id                 xoa
//   GET    /api/quy-tac/xuat-excel          xuat bang quy tac ra Excel de nguoi phu trach chinh sach ra soat
//   GET    /api/quy-tac/goi-y-phep          ?quan_nhan_id=&tu_ngay=dd/mm/yyyy[&den_ngay=][&khoang_cach_km=]  goi y phep + so ngay da nghi
//   GET    /api/quy-tac/nghi-huu?so_thang=  danh sach sap nghi huu + nguoi chua xac dinh duoc ngay nghi huu
// Logic tinh nam trong ./bo-may.js. Khong co con so tuoi nghi huu / so ngay phep nao trong ma.
const { z } = require('zod');
const ExcelJS = require('exceljs');
const { chuanHoaNgayDu } = require('../../../shared/ngay-chuoi.js');
const { ngayDuSangHienThi } = require('../../../shared/bieu-mau.js');
const { phanTich, guiLoiDuLieu, boc, LoiNghiepVu } = require('../tai-khoan/tien-ich');
const { LOAI_QUY_TAC, CACH_TINH, luocDoDieuKien, luocDoKetQua, tongHopSapNghiHuu, kiemTraLechGoiYPhep } = require('./bo-may');

const NHAN_LOAI = { nghi_huu: 'Nghỉ hưu', phep_nam: 'Phép năm', ngay_di_duong: 'Ngày đi đường' };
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
  nam_cong_tac_tu: { kieu: 'so', nhan: 'Số năm công tác từ (năm tròn, gồm)' },
  nam_cong_tac_den: { kieu: 'so', nhan: 'Số năm công tác đến (năm tròn, gồm)' },
  khoang_cach_tu: { kieu: 'so', nhan: 'Khoảng cách từ (km, gồm)' },
  khoang_cach_den: { kieu: 'so', nhan: 'Khoảng cách đến (km, gồm)' },
};
const DIEU_KIEN_THEO_LOAI = {
  nghi_huu: ['gioi_tinh', 'quan_ham_ids', 'chuc_vu_ids', 'nam_sinh_tu', 'nam_sinh_den'],
  phep_nam: ['gioi_tinh', 'quan_ham_ids', 'chuc_vu_ids', 'nam_cong_tac_tu', 'nam_cong_tac_den'],
  ngay_di_duong: ['quan_ham_ids', 'chuc_vu_ids', 'khoang_cach_tu', 'khoang_cach_den'],
};
const KET_QUA_THEO_LOAI = {
  nghi_huu: [
    { ten: 'tuoi_nam', kieu: 'so', nhan: 'Tuổi nghỉ hưu: số năm', batBuoc: true },
    { ten: 'tuoi_thang', kieu: 'so', nhan: 'Tuổi nghỉ hưu: số tháng lẻ (0 đến 11)' },
    { ten: 'cach_tinh', kieu: 'chon', nhan: 'Cách tính ngày nghỉ hưu', luaChon: CACH_TINH.map((ma) => ({ ma, nhan: NHAN_CACH_TINH[ma] })) },
  ],
  phep_nam: [{ ten: 'so_ngay', kieu: 'so', nhan: 'Số ngày phép năm', batBuoc: true }],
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

  // Xuat bang quy tac: mot dong mot quy tac, moi dieu kien mot cot, de nguoi phu trach chinh sach doi chieu voi van ban goc.
  router.get(
    '/xuat-excel',
    chiAdmin,
    boc(async (req, res) => {
      const tenDm = {};
      for (const d of db.prepare("SELECT id, ten FROM danh_muc WHERE loai IN ('quan_ham', 'chuc_vu')").all()) {
        tenDm[d.id] = d.ten;
      }
      const dsTen = (ids) => (ids || []).map((id) => tenDm[id] || '#' + id).join(', ');
      const wb = new ExcelJS.Workbook();
      wb.creator = 'Phan mem quan ly quan nhan';
      wb.created = new Date();
      const ws = wb.addWorksheet('quy_tac');
      const cot = [
        ['ID', 8], ['Loại', 16], ['Tên quy tắc', 40], ['Căn cứ', 40], ['Giới tính', 11], ['Quân hàm', 30], ['Chức vụ', 30],
        ['Năm sinh từ', 12], ['Năm sinh đến', 12], ['Năm công tác từ', 14], ['Năm công tác đến', 14], ['Khoảng cách từ (km)', 16], ['Khoảng cách đến (km)', 16],
        ['Kết quả', 44], ['Hiệu lực từ', 13], ['Hiệu lực đến', 13], ['Đang dùng', 11],
      ];
      ws.columns = cot.map(([tieuDe, rong]) => ({ header: tieuDe, width: rong }));
      ws.getRow(1).font = { bold: true };
      ws.getRow(1).alignment = { wrapText: true, vertical: 'middle' };
      ws.views = [{ state: 'frozen', ySplit: 1 }];
      const hang = db.prepare('SELECT * FROM quy_tac ORDER BY loai, id').all().map(hienThiQuyTac);
      for (const q of hang) {
        const dk = q.dieu_kien;
        const kq = q.ket_qua;
        const ketQua = q.loai === 'nghi_huu'
          ? kq.tuoi_nam + ' năm ' + (kq.tuoi_thang || 0) + ' tháng; ' + (NHAN_CACH_TINH[kq.cach_tinh || 'ngay_du_tuoi'])
          : kq.so_ngay + ' ngày';
        ws.addRow([
          q.id, NHAN_LOAI[q.loai], q.ten, q.can_cu || '', dk.gioi_tinh === 'nam' ? 'Nam' : dk.gioi_tinh === 'nu' ? 'Nữ' : '',
          dsTen(dk.quan_ham_ids), dsTen(dk.chuc_vu_ids), dk.nam_sinh_tu ?? '', dk.nam_sinh_den ?? '', dk.nam_cong_tac_tu ?? '', dk.nam_cong_tac_den ?? '',
          dk.khoang_cach_tu ?? '', dk.khoang_cach_den ?? '', ketQua, ngayDuSangHienThi(q.hieu_luc_tu), ngayDuSangHienThi(q.hieu_luc_den), q.dang_dung ? 'Có' : 'Không',
        ]);
      }
      const gc = wb.addWorksheet('ghi_chu');
      gc.getColumn(1).width = 110;
      [
        'GHI CHÚ ĐỂ RÀ SOÁT BẢNG QUY TẮC',
        '1. Các điều kiện trong một dòng được nối bằng "và"; ô trống = không ràng buộc.',
        '2. Khoảng "từ - đến" tính CẢ HAI ĐẦU. Hai quy tắc cùng loại có khoảng chạm nhau (vd đến 4 và từ 4) sẽ cùng khớp và phần mềm báo mâu thuẫn.',
        '3. Số năm công tác tính theo NĂM TRÒN, từ ngày bắt đầu tính thâm niên trong hồ sơ đến ngày bắt đầu đợt phép.',
        '4. Chọn quy tắc còn hiệu lực: nghỉ hưu theo ngày hôm nay; phép năm và ngày đi đường theo ngày bắt đầu đợt phép.',
        '5. Không có quy tắc khớp thì phần mềm báo "chưa có quy tắc" chứ không tự đoán.',
        '6. Căn cứ chỉ là chuỗi do người nhập ghi lại; phần mềm không đối chiếu với văn bản gốc. Cần người phụ trách chính sách đối chiếu.',
      ].forEach((dong, i) => {
        gc.addRow([dong]).getCell(1).alignment = { wrapText: true };
        if (i === 0) {
          gc.getRow(1).font = { bold: true };
        }
      });
      const buf = await wb.xlsx.writeBuffer();
      nhatKy(req, 'xuat_quy_tac', null, { dinhDang: 'xlsx', soDong: hang.length });
      res.set({
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': 'attachment; filename="bang-quy-tac.xlsx"',
        'Cache-Control': 'no-store',
      });
      res.send(Buffer.from(buf));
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
      const kq = kiemTraLechGoiYPhep(db, { quanNhanId: q.quan_nhan_id, tuNgay: tu, denNgay: den, khoangCachKm: km, boQuaDongId: q.bo_qua_dong === undefined ? null : q.bo_qua_dong });
      if (!kq) {
        throw new LoiNghiepVu('Không tìm thấy hồ sơ', 404);
      }
      res.json({ ...kq, canLyDo: kq.coGoiY && kq.lech });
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
