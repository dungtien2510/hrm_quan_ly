"use strict";
// Kiem thu hieu nang va dung dan o 5.000 ho so gia (Buoc 7c). Chay: node --test server/test/hieu-nang-5000.test.js
// Muc tieu: moi yeu cau tim kiem / loc / sap xep / phan trang duoi 1 giay; ket qua dung so nguoi (doi chieu bang SQL khac
// hoac JS doc lap); 5 may con cung tim mot luc van on. Neu may cham ma do vi thoi gian, bao lai bang so in ra.
const { describe, it, before, after } = require("node:test");
const assert = require("node:assert");
const { dungMayThu, Khach, MAT_KHAU } = require("./tro-giup");
const { taoDuLieuGia } = require("../scripts/tao-du-lieu-gia");
const { ngayDuongLich, tinhTuoi } = require("../../shared/ngay-chuoi.js");
const { MUC } = require("../../shared/truong-muc.js");
const { CAC_COT } = require("../modules/quan-nhan/tim-kiem");
const { CAC_BO_LOC } = require("../modules/quan-nhan/bo-loc");

const SO_HO_SO = 5000;
const GIOI_HAN_MS = 1000;
const DUONG_DAN = "/api/quan-nhan/tim-kiem";

function hoi(khach, tham = {}) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(tham)) {
    p.set(k, typeof v === "object" ? JSON.stringify(v) : String(v));
  }
  return khach.goi("GET", DUONG_DAN + "?" + p.toString());
}
// Goi va do thoi gian (ms)
async function chay(khach, tham) {
  const bat = process.hrtime.bigint();
  const kq = await hoi(khach, tham);
  return { ...kq, ms: Number(process.hrtime.bigint() - bat) / 1e6 };
}

describe(SO_HO_SO + " ho so gia", () => {
  let may;
  let daydu;
  let motso;
  const dem = (sql, ...tham) => may.db.prepare(sql).get(...tham).n;
  const idDm = (loai, ma) =>
    may.db
      .prepare("SELECT id FROM danh_muc WHERE loai = ? AND ma = ?")
      .get(loai, ma).id;
  const bangThoiGian = [];
  const ghiThoiGian = (ten, ms) =>
    bangThoiGian.push({ yeu_cau: ten, ms: Math.round(ms) });

  before(async () => {
    may = await dungMayThu({ duLieuGia: false });
    const bat = Date.now();
    taoDuLieuGia(may.db, { homNay: new Date(2026, 10, 11), soLuong: SO_HO_SO });
    console.log(
      "Tao " + SO_HO_SO + " ho so gia mat " + (Date.now() - bat) + " ms",
    );
    daydu = new Khach(may.goc);
    assert.strictEqual((await daydu.dangNhap("daydu", MAT_KHAU.daydu)).ma, 200);
    motso = new Khach(may.goc);
    assert.strictEqual((await motso.dangNhap("motso", MAT_KHAU.motso)).ma, 200);
  });

  after(async () => {
    console.table(bangThoiGian);
    await may.dong();
  });

  it("du lieu day du va phan trang sau: duyet het cac trang khong trung, khong sot", async () => {
    assert.strictEqual(dem("SELECT COUNT(*) AS n FROM quan_nhan"), SO_HO_SO);
    const daThay = new Set();
    let chamNhat = 0;
    for (let trang = 1; trang <= SO_HO_SO / 100; trang += 1) {
      const kq = await chay(daydu, { trang, soDong: 100 });
      assert.strictEqual(kq.ma, 200);
      assert.strictEqual(kq.du.tong, SO_HO_SO);
      assert.strictEqual(kq.du.dong.length, 100, "trang " + trang);
      kq.du.dong.forEach((d) => daThay.add(d.id));
      chamNhat = Math.max(chamNhat, kq.ms);
    }
    ghiThoiGian("duyet 50 trang x 100 dong (cham nhat)", chamNhat);
    assert.ok(
      chamNhat < GIOI_HAN_MS,
      "trang cham nhat mat " + chamNhat + " ms",
    );
    assert.strictEqual(daThay.size, SO_HO_SO);
    const quaCuoi = await chay(daydu, {
      trang: SO_HO_SO / 100 + 1,
      soDong: 100,
    });
    assert.strictEqual(quaCuoi.du.dong.length, 0);
  });

  it("15 bo loc: moi bo loc duoi 1 giay va dung so nguoi (doi chieu SQL / JS doc lap)", async () => {
    const homNay = ngayDuongLich();
    const thamSo = {
      don_vi: { ids: [idDm("don_vi", "gia_sd")] },
      quan_ham: { ids: [idDm("quan_ham", "dai_uy")] },
      chuc_vu: { ids: [idDm("chuc_vu", "dai_doi_truong")] },
      gioi_tinh: { gia_tri: "nu" },
      do_tuoi: { tu: 25, den: 40 },
      trang_thai: { ids: [idDm("trang_thai", "benh_xa")] },
      co_gia_dinh: { gia_tri: true },
      co_con: { gia_tri: true },
      con_duoi_n_tuoi: { n: 6 },
      nam_sinh_con: { tu_nam: 2020 },
      la_dang_vien: { gia_tri: true },
      hinh_thuc_khen_thuong: {
        ids: [idDm("hinh_thuc_khen_thuong", "giay_khen")],
        tu_nam: 2015,
      },
      nam_ky_luat: { con_hieu_luc: true },
      trinh_do: { ids: [idDm("hoc_ham_hoc_vi", "cu_nhan")] },
    };
    assert.deepStrictEqual(
      Object.keys(thamSo).concat("sap_nghi_huu").sort(),
      Object.keys(CAC_BO_LOC).sort(),
    );

    // Mong doi: SQL khac cau truc voi bo loc, hoac JS doc lap
    const tuoiHoSo = (ngaySinh) =>
      (tinhTuoi(ngaySinh, homNay) || { tuoi: -1 }).tuoi;
    const mong = {
      don_vi: SO_HO_SO,
      quan_ham: dem(
        "SELECT COUNT(*) AS n FROM quan_nhan WHERE quan_ham_id = (SELECT id FROM danh_muc WHERE ma = 'dai_uy')",
      ),
      chuc_vu: dem(
        "SELECT COUNT(*) AS n FROM quan_nhan WHERE chuc_vu_id = (SELECT id FROM danh_muc WHERE ma = 'dai_doi_truong')",
      ),
      gioi_tinh: dem(
        "SELECT COUNT(*) AS n FROM quan_nhan WHERE gioi_tinh = 'nu'",
      ),
      do_tuoi: may.db
        .prepare("SELECT ngay_sinh FROM quan_nhan")
        .all()
        .filter(
          (h) => tuoiHoSo(h.ngay_sinh) >= 25 && tuoiHoSo(h.ngay_sinh) <= 40,
        ).length,
      trang_thai: dem(
        "SELECT COUNT(DISTINCT quan_nhan_id) AS n FROM trang_thai_quan_nhan WHERE trang_thai_id = (SELECT id FROM danh_muc WHERE ma = 'benh_xa') AND tu_ngay <= ? AND COALESCE(den_ngay, '9999-12-31') >= ?",
        homNay,
        homNay,
      ),
      co_gia_dinh: dem(
        "SELECT COUNT(DISTINCT quan_nhan_id) AS n FROM than_nhan WHERE nhom = 'ban_than' AND quan_he IN ('vo', 'chong') AND tinh_chat IS NULL",
      ),
      co_con: dem(
        "SELECT COUNT(DISTINCT quan_nhan_id) AS n FROM than_nhan WHERE quan_he = 'con'",
      ),
      con_duoi_n_tuoi: new Set(
        may.db
          .prepare(
            "SELECT quan_nhan_id, ngay_sinh_chuan FROM than_nhan WHERE quan_he = 'con'",
          )
          .all()
          .filter((c) => {
            const t = tinhTuoi(c.ngay_sinh_chuan, homNay);
            return !t || t.tuoi < 6;
          })
          .map((c) => c.quan_nhan_id),
      ).size,
      nam_sinh_con: dem(
        "SELECT COUNT(DISTINCT quan_nhan_id) AS n FROM than_nhan WHERE quan_he = 'con' AND ngay_sinh_nam >= 2020",
      ),
      la_dang_vien: dem(
        "SELECT COUNT(*) AS n FROM quan_nhan WHERE la_dang_vien = 1",
      ),
      hinh_thuc_khen_thuong: dem(
        "SELECT COUNT(DISTINCT quan_nhan_id) AS n FROM khen_thuong WHERE hinh_thuc_khen_thuong_id = (SELECT id FROM danh_muc WHERE ma = 'giay_khen') AND thoi_diem_nam >= 2015",
      ),
      nam_ky_luat: dem(
        "SELECT COUNT(DISTINCT quan_nhan_id) AS n FROM ky_luat_tien_an_tien_su WHERE loai = 'ky_luat' AND con_hieu_luc = 1",
      ),
      trinh_do: dem(
        "SELECT COUNT(*) AS n FROM quan_nhan WHERE hoc_ham_hoc_vi_cao_nhat_id = (SELECT id FROM danh_muc WHERE ma = 'cu_nhan')",
      ),
    };
    for (const [id, tham] of Object.entries(thamSo)) {
      const kq = await chay(daydu, { loc: { dieuKien: [{ id, ...tham }] } });
      assert.strictEqual(kq.ma, 200, id + " " + JSON.stringify(kq.du));
      ghiThoiGian("loc " + id, kq.ms);
      assert.ok(kq.ms < GIOI_HAN_MS, "bo loc " + id + " mat " + kq.ms + " ms");
      assert.strictEqual(
        kq.du.tong,
        mong[id],
        "bo loc " + id + " ra sai so nguoi",
      );
    }
    assert.ok(
      Object.values(mong).filter((n) => n > 0).length >= 10,
      "du lieu gia phai cho nhieu ket qua khac 0",
    );

    // Ghep nhieu bo loc cung luc (ca bo loc ton kem nhat) van duoi 1 giay
    const phuc = await chay(daydu, {
      loc: {
        noi: "va",
        dieuKien: [
          { id: "don_vi", ids: [idDm("don_vi", "gia_sd")] },
          { id: "do_tuoi", tu: 20, den: 50 },
          {
            noi: "hoac",
            dieuKien: [
              { id: "co_con", gia_tri: true },
              { id: "la_dang_vien", gia_tri: true },
              { id: "trang_thai", ids: [idDm("trang_thai", "nghi_phep")] },
            ],
          },
          { id: "con_duoi_n_tuoi", n: 10 },
        ],
      },
      sapXep: "quan_ham_id",
    });
    assert.strictEqual(phuc.ma, 200);
    ghiThoiGian("loc phuc hop 6 dieu kien + sap xep", phuc.ms);
    assert.ok(phuc.ms < GIOI_HAN_MS, "loc phuc hop mat " + phuc.ms + " ms");
  });

  it("sap xep theo tung cot, ca hai huong: duoi 1 giay va dung thu tu", async () => {
    for (const cot of CAC_COT) {
      for (const huong of ["tang", "giam"]) {
        const kq = await chay(daydu, { sapXep: cot.ma, huong, soDong: 50 });
        assert.strictEqual(kq.ma, 200, cot.ma);
        ghiThoiGian("sap xep " + cot.ma + " " + huong, kq.ms);
        assert.ok(
          kq.ms < GIOI_HAN_MS,
          "sap xep " + cot.ma + " " + huong + " mat " + kq.ms + " ms",
        );
        assert.strictEqual(kq.du.dong.length, 50);
        const gt = kq.du.dong.map((d) => d[cot.ma]);
        if (cot.ma === "ngay_sinh") {
          const mau = gt.slice().sort();
          assert.deepStrictEqual(
            gt,
            huong === "tang" ? mau : mau.reverse(),
            "ngay sinh sai thu tu",
          );
        }
        if (cot.ma === "quan_ham_id") {
          const thuTu = gt.map(
            (id) =>
              may.db.prepare("SELECT thu_tu FROM danh_muc WHERE id = ?").get(id)
                .thu_tu,
          );
          const mau = thuTu.slice().sort((a, b) => a - b);
          assert.deepStrictEqual(
            thuTu,
            huong === "tang" ? mau : mau.reverse(),
            "quan ham sai thu tu",
          );
        }
      }
    }
  });

  it("tim nhanh va tim trong tung muc: duoi 1 giay; tim dung mot nguoi o quy mo lon", async () => {
    const nhanh = await chay(motso, { q: "nguyen van" });
    assert.strictEqual(nhanh.ma, 200);
    assert.ok(nhanh.du.tong > 0);
    ghiThoiGian('tim nhanh han che "nguyen van"', nhanh.ms);
    assert.ok(nhanh.ms < GIOI_HAN_MS, "tim nhanh mat " + nhanh.ms + " ms");

    const sapXepTen = await chay(daydu, {
      q: "van",
      sapXep: "ho_ten_khai_sinh",
    });
    ghiThoiGian("tim nhanh day du + sap xep ten", sapXepTen.ms);
    assert.ok(sapXepTen.ms < GIOI_HAN_MS);

    for (const m of MUC) {
      const kq = await chay(daydu, { muc: m.ma, q: "nguyen" });
      assert.strictEqual(
        kq.ma,
        200,
        "tim trong muc " + m.ma + " " + JSON.stringify(kq.du),
      );
      ghiThoiGian("tim trong muc " + m.ma, kq.ms);
      assert.ok(
        kq.ms < GIOI_HAN_MS,
        "tim trong muc " + m.ma + " mat " + kq.ms + " ms",
      );
    }

    // Mot nguoi cu the o giua 5.000 ho so: tim theo ma, theo can cuoc khop chinh xac
    const nguoi = may.db
      .prepare(
        "SELECT ma_quan_nhan, so_can_cuoc FROM quan_nhan WHERE ma_quan_nhan = 'GIA.3333'",
      )
      .get();
    const theoMa = await chay(motso, { q: nguoi.ma_quan_nhan.toLowerCase() });
    assert.strictEqual(theoMa.du.tong, 1);
    assert.strictEqual(theoMa.du.dong[0].ma_quan_nhan, "GIA.3333");
    const theoSo = await chay(daydu, { canCuoc: nguoi.so_can_cuoc });
    assert.strictEqual(theoSo.du.tong, 1);
    assert.strictEqual(theoSo.du.dong[0].ma_quan_nhan, "GIA.3333");
    ghiThoiGian("tim theo so can cuoc", theoSo.ms);
    assert.ok(theoSo.ms < GIOI_HAN_MS);
    assert.strictEqual(
      (await hoi(daydu, { canCuoc: nguoi.so_can_cuoc.slice(0, -1) })).du.tong,
      0,
      "khong tim mo",
    );
  });

  it("5 may con cung tim mot luc (moi may 10 yeu cau): tat ca 200, tong thoi gian hop ly", async () => {
    const may5 = [
      [daydu, "daydu"],
      [motso, "motso"],
    ];
    for (const ten of ["daydu", "motso", "daydu"]) {
      const k = new Khach(may.goc);
      assert.strictEqual((await k.dangNhap(ten, MAT_KHAU[ten])).ma, 200);
      may5.push([k, ten]);
    }
    const kichBan = (ten) => {
      const chung = [
        { q: "nguyen van" },
        { sapXep: "ho_ten_khai_sinh" },
        {
          loc: {
            dieuKien: [
              { id: "gioi_tinh", gia_tri: "nam" },
              { id: "do_tuoi", tu: 22, den: 45 },
            ],
          },
        },
        { trang: 20, soDong: 50 },
        {
          loc: {
            dieuKien: [{ id: "don_vi", ids: [idDm("don_vi", "gia_sd")] }],
          },
          sapXep: "quan_ham_id",
          huong: "giam",
        },
      ];
      return ten === "daydu"
        ? [
            ...chung,
            { muc: "than_nhan", q: "nguyen" },
            { loc: { dieuKien: [{ id: "co_con", gia_tri: true }] } },
            { muc: "khen_thuong", q: "qd" },
            { canCuoc: "900000001" },
            { loc: { dieuKien: [{ id: "la_dang_vien", gia_tri: true }] } },
          ]
        : [...chung, ...chung];
    };
    const bat = Date.now();
    let chamNhat = 0;
    await Promise.all(
      may5.map(async ([khach, ten]) => {
        const ds = kichBan(ten);
        for (let i = 0; i < 10; i += 1) {
          const kq = await chay(khach, ds[i % ds.length]);
          assert.strictEqual(
            kq.ma,
            200,
            ten +
              " " +
              JSON.stringify(ds[i % ds.length]) +
              " => " +
              kq.ma +
              " " +
              JSON.stringify(kq.du),
          );
          chamNhat = Math.max(chamNhat, kq.ms);
        }
      }),
    );
    const tongMs = Date.now() - bat;
    ghiThoiGian("5 may x 10 yeu cau: tong thoi gian", tongMs);
    ghiThoiGian("5 may x 10 yeu cau: yeu cau cham nhat", chamNhat);
    assert.ok(tongMs < 8000, "50 yeu cau dong thoi mat " + tongMs + " ms");
  });
});
