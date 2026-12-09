'use strict';
// Kiem thu Buoc 9: bang quy tac nghi huu / phep nam / ngay di duong, goi y, canh bao lech, bo loc sap nghi huu. Chay: npm test
// CAC CON SO TRONG FILE NAY (50 tuoi, 12 ngay phep...) CHI LA SO GIA DE THU, khong phai quy dinh phap luat.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');
const { dungMayThu, Khach, MAT_KHAU } = require('./tro-giup');
const { ngayDuongLich } = require('../../shared/ngay-chuoi.js');
const bm = require('../modules/quy-tac/bo-may');

async function dang(may, ten) {
  const khach = new Khach(may.goc);
  assert.strictEqual((await khach.dangNhap(ten, MAT_KHAU[ten])).ma, 200);
  return khach;
}

// Them thang mot quy tac vao CSDL (de thu logic); tra ve id.
function themQuyTac(db, loai, ten, dieuKien, ketQua, them = {}) {
  return Number(
    db
      .prepare('INSERT INTO quy_tac (loai, ten, can_cu, dieu_kien, ket_qua, hieu_luc_tu, hieu_luc_den, dang_dung) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(loai, ten, them.canCu || 'can cu thu', JSON.stringify(dieuKien), JSON.stringify(ketQua), them.tu || null, them.den || null, them.dangDung === 0 ? 0 : 1).lastInsertRowid
  );
}
const nguoi = (db, gioiTinh, soThuTu = 0) =>
  db.prepare('SELECT * FROM quan_nhan WHERE gioi_tinh = ? AND da_xoa = 0 ORDER BY id LIMIT 1 OFFSET ?').get(gioiTinh, soThuTu);
const cotNgay = (nam, thang, ngay) => nam + '-' + String(thang).padStart(2, '0') + '-' + String(ngay).padStart(2, '0');
const ngayTrongThang = (nam, thang) => new Date(Date.UTC(nam, thang, 0)).getUTCDate();

// ---------- Phan quyen ----------
test('quyen: chi admin dung duoc moi API quy tac; khong dang nhap 401; bi tu choi thi khong lo du lieu', async () => {
  const may = await dungMayThu();
  try {
    themQuyTac(may.db, 'nghi_huu', 'Quy tac thu', {}, { tuoi_nam: 50 });
    const khach = { qtri: await dang(may, 'qtri'), daydu: await dang(may, 'daydu'), motso: await dang(may, 'motso'), an: new Khach(may.goc) };
    const goi = [
      ['GET', '/api/quy-tac'],
      ['GET', '/api/quy-tac/dinh-nghia'],
      ['GET', '/api/quy-tac/xuat-excel'],
      ['GET', '/api/quy-tac/goi-y-phep?quan_nhan_id=1&tu_ngay=10/04/2026'],
      ['GET', '/api/quy-tac/nghi-huu?so_thang=6'],
      ['POST', '/api/quy-tac', { loai: 'nghi_huu', ten: 'x', ket_qua: { tuoi_nam: 1 } }],
      ['PUT', '/api/quy-tac/1', { loai: 'nghi_huu', ten: 'x', ket_qua: { tuoi_nam: 1 } }],
      ['DELETE', '/api/quy-tac/1'],
    ];
    for (const [pt, dd, body] of goi) {
      for (const [ten, mong] of [['daydu', 403], ['motso', 403], ['an', 401]]) {
        const kq = await khach[ten].goi(pt, dd, body);
        assert.strictEqual(kq.ma, mong, ten + ' ' + pt + ' ' + dd);
        assert.ok(!kq.du || (!kq.du.quyTac && !kq.du.loai && !kq.du.danhSach), 'khong duoc lo du lieu khi bi tu choi');
      }
    }
    assert.strictEqual((await khach.qtri.goi('GET', '/api/quy-tac')).ma, 200);
    assert.strictEqual(may.db.prepare("SELECT COUNT(*) AS n FROM quy_tac").get().n, 1, 'bi tu choi thi khong ghi/xoa gi');
  } finally {
    await may.dong();
  }
});

// ---------- Them, sua, xoa, kiem tra du lieu ----------
test('them / sua / xoa quy tac: kiem tra dieu kien, ket qua, danh muc, ngay hieu luc; ghi nhat ky', async () => {
  const may = await dungMayThu();
  try {
    const admin = await dang(may, 'qtri');
    const daiUy = may.db.prepare("SELECT id FROM danh_muc WHERE loai = 'quan_ham' AND ma = 'dai_uy'").get().id;
    const tao = (them) => admin.goi('POST', '/api/quy-tac', { loai: 'nghi_huu', ten: 'Nghi huu thu', ket_qua: { tuoi_nam: 50 }, ...them });

    const ok = await tao({
      can_cu: 'Van ban thu so 1',
      dieu_kien: { gioi_tinh: 'nam', quan_ham_ids: [daiUy], nam_sinh_tu: 1970, nam_sinh_den: 1990 },
      ket_qua: { tuoi_nam: 50, tuoi_thang: 3, cach_tinh: 'dau_thang_sau' },
      hieu_luc_tu: '01/01/2020',
    });
    assert.strictEqual(ok.ma, 201, JSON.stringify(ok.du));
    const ds = (await admin.goi('GET', '/api/quy-tac')).du.quyTac;
    assert.strictEqual(ds.length, 1);
    assert.deepStrictEqual(ds[0].dieu_kien, { gioi_tinh: 'nam', quan_ham_ids: [daiUy], nam_sinh_tu: 1970, nam_sinh_den: 1990 });
    assert.deepStrictEqual(ds[0].ket_qua, { tuoi_nam: 50, tuoi_thang: 3, cach_tinh: 'dau_thang_sau' });
    assert.strictEqual(ds[0].hieu_luc_tu, '2020-01-01');
    assert.strictEqual(ds[0].hieu_luc_den, null);
    assert.strictEqual(ds[0].dang_dung, true);

    const sai = async (them, mau, ma = 400) => {
      const kq = await tao(them);
      assert.strictEqual(kq.ma, ma, JSON.stringify(them) + ' => ' + kq.ma + ' ' + JSON.stringify(kq.du));
      if (mau) {
        assert.match(kq.du.loi, mau);
      }
    };
    await sai({ dieu_kien: { nam_cong_tac_tu: 3 } }, /nam_cong_tac_tu/); // dieu kien cua phep nam, khong dung cho nghi huu
    await sai({ dieu_kien: { gioi_tinh: 'khac' } }, /Điều kiện/);
    await sai({ dieu_kien: { nam_sinh_tu: 1990, nam_sinh_den: 1980 } }, /không được lớn hơn/);
    await sai({ dieu_kien: { quan_ham_ids: [] } }, /Điều kiện/);
    await sai({ dieu_kien: { quan_ham_ids: [99999] } }, /không có trong danh mục/);
    await sai({ dieu_kien: { chuc_vu_ids: [daiUy] } }, /không có trong danh mục/); // id quan ham khong phai chuc vu
    await sai({ ket_qua: {} }, /Kết quả/);
    await sai({ ket_qua: { tuoi_nam: 50, tuoi_thang: 12 } }, /Kết quả/);
    await sai({ ket_qua: { tuoi_nam: 50, cach_tinh: 'la' } }, /Kết quả/);
    await sai({ ket_qua: { tuoi_nam: 50, so_ngay: 3 } }, /so_ngay/);
    await sai({ hieu_luc_tu: '31/02/2026' }, /Hiệu lực từ/);
    await sai({ hieu_luc_tu: '01/06/2026', hieu_luc_den: '01/01/2026' }, /không được trước/);
    await sai({ ten: '   ' }, null);
    await sai({ loai: 'khong_co' }, null);
    await sai({ khong_co_truong_nay: 1 }, null);
    // phep nam: ket qua la so_ngay, khong co tuoi_nam
    const phep = await admin.goi('POST', '/api/quy-tac', { loai: 'phep_nam', ten: 'Phep thu', dieu_kien: { nam_cong_tac_tu: 0, nam_cong_tac_den: 4 }, ket_qua: { so_ngay: 12 } });
    assert.strictEqual(phep.ma, 201, JSON.stringify(phep.du));
    assert.strictEqual((await admin.goi('POST', '/api/quy-tac', { loai: 'phep_nam', ten: 'x', ket_qua: { tuoi_nam: 50 } })).ma, 400);
    assert.strictEqual((await admin.goi('POST', '/api/quy-tac', { loai: 'ngay_di_duong', ten: 'x', ket_qua: { so_ngay: 1 }, dieu_kien: { gioi_tinh: 'nam' } })).ma, 400);
    assert.strictEqual(may.db.prepare('SELECT COUNT(*) AS n FROM quy_tac').get().n, 2, 'du lieu sai thi khong ghi gi');

    // Sua: thay toan bo noi dung; tat dang_dung
    const id = ok.du.id;
    const sua = await admin.goi('PUT', '/api/quy-tac/' + id, { loai: 'nghi_huu', ten: 'Nghi huu thu (sua)', dieu_kien: {}, ket_qua: { tuoi_nam: 55 }, dang_dung: false });
    assert.strictEqual(sua.ma, 200, JSON.stringify(sua.du));
    const sau = (await admin.goi('GET', '/api/quy-tac')).du.quyTac.find((q) => q.id === id);
    assert.deepStrictEqual({ ten: sau.ten, dk: sau.dieu_kien, kq: sau.ket_qua, dung: sau.dang_dung, canCu: sau.can_cu }, { ten: 'Nghi huu thu (sua)', dk: {}, kq: { tuoi_nam: 55 }, dung: false, canCu: null });
    assert.strictEqual((await admin.goi('PUT', '/api/quy-tac/99999', { loai: 'nghi_huu', ten: 'x', ket_qua: { tuoi_nam: 1 } })).ma, 404);
    assert.strictEqual((await admin.goi('PUT', '/api/quy-tac/abc', { loai: 'nghi_huu', ten: 'x', ket_qua: { tuoi_nam: 1 } })).ma, 400);

    assert.strictEqual((await admin.goi('DELETE', '/api/quy-tac/' + id)).ma, 200);
    assert.strictEqual((await admin.goi('DELETE', '/api/quy-tac/' + id)).ma, 404);
    const hd = may.db.prepare("SELECT hanh_dong FROM nhat_ky WHERE doi_tuong = 'quy_tac' ORDER BY id").all().map((d) => d.hanh_dong);
    assert.deepStrictEqual(hd, ['them_quy_tac', 'them_quy_tac', 'sua_quy_tac', 'xoa_quy_tac']);
  } finally {
    await may.dong();
  }
});

test('dinh nghia: moi loai quy tac chi liet ke dieu kien va ket qua cua no; xuat Excel co dung noi dung', async () => {
  const may = await dungMayThu();
  try {
    const admin = await dang(may, 'qtri');
    const dn = (await admin.goi('GET', '/api/quy-tac/dinh-nghia')).du.loai;
    assert.deepStrictEqual(dn.map((l) => l.ma), ['nghi_huu', 'phep_nam', 'ngay_di_duong']);
    const ten = (ma, khoa) => dn.find((l) => l.ma === ma)[khoa].map((x) => x.ten);
    assert.ok(ten('nghi_huu', 'dieuKien').includes('nam_sinh_tu') && !ten('nghi_huu', 'dieuKien').includes('nam_cong_tac_tu'));
    assert.ok(ten('phep_nam', 'dieuKien').includes('nam_cong_tac_den'));
    assert.deepStrictEqual(ten('ngay_di_duong', 'dieuKien'), ['quan_ham_ids', 'chuc_vu_ids', 'khoang_cach_tu', 'khoang_cach_den']);
    assert.deepStrictEqual(ten('nghi_huu', 'ketQua'), ['tuoi_nam', 'tuoi_thang', 'cach_tinh']);
    assert.deepStrictEqual(ten('phep_nam', 'ketQua'), ['so_ngay']);

    const daiUy = may.db.prepare("SELECT id FROM danh_muc WHERE loai = 'quan_ham' AND ma = 'dai_uy'").get().id;
    themQuyTac(may.db, 'nghi_huu', 'Nghi huu nam thu', { gioi_tinh: 'nam', quan_ham_ids: [daiUy] }, { tuoi_nam: 50, tuoi_thang: 3, cach_tinh: 'dau_thang_sau' }, { tu: '2020-01-01', canCu: 'Van ban thu A' });
    themQuyTac(may.db, 'phep_nam', 'Phep thu', { nam_cong_tac_tu: 0, nam_cong_tac_den: 4 }, { so_ngay: 12 }, { dangDung: 0 });
    const kq = await admin.guiTep('GET', '/api/quy-tac/xuat-excel');
    assert.strictEqual(kq.ma, 200);
    assert.match(kq.tieuDe.get('content-disposition'), /bang-quy-tac\.xlsx/);
    assert.match(kq.tieuDe.get('cache-control'), /no-store/);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(kq.than);
    assert.deepStrictEqual(wb.worksheets.map((w) => w.name), ['quy_tac', 'ghi_chu']);
    const ws = wb.getWorksheet('quy_tac');
    assert.strictEqual(ws.rowCount, 3);
    const tieuDe = ws.getRow(1).values.slice(1);
    const o = (hang, tenCot) => ws.getRow(hang).getCell(tieuDe.indexOf(tenCot) + 1).value;
    assert.strictEqual(o(2, 'Loại'), 'Nghỉ hưu');
    assert.strictEqual(o(2, 'Căn cứ'), 'Van ban thu A');
    assert.strictEqual(o(2, 'Giới tính'), 'Nam');
    assert.strictEqual(o(2, 'Quân hàm'), 'Đại úy');
    assert.match(o(2, 'Kết quả'), /^50 năm 3 tháng; Ngày 1 của tháng sau/);
    assert.strictEqual(o(2, 'Hiệu lực từ'), '01/01/2020');
    assert.strictEqual(o(2, 'Đang dùng'), 'Có');
    assert.strictEqual(o(3, 'Loại'), 'Phép năm');
    assert.strictEqual(o(3, 'Kết quả'), '12 ngày');
    assert.strictEqual(o(3, 'Năm công tác đến'), 4);
    assert.strictEqual(o(3, 'Đang dùng'), 'Không');
    assert.ok(may.db.prepare("SELECT COUNT(*) AS n FROM nhat_ky WHERE hanh_dong = 'xuat_quy_tac'").get().n === 1);
  } finally {
    await may.dong();
  }
});

// ---------- Nghi huu ----------
test('tinhNghiHuu: ba cach tinh ngay, khong khop, mau thuan, hieu luc, ngung dung', () => {
  const { taoDbThu } = require('./tro-giup-db');
  const db = taoDbThu();
  const nam = nguoi(db, 'nam');
  const nu = nguoi(db, 'nu');
  const homNay = '2026-11-11';
  const sinh = (n) => ({ nam: Number(n.ngay_sinh.slice(0, 4)), thang: Number(n.ngay_sinh.slice(5, 7)), ngay: Number(n.ngay_sinh.slice(8, 10)) });
  const s = sinh(nam);

  // Chua co quy tac nao
  assert.strictEqual(bm.tinhNghiHuu(db, nam, { ngayThamChieu: homNay }).trangThai, 'chua_co_quy_tac');
  assert.strictEqual(bm.tongHopSapNghiHuu(db, 6, { homNay }).chuaCoQuyTac, true);

  // Quy tac chi cho nu: nguoi nam khong khop
  const quyNu = themQuyTac(db, 'nghi_huu', 'Nu', { gioi_tinh: 'nu' }, { tuoi_nam: 60 });
  assert.strictEqual(bm.tinhNghiHuu(db, nam, { ngayThamChieu: homNay }).trangThai, 'chua_co_quy_tac');
  assert.strictEqual(bm.tinhNghiHuu(db, nu, { ngayThamChieu: homNay }).trangThai, 'ok');

  // ngay du tuoi: dung ngay sinh + 50 nam
  const quyNam = themQuyTac(db, 'nghi_huu', 'Nam', { gioi_tinh: 'nam' }, { tuoi_nam: 50, cach_tinh: 'ngay_du_tuoi' }, { canCu: 'Can cu nam' });
  let kq = bm.tinhNghiHuu(db, nam, { ngayThamChieu: homNay });
  assert.strictEqual(kq.trangThai, 'ok');
  assert.strictEqual(kq.ngayNghiHuu, cotNgay(s.nam + 50, s.thang, s.ngay));
  assert.deepStrictEqual(kq.tuoi, { nam: 50, thang: 0 });
  assert.deepStrictEqual(kq.quyTac, { id: quyNam, ten: 'Nam', can_cu: 'Can cu nam' });

  // cuoi thang va dau thang sau, co tuoi_thang le
  db.prepare("UPDATE quy_tac SET ket_qua = ? WHERE id = ?").run(JSON.stringify({ tuoi_nam: 50, tuoi_thang: 2, cach_tinh: 'cuoi_thang' }), quyNam);
  const tongThang = s.nam * 12 + (s.thang - 1) + 50 * 12 + 2;
  const namDuTuoi = Math.floor(tongThang / 12);
  const thangDuTuoi = (tongThang % 12) + 1;
  kq = bm.tinhNghiHuu(db, nam, { ngayThamChieu: homNay });
  assert.strictEqual(kq.ngayNghiHuu, cotNgay(namDuTuoi, thangDuTuoi, ngayTrongThang(namDuTuoi, thangDuTuoi)));
  assert.deepStrictEqual(kq.tuoi, { nam: 50, thang: 2 });
  db.prepare("UPDATE quy_tac SET ket_qua = ? WHERE id = ?").run(JSON.stringify({ tuoi_nam: 50, tuoi_thang: 2, cach_tinh: 'dau_thang_sau' }), quyNam);
  kq = bm.tinhNghiHuu(db, nam, { ngayThamChieu: homNay });
  assert.strictEqual(kq.ngayNghiHuu, thangDuTuoi === 12 ? cotNgay(namDuTuoi + 1, 1, 1) : cotNgay(namDuTuoi, thangDuTuoi + 1, 1));

  // Ngay 29/2: nam khong nhuan thi lui ve 28/2
  assert.strictEqual(bm.tinhNghiHuu(db, { ...nam, ngay_sinh: '1976-02-29' }, { ngayThamChieu: homNay }).trangThai, 'ok');
  db.prepare("UPDATE quy_tac SET ket_qua = ? WHERE id = ?").run(JSON.stringify({ tuoi_nam: 51 }), quyNam);
  assert.strictEqual(bm.tinhNghiHuu(db, { ...nam, ngay_sinh: '1976-02-29' }, { ngayThamChieu: homNay }).ngayNghiHuu, '2027-02-28');

  // Hai quy tac cung khop -> mau thuan (khong tu chon)
  const quyTrung = themQuyTac(db, 'nghi_huu', 'Nam trung', { gioi_tinh: 'nam' }, { tuoi_nam: 55 });
  kq = bm.tinhNghiHuu(db, nam, { ngayThamChieu: homNay });
  assert.strictEqual(kq.trangThai, 'mau_thuan');
  assert.deepStrictEqual(kq.quyTac.map((q) => q.id).sort(), [quyNam, quyTrung].sort());
  // Ngung dung / het hieu luc / chua den hieu luc thi khong tinh
  db.prepare('UPDATE quy_tac SET dang_dung = 0 WHERE id = ?').run(quyTrung);
  assert.strictEqual(bm.tinhNghiHuu(db, nam, { ngayThamChieu: homNay }).trangThai, 'ok');
  db.prepare("UPDATE quy_tac SET hieu_luc_tu = '2030-01-01' WHERE id = ?").run(quyNam);
  assert.strictEqual(bm.tinhNghiHuu(db, nam, { ngayThamChieu: homNay }).trangThai, 'chua_co_quy_tac');
  assert.strictEqual(bm.tinhNghiHuu(db, nam, { ngayThamChieu: '2031-01-01' }).trangThai, 'ok');
  db.prepare("UPDATE quy_tac SET hieu_luc_tu = NULL, hieu_luc_den = '2026-01-01' WHERE id = ?").run(quyNam);
  assert.strictEqual(bm.tinhNghiHuu(db, nam, { ngayThamChieu: homNay }).trangThai, 'chua_co_quy_tac');
  assert.strictEqual(bm.tinhNghiHuu(db, nam, { ngayThamChieu: '2025-06-01' }).trangThai, 'ok');
  assert.ok(quyNu);
});

test('tongHopSapNghiHuu: danh sach dung nguoi, theo thu tu ngay, danh dau qua han; nguoi khong tinh duoc duoc dem rieng', () => {
  const { taoDbThu } = require('./tro-giup-db');
  const db = taoDbThu();
  const homNay = '2026-11-11';
  const [a, b, c] = [nguoi(db, 'nam', 0), nguoi(db, 'nam', 1), nguoi(db, 'nam', 2)];
  const datSinh = (n, ngay) => db.prepare('UPDATE quan_nhan SET ngay_sinh = ? WHERE id = ?').run(ngay, n.id);
  datSinh(a, '1976-12-20'); // 50 tuoi 2026-12-20: trong 6 thang
  datSinh(b, '1976-10-01'); // 2026-10-01: da qua han
  datSinh(c, '1977-06-01'); // 2027-06-01: ngoai 6 thang (gioi han 2027-05-11)
  themQuyTac(db, 'nghi_huu', 'Nam', { gioi_tinh: 'nam' }, { tuoi_nam: 50 });

  let kq = bm.tongHopSapNghiHuu(db, 6, { homNay });
  assert.strictEqual(kq.chuaCoQuyTac, false);
  const soNu = db.prepare("SELECT COUNT(*) AS n FROM quan_nhan WHERE gioi_tinh = 'nu' AND da_xoa = 0").get().n;
  assert.ok(soNu > 0);
  assert.strictEqual(kq.soChuaXacDinh, soNu, 'nu chua co quy tac nen khong tinh duoc');
  assert.deepStrictEqual(kq.danhSach.map((h) => [h.id, h.ngay_nghi_huu, h.qua_han]), [[b.id, '2026-10-01', true], [a.id, '2026-12-20', false]]);
  assert.deepStrictEqual(Object.keys(kq.danhSach[0]).sort(), ['qua_han', 'ho_ten_khai_sinh', 'id', 'ma_quan_nhan', 'ngay_nghi_huu'].sort());
  // Rong cua so: gioi han 2027-06-11 thi c vao danh sach
  assert.deepStrictEqual(bm.tongHopSapNghiHuu(db, 7, { homNay }).danhSach.map((h) => h.id), [b.id, a.id, c.id]);
  // Co quy tac cho nu (so gia 60): khong con ai chua xac dinh; danh sach khong doi
  themQuyTac(db, 'nghi_huu', 'Nu', { gioi_tinh: 'nu' }, { tuoi_nam: 60 });
  kq = bm.tongHopSapNghiHuu(db, 6, { homNay });
  assert.strictEqual(kq.soChuaXacDinh, 0);
  assert.strictEqual(kq.danhSach.length, 2);
  // Ho so xoa mem khong tinh
  db.prepare('UPDATE quan_nhan SET da_xoa = 1 WHERE id = ?').run(a.id);
  assert.deepStrictEqual(bm.tongHopSapNghiHuu(db, 6, { homNay }).danhSach.map((h) => h.id), [b.id]);
  // Quy tac hong cau truc (sua tay trong CSDL) bi bo qua va duoc bao
  db.prepare("INSERT INTO quy_tac (loai, ten, dieu_kien, ket_qua) VALUES ('nghi_huu', 'Hong', '{\"khong_co\": 1}', '{}')").run();
  assert.strictEqual(bm.tongHopSapNghiHuu(db, 6, { homNay }).quyTacHong, 1);
});

test('nghi huu qua API: the tong quan, bo loc sap_nghi_huu va /api/quy-tac/nghi-huu cung mot ket qua; chua co quy tac thi bao ro', async () => {
  const may = await dungMayThu();
  try {
    const admin = await dang(may, 'qtri');
    const daydu = await dang(may, 'daydu');
    const hoiLoc = (khach, soThang) =>
      khach.goi('GET', '/api/quan-nhan/tim-kiem?soDong=100&loc=' + encodeURIComponent(JSON.stringify({ dieuKien: [{ id: 'sap_nghi_huu', so_thang: soThang }] })));

    // Chua co quy tac: bo loc bao ro (khong tra danh sach rong gia); the tong quan co co chuaCoQuyTac
    const chua = await hoiLoc(daydu, 6);
    assert.strictEqual(chua.ma, 409);
    assert.strictEqual(chua.du.ma, 'CHUA_CO_QUY_TAC');
    let the = (await daydu.goi('GET', '/api/tong-quan')).du.the.find((t) => t.id === 'sap_nghi_huu');
    assert.strictEqual(the.chuaCoQuyTac, true);
    assert.deepStrictEqual(the.danhSach, []);

    // Dat mot nguoi nam du 50 tuoi sau khoang 2 thang nua (tinh theo ngay that cua may)
    const homNay = ngayDuongLich();
    const muc = bm.congThang(homNay.slice(0, 8) + '15', 2);
    const sinh = Number(muc.slice(0, 4)) - 50 + muc.slice(4);
    const dang50 = nguoi(may.db, 'nam');
    may.db.prepare('UPDATE quan_nhan SET ngay_sinh = ? WHERE id = ?').run(sinh, dang50.id);
    const tao = await admin.goi('POST', '/api/quy-tac', { loai: 'nghi_huu', ten: 'Nam (so thu)', dieu_kien: { gioi_tinh: 'nam' }, ket_qua: { tuoi_nam: 50 } });
    assert.strictEqual(tao.ma, 201);

    the = (await daydu.goi('GET', '/api/tong-quan')).du.the.find((t) => t.id === 'sap_nghi_huu');
    assert.strictEqual(the.chuaCoQuyTac, false);
    assert.deepStrictEqual(the.danhSach.map((h) => [h.id, h.ngay_nghi_huu, h.qua_han]), [[dang50.id, muc, false]]);
    assert.ok(the.soChuaXacDinh > 0, 'nu chua co quy tac');

    const loc = await hoiLoc(daydu, 6);
    assert.strictEqual(loc.ma, 200, JSON.stringify(loc.du));
    assert.deepStrictEqual(loc.du.dong.map((d) => d.id), [dang50.id]);
    assert.strictEqual((await hoiLoc(daydu, 1)).du.tong, 0, 'ngoai cua so 1 thang');
    assert.strictEqual((await hoiLoc(daydu, 6)).du.boLocDaDung[0], 'sap_nghi_huu');

    const api = (await admin.goi('GET', '/api/quy-tac/nghi-huu?so_thang=6')).du;
    assert.deepStrictEqual(api.danhSach.map((h) => h.id), [dang50.id]);
    assert.strictEqual((await admin.goi('GET', '/api/quy-tac/nghi-huu?so_thang=0')).ma, 400);
    assert.strictEqual((await admin.goi('GET', '/api/quy-tac/nghi-huu')).ma, 400);

    // Tai khoan chi co thong_tin_co_ban + bo loc mac dinh (da gom sap_nghi_huu) cung dung duoc, nhung khong thay cot ngoai quyen
    const motso = await dang(may, 'motso');
    const han = await hoiLoc(motso, 6);
    assert.strictEqual(han.ma, 200);
    assert.deepStrictEqual(han.du.dong.map((d) => d.id), [dang50.id]);
    assert.ok(!('la_dang_vien' in han.du.dong[0]) && !('so_dien_thoai' in han.du.dong[0]));
  } finally {
    await may.dong();
  }
});

// ---------- Phep nam, ngay di duong ----------
test('goiYPhep: chon quy tac theo so nam cong tac va khoang cach; thieu du lieu va chua co quy tac khong bi doan', () => {
  const { taoDbThu } = require('./tro-giup-db');
  const db = taoDbThu();
  const n = nguoi(db, 'nam');
  db.prepare("UPDATE quan_nhan SET ngay_bat_dau_tinh_tham_nien_chuan = '2020-03-01' WHERE id = ?").run(n.id);
  const lay = () => db.prepare('SELECT * FROM quan_nhan WHERE id = ?').get(n.id);
  const goi = (ngay, km) => bm.goiYPhep({ db, quanNhan: lay(), ngayBatDau: ngay, khoangCachKm: km });

  assert.strictEqual(goi('2026-04-10', null).phepNam.trangThai, 'chua_co_quy_tac');
  themQuyTac(db, 'phep_nam', 'Duoi 5 nam', { nam_cong_tac_tu: 0, nam_cong_tac_den: 4 }, { so_ngay: 12 });
  themQuyTac(db, 'phep_nam', 'Tu 5 nam', { nam_cong_tac_tu: 5 }, { so_ngay: 15 });
  themQuyTac(db, 'ngay_di_duong', 'Gan', { khoang_cach_tu: 0, khoang_cach_den: 100 }, { so_ngay: 1 });
  themQuyTac(db, 'ngay_di_duong', 'Xa', { khoang_cach_tu: 100.5 }, { so_ngay: 2 });

  let g = goi('2026-04-10', 300);
  assert.strictEqual(g.soNamCongTac, 6);
  assert.strictEqual(g.phepNam.soNgay, 15);
  assert.strictEqual(g.diDuong.soNgay, 2);
  // 2025-02-28: moi 4 nam 11 thang -> quy tac "duoi 5 nam" (so nam TRON)
  assert.strictEqual(goi('2025-02-28', 50).phepNam.soNgay, 12);
  assert.strictEqual(goi('2025-03-01', 50).phepNam.soNgay, 15, 'tron 5 nam dung ngay 1/3');
  assert.strictEqual(goi('2026-04-10', 100).diDuong.soNgay, 1, 'khoang gom ca hai dau');
  assert.strictEqual(goi('2026-04-10', 100.2).diDuong.trangThai, 'chua_co_quy_tac', 'ke ho giua hai quy tac: khong doan');
  assert.strictEqual(goi('2026-04-10', null).diDuong.trangThai, 'thieu_du_lieu');
  assert.deepStrictEqual(goi('2026-04-10', null).diDuong.thieuGi, ['khoang_cach_km']);
  // Chua co ngay bat dau tinh tham nien: khong biet so nam cong tac
  db.prepare('UPDATE quan_nhan SET ngay_bat_dau_tinh_tham_nien_chuan = NULL WHERE id = ?').run(n.id);
  g = goi('2026-04-10', 300);
  assert.strictEqual(g.soNamCongTac, null);
  assert.strictEqual(g.phepNam.trangThai, 'thieu_du_lieu');
  assert.deepStrictEqual(g.phepNam.thieuGi, ['nam_cong_tac']);
  // Quy tac chi hieu luc tu ngay X: dot phep bat dau truoc X khong dung quy tac do
  db.prepare("UPDATE quan_nhan SET ngay_bat_dau_tinh_tham_nien_chuan = '2020-03-01' WHERE id = ?").run(n.id);
  db.prepare("UPDATE quy_tac SET hieu_luc_tu = '2026-06-01' WHERE ten = 'Tu 5 nam'").run();
  assert.strictEqual(goi('2026-04-10', 300).phepNam.trangThai, 'chua_co_quy_tac');
  assert.strictEqual(goi('2026-06-01', 300).phepNam.soNgay, 15);
});

test('soNgayDaNghi: tinh ngay da nghi va da dang ky trong nam, cat theo nam, bo qua dong dang sua', () => {
  const { taoDbThu } = require('./tro-giup-db');
  const db = taoDbThu();
  const n = db.prepare('SELECT id FROM quan_nhan WHERE id NOT IN (SELECT quan_nhan_id FROM trang_thai_quan_nhan) ORDER BY id LIMIT 1').get();
  const phep = db.prepare("SELECT id FROM danh_muc WHERE loai = 'trang_thai' AND ma = 'nghi_phep'").get().id;
  const khac = db.prepare("SELECT id FROM danh_muc WHERE loai = 'trang_thai' AND ma = 'cong_tac'").get().id;
  const them = (id, tu, den) => Number(db.prepare('INSERT INTO trang_thai_quan_nhan (quan_nhan_id, trang_thai_id, tu_ngay, den_ngay) VALUES (?, ?, ?, ?)').run(n.id, id, tu, den).lastInsertRowid);
  const homNay = '2026-11-11';
  assert.deepStrictEqual(bm.soNgayDaNghi(db, n.id, 2026, { homNay }), { nam: 2026, daNghi: 0, daDangKy: 0 });
  const mot = them(phep, '2026-02-01', '2026-02-10'); // 10 ngay
  them(khac, '2026-03-01', '2026-03-31'); // cong tac khong tinh
  them(phep, '2025-12-30', '2026-01-02'); // chi 2 ngay thuoc 2026
  assert.deepStrictEqual(bm.soNgayDaNghi(db, n.id, 2026, { homNay }), { nam: 2026, daNghi: 12, daDangKy: 12 });
  them(phep, '2026-12-20', '2026-12-24'); // chua toi: chi tinh vao daDangKy
  them(phep, '2026-11-09', '2026-11-20'); // dang nghi: 3 ngay den het hom nay (9, 10, 11)
  assert.deepStrictEqual(bm.soNgayDaNghi(db, n.id, 2026, { homNay }), { nam: 2026, daNghi: 15, daDangKy: 29 });
  assert.strictEqual(bm.soNgayDaNghi(db, n.id, 2025, { homNay }).daNghi, 2);
  assert.deepStrictEqual(bm.soNgayDaNghi(db, n.id, 2026, { homNay, boQuaDongId: mot }), { nam: 2026, daNghi: 5, daDangKy: 19 });
});

test('API goi y phep: so ngay nhap khac goi y thi canLyDo; thieu quy tac / thieu du lieu thi khong bat ly do; loi tham so', async () => {
  const may = await dungMayThu();
  try {
    const admin = await dang(may, 'qtri');
    const n = nguoi(may.db, 'nam');
    may.db.prepare("UPDATE quan_nhan SET ngay_bat_dau_tinh_tham_nien_chuan = '2020-03-01' WHERE id = ?").run(n.id);
    const url = (them) => '/api/quy-tac/goi-y-phep?quan_nhan_id=' + n.id + '&' + them;
    // Chua co quy tac: co so ngay nhap nhung khong co goi y
    let kq = (await admin.goi('GET', url('tu_ngay=10/04/2026&den_ngay=26/04/2026'))).du;
    assert.strictEqual(kq.coGoiY, false);
    assert.strictEqual(kq.canLyDo, false);
    assert.strictEqual(kq.soNgayNhap, 17);

    themQuyTac(may.db, 'phep_nam', 'Tu 5 nam', { nam_cong_tac_tu: 5 }, { so_ngay: 15 });
    themQuyTac(may.db, 'ngay_di_duong', 'Xa', { khoang_cach_tu: 100 }, { so_ngay: 2 });
    kq = (await admin.goi('GET', url('tu_ngay=10/04/2026&den_ngay=26/04/2026&khoang_cach_km=300'))).du;
    assert.deepStrictEqual({ coGoiY: kq.coGoiY, goiYTong: kq.goiYTong, soNgayNhap: kq.soNgayNhap, lech: kq.lech, canLyDo: kq.canLyDo }, { coGoiY: true, goiYTong: 17, soNgayNhap: 17, lech: false, canLyDo: false });
    kq = (await admin.goi('GET', url('tu_ngay=10/04/2026&den_ngay=25/04/2026&khoang_cach_km=300,5'))).du;
    assert.strictEqual(kq.soNgayNhap, 16);
    assert.strictEqual(kq.canLyDo, true);
    assert.strictEqual(kq.goiY.phepNam.quyTac.ten, 'Tu 5 nam');
    // Chua nhap khoang cach: co quy tac ngay di duong nhung khong biet km -> khong du can cu, khong bat ly do
    kq = (await admin.goi('GET', url('tu_ngay=10/04/2026&den_ngay=25/04/2026'))).du;
    assert.strictEqual(kq.coGoiY, false);
    assert.strictEqual(kq.canLyDo, false);
    assert.strictEqual(kq.goiY.diDuong.trangThai, 'thieu_du_lieu');
    // Chua nhap den ngay: van co goi y, khong co so ngay nhap
    kq = (await admin.goi('GET', url('tu_ngay=10/04/2026&khoang_cach_km=300'))).du;
    assert.strictEqual(kq.goiYTong, 17);
    assert.strictEqual(kq.soNgayNhap, null);
    assert.strictEqual(kq.lech, false);

    const loi = async (duongDan, ma) => assert.strictEqual((await admin.goi('GET', duongDan)).ma, ma, duongDan);
    await loi('/api/quy-tac/goi-y-phep?quan_nhan_id=99999&tu_ngay=10/04/2026', 404);
    await loi(url('tu_ngay=31/02/2026'), 400);
    await loi(url('tu_ngay=10/04/2026&den_ngay=09/04/2026'), 400);
    await loi(url('tu_ngay=10/04/2026&khoang_cach_km=abc'), 400);
    await loi(url('tu_ngay=10/04/2026&khoang_cach_km=-5'), 400);
    await loi(url('den_ngay=10/04/2026'), 400);
    await loi('/api/quy-tac/goi-y-phep?tu_ngay=10/04/2026', 400);
    await loi(url('tu_ngay=10/04/2026&khong_co=1'), 400);
  } finally {
    await may.dong();
  }
});

test('nhap dot nghi phep: so ngay lech goi y thi bat ghi ly do (409), ghi nhat ky; khong lech hoac khong co goi y thi nhu cu', async () => {
  const may = await dungMayThu();
  try {
    const admin = await dang(may, 'qtri');
    const ids = may.db.prepare('SELECT id FROM quan_nhan WHERE id NOT IN (SELECT quan_nhan_id FROM trang_thai_quan_nhan) ORDER BY id LIMIT 3').all().map((r) => r.id);
    const url = (i) => '/api/trang-thai/quan-nhan/' + ids[i];
    const phep = may.db.prepare("SELECT id FROM danh_muc WHERE loai = 'trang_thai' AND ma = 'nghi_phep'").get().id;
    const demDong = (i) => may.db.prepare('SELECT COUNT(*) AS n FROM trang_thai_quan_nhan WHERE quan_nhan_id = ?').get(ids[i]).n;
    const body = (them) => ({ trang_thai_id: phep, tu_ngay: '10/04/2026', den_ngay: '25/04/2026', ...them });
    const nhatKyLech = () => may.db.prepare("SELECT chi_tiet FROM nhat_ky WHERE hanh_dong = 'phep_lech_goi_y' ORDER BY id").all().map((d) => JSON.parse(d.chi_tiet));

    // Chua co quy tac: nhap thoai mai (nhu cu)
    assert.strictEqual((await admin.goi('POST', url(2), body({ den_ngay: '12/04/2026' }))).ma, 201);

    for (const id of ids.slice(0, 2)) {
      may.db.prepare("UPDATE quan_nhan SET ngay_bat_dau_tinh_tham_nien_chuan = '2020-03-01' WHERE id = ?").run(id);
    }
    themQuyTac(may.db, 'phep_nam', 'Tu 5 nam', { nam_cong_tac_tu: 5 }, { so_ngay: 15 });
    themQuyTac(may.db, 'ngay_di_duong', 'Xa', { khoang_cach_tu: 100 }, { so_ngay: 2 });

    // 16 ngay, goi y 17: bi chan, nhac so ngay va khong ghi gi
    const chan = await admin.goi('POST', url(0), body({ khoang_cach_km: 300 }));
    assert.strictEqual(chan.ma, 409);
    assert.strictEqual(chan.du.ma, 'CAN_LY_DO_LECH_PHEP');
    assert.match(chan.du.loi, /16.*17/);
    assert.strictEqual(chan.du.goiY.goiYTong, 17);
    assert.strictEqual(demDong(0), 0);
    assert.strictEqual(nhatKyLech().length, 0);
    // Ly do rong / chi khoang trang van bi chan (loi du lieu)
    assert.strictEqual((await admin.goi('POST', url(0), body({ khoang_cach_km: 300, ly_do_lech: '   ' }))).ma, 400);
    assert.strictEqual(demDong(0), 0);
    // Co ly do thi duoc luu va co dong nhat ky rieng
    const ok = await admin.goi('POST', url(0), body({ khoang_cach_km: 300, ly_do_lech: 'Nghi them theo lenh chi huy' }));
    assert.strictEqual(ok.ma, 201, JSON.stringify(ok.du));
    assert.strictEqual(demDong(0), 1);
    assert.deepStrictEqual(nhatKyLech(), [{ dongId: ok.du.id, soNgayNhap: 16, goiYTong: 17, lyDo: 'Nghi them theo lenh chi huy' }]);
    // Dung 17 ngay: khong can ly do, khong co nhat ky lech
    assert.strictEqual((await admin.goi('POST', url(1), body({ den_ngay: '26/04/2026', khoang_cach_km: 300 }))).ma, 201);
    assert.strictEqual(nhatKyLech().length, 1);
    // Thieu khoang cach: khong du can cu de goi y -> khong bat ly do
    const idKhac = may.db.prepare('SELECT id FROM quan_nhan WHERE id NOT IN (SELECT quan_nhan_id FROM trang_thai_quan_nhan) ORDER BY id LIMIT 1').get().id;
    may.db.prepare("UPDATE quan_nhan SET ngay_bat_dau_tinh_tham_nien_chuan = '2020-03-01' WHERE id = ?").run(idKhac);
    assert.strictEqual((await admin.goi('POST', '/api/trang-thai/quan-nhan/' + idKhac, body({}))).ma, 201);
    // Khong co "den ngay" (phep chua ket thuc): khong so sanh
    const idMo = may.db.prepare('SELECT id FROM quan_nhan WHERE id NOT IN (SELECT quan_nhan_id FROM trang_thai_quan_nhan) ORDER BY id LIMIT 1').get().id;
    assert.strictEqual((await admin.goi('POST', '/api/trang-thai/quan-nhan/' + idMo, body({ den_ngay: null, tu_ngay: '01/11/2026' }))).ma, 201);
    // Sua dong da luu thanh so ngay khac nua: lai bi chan, can ly do moi
    const sua = (them) => admin.goi('PUT', '/api/trang-thai/' + ok.du.id, body({ den_ngay: '28/04/2026', khoang_cach_km: 300, ...them }));
    assert.strictEqual((await sua({})).ma, 409);
    assert.strictEqual((await sua({ ly_do_lech: 'Gia han' })).ma, 200);
    assert.strictEqual(nhatKyLech().length, 2);
    // Loai khac (cong tac) khong bi kiem tra
    const congTac = may.db.prepare("SELECT id FROM danh_muc WHERE loai = 'trang_thai' AND ma = 'cong_tac'").get().id;
    const idCT = may.db.prepare('SELECT id FROM quan_nhan WHERE id NOT IN (SELECT quan_nhan_id FROM trang_thai_quan_nhan) ORDER BY id LIMIT 1').get().id;
    assert.strictEqual((await admin.goi('POST', '/api/trang-thai/quan-nhan/' + idCT, body({ trang_thai_id: congTac }))).ma, 201);
  } finally {
    await may.dong();
  }
});

// ---------- Khong ghi cung con so ----------
test('trong ma nguon cua mo-dun quy-tac khong co con so tuoi nghi huu hay so ngay phep nao', () => {
  const thuMuc = path.join(__dirname, '..', 'modules', 'quy-tac');
  const dsFile = fs.readdirSync(thuMuc).filter((f) => f.endsWith('.js'));
  assert.ok(dsFile.includes('bo-may.js') && dsFile.includes('module.js') && dsFile.includes('nghi-huu.js'));
  const mauSo = /\b(tuoi_nam|tuoi_thang|so_ngay|tuoiNam|soNgayPhep)\s*[:=]\s*-?\d/;
  for (const f of dsFile) {
    const dong = fs.readFileSync(path.join(thuMuc, f), 'utf8').split('\n');
    dong.forEach((d, i) => assert.ok(!mauSo.test(d), f + ':' + (i + 1) + ' co ve ghi cung con so: ' + d.trim()));
  }
  // Cung khong co quy tac mac dinh nao trong migration
  const sqlLoi = fs.readdirSync(path.join(__dirname, '..', 'loi', 'migrations')).map((f) => fs.readFileSync(path.join(__dirname, '..', 'loi', 'migrations', f), 'utf8')).join('\n');
  assert.ok(!/INSERT INTO quy_tac/i.test(sqlLoi), 'migration khong duoc them san quy tac');
});
