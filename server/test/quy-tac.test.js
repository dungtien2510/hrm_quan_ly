'use strict';
// Kiem thu Buoc 9: bang quy tac nghi huu / phep nam / ngay di duong, goi y, canh bao lech, bo loc sap nghi huu. Chay: npm test
// CAC CON SO TRONG FILE NAY (50 tuoi, 12 ngay phep...) CHI LA SO GIA DE THU, khong phai quy dinh phap luat.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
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

test('dinh nghia: moi loai chi liet ke dieu kien va ket qua cua no; phep nam doi ten thanh Nghi phep; khong con xuat Excel', async () => {
  const may = await dungMayThu();
  try {
    const admin = await dang(may, 'qtri');
    const kq = (await admin.goi('GET', '/api/quy-tac/dinh-nghia')).du;
    const dn = kq.loai;
    assert.strictEqual(kq.maDoiTuongTinhThang, 'hsq_bs');
    assert.deepStrictEqual(dn.map((l) => [l.ma, l.nhan]), [['nghi_huu', 'Nghỉ hưu'], ['phep_nam', 'Nghỉ phép'], ['ngay_di_duong', 'Ngày đi đường']]);
    const ten = (ma, khoa) => dn.find((l) => l.ma === ma)[khoa].map((x) => x.ten);
    assert.deepStrictEqual(ten('nghi_huu', 'dieuKien'), ['gioi_tinh', 'quan_ham_ids', 'chuc_vu_ids', 'nam_sinh_tu', 'nam_sinh_den']);
    assert.deepStrictEqual(ten('phep_nam', 'dieuKien'), ['doi_tuong_ids', 'gioi_tinh', 'nam_cong_tac_tu', 'nam_cong_tac_den', 'thang_cong_tac_tu', 'thang_cong_tac_den']);
    assert.deepStrictEqual(ten('ngay_di_duong', 'dieuKien'), ['doi_tuong_ids', 'vung_dong_quan', 'khoang_cach_tu', 'khoang_cach_den']);
    assert.deepStrictEqual(ten('nghi_huu', 'ketQua'), ['tuoi_nam', 'tuoi_thang', 'cach_tinh']);
    assert.deepStrictEqual(ten('phep_nam', 'ketQua'), ['so_ngay']);
    const t = (ma, khoa) => dn.find((l) => l.ma === ma).dieuKien.find((x) => x.ten === khoa);
    assert.strictEqual(t('phep_nam', 'doi_tuong_ids').danhMuc, 'nhom_doi_tuong');
    assert.strictEqual(t('ngay_di_duong', 'vung_dong_quan').kieu, 'logic');
    // 4 nhom doi tuong co san trong danh muc
    const nhom = (await admin.goi('GET', '/api/danh-muc?loai=nhom_doi_tuong')).du.dong.map((d) => d.ma);
    assert.deepStrictEqual(nhom, ['si_quan', 'qncn', 'cnvcqp', 'hsq_bs']);
    // Khong con xuat Excel bang quy tac
    assert.strictEqual((await admin.goi('GET', '/api/quy-tac/xuat-excel')).ma, 404);
  } finally {
    await may.dong();
  }
});

test('quy tac nghi phep, ngay di duong: doi tuong, so THANG cong tac cho ha si quan, vung dong quan; nhom hsq_bs duoc bao ve', async () => {
  const may = await dungMayThu();
  try {
    const admin = await dang(may, 'qtri');
    const idNhom = (ma) => may.db.prepare("SELECT id FROM danh_muc WHERE loai = 'nhom_doi_tuong' AND ma = ?").get(ma).id;
    const [sq, hsq, qncn] = [idNhom('si_quan'), idNhom('hsq_bs'), idNhom('qncn')];
    const tao = (loai, dieuKien, ketQua = { so_ngay: 12 }) => admin.goi('POST', '/api/quy-tac', { loai, ten: 'Thu ' + loai, dieu_kien: dieuKien, ket_qua: ketQua });
    const dung = async (loai, dk) => assert.strictEqual((await tao(loai, dk)).ma, 201, JSON.stringify(dk));
    const sai = async (loai, dk, mau) => {
      const kq = await tao(loai, dk);
      assert.strictEqual(kq.ma, 400, JSON.stringify(dk) + ' => ' + kq.ma);
      assert.match(kq.du.loi, mau, JSON.stringify(dk));
    };
    await dung('phep_nam', { doi_tuong_ids: [sq, qncn], nam_cong_tac_tu: 0, nam_cong_tac_den: 4 });
    await dung('phep_nam', { doi_tuong_ids: [hsq], thang_cong_tac_tu: 0, thang_cong_tac_den: 11 });
    await dung('phep_nam', { doi_tuong_ids: [hsq] }); // chi doi tuong, khong gioi han cong tac
    await dung('ngay_di_duong', { doi_tuong_ids: [sq], vung_dong_quan: true, khoang_cach_tu: 0, khoang_cach_den: 50 });
    await dung('ngay_di_duong', { doi_tuong_ids: [hsq, sq], vung_dong_quan: false, khoang_cach_tu: 50.5 });

    await sai('phep_nam', { doi_tuong_ids: [hsq, sq], thang_cong_tac_tu: 0 }, /riêng cho hạ sĩ quan/);
    await sai('phep_nam', { doi_tuong_ids: [hsq], nam_cong_tac_tu: 1 }, /số tháng công tác/);
    await sai('phep_nam', { doi_tuong_ids: [sq], thang_cong_tac_tu: 1 }, /dành riêng/);
    await sai('phep_nam', { thang_cong_tac_tu: 1 }, /dành riêng/);
    await sai('phep_nam', { nam_cong_tac_tu: 1, thang_cong_tac_tu: 1 }, /không dùng cả hai/);
    await sai('phep_nam', { doi_tuong_ids: [hsq], thang_cong_tac_tu: 12, thang_cong_tac_den: 3 }, /không được lớn hơn/);
    await sai('phep_nam', { doi_tuong_ids: [99999] }, /không có trong danh mục/);
    await sai('phep_nam', { doi_tuong_ids: [] }, /Điều kiện/);
    await sai('phep_nam', { quan_ham_ids: [1] }, /quan_ham_ids/); // quan ham chi con o quy tac nghi huu
    await sai('ngay_di_duong', { chuc_vu_ids: [1] }, /chuc_vu_ids/);
    await sai('ngay_di_duong', { vung_dong_quan: 'co' }, /Điều kiện/);
    await sai('ngay_di_duong', { thang_cong_tac_tu: 1 }, /thang_cong_tac_tu/);
    await sai('nghi_huu', { doi_tuong_ids: [sq] }, /doi_tuong_ids/);

    const ds = (await admin.goi('GET', '/api/quy-tac')).du.quyTac;
    assert.strictEqual(ds.length, 5);
    assert.strictEqual(ds.find((q) => q.dieu_kien.vung_dong_quan === true).dieu_kien.vung_dong_quan, true);
    assert.strictEqual(ds.find((q) => q.dieu_kien.vung_dong_quan === false).dieu_kien.khoang_cach_tu, 50.5);
    // Nhom ha si quan, binh si khong xoa, khong tat (phan mem dung ma nay)
    assert.strictEqual((await admin.goi('DELETE', '/api/danh-muc/' + hsq)).ma, 400);
    assert.strictEqual((await admin.goi('PUT', '/api/danh-muc/' + hsq, { dang_dung: false })).ma, 400);
    assert.strictEqual((await admin.goi('PUT', '/api/danh-muc/' + hsq, { ten: 'Hạ sĩ quan - binh sĩ' })).ma, 200);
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
test('goiYPhep: doi tuong, THANG cong tac cho ha si quan, vung dong quan; thieu doi tuong thi khong doan', () => {
  const { taoDbThu } = require('./tro-giup-db');
  const db = taoDbThu();
  const idNhom = (ma) => db.prepare("SELECT id FROM danh_muc WHERE loai = 'nhom_doi_tuong' AND ma = ?").get(ma).id;
  const [sq, hsq] = [idNhom('si_quan'), idNhom('hsq_bs')];
  const n = nguoi(db, 'nam');
  const dat = (nhom, batDau) => db.prepare('UPDATE quan_nhan SET nhom_doi_tuong_id = ?, ngay_bat_dau_tinh_tham_nien_chuan = ? WHERE id = ?').run(nhom, batDau, n.id);
  const lay = () => db.prepare('SELECT * FROM quan_nhan WHERE id = ?').get(n.id);
  const goi = (ngay, km, vung) => bm.goiYPhep({ db, quanNhan: lay(), ngayBatDau: ngay, khoangCachKm: km, vungDongQuan: vung });

  themQuyTac(db, 'phep_nam', 'SQ duoi 5 nam', { doi_tuong_ids: [sq], nam_cong_tac_tu: 0, nam_cong_tac_den: 4 }, { so_ngay: 12 });
  themQuyTac(db, 'phep_nam', 'SQ tu 5 nam', { doi_tuong_ids: [sq], nam_cong_tac_tu: 5 }, { so_ngay: 15 });
  themQuyTac(db, 'phep_nam', 'HSQ duoi 12 thang', { doi_tuong_ids: [hsq], thang_cong_tac_tu: 0, thang_cong_tac_den: 11 }, { so_ngay: 10 });
  themQuyTac(db, 'phep_nam', 'HSQ tu 12 thang', { doi_tuong_ids: [hsq], thang_cong_tac_tu: 12 }, { so_ngay: 13 });
  themQuyTac(db, 'ngay_di_duong', 'SQ thuong gan', { doi_tuong_ids: [sq], vung_dong_quan: false, khoang_cach_tu: 0, khoang_cach_den: 100 }, { so_ngay: 1 });
  themQuyTac(db, 'ngay_di_duong', 'SQ thuong xa', { doi_tuong_ids: [sq], vung_dong_quan: false, khoang_cach_tu: 100.5 }, { so_ngay: 3 });
  themQuyTac(db, 'ngay_di_duong', 'SQ vung xa gan', { doi_tuong_ids: [sq], vung_dong_quan: true, khoang_cach_tu: 0, khoang_cach_den: 100 }, { so_ngay: 2 });
  themQuyTac(db, 'ngay_di_duong', 'SQ vung xa xa', { doi_tuong_ids: [sq], vung_dong_quan: true, khoang_cach_tu: 100.5 }, { so_ngay: 4 });

  // Si quan 6 nam: phep theo NAM; ngay di duong doi theo vung dong quan va khoang cach
  dat(sq, '2020-03-01');
  let g = goi('2026-04-10', 50, false);
  assert.deepStrictEqual([g.soNamCongTac, g.phepNam.soNgay, g.phepNam.quyTac.ten], [6, 15, 'SQ tu 5 nam']);
  assert.strictEqual(g.diDuong.soNgay, 1);
  assert.strictEqual(goi('2026-04-10', 50, true).diDuong.soNgay, 2, 'dong quan o vung xa: so ngay khac');
  assert.strictEqual(goi('2026-04-10', 300, false).diDuong.soNgay, 3);
  assert.strictEqual(goi('2026-04-10', 300, true).diDuong.soNgay, 4);
  assert.strictEqual(goi('2026-04-10', 300, undefined).diDuong.soNgay, 3, 'khong noi gi = khong o vung xa');
  assert.strictEqual(goi('2026-04-10', 300, true).vungDongQuan, true);
  assert.strictEqual(goi('2025-02-28', 50, false).phepNam.soNgay, 12, 'duoi 5 nam tron');

  // Ha si quan, binh si: dem THANG cong tac; khong dung quy tac cua si quan
  dat(hsq, '2026-01-15');
  g = goi('2026-04-10', 50, false);
  assert.deepStrictEqual([g.soThangCongTac, g.phepNam.soNgay, g.phepNam.quyTac.ten], [2, 10, 'HSQ duoi 12 thang']);
  assert.strictEqual(goi('2027-01-14', 50, false).phepNam.soNgay, 10, '11 thang tron');
  assert.strictEqual(goi('2027-01-15', 50, false).phepNam.soNgay, 13, 'tron 12 thang');
  assert.strictEqual(g.diDuong.trangThai, 'chua_co_quy_tac', 'quy tac ngay di duong hien co chi cho si quan');

  // Chua khai doi tuong: khong doan
  dat(null, '2020-03-01');
  g = goi('2026-04-10', 50, false);
  assert.strictEqual(g.phepNam.trangThai, 'thieu_du_lieu');
  assert.deepStrictEqual(g.phepNam.thieuGi, ['nhom_doi_tuong']);
  assert.strictEqual(g.diDuong.trangThai, 'thieu_du_lieu');
  // Chua co ngay bat dau tinh tham nien (hsq can THANG cong tac)
  dat(hsq, null);
  g = goi('2026-04-10', 50, false);
  assert.strictEqual(g.phepNam.trangThai, 'thieu_du_lieu');
  assert.ok(g.phepNam.thieuGi.includes('thang_cong_tac'));
  // Quy tac chi theo doi tuong, khong gioi han cong tac: khong can ngay bat dau
  themQuyTac(db, 'phep_nam', 'HSQ chung', { doi_tuong_ids: [hsq] }, { so_ngay: 9 });
  db.prepare("UPDATE quy_tac SET dang_dung = 0 WHERE ten LIKE 'HSQ %' AND ten != 'HSQ chung'").run();
  assert.strictEqual(goi('2026-04-10', 50, false).phepNam.soNgay, 9);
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

test('API goi y phep: phep nam, di duong, da di, con lai, vuot; thieu quy tac / du lieu thi khong ket luan; loi tham so', async () => {
  const may = await dungMayThu();
  try {
    const admin = await dang(may, 'qtri');
    const sq = may.db.prepare("SELECT id FROM danh_muc WHERE loai = 'nhom_doi_tuong' AND ma = 'si_quan'").get().id;
    // Nguoi khong co dong trang thai nao (de so phep da dang ky bat dau tu 0)
    const n = may.db.prepare("SELECT * FROM quan_nhan WHERE gioi_tinh = 'nam' AND id NOT IN (SELECT quan_nhan_id FROM trang_thai_quan_nhan) ORDER BY id LIMIT 1").get();
    may.db.prepare("UPDATE quan_nhan SET nhom_doi_tuong_id = ?, ngay_bat_dau_tinh_tham_nien_chuan = '2020-03-01' WHERE id = ?").run(sq, n.id);
    const url = (them) => '/api/quy-tac/goi-y-phep?quan_nhan_id=' + n.id + '&' + them;
    const hoi = async (them) => (await admin.goi('GET', url(them))).du;
    const phepId = may.db.prepare("SELECT id FROM danh_muc WHERE loai = 'trang_thai' AND ma = 'nghi_phep'").get().id;

    // Chua co quy tac: khong ket luan, khong bao vuot
    let kq = await hoi('tu_ngay=10/04/2026&den_ngay=26/04/2026');
    assert.deepStrictEqual([kq.coQuyPhep, kq.coGoiY, kq.vuot, kq.soNgayNhap, kq.conLai], [false, false, false, 17, null]);

    themQuyTac(may.db, 'phep_nam', 'SQ tu 5 nam', { doi_tuong_ids: [sq], nam_cong_tac_tu: 5 }, { so_ngay: 15 });
    themQuyTac(may.db, 'ngay_di_duong', 'SQ xa', { doi_tuong_ids: [sq], khoang_cach_tu: 100 }, { so_ngay: 2 });

    // 17 ngay, phep 15 (+ 2 di duong rieng): vuot 2 ngay
    kq = await hoi('tu_ngay=10/04/2026&den_ngay=26/04/2026&khoang_cach_km=300');
    assert.deepStrictEqual(
      { cq: kq.coQuyPhep, cg: kq.coGoiY, tong: kq.tongPhepNam, dd: kq.soNgayDiDuong, gy: kq.goiYTong, nhap: kq.soNgayNhap, dk: kq.daNghi.daDangKy, con: kq.conLai, sau: kq.conLaiSauDotNay, vuot: kq.vuot, nv: kq.soNgayVuot },
      { cq: true, cg: true, tong: 15, dd: 2, gy: 17, nhap: 17, dk: 0, con: 15, sau: -2, vuot: true, nv: 2 }
    );
    assert.strictEqual(kq.goiY.phepNam.quyTac.ten, 'SQ tu 5 nam');
    // Dung 15 ngay: khong vuot
    kq = await hoi('tu_ngay=10/04/2026&den_ngay=24/04/2026&khoang_cach_km=300,5');
    assert.deepStrictEqual([kq.vuot, kq.conLaiSauDotNay], [false, 0]);

    // Da dang ky 10 ngay phep trong nam: con lai 5; dot 11 ngay vuot 6; dot 5 ngay vua het
    const dong = Number(may.db.prepare("INSERT INTO trang_thai_quan_nhan (quan_nhan_id, trang_thai_id, tu_ngay, den_ngay) VALUES (?, ?, '2026-02-01', '2026-02-10')").run(n.id, phepId).lastInsertRowid);
    kq = await hoi('tu_ngay=10/04/2026&den_ngay=20/04/2026&khoang_cach_km=300');
    assert.deepStrictEqual([kq.daNghi.daDangKy, kq.conLai, kq.conLaiSauDotNay, kq.vuot, kq.soNgayVuot], [10, 5, -6, true, 6]);
    kq = await hoi('tu_ngay=10/04/2026&den_ngay=14/04/2026&khoang_cach_km=300');
    assert.deepStrictEqual([kq.conLaiSauDotNay, kq.vuot], [0, false]);
    // Dang sua chinh dot do: khong tinh trung
    kq = await hoi('tu_ngay=01/02/2026&den_ngay=10/02/2026&khoang_cach_km=300&bo_qua_dong=' + dong);
    assert.deepStrictEqual([kq.daNghi.daDangKy, kq.conLai, kq.vuot], [0, 15, false]);
    // Chua nhap khoang cach: khong du can cu ngay di duong (khong co goi y tong) nhung phep nam van kiem tra duoc
    kq = await hoi('tu_ngay=10/04/2026&den_ngay=20/04/2026');
    assert.deepStrictEqual([kq.coQuyPhep, kq.coGoiY, kq.goiYTong, kq.vuot], [true, false, null, true]);
    assert.strictEqual(kq.goiY.diDuong.trangThai, 'thieu_du_lieu');
    // Chua nhap den ngay: co goi y, khong co so ngay nhap, khong bao vuot
    kq = await hoi('tu_ngay=10/04/2026&khoang_cach_km=300');
    assert.deepStrictEqual([kq.goiYTong, kq.soNgayNhap, kq.conLaiSauDotNay, kq.vuot], [17, null, null, false]);
    // Dot vat sang nam sau: chi phan thuoc nam cua "tu ngay" tinh vao phep nam do
    kq = await hoi('tu_ngay=28/12/2026&den_ngay=05/01/2027&khoang_cach_km=300');
    assert.deepStrictEqual([kq.soNgayNhap, kq.soNgayNhapTrongNam, kq.daNghi.nam], [9, 4, 2026]);
    // Vung dong quan duoc chap nhan
    assert.strictEqual((await admin.goi('GET', url('tu_ngay=10/04/2026&vung_dong_quan=1&khoang_cach_km=300'))).ma, 200);

    const loi = async (duongDan, ma) => assert.strictEqual((await admin.goi('GET', duongDan)).ma, ma, duongDan);
    await loi('/api/quy-tac/goi-y-phep?quan_nhan_id=99999&tu_ngay=10/04/2026', 404);
    await loi(url('tu_ngay=31/02/2026'), 400);
    await loi(url('tu_ngay=10/04/2026&den_ngay=09/04/2026'), 400);
    await loi(url('tu_ngay=10/04/2026&khoang_cach_km=abc'), 400);
    await loi(url('tu_ngay=10/04/2026&khoang_cach_km=-5'), 400);
    await loi(url('tu_ngay=10/04/2026&vung_dong_quan=2'), 400);
    await loi(url('den_ngay=10/04/2026'), 400);
    await loi('/api/quy-tac/goi-y-phep?tu_ngay=10/04/2026', 400);
    await loi(url('tu_ngay=10/04/2026&khong_co=1'), 400);
  } finally {
    await may.dong();
  }
});

test('nhap dot nghi phep: so ngay dang ky + phep da dang ky trong nam vuot tong phep nam thi bat ghi ly do (409) va ghi nhat ky', async () => {
  const may = await dungMayThu();
  try {
    const admin = await dang(may, 'qtri');
    const sq = may.db.prepare("SELECT id FROM danh_muc WHERE loai = 'nhom_doi_tuong' AND ma = 'si_quan'").get().id;
    const ids = may.db.prepare('SELECT id FROM quan_nhan WHERE id NOT IN (SELECT quan_nhan_id FROM trang_thai_quan_nhan) ORDER BY id LIMIT 4').all().map((r) => r.id);
    const url = (i) => '/api/trang-thai/quan-nhan/' + ids[i];
    const phep = may.db.prepare("SELECT id FROM danh_muc WHERE loai = 'trang_thai' AND ma = 'nghi_phep'").get().id;
    const demDong = (i) => may.db.prepare('SELECT COUNT(*) AS n FROM trang_thai_quan_nhan WHERE quan_nhan_id = ?').get(ids[i]).n;
    const body = (them) => ({ trang_thai_id: phep, tu_ngay: '10/04/2026', den_ngay: '24/04/2026', ...them }); // mac dinh 15 ngay
    const nhatKyVuot = () => may.db.prepare("SELECT chi_tiet FROM nhat_ky WHERE hanh_dong = 'phep_vuot_quy' ORDER BY id").all().map((d) => JSON.parse(d.chi_tiet));

    // Chua co quy tac: nhap thoai mai (nhu cu)
    assert.strictEqual((await admin.goi('POST', url(3), body({ den_ngay: '30/04/2026' }))).ma, 201);

    for (const id of ids.slice(0, 3)) {
      may.db.prepare("UPDATE quan_nhan SET nhom_doi_tuong_id = ?, ngay_bat_dau_tinh_tham_nien_chuan = '2020-03-01' WHERE id = ?").run(sq, id);
    }
    themQuyTac(may.db, 'phep_nam', 'SQ tu 5 nam', { doi_tuong_ids: [sq], nam_cong_tac_tu: 5 }, { so_ngay: 15 });

    // 15 ngay = vua du: duoc, khong can ly do (khong nhap km cung kiem tra duoc vi phep nam khong phu thuoc km)
    assert.strictEqual((await admin.goi('POST', url(0), body({}))).ma, 201);
    assert.strictEqual(nhatKyVuot().length, 0);
    // Them 1 ngay phep nua trong nam: vuot 1 ngay -> bi chan, noi ro so ngay, khong ghi gi
    const chan = await admin.goi('POST', url(0), body({ tu_ngay: '01/06/2026', den_ngay: '01/06/2026' }));
    assert.strictEqual(chan.ma, 409);
    assert.strictEqual(chan.du.ma, 'CAN_LY_DO_VUOT_PHEP');
    assert.match(chan.du.loi, /16 ngày, vượt tổng phép năm theo quy tắc \(15 ngày\) 1 ngày/);
    assert.deepStrictEqual([chan.du.goiY.soNgayVuot, chan.du.goiY.daNghi.daDangKy], [1, 15]);
    assert.strictEqual(demDong(0), 1);
    // Ly do chi co khoang trang van bi chan; co ly do thi luu va ghi nhat ky rieng
    assert.strictEqual((await admin.goi('POST', url(0), body({ tu_ngay: '01/06/2026', den_ngay: '01/06/2026', ly_do_vuot_phep: '   ' }))).ma, 400);
    const ok = await admin.goi('POST', url(0), body({ tu_ngay: '01/06/2026', den_ngay: '01/06/2026', ly_do_vuot_phep: 'Nghi them theo lenh chi huy' }));
    assert.strictEqual(ok.ma, 201, JSON.stringify(ok.du));
    assert.deepStrictEqual(nhatKyVuot(), [{ dongId: ok.du.id, nam: 2026, soNgayDotNay: 1, daDangKy: 15, tongPhepNam: 15, soNgayVuot: 1, lyDo: 'Nghi them theo lenh chi huy' }]);
    // Khong co "den ngay" (phep chua ket thuc): khong so sanh
    assert.strictEqual((await admin.goi('POST', url(1), body({ den_ngay: null }))).ma, 201);
    // Nguoi khac (khong chung quota): 14 ngay khong vuot
    assert.strictEqual((await admin.goi('POST', url(2), body({ den_ngay: '23/04/2026' }))).ma, 201);
    assert.strictEqual(nhatKyVuot().length, 1);
    // Sua dot 15 ngay (dong dau cua nguoi 0) thanh 16 ngay: tu tinh dot cu nen 16 + 1 ngay da them = 17 > 15 => can ly do
    const dongDau = may.db.prepare('SELECT id FROM trang_thai_quan_nhan WHERE quan_nhan_id = ? AND tu_ngay = ?').get(ids[0], '2026-04-10').id;
    const sua = (them) => admin.goi('PUT', '/api/trang-thai/' + dongDau, body({ den_ngay: '25/04/2026', ...them }));
    assert.strictEqual((await sua({})).ma, 409);
    assert.strictEqual((await sua({ ly_do_vuot_phep: 'Gia han' })).ma, 200);
    assert.strictEqual(nhatKyVuot().length, 2);
    // Sua ve 14 ngay: 14 + 1 = 15 khong vuot, khong can ly do
    assert.strictEqual((await admin.goi('PUT', '/api/trang-thai/' + dongDau, body({ den_ngay: '23/04/2026' }))).ma, 200);
    assert.strictEqual(nhatKyVuot().length, 2);
    // Loai khac (cong tac) khong bi kiem tra
    const congTac = may.db.prepare("SELECT id FROM danh_muc WHERE loai = 'trang_thai' AND ma = 'cong_tac'").get().id;
    assert.strictEqual((await admin.goi('POST', url(0), body({ trang_thai_id: congTac, tu_ngay: '01/09/2026', den_ngay: '30/09/2026' }))).ma, 201);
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
