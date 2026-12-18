'use strict';
// bo-may.js: bo may "quy tac" cho nghi huu, phep nam va ngay di duong.
// KHONG co con so tuoi nghi huu hay so ngay phep nao trong ma: moi con so nam trong bang quy_tac do admin nhap
// (can cu: Luat so 52/2024/QH15, Thong tu so 56/2025/TT-BQP - chi la chuoi admin ghi lai). Phan mem chi GOI Y va CANH BAO.
// Cac so con lai trong file nay (vd toi da 120 nam, 366 ngay) chi la GIOI HAN KY THUAT de chan nhap sai, khong phai quy dinh phap luat.
//
// Mot quy tac = { loai, dieu_kien (JSON), ket_qua (JSON), hieu_luc_tu, hieu_luc_den }. Dieu kien khong co thi khong rang buoc.
// Cac dieu kien duoc NOI bang "va". Khoang "tu - den" tinh CA HAI DAU (gom ca tu va den):
//   - nam cong tac: so nam TRON tu ngay bat dau tinh tham nien den ngay tham chieu.
//   - thang cong tac: so THANG tron cung cach tinh (dung cho ha si quan, binh si thay cho so nam).
//   - doi tuong: nhom doi tuong cua quan nhan (si quan, quan nhan chuyen nghiep, cong nhan - vien chuc quoc phong, ha si quan - binh si;
//     danh muc sua duoc). Quan nhan chua khai doi tuong thi quy tac can doi tuong bao "thieu du lieu", khong doan.
//   - vung dong quan: dot phep nay co "dong quan o vung sau, vung xa, vung bien gioi" hay khong (nhap luc dang ky, khong luu ho so).
//   - khoang cach: km (so thap phan duoc).
// Ngay tham chieu de chon quy tac con hieu luc: nghi huu = hom nay; phep nam va ngay di duong = ngay bat dau dot phep.
// Ket qua chon quy tac: ok | chua_co_quy_tac | mau_thuan (nhieu quy tac cung khop) | thieu_du_lieu (khong du thong tin de ket luan).
const { z } = require('zod');
const { tinhTuoi, ngayDuongLich } = require('../../../shared/ngay-chuoi.js');

const LOAI_QUY_TAC = ['nghi_huu', 'phep_nam', 'ngay_di_duong'];
const CACH_TINH = ['ngay_du_tuoi', 'dau_thang_sau', 'cuoi_thang'];
const MA_TRANG_THAI_NGHI_PHEP = 'nghi_phep'; // ma cua trang thai "Nghi phep" trong danh_muc (loai trang_thai)
// Ma (khong phai con so) cua nhom "Ha si quan, binh si" trong danh_muc loai nhom_doi_tuong: nhom nay tinh cong tac theo THANG.
const MA_DOI_TUONG_TINH_THANG = 'hsq_bs';

// ---------- Kiem tra noi dung quy tac (dieu kien, ket qua) ----------
const danhSachId = z.array(z.number().int().min(1)).min(1).max(100);
const namSinh = z.number().int().min(1900).max(2200);
const soNam = z.number().int().min(0).max(80);
const soThangCT = z.number().int().min(0).max(1200);
const soKm = z.number().min(0).max(100000);
const tuDenHopLe = (d, tu, den) => d[tu] === undefined || d[den] === undefined || d[tu] <= d[den];

const coKhoa = (d, ...ks) => ks.some((k) => d[k] !== undefined);

function luocDoDieuKien(loai) {
  const phan = {};
  if (loai === 'nghi_huu') {
    phan.quan_ham_ids = danhSachId.optional();
    phan.chuc_vu_ids = danhSachId.optional();
    phan.gioi_tinh = z.enum(['nam', 'nu']).optional();
    phan.nam_sinh_tu = namSinh.optional();
    phan.nam_sinh_den = namSinh.optional();
  } else if (loai === 'phep_nam') {
    phan.doi_tuong_ids = danhSachId.optional();
    phan.gioi_tinh = z.enum(['nam', 'nu']).optional();
    phan.nam_cong_tac_tu = soNam.optional();
    phan.nam_cong_tac_den = soNam.optional();
    phan.thang_cong_tac_tu = soThangCT.optional();
    phan.thang_cong_tac_den = soThangCT.optional();
  } else if (loai === 'ngay_di_duong') {
    phan.doi_tuong_ids = danhSachId.optional();
    phan.vung_dong_quan = z.boolean().optional();
    phan.khoang_cach_tu = soKm.optional();
    phan.khoang_cach_den = soKm.optional();
  } else {
    throw new Error('Loai quy tac khong ton tai: ' + loai);
  }
  return z
    .object(phan)
    .strict()
    .refine((d) => tuDenHopLe(d, 'nam_sinh_tu', 'nam_sinh_den'), '"Năm sinh từ" không được lớn hơn "đến"')
    .refine((d) => tuDenHopLe(d, 'nam_cong_tac_tu', 'nam_cong_tac_den'), '"Số năm công tác từ" không được lớn hơn "đến"')
    .refine((d) => tuDenHopLe(d, 'thang_cong_tac_tu', 'thang_cong_tac_den'), '"Số tháng công tác từ" không được lớn hơn "đến"')
    .refine((d) => tuDenHopLe(d, 'khoang_cach_tu', 'khoang_cach_den'), '"Khoảng cách từ" không được lớn hơn "đến"')
    .refine(
      (d) => !(coKhoa(d, 'nam_cong_tac_tu', 'nam_cong_tac_den') && coKhoa(d, 'thang_cong_tac_tu', 'thang_cong_tac_den')),
      'Chỉ dùng "số năm công tác" hoặc "số tháng công tác", không dùng cả hai'
    );
}

// Rang buoc giua "doi tuong" va cach tinh cong tac cua quy tac phep nam (can biet id nhom ha si quan, binh si; idHsq null = chua co nhom do).
// Tra ve cau thong bao loi hoac null. Ha si quan, binh si tinh theo THANG; cac doi tuong khac tinh theo NAM.
function kiemTraDoiTuongThamNien(dk, idHsq) {
  const ids = dk.doi_tuong_ids;
  const coHsq = idHsq !== null && idHsq !== undefined && Array.isArray(ids) && ids.includes(idHsq);
  const chiHsq = coHsq && ids.length === 1;
  if (coHsq && !chiHsq) {
    return 'Hạ sĩ quan, binh sĩ tính công tác theo số THÁNG còn các đối tượng khác theo số NĂM: hãy tạo quy tắc riêng cho hạ sĩ quan, binh sĩ';
  }
  if (chiHsq && coKhoa(dk, 'nam_cong_tac_tu', 'nam_cong_tac_den')) {
    return 'Quy tắc dành cho hạ sĩ quan, binh sĩ dùng "số tháng công tác", không dùng "số năm công tác"';
  }
  if (!chiHsq && coKhoa(dk, 'thang_cong_tac_tu', 'thang_cong_tac_den')) {
    return '"Số tháng công tác" chỉ dùng cho quy tắc dành riêng cho hạ sĩ quan, binh sĩ';
  }
  return null;
}

function luocDoKetQua(loai) {
  if (loai === 'nghi_huu') {
    return z
      .object({
        tuoi_nam: z.number().int().min(0).max(120),
        tuoi_thang: z.number().int().min(0).max(11).optional(),
        cach_tinh: z.enum(CACH_TINH).optional(),
      })
      .strict();
  }
  if (loai === 'phep_nam' || loai === 'ngay_di_duong') {
    return z.object({ so_ngay: z.number().min(0).max(366) }).strict();
  }
  throw new Error('Loai quy tac khong ton tai: ' + loai);
}

// ---------- Ngay thang (ISO yyyy-mm-dd) ----------
const hai = (so) => String(so).padStart(2, '0');
const soNgayTrongThang = (nam, thang) => new Date(Date.UTC(nam, thang, 0)).getUTCDate();

// Cong soThang thang; ngay vuot qua cuoi thang thi lui ve ngay cuoi thang (31/01 + 1 thang = 28 hoac 29/02).
function congThang(iso, soThang) {
  const [n, t, d] = iso.split('-').map(Number);
  const tong = n * 12 + (t - 1) + soThang;
  const namMoi = Math.floor(tong / 12);
  const thangMoi = (tong % 12) + 1;
  return namMoi + '-' + hai(thangMoi) + '-' + hai(Math.min(d, soNgayTrongThang(namMoi, thangMoi)));
}
const cuoiThang = (iso) => {
  const [n, t] = iso.split('-').map(Number);
  return n + '-' + hai(t) + '-' + hai(soNgayTrongThang(n, t));
};
const dauThangSau = (iso) => congThang(iso.slice(0, 7) + '-01', 1);
const MOT_NGAY = 86400000;
const epoch = (iso) => {
  const [n, t, d] = iso.split('-').map(Number);
  return Date.UTC(n, t - 1, d);
};
const soNgayGiua = (tu, den) => Math.round((epoch(den) - epoch(tu)) / MOT_NGAY) + 1; // tinh ca hai dau
// So ngay (tinh ca hai dau) cua [tu, den] nam trong [a, b]; chuoi ISO so sanh duoc theo thu tu chu.
const giaoNgay = (tu, den, a, b) => {
  const x = tu > a ? tu : a;
  const y = den < b ? den : b;
  return x > y ? 0 : soNgayGiua(x, y);
};

// ---------- Tai va chon quy tac ----------
const rutGon = (r) => ({ id: r.id, ten: r.ten, can_cu: r.can_cu });

// Cac quy tac dang dung va CON HIEU LUC vao ngay "ngay". Quy tac hong (sai cau truc) bi bo qua va tra ve trong "hong".
function taiQuyTac(db, loai, ngay) {
  const hang = db
    .prepare(
      'SELECT * FROM quy_tac WHERE loai = ? AND dang_dung = 1 AND (hieu_luc_tu IS NULL OR hieu_luc_tu <= ?) AND (hieu_luc_den IS NULL OR hieu_luc_den >= ?) ORDER BY id'
    )
    .all(loai, ngay, ngay);
  const ds = [];
  const hong = [];
  for (const r of hang) {
    try {
      ds.push({
        id: r.id,
        ten: r.ten,
        can_cu: r.can_cu,
        dieu_kien: luocDoDieuKien(loai).parse(JSON.parse(r.dieu_kien)),
        ket_qua: luocDoKetQua(loai).parse(JSON.parse(r.ket_qua)),
      });
    } catch (loi) {
      hong.push(r.id);
      console.error('[LOI] Quy tac so ' + r.id + ' sai cau truc, bi bo qua: ' + loi.message);
    }
  }
  return { ds, hong };
}

// Mot quy tac co khop thuoc tinh "tt" khong? Tra ve { ketQua: 'khop' | 'khong' | 'thieu', thieu: [ten thuoc tinh con thieu] }.
// 'khong' = chac chan khong khop (mot dieu kien sai); 'thieu' = cac dieu kien da biet deu dung nhung con dieu kien chua biet.
function khopMotQuyTac(dk, tt) {
  const thieu = [];
  const khong = { ketQua: 'khong', thieu: [] };
  const kiemSo = (ten, giaTri, tu, den) => {
    if (tu === undefined && den === undefined) {
      return true;
    }
    if (giaTri === null || giaTri === undefined) {
      thieu.push(ten);
      return true; // chua biet, khong ket luan "khong khop"
    }
    return (tu === undefined || giaTri >= tu) && (den === undefined || giaTri <= den);
  };
  if (dk.gioi_tinh !== undefined && tt.gioi_tinh !== dk.gioi_tinh) {
    return khong;
  }
  if (dk.quan_ham_ids !== undefined && !dk.quan_ham_ids.includes(tt.quan_ham_id)) {
    return khong;
  }
  if (dk.chuc_vu_ids !== undefined && !dk.chuc_vu_ids.includes(tt.chuc_vu_id)) {
    return khong; // khong co chuc vu thi khong thuoc danh sach chuc vu
  }
  if (dk.doi_tuong_ids !== undefined) {
    if (tt.nhom_doi_tuong_id === null || tt.nhom_doi_tuong_id === undefined) {
      thieu.push('nhom_doi_tuong'); // ho so chua khai doi tuong: khong ket luan
    } else if (!dk.doi_tuong_ids.includes(tt.nhom_doi_tuong_id)) {
      return khong;
    }
  }
  if (dk.vung_dong_quan !== undefined && (tt.vung_dong_quan === true) !== dk.vung_dong_quan) {
    return khong;
  }
  if (!kiemSo('nam_sinh', tt.nam_sinh, dk.nam_sinh_tu, dk.nam_sinh_den)) {
    return khong;
  }
  if (!kiemSo('nam_cong_tac', tt.nam_cong_tac, dk.nam_cong_tac_tu, dk.nam_cong_tac_den)) {
    return khong;
  }
  if (!kiemSo('thang_cong_tac', tt.thang_cong_tac, dk.thang_cong_tac_tu, dk.thang_cong_tac_den)) {
    return khong;
  }
  if (!kiemSo('khoang_cach_km', tt.khoang_cach_km, dk.khoang_cach_tu, dk.khoang_cach_den)) {
    return khong;
  }
  return { ketQua: thieu.length > 0 ? 'thieu' : 'khop', thieu };
}

// Chon quy tac duy nhat cho thuoc tinh "tt" trong danh sach "dsQuyTac".
function chonQuyTac(dsQuyTac, tt) {
  const khop = [];
  const thieu = [];
  const thieuGi = new Set();
  for (const r of dsQuyTac) {
    const kq = khopMotQuyTac(r.dieu_kien, tt);
    if (kq.ketQua === 'khop') {
      khop.push(r);
    } else if (kq.ketQua === 'thieu') {
      thieu.push(r);
      kq.thieu.forEach((t) => thieuGi.add(t));
    }
  }
  if (khop.length > 1) {
    return { trangThai: 'mau_thuan', quyTac: khop.map(rutGon) };
  }
  if (thieu.length > 0) {
    return { trangThai: 'thieu_du_lieu', thieuGi: [...thieuGi], quyTac: thieu.map(rutGon) };
  }
  if (khop.length === 1) {
    return { trangThai: 'ok', quyTac: khop[0] };
  }
  return { trangThai: 'chua_co_quy_tac', soQuyTac: dsQuyTac.length };
}

// ---------- Nghi huu ----------
function ngayNghiHuuTu(ngaySinh, ketQua) {
  const duTuoi = congThang(ngaySinh, ketQua.tuoi_nam * 12 + (ketQua.tuoi_thang || 0));
  if (ketQua.cach_tinh === 'dau_thang_sau') {
    return dauThangSau(duTuoi);
  }
  if (ketQua.cach_tinh === 'cuoi_thang') {
    return cuoiThang(duTuoi);
  }
  return duTuoi;
}

// quanNhan: dong bang quan_nhan (can ngay_sinh, gioi_tinh, quan_ham_id, chuc_vu_id).
function tinhNghiHuuVoiQuyTac(dsQuyTac, quanNhan) {
  const tt = {
    gioi_tinh: quanNhan.gioi_tinh,
    quan_ham_id: quanNhan.quan_ham_id,
    chuc_vu_id: quanNhan.chuc_vu_id === undefined ? null : quanNhan.chuc_vu_id,
    nam_sinh: Number(String(quanNhan.ngay_sinh).slice(0, 4)),
    nam_cong_tac: null,
    khoang_cach_km: null,
  };
  const c = chonQuyTac(dsQuyTac, tt);
  if (c.trangThai !== 'ok') {
    return c;
  }
  const kq = c.quyTac.ket_qua;
  return {
    trangThai: 'ok',
    ngayNghiHuu: ngayNghiHuuTu(quanNhan.ngay_sinh, kq),
    tuoi: { nam: kq.tuoi_nam, thang: kq.tuoi_thang || 0 },
    cachTinh: kq.cach_tinh || 'ngay_du_tuoi',
    quyTac: rutGon(c.quyTac),
  };
}

// Ngay nghi huu du kien cua mot quan nhan. tuyChon.ngayThamChieu (mac dinh hom nay) chon quy tac con hieu luc.
function tinhNghiHuu(db, quanNhan, tuyChon = {}) {
  const { ds } = taiQuyTac(db, 'nghi_huu', tuyChon.ngayThamChieu || ngayDuongLich());
  return tinhNghiHuuVoiQuyTac(ds, quanNhan);
}

const TOI_DA_CHUA_XAC_DINH = 100;

// Danh sach quan nhan co ngay nghi huu <= hom nay + soThang thang (ke ca da qua han, danh dau qua_han), xep theo ngay.
// Hop dong voi man hinh tong quan (Buoc 8) va bo loc "sap_nghi_huu".
//   chuaCoQuyTac: khong co quy tac nghi huu nao con hieu luc (khong doan, khong tra danh sach rong gia)
//   soChuaXacDinh: so nguoi KHONG tinh duoc ngay (khong quy tac nao khop, hoac nhieu quy tac mau thuan) - khong nam trong danh sach
function tongHopSapNghiHuu(db, soThang, tuyChon = {}) {
  const homNay = tuyChon.homNay || ngayDuongLich();
  const { ds, hong } = taiQuyTac(db, 'nghi_huu', homNay);
  const ketQua = { danhSach: [], chuaCoQuyTac: ds.length === 0, soChuaXacDinh: 0, chuaXacDinh: [], quyTacHong: hong.length };
  if (ds.length === 0) {
    return ketQua;
  }
  const gioiHan = congThang(homNay, soThang);
  const nguoi = db.prepare('SELECT id, ma_quan_nhan, ho_ten_khai_sinh, ngay_sinh, gioi_tinh, quan_ham_id, chuc_vu_id FROM quan_nhan WHERE da_xoa = 0').all();
  for (const h of nguoi) {
    const kq = tinhNghiHuuVoiQuyTac(ds, h);
    if (kq.trangThai !== 'ok') {
      ketQua.soChuaXacDinh += 1;
      if (ketQua.chuaXacDinh.length < TOI_DA_CHUA_XAC_DINH) {
        ketQua.chuaXacDinh.push({ id: h.id, ma_quan_nhan: h.ma_quan_nhan, trang_thai: kq.trangThai });
      }
    } else if (kq.ngayNghiHuu <= gioiHan) {
      ketQua.danhSach.push({
        id: h.id,
        ma_quan_nhan: h.ma_quan_nhan,
        ho_ten_khai_sinh: h.ho_ten_khai_sinh,
        ngay_nghi_huu: kq.ngayNghiHuu,
        qua_han: kq.ngayNghiHuu < homNay,
      });
    }
  }
  ketQua.danhSach.sort((a, b) => (a.ngay_nghi_huu < b.ngay_nghi_huu ? -1 : a.ngay_nghi_huu > b.ngay_nghi_huu ? 1 : a.ma_quan_nhan < b.ma_quan_nhan ? -1 : 1));
  return ketQua;
}

const danhSachSapNghiHuu = (db, soThang, tuyChon) => tongHopSapNghiHuu(db, soThang, tuyChon).danhSach;

// ---------- Phep nam va ngay di duong ----------
// So nam cong tac TRON tu ngay bat dau tinh tham nien (ISO) den ngay tham chieu; null neu chua co ngay bat dau.
function soNamCongTac(chuanBatDau, ngay) {
  if (!chuanBatDau) {
    return null;
  }
  const t = tinhTuoi(chuanBatDau, ngay);
  return t ? t.tuoi : null;
}

// So THANG tron tu ngay bat dau tinh tham nien den ngay tham chieu (dung cho ha si quan, binh si); null neu chua co ngay bat dau.
function soThangCongTac(chuanBatDau, ngay) {
  if (!chuanBatDau) {
    return null;
  }
  const t = tinhTuoi(chuanBatDau, ngay);
  return t ? t.soThang : null;
}

function ketQuaSoNgay(c) {
  if (c.trangThai === 'ok') {
    return { trangThai: 'ok', soNgay: c.quyTac.ket_qua.so_ngay, quyTac: rutGon(c.quyTac) };
  }
  return c;
}

// Goi y so ngay phep nam va ngay di duong cho mot dot phep bat dau ngay "ngayBatDau" (ISO).
// khoangCachKm: so km tu noi dong quan den noi nghi phep (null/undefined = chua nhap).
// vungDongQuan: dong quan o vung sau, vung xa, vung bien gioi (true/false; mac dinh false). Moi phan tra ve mot trong cac trang thai o dau file.
function goiYPhep({ db, quanNhan, ngayBatDau, khoangCachKm, vungDongQuan = false }) {
  const soNam = soNamCongTac(quanNhan.ngay_bat_dau_tinh_tham_nien_chuan, ngayBatDau);
  const soThang = soThangCongTac(quanNhan.ngay_bat_dau_tinh_tham_nien_chuan, ngayBatDau);
  const km = typeof khoangCachKm === 'number' && Number.isFinite(khoangCachKm) ? khoangCachKm : null;
  const tt = {
    gioi_tinh: quanNhan.gioi_tinh,
    quan_ham_id: quanNhan.quan_ham_id,
    chuc_vu_id: quanNhan.chuc_vu_id === undefined ? null : quanNhan.chuc_vu_id,
    nhom_doi_tuong_id: quanNhan.nhom_doi_tuong_id === undefined ? null : quanNhan.nhom_doi_tuong_id,
    nam_sinh: Number(String(quanNhan.ngay_sinh).slice(0, 4)),
    nam_cong_tac: soNam,
    thang_cong_tac: soThang,
    khoang_cach_km: km,
    vung_dong_quan: vungDongQuan === true,
  };
  const phep = taiQuyTac(db, 'phep_nam', ngayBatDau);
  const diDuong = taiQuyTac(db, 'ngay_di_duong', ngayBatDau);
  return {
    ngayBatDau,
    soNamCongTac: soNam,
    soThangCongTac: soThang,
    khoangCachKm: km,
    vungDongQuan: vungDongQuan === true,
    phepNam: ketQuaSoNgay(chonQuyTac(phep.ds, tt)),
    diDuong: ketQuaSoNgay(chonQuyTac(diDuong.ds, tt)),
    quyTacHong: phep.hong.length + diDuong.hong.length,
  };
}

// So ngay nghi phep cua mot quan nhan trong nam "nam": daNghi (den het hom nay) va daDangKy (ca ngay chua toi trong nam).
// Tinh cac khoang trang thai "Nghi phep", moi ngay lich tinh mot ngay (chua tru ngay nghi tuan). boQuaDongId: bo mot khoang (dang sua).
function soNgayDaNghi(db, quanNhanId, nam, tuyChon = {}) {
  const homNay = tuyChon.homNay || ngayDuongLich();
  const dau = nam + '-01-01';
  const cuoi = nam + '-12-31';
  const hang = db
    .prepare(
      `SELECT t.tu_ngay, t.den_ngay FROM trang_thai_quan_nhan t JOIN danh_muc d ON d.id = t.trang_thai_id
        WHERE t.quan_nhan_id = ? AND d.loai = 'trang_thai' AND d.ma = ? AND t.id IS NOT ?
          AND t.tu_ngay <= ? AND COALESCE(t.den_ngay, '9999-12-31') >= ?`
    )
    .all(quanNhanId, MA_TRANG_THAI_NGHI_PHEP, tuyChon.boQuaDongId === undefined ? null : tuyChon.boQuaDongId, cuoi, dau);
  let daNghi = 0;
  let daDangKy = 0;
  for (const h of hang) {
    const den = h.den_ngay || cuoi;
    daDangKy += giaoNgay(h.tu_ngay, den, dau, cuoi);
    daNghi += giaoNgay(h.tu_ngay, den < homNay ? den : homNay, dau, cuoi);
  }
  return { nam, daNghi, daDangKy };
}

// Kiem tra mot khoang nghi phep (tuNgay - denNgay, ISO) voi QUY PHEP NAM cua nam (tinh theo nam cua tuNgay):
//   conLai           = tong phep nam theo quy tac - so ngay phep da dang ky trong nam (khong tinh khoang dang sua)
//   conLaiSauDotNay  = conLai - so ngay cua khoang nay nam trong nam do (khoang vat sang nam sau: phan nam sau khong tinh o day)
//   vuot             = conLaiSauDotNay < 0  -> admin phai ghi ly do (phan mem chi canh bao, khong chan)
// Ngay di duong duoc goi y rieng va KHONG tru vao phep nam (cach hieu hien tai; sua o day neu don vi tinh khac).
// coQuyPhep = false khi khong co quy tac phep nam duy nhat de ket luan (chua co quy tac, thieu du lieu, mau thuan): luc do KHONG bat buoc ghi ly do.
// coGoiY = coQuyPhep va co the xac dinh ngay di duong (co quy tac khop, hoac don vi khong dung quy tac ngay di duong nao).
function kiemTraQuyPhep(db, { quanNhanId, tuNgay, denNgay, khoangCachKm = null, vungDongQuan = false, boQuaDongId = null }) {
  const quanNhan = db.prepare('SELECT * FROM quan_nhan WHERE id = ? AND da_xoa = 0').get(quanNhanId);
  if (!quanNhan) {
    return null;
  }
  const goiY = goiYPhep({ db, quanNhan, ngayBatDau: tuNgay, khoangCachKm, vungDongQuan });
  const nam = Number(tuNgay.slice(0, 4));
  const daNghi = soNgayDaNghi(db, quanNhanId, nam, { boQuaDongId });
  const soNgayNhap = denNgay ? soNgayGiua(tuNgay, denNgay) : null;
  const soNgayNhapTrongNam = denNgay ? giaoNgay(tuNgay, denNgay, nam + '-01-01', nam + '-12-31') : null;
  const diDuongKhongDung = goiY.diDuong.trangThai === 'chua_co_quy_tac' && goiY.diDuong.soQuyTac === 0;
  const coQuyPhep = goiY.phepNam.trangThai === 'ok';
  const coGoiY = coQuyPhep && (goiY.diDuong.trangThai === 'ok' || diDuongKhongDung);
  const tongPhepNam = coQuyPhep ? goiY.phepNam.soNgay : null;
  const soNgayDiDuong = coGoiY ? (goiY.diDuong.trangThai === 'ok' ? goiY.diDuong.soNgay : 0) : null;
  const conLai = coQuyPhep ? tongPhepNam - daNghi.daDangKy : null;
  const conLaiSauDotNay = conLai !== null && soNgayNhapTrongNam !== null ? conLai - soNgayNhapTrongNam : null;
  const vuot = conLaiSauDotNay !== null && conLaiSauDotNay < 0;
  return {
    coQuyPhep,
    coGoiY,
    tongPhepNam,
    soNgayDiDuong,
    goiYTong: coGoiY ? tongPhepNam + soNgayDiDuong : null,
    soNgayNhap,
    soNgayNhapTrongNam,
    daNghi,
    conLai,
    conLaiSauDotNay,
    vuot,
    soNgayVuot: vuot ? -conLaiSauDotNay : 0,
    goiY,
  };
}

module.exports = {
  LOAI_QUY_TAC, CACH_TINH, luocDoDieuKien, luocDoKetQua, taiQuyTac, chonQuyTac, khopMotQuyTac,
  tinhNghiHuu, tinhNghiHuuVoiQuyTac, tongHopSapNghiHuu, danhSachSapNghiHuu,
  goiYPhep, soNgayDaNghi, kiemTraQuyPhep, kiemTraDoiTuongThamNien, MA_DOI_TUONG_TINH_THANG, congThang, soNgayGiua, soNamCongTac, soThangCongTac,
};
