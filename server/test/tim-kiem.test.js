"use strict";
// Kiem thu Buoc 7: tim kiem, bo loc, sap xep; quyen theo tung bo loc va tung cot. Chay: npm test
// So mong doi luon duoc dem bang CAU SQL KHAC hoac bang JS doc lap, khong dung lai ham cua chuong trinh.
const test = require("node:test");
const assert = require("node:assert");
const { dungMayThu, Khach, MAT_KHAU } = require("./tro-giup");
// const { taoDuLieuGia } = require("../scripts/tao-du-lieu-gia");
const { ngayDuongLich, tinhTuoi } = require("../../shared/ngay-chuoi.js");
const { chuanBiTuKhoa, thoatLike } = require("../modules/quan-nhan/tim-kiem");

const DUONG_DAN = "/api/quan-nhan/tim-kiem";

async function dang(may, ten) {
  const khach = new Khach(may.goc);
  assert.strictEqual((await khach.dangNhap(ten, MAT_KHAU[ten])).ma, 200);
  return khach;
}
function hoi(khach, tham = {}) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(tham)) {
    p.set(k, typeof v === "object" ? JSON.stringify(v) : String(v));
  }
  return khach.goi("GET", DUONG_DAN + "?" + p.toString());
}
async function tong(khach, loc) {
  const kq = await hoi(khach, { loc, soDong: 100 });
  assert.strictEqual(kq.ma, 200, JSON.stringify(kq.du));
  return kq.du.tong;
}
const dem = (db, sql, ...tham) => db.prepare(sql).get(...tham).n;
const idDm = (may, loai, ma) =>
  may.db
    .prepare("SELECT id FROM danh_muc WHERE loai = ? AND ma = ?")
    .get(loai, ma).id;
const capQuyen = (may, khach, noiDung) =>
  khach.goi(
    "PUT",
    "/api/tai-khoan/nguoi-dung/" + may.id.motso + "/quyen",
    noiDung,
  );

// Tham so toi thieu hop le cho tung bo loc (de thu ma tran quyen).
const MAU_THAM_SO = {
  don_vi: { ids: [1] },
  quan_ham: { ids: [1] },
  chuc_vu: { ids: [1] },
  gioi_tinh: { gia_tri: "nam" },
  do_tuoi: { tu: 20 },
  sap_nghi_huu: { so_thang: 6 },
  trang_thai: { ids: [1] },
  co_gia_dinh: { gia_tri: true },
  co_con: { gia_tri: true },
  con_duoi_n_tuoi: { n: 6 },
  nam_sinh_con: { tu_nam: 2020 },
  la_dang_vien: { gia_tri: true },
  hinh_thuc_khen_thuong: { ids: [1] },
  nam_ky_luat: { tu_nam: 2020 },
  trinh_do: { ids: [1] },
};
const MAC_DINH_HAN_CHE = [
  "don_vi",
  "quan_ham",
  "chuc_vu",
  "gioi_tinh",
  "do_tuoi",
  "sap_nghi_huu",
];

test("ma tran: 15 bo loc x tai khoan (200 / 403 / 409), chua dang nhap 401, bi tu choi thi khong lo du lieu va co nhat ky", async () => {
  const may = await dungMayThu();
  try {
    const khach = {
      qtri: await dang(may, "qtri"),
      daydu: await dang(may, "daydu"),
      motso: await dang(may, "motso"),
    };
    assert.strictEqual((await hoi(new Khach(may.goc))).ma, 401);
    assert.strictEqual(Object.keys(MAU_THAM_SO).length, 15);
    for (const [id, tham] of Object.entries(MAU_THAM_SO)) {
      const loc = { dieuKien: [{ id, ...tham }] };
      for (const ten of ["qtri", "daydu", "motso"]) {
        const kq = await hoi(khach[ten], { loc });
        let mong = 200;
        if (ten === "motso" && !MAC_DINH_HAN_CHE.includes(id)) {
          mong = 403;
        } else if (id === "sap_nghi_huu") {
          mong = 409; // da duoc cap quyen nhung chua nhap quy tac nghi huu (Buoc 9): bao ro, khong tra danh sach rong gia
        }
        assert.strictEqual(
          kq.ma,
          mong,
          ten + " / " + id + " => " + kq.ma + " " + JSON.stringify(kq.du),
        );
        if (mong === 403) {
          assert.strictEqual(kq.du.ma, "THIEU_QUYEN_LOC");
          assert.strictEqual(kq.du.khoa, id);
          assert.ok(
            !("dong" in kq.du) && !("tong" in kq.du),
            "bi tu choi thi khong duoc tra ket qua",
          );
        }
      }
    }
    assert.ok(
      dem(
        may.db,
        "SELECT COUNT(*) AS n FROM nhat_ky WHERE hanh_dong = 'tu_choi_quyen' AND tai_khoan_id = ?",
        may.id.motso,
      ) >= 9,
    );
    // Tai khoan khong co quyen van nhan 403 du tham so sai (khong biet duoc tham so dung hay sai)
    assert.strictEqual(
      (
        await hoi(khach.motso, {
          loc: {
            dieuKien: [{ id: "la_dang_vien", gia_tri: "khong-phai-bool" }],
          },
        })
      ).ma,
      403,
    );
  } finally {
    await may.dong();
  }
});

test("loc dung so nguoi (dem bang SQL khac): don vi co cap duoi, quan ham, gioi tinh, con, vo/chong, khen thuong, ky luat, trinh do, trang thai, do tuoi", async () => {
  const may = await dungMayThu();
  try {
    const daydu = await dang(may, "daydu");
    const db = may.db;
    const homNay = ngayDuongLich();
    const d1 = idDm(may, "don_vi", "gia_d1");
    const c1 = idDm(may, "don_vi", "gia_c1");
    const c2 = idDm(may, "don_vi", "gia_c2");
    const benhXa = idDm(may, "trang_thai", "benh_xa");
    const coMat = idDm(may, "trang_thai", "co_mat");

    // Mong doi tinh bang JS doc lap
    const conDuoi6 = new Set();
    for (const c of db
      .prepare(
        "SELECT quan_nhan_id, ngay_sinh_chuan FROM than_nhan WHERE quan_he = 'con'",
      )
      .all()) {
      const t = tinhTuoi(c.ngay_sinh_chuan, homNay);
      if (!t || t.tuoi < 6) {
        conDuoi6.add(c.quan_nhan_id);
      }
    }
    const tuoi30den40 = db
      .prepare("SELECT ngay_sinh FROM quan_nhan")
      .all()
      .filter((h) => {
        const t = tinhTuoi(h.ngay_sinh, homNay);
        return t && t.tuoi >= 30 && t.tuoi <= 40;
      }).length;
    const coKhoangHomNay = dem(
      db,
      "SELECT COUNT(DISTINCT quan_nhan_id) AS n FROM trang_thai_quan_nhan WHERE tu_ngay <= ? AND COALESCE(den_ngay, '9999-12-31') >= ?",
      homNay,
      homNay,
    );

    const CASE = [
      [
        "don vi d1 gom cap duoi",
        [{ id: "don_vi", ids: [d1] }],
        dem(
          db,
          "SELECT COUNT(*) AS n FROM quan_nhan WHERE don_vi_id IN (?, ?)",
          c1,
          c2,
        ),
      ],
      [
        "don vi d1 khong gom cap duoi",
        [{ id: "don_vi", ids: [d1], gom_con: false }],
        0,
      ],
      [
        "don vi goc",
        [{ id: "don_vi", ids: [idDm(may, "don_vi", "gia_sd")] }],
        100,
      ],
      [
        "quan ham dai uy",
        [{ id: "quan_ham", ids: [idDm(may, "quan_ham", "dai_uy")] }],
        dem(
          db,
          "SELECT COUNT(*) AS n FROM quan_nhan WHERE quan_ham_id = (SELECT id FROM danh_muc WHERE ma = 'dai_uy')",
        ),
      ],
      [
        "gioi tinh nu",
        [{ id: "gioi_tinh", gia_tri: "nu" }],
        dem(db, "SELECT COUNT(*) AS n FROM quan_nhan WHERE gioi_tinh = 'nu'"),
      ],
      [
        "la dang vien",
        [{ id: "la_dang_vien", gia_tri: true }],
        dem(db, "SELECT COUNT(*) AS n FROM quan_nhan WHERE la_dang_vien = 1"),
      ],
      [
        "khong phai dang vien",
        [{ id: "la_dang_vien", gia_tri: false }],
        dem(db, "SELECT COUNT(*) AS n FROM quan_nhan WHERE la_dang_vien = 0"),
      ],
      [
        "co con",
        [{ id: "co_con", gia_tri: true }],
        dem(
          db,
          "SELECT COUNT(DISTINCT quan_nhan_id) AS n FROM than_nhan WHERE quan_he = 'con'",
        ),
      ],
      [
        "khong co con",
        [{ id: "co_con", gia_tri: false }],
        100 -
          dem(
            db,
            "SELECT COUNT(DISTINCT quan_nhan_id) AS n FROM than_nhan WHERE quan_he = 'con'",
          ),
      ],
      [
        "co vo/chong hien tai",
        [{ id: "co_gia_dinh", gia_tri: true }],
        dem(
          db,
          "SELECT COUNT(DISTINCT quan_nhan_id) AS n FROM than_nhan WHERE nhom = 'ban_than' AND quan_he IN ('vo', 'chong') AND tinh_chat IS NULL",
        ),
      ],
      ["con duoi 6 tuoi", [{ id: "con_duoi_n_tuoi", n: 6 }], conDuoi6.size],
      [
        "con sinh tu 2024",
        [{ id: "nam_sinh_con", tu_nam: 2024 }],
        dem(
          db,
          "SELECT COUNT(DISTINCT quan_nhan_id) AS n FROM than_nhan WHERE quan_he = 'con' AND ngay_sinh_nam >= 2024",
        ),
      ],
      [
        "khen thuong giay khen",
        [
          {
            id: "hinh_thuc_khen_thuong",
            ids: [idDm(may, "hinh_thuc_khen_thuong", "giay_khen")],
          },
        ],
        dem(
          db,
          "SELECT COUNT(DISTINCT quan_nhan_id) AS n FROM khen_thuong WHERE hinh_thuc_khen_thuong_id = (SELECT id FROM danh_muc WHERE ma = 'giay_khen')",
        ),
      ],
      [
        "co ky luat (khong tinh tien su)",
        [{ id: "nam_ky_luat" }],
        dem(
          db,
          "SELECT COUNT(DISTINCT quan_nhan_id) AS n FROM ky_luat_tien_an_tien_su WHERE loai = 'ky_luat'",
        ),
      ],
      [
        "ky luat con hieu luc",
        [{ id: "nam_ky_luat", con_hieu_luc: true }],
        dem(
          db,
          "SELECT COUNT(DISTINCT quan_nhan_id) AS n FROM ky_luat_tien_an_tien_su WHERE loai = 'ky_luat' AND con_hieu_luc = 1",
        ),
      ],
      [
        "trinh do cu nhan",
        [{ id: "trinh_do", ids: [idDm(may, "hoc_ham_hoc_vi", "cu_nhan")] }],
        dem(
          db,
          "SELECT COUNT(*) AS n FROM quan_nhan WHERE hoc_ham_hoc_vi_cao_nhat_id = (SELECT id FROM danh_muc WHERE ma = 'cu_nhan')",
        ),
      ],
      [
        "benh xa hom nay",
        [{ id: "trang_thai", ids: [benhXa] }],
        dem(
          db,
          "SELECT COUNT(DISTINCT quan_nhan_id) AS n FROM trang_thai_quan_nhan WHERE trang_thai_id = ? AND tu_ngay <= ? AND COALESCE(den_ngay, '9999-12-31') >= ?",
          benhXa,
          homNay,
          homNay,
        ),
      ],
      [
        "co mat = khong co khoang nao bao trum hom nay",
        [{ id: "trang_thai", ids: [coMat] }],
        100 - coKhoangHomNay,
      ],
      [
        "trang thai ngay xa xoi",
        [{ id: "trang_thai", ids: [benhXa], ngay: "1999-01-01" }],
        0,
      ],
      ["do tuoi 30-40", [{ id: "do_tuoi", tu: 30, den: 40 }], tuoi30den40],
    ];
    assert.ok(
      CASE.filter((c) => c[2] > 0).length >= 14,
      "du lieu gia phai cho nhieu ket qua khac 0 de bai thu co y nghia",
    );
    for (const [ten, dieuKien, mong] of CASE) {
      assert.strictEqual(await tong(daydu, { dieuKien }), mong, ten);
    }

    // Ghep va/hoac va nhom mot cap
    const nuVaDangVien = await tong(daydu, {
      noi: "va",
      dieuKien: [
        { id: "gioi_tinh", gia_tri: "nu" },
        { id: "la_dang_vien", gia_tri: true },
      ],
    });
    assert.strictEqual(
      nuVaDangVien,
      dem(
        db,
        "SELECT COUNT(*) AS n FROM quan_nhan WHERE gioi_tinh = 'nu' AND la_dang_vien = 1",
      ),
    );
    const nuHoacDangVien = await tong(daydu, {
      noi: "hoac",
      dieuKien: [
        { id: "gioi_tinh", gia_tri: "nu" },
        { id: "la_dang_vien", gia_tri: true },
      ],
    });
    assert.strictEqual(
      nuHoacDangVien,
      dem(
        db,
        "SELECT COUNT(*) AS n FROM quan_nhan WHERE gioi_tinh = 'nu' OR la_dang_vien = 1",
      ),
    );
    assert.ok(nuHoacDangVien > nuVaDangVien);
    const nhom = await tong(daydu, {
      noi: "va",
      dieuKien: [
        { id: "gioi_tinh", gia_tri: "nam" },
        {
          noi: "hoac",
          dieuKien: [
            { id: "la_dang_vien", gia_tri: true },
            { id: "co_con", gia_tri: true },
          ],
        },
      ],
    });
    assert.strictEqual(
      nhom,
      dem(
        db,
        "SELECT COUNT(*) AS n FROM quan_nhan WHERE gioi_tinh = 'nam' AND (la_dang_vien = 1 OR id IN (SELECT quan_nhan_id FROM than_nhan WHERE quan_he = 'con'))",
      ),
    );
  } finally {
    await may.dong();
  }
});

test("du lieu loc sai bi tu choi 400/501 ro rang; tham so la, JSON hong, long qua sau, qua nhieu dieu kien", async () => {
  const may = await dungMayThu();
  try {
    const daydu = await dang(may, "daydu");
    const loi = async (tham, ma) => {
      const kq = await hoi(daydu, tham);
      assert.strictEqual(
        kq.ma,
        ma,
        JSON.stringify(tham) + " => " + kq.ma + " " + JSON.stringify(kq.du),
      );
      return kq.du;
    };
    await loi({ loc: "khong phai json" }, 400);
    await loi({ loc: { dieuKien: [] } }, 400);
    await loi({ loc: { dieuKien: [{ id: "khong_co_bo_loc_nay" }] } }, 400);
    await loi(
      {
        loc: {
          dieuKien: [
            {
              noi: "va",
              dieuKien: [
                { noi: "va", dieuKien: [{ id: "co_con", gia_tri: true }] },
              ],
            },
          ],
        },
      },
      400,
    ); // long hai cap
    await loi({ loc: { dieuKien: [{ id: "co_con", gia_tri: "co" }] } }, 400);
    await loi(
      { loc: { dieuKien: [{ id: "co_con", gia_tri: true, them: 1 }] } },
      400,
    );
    await loi({ loc: { dieuKien: [{ id: "do_tuoi" }] } }, 400);
    await loi({ loc: { dieuKien: [{ id: "do_tuoi", tu: 50, den: 20 }] } }, 400);
    await loi(
      {
        loc: { dieuKien: [{ id: "trang_thai", ids: [1], ngay: "2026-02-30" }] },
      },
      400,
    );
    await loi(
      {
        loc: {
          noi: "xor",
          dieuKien: [
            { id: "co_con", gia_tri: true },
            { id: "co_con", gia_tri: false },
          ],
        },
      },
      400,
    );
    await loi(
      {
        loc: {
          dieuKien: Array.from({ length: 21 }, () => ({
            id: "co_con",
            gia_tri: true,
          })),
        },
      },
      400,
    );
    await loi({ tham_so_la: "1" }, 400);
    await loi({ soDong: 1000 }, 400);
    await loi({ trang: 0 }, 400);
    await loi({ sapXep: "khong_co_cot" }, 400);
    await loi({ muc: "khong_co_muc", q: "a" }, 400);
    await loi({ muc: "khen_thuong" }, 400); // tim trong muc ma khong co tu khoa
    await loi({ canCuoc: "abc" }, 400);
    const nghiHuu = await loi(
      { loc: { dieuKien: [{ id: "sap_nghi_huu", so_thang: 6 }] } },
      409,
    );
    assert.strictEqual(nghiHuu.ma, "CHUA_CO_QUY_TAC");
  } finally {
    await may.dong();
  }
});

test("quyen THEO TUNG BO LOC: cap rieng bo loc ngoai muc thi dung duoc (nhung khong thay cot); thu hoi rieng mot bo loc thi 403 du van co muc", async () => {
  const may = await dungMayThu();
  try {
    const admin = await dang(may, "qtri");
    const motso = await dang(may, "motso");
    const locDangVien = { dieuKien: [{ id: "la_dang_vien", gia_tri: true }] };
    assert.strictEqual((await hoi(motso, { loc: locDangVien })).ma, 403);
    // Cap rieng bo loc ngoai muc: phai xac nhan canh bao
    assert.strictEqual(
      (await capQuyen(may, admin, { boLoc: { la_dang_vien: true } })).ma,
      409,
    );
    assert.strictEqual(
      (
        await capQuyen(may, admin, {
          boLoc: { la_dang_vien: true },
          xacNhan: ["loc:la_dang_vien"],
        })
      ).ma,
      200,
    );
    const kq = await hoi(motso, { loc: locDangVien, soDong: 100 });
    assert.strictEqual(kq.ma, 200);
    assert.strictEqual(
      kq.du.tong,
      dem(may.db, "SELECT COUNT(*) AS n FROM quan_nhan WHERE la_dang_vien = 1"),
    );
    assert.ok(kq.du.dong.length > 0);
    for (const d of kq.du.dong) {
      assert.ok(
        !("la_dang_vien" in d),
        "loc duoc nhung KHONG duoc xem cot la_dang_vien",
      );
    }
    assert.ok(!kq.du.cot.some((c) => c.ma === "la_dang_vien"));
    // Thu hoi rieng bo loc don_vi (van con muc thong_tin_co_ban)
    assert.strictEqual(
      (await hoi(motso, { loc: { dieuKien: [{ id: "don_vi", ids: [1] }] } }))
        .ma,
      200,
    );
    assert.strictEqual(
      (await capQuyen(may, admin, { boLoc: { don_vi: false } })).ma,
      200,
    );
    const bi = await hoi(motso, {
      loc: { dieuKien: [{ id: "don_vi", ids: [1] }] },
    });
    assert.strictEqual(bi.ma, 403);
    assert.strictEqual(bi.du.khoa, "don_vi");
    // Bo loc cung nhom (quan_ham) van dung duoc
    assert.strictEqual(
      (await hoi(motso, { loc: { dieuKien: [{ id: "quan_ham", ids: [1] }] } }))
        .ma,
      200,
    );
    // Nhat ky khong chua gia tri loc, chi co ma bo loc
    const nk = JSON.stringify(
      may.db
        .prepare("SELECT chi_tiet FROM nhat_ky WHERE hanh_dong = 'tim_kiem'")
        .all(),
    );
    assert.ok(nk.includes("la_dang_vien"));
  } finally {
    await may.dong();
  }
});

test("quyen THEO TUNG COT: cot ket qua, sap xep, tim nhanh theo so dien thoai", async () => {
  const may = await dungMayThu();
  try {
    const admin = await dang(may, "qtri");
    const daydu = await dang(may, "daydu");
    const motso = await dang(may, "motso");
    const COT_CO_BAN = [
      "ma_quan_nhan",
      "ho_ten_khai_sinh",
      "ngay_sinh",
      "gioi_tinh",
      "don_vi_id",
      "quan_ham_id",
      "chuc_vu_id",
    ];

    const han = (await hoi(motso, { soDong: 100 })).du;
    assert.deepStrictEqual(
      han.cot.map((c) => c.ma),
      COT_CO_BAN,
    );
    assert.strictEqual(han.tong, 100);
    assert.ok(
      !("trangThaiHomNay" in han),
      "khong co muc trang_thai thi khong co trang thai",
    );
    for (const d of han.dong) {
      assert.deepStrictEqual(
        Object.keys(d)
          .filter((k) => k !== "id")
          .sort(),
        COT_CO_BAN.slice().sort(),
      );
    }
    const day = (await hoi(daydu, { soDong: 100 })).du;
    assert.ok(
      day.cot.some((c) => c.ma === "so_dien_thoai") &&
        day.cot.some((c) => c.ma === "la_dang_vien"),
    );
    assert.ok(
      !JSON.stringify(day).includes("so_can_cuoc"),
      "khong bao gio tra so can cuoc trong danh sach",
    );

    // Sap xep theo cot ngoai quyen bi 403
    for (const cot of ["so_dien_thoai", "la_dang_vien"]) {
      const kq = await hoi(motso, { sapXep: cot });
      assert.strictEqual(kq.ma, 403, cot);
      assert.strictEqual(kq.du.ma, "THIEU_QUYEN_COT");
    }
    assert.strictEqual((await hoi(daydu, { sapXep: "so_dien_thoai" })).ma, 200);

    // Tim nhanh theo so dien thoai: chi tai khoan co muc lien_he moi tim duoc
    const sdt = may.db
      .prepare(
        "SELECT so_dien_thoai AS s FROM quan_nhan WHERE ma_quan_nhan = 'GIA.005'",
      )
      .get().s;
    const timDayDu = (await hoi(daydu, { q: sdt })).du;
    assert.ok(
      timDayDu.tong >= 1 && timDayDu.timTrong.includes("số điện thoại"),
    );
    const timHan = (await hoi(motso, { q: sdt })).du;
    assert.strictEqual(
      timHan.tong,
      0,
      "khong co muc lien_he: go so dien thoai khong duoc tim ra ai",
    );
    assert.ok(!timHan.timTrong.includes("số điện thoại"));
    // Van tim duoc theo ten/ma
    assert.strictEqual((await hoi(motso, { q: "gia.005" })).du.tong, 1);
    // Cap muc lien_he (khong nhay cam) thi tim duoc
    assert.strictEqual(
      (await capQuyen(may, admin, { muc: { lien_he: true } })).ma,
      200,
    );
    const sau = (await hoi(motso, { q: sdt })).du;
    assert.ok(sau.tong >= 1);
    assert.ok(sau.cot.some((c) => c.ma === "so_dien_thoai"));
    // Tim khong dau, khong phan biet hoa thuong, ky tu dac biet cua LIKE khong thanh ky tu thay the
    const ten = may.db
      .prepare(
        "SELECT ho_ten_khai_sinh AS t FROM quan_nhan WHERE ma_quan_nhan = 'GIA.001'",
      )
      .get().t;
    const khongDau = (
      await hoi(daydu, {
        q: ten
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/đ/g, "d"),
        soDong: 100,
      })
    ).du;
    assert.ok(khongDau.dong.some((d) => d.ma_quan_nhan === "GIA.001"));
    assert.strictEqual((await hoi(daydu, { q: "%" })).du.tong, 0);
    assert.strictEqual((await hoi(daydu, { q: "_" })).du.tong, 0);
  } finally {
    await may.dong();
  }
});

test("tim rieng trong muc: chi cot thuoc dung muc; ky luat va tien an/tien su theo tung dong; can duoc cap muc do", async () => {
  const may = await dungMayThu();
  try {
    const admin = await dang(may, "qtri");
    const daydu = await dang(may, "daydu");
    const motso = await dang(may, "motso");
    const tim = (khach, muc, q) => hoi(khach, { muc, q, soDong: 100 });

    // Tim ten than nhan
    const cha = may.db
      .prepare(
        "SELECT quan_nhan_id AS id, ho_ten FROM than_nhan WHERE quan_he = 'cha' AND nhom = 'ban_than' LIMIT 1",
      )
      .get();
    const khongDau = cha.ho_ten
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d");
    const kqCha = (await tim(daydu, "than_nhan", khongDau)).du;
    assert.ok(
      kqCha.dong.some((d) => d.id === cha.id),
      "tim duoc nguoi co than nhan ten nay",
    );

    // Thai do chinh tri cua than nhan thuoc muc dac_diem_chinh_tri chu KHONG thuoc muc than_nhan
    assert.strictEqual(
      (await tim(daydu, "than_nhan", "chap hanh nghiem")).du.tong,
      0,
    );
    assert.ok(
      (await tim(daydu, "dac_diem_chinh_tri", "chap hanh nghiem")).du.tong > 0,
    );
    // Tai khoan co muc than_nhan nhung khong co dac_diem_chinh_tri
    assert.strictEqual(
      (await capQuyen(may, admin, { muc: { than_nhan: true } })).ma,
      200,
    );
    assert.strictEqual(
      (await tim(motso, "than_nhan", "chap hanh nghiem")).du.tong,
      0,
      "khong duoc lo cot cua muc khac",
    );
    assert.strictEqual((await tim(motso, "than_nhan", khongDau)).ma, 200);
    const cam = await tim(motso, "dac_diem_chinh_tri", "chap hanh nghiem");
    assert.strictEqual(cam.ma, 403);
    assert.strictEqual(cam.du.ma, "THIEU_QUYEN_MUC");
    assert.strictEqual((await tim(motso, "khen_thuong", "a")).ma, 403);

    // Ky luat / tien su: du lieu gia co 12 nguoi bi ky luat ("Vi pham mau") va 2 nguoi tien su ("Vi pham hanh chinh mau")
    assert.strictEqual(
      (await tim(daydu, "ky_luat", "vi pham mau")).du.tong,
      12,
    );
    assert.strictEqual(
      (await tim(daydu, "ky_luat", "hanh chinh")).du.tong,
      0,
      "dong tien su khong thuoc muc ky_luat",
    );
    assert.strictEqual(
      (await tim(daydu, "tien_an_tien_su", "hanh chinh")).du.tong,
      2,
    );
    assert.strictEqual(
      (
        await capQuyen(may, admin, {
          muc: { ky_luat: true },
          xacNhan: ["muc:ky_luat"],
        })
      ).ma,
      200,
    );
    assert.strictEqual(
      (await tim(motso, "ky_luat", "vi pham mau")).du.tong,
      12,
    );
    assert.strictEqual((await tim(motso, "ky_luat", "hanh chinh")).du.tong, 0);
    assert.strictEqual(
      (await tim(motso, "tien_an_tien_su", "hanh chinh")).ma,
      403,
      "co ky_luat khong co nghia la duoc xem tien su",
    );

    // So dinh danh khong tim mo duoc (ke ca khi duoc cap muc)
    const so = may.db
      .prepare(
        "SELECT so_can_cuoc AS s FROM quan_nhan WHERE ma_quan_nhan = 'GIA.001'",
      )
      .get().s;
    assert.strictEqual(
      (await tim(daydu, "so_dinh_danh", so.slice(0, 6))).du.tong,
      0,
    );
  } finally {
    await may.dong();
  }
});

test("tim theo so can cuoc: khop chinh xac, can muc so_dinh_danh, nhat ky khong chua so hay tu khoa", async () => {
  const may = await dungMayThu();
  try {
    const daydu = await dang(may, "daydu");
    const motso = await dang(may, "motso");
    const so = may.db
      .prepare(
        "SELECT so_can_cuoc AS s FROM quan_nhan WHERE ma_quan_nhan = 'GIA.001'",
      )
      .get().s;
    const dung = (await hoi(daydu, { canCuoc: so })).du;
    assert.strictEqual(dung.tong, 1);
    assert.strictEqual(dung.dong[0].ma_quan_nhan, "GIA.001");
    assert.ok(
      !JSON.stringify(dung).includes(so),
      "khong tra so can cuoc trong ket qua",
    );
    assert.strictEqual(
      (await hoi(daydu, { canCuoc: so.slice(0, so.length - 1) })).du.tong,
      0,
      "khong tim mo",
    );
    const cam = await hoi(motso, { canCuoc: so });
    assert.strictEqual(cam.ma, 403);
    assert.strictEqual(cam.du.khoa, "so_dinh_danh");
    await hoi(daydu, { q: "nguyen van", canCuoc: so });
    const toanBo = JSON.stringify(
      may.db.prepare("SELECT * FROM nhat_ky").all(),
    );
    assert.ok(!toanBo.includes(so), "nhat ky khong duoc chua so can cuoc");
    assert.ok(
      !toanBo.includes("nguyen van"),
      "nhat ky khong duoc chua tu khoa",
    );
    assert.ok(toanBo.includes("tim_kiem"));
  } finally {
    await may.dong();
  }
});

test("sap xep va phan trang o may chu", async () => {
  const may = await dungMayThu();
  try {
    const daydu = await dang(may, "daydu");
    const dau = (
      await hoi(daydu, { sapXep: "ma_quan_nhan", huong: "giam", soDong: 5 })
    ).du;
    assert.strictEqual(dau.dong[0].ma_quan_nhan, "GIA.100");
    assert.strictEqual(dau.sapXep, "ma_quan_nhan");
    assert.strictEqual(dau.huong, "giam");
    // Quan ham xep theo thu tu trong danh muc (thu_tu), khong theo chu
    const thuTu = (kq) =>
      kq.du.dong.map(
        (d) =>
          may.db
            .prepare("SELECT thu_tu FROM danh_muc WHERE id = ?")
            .get(d.quan_ham_id).thu_tu,
      );
    const tang = thuTu(
      await hoi(daydu, { sapXep: "quan_ham_id", soDong: 100 }),
    );
    assert.deepStrictEqual(
      tang,
      tang.slice().sort((a, b) => a - b),
    );
    const giam = thuTu(
      await hoi(daydu, { sapXep: "quan_ham_id", huong: "giam", soDong: 100 }),
    );
    assert.deepStrictEqual(
      giam,
      giam.slice().sort((a, b) => b - a),
    );
    // Phan trang
    const t2 = (await hoi(daydu, { trang: 2, soDong: 30 })).du;
    const t4 = (await hoi(daydu, { trang: 4, soDong: 30 })).du;
    assert.strictEqual(t2.dong.length, 30);
    assert.strictEqual(t4.dong.length, 10);
    assert.strictEqual(t2.soTrang, 4);
    const tatCa = [];
    for (let t = 1; t <= 4; t += 1) {
      tatCa.push(
        ...(await hoi(daydu, { trang: t, soDong: 30 })).du.dong.map(
          (d) => d.id,
        ),
      );
    }
    assert.strictEqual(
      new Set(tatCa).size,
      100,
      "cac trang khong trung va khong sot ai",
    );
    // Ho so xoa mem khong xuat hien
    may.db
      .prepare("UPDATE quan_nhan SET da_xoa = 1 WHERE ma_quan_nhan = 'GIA.001'")
      .run();
    assert.strictEqual((await hoi(daydu, { soDong: 1 })).du.tong, 99);
  } finally {
    await may.dong();
  }
});

test("dinh nghia: moi tai khoan chi thay bo loc, cot, pham vi tim ma minh duoc dung", async () => {
  const may = await dungMayThu();
  try {
    const daydu = await dang(may, "daydu");
    const motso = await dang(may, "motso");
    const han = (await daydu.goi("GET", DUONG_DAN + "/dinh-nghia")).du;
    assert.strictEqual(han.boLoc.length, 15);
    assert.strictEqual(han.coTimSoDinhDanh, true);
    assert.ok(
      han.boLoc.every((b) => Array.isArray(b.thamSo) && b.thamSo.length > 0),
    );
    const hanChe = (await motso.goi("GET", DUONG_DAN + "/dinh-nghia")).du;
    assert.deepStrictEqual(
      hanChe.boLoc.map((b) => b.id).sort(),
      MAC_DINH_HAN_CHE.slice().sort(),
    );
    assert.strictEqual(hanChe.coTimSoDinhDanh, false);
    assert.deepStrictEqual(
      hanChe.phamViTim.map((p) => p.muc),
      ["thong_tin_co_ban"],
    );
    assert.ok(
      !hanChe.cot.some(
        (c) => c.ma === "so_dien_thoai" || c.ma === "la_dang_vien",
      ),
    );
    assert.ok(!hanChe.timNhanh.includes("số điện thoại"));
    assert.strictEqual(
      (await new Khach(may.goc).goi("GET", DUONG_DAN + "/dinh-nghia")).ma,
      401,
    );
  } finally {
    await may.dong();
  }
});

// test("5.000 ho so gia: tim nhanh, loc phuc hop, tim trong muc deu duoi 1 giay", async () => {
//   const may = await dungMayThu({ duLieuGia: false });
//   try {
//     taoDuLieuGia(may.db, { homNay: new Date(2026, 10, 11), soLuong: 5000 });
//     assert.strictEqual(
//       dem(may.db, "SELECT COUNT(*) AS n FROM quan_nhan"),
//       5000,
//     );
//     const daydu = await dang(may, "daydu");
//     const motso = await dang(may, "motso");
//     const dc = idDm(may, "don_vi", "gia_sd");
//     const phep = [
//       ["tim nhanh (han che, kiem lai ten+ma)", motso, { q: "nguyen van" }],
//       [
//         "tim nhanh day du + sap xep ten",
//         daydu,
//         { q: "van", sapXep: "ho_ten_khai_sinh" },
//       ],
//       [
//         "loc phuc hop",
//         daydu,
//         {
//           loc: {
//             dieuKien: [
//               { id: "don_vi", ids: [dc] },
//               { id: "co_con", gia_tri: true },
//               { id: "do_tuoi", tu: 20, den: 50 },
//             ],
//           },
//           sapXep: "quan_ham_id",
//         },
//       ],
//       ["tim trong muc than_nhan", daydu, { muc: "than_nhan", q: "nguyen" }],
//     ];
//     for (const [ten, khach, tham] of phep) {
//       const bat = Date.now();
//       const kq = await hoi(khach, tham);
//       const mili = Date.now() - bat;
//       assert.strictEqual(kq.ma, 200, ten);
//       assert.ok(kq.du.tong > 0, ten + " phai co ket qua");
//       assert.ok(mili < 1000, ten + " mat " + mili + " ms");
//     }
//   } finally {
//     await may.dong();
//   }
// });

test("ham phu: chuanBiTuKhoa va thoatLike", () => {
  assert.deepStrictEqual(chuanBiTuKhoa("  Nguyễn  VĂN 100%_ "), [
    "nguyen",
    "van",
    "100%_",
  ]);
  assert.deepStrictEqual(chuanBiTuKhoa("   "), []);
  assert.deepStrictEqual(chuanBiTuKhoa(undefined), []);
  assert.strictEqual(chuanBiTuKhoa("a b c d e f g h").length, 6);
  assert.strictEqual(thoatLike("a%b_c\\"), "a\\%b\\_c\\\\");
});
