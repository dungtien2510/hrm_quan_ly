"use strict";
// Ra soat ro ri quyen lan cuoi (Buoc 7c) bang phuong phap "chim hoang yen" (canary):
// gan mot gia tri DOC NHAT vao MOI cot (chu, so, ngay) cua MOI muc cua mot ho so, roi cho cac tai khoan han che goi
// moi API co the tra du lieu ho so (xem, danh sach, tim kiem, sap xep, tim trong muc, dinh nghia...).
// Gia tri thuoc muc NGOAI QUYEN xuat hien o BAT KY dau trong BAT KY phan hoi nao = ro ri = test do.
// Chay: node --test server/test/ro-ri-quyen.test.js
const test = require("node:test");
const assert = require("node:assert");
const { dungMayThu, Khach, MAT_KHAU } = require("./tro-giup");
const {
  MUC,
  TRUONG,
  TRUONG_CHE_SO,
  PHAN_QUYEN_THEO_DONG,
} = require("../../shared/truong-muc.js");
const { taoTimKiem } = require("../../shared/bieu-mau.js");
const { CAC_COT } = require("../modules/quan-nhan/tim-kiem");

const DUONG_DAN = "/api/quan-nhan/tim-kiem";
const MUC_NHAY_CAM = MUC.filter((m) => m.nhayCam).map((m) => m.ma);

// Moi bien the: danh sach muc CAP THEM cho tai khoan "motso" (luon co thong_tin_co_ban).
const BIEN_THE = [
  ["mac dinh (chi thong_tin_co_ban)", []],
  [
    "muc thuong: lien_he, than_nhan, khen_thuong, dao_tao, qua_trinh_cong_tac, trang_thai",
    [
      "lien_he",
      "than_nhan",
      "khen_thuong",
      "dao_tao",
      "qua_trinh_cong_tac",
      "trang_thai",
    ],
  ],
  ["chi them ky_luat", ["ky_luat"]],
  ["chi them tien_an_tien_su", ["tien_an_tien_su"]],
  [
    "luong + so_dinh_danh + dac_diem_chinh_tri",
    ["luong", "so_dinh_danh", "dac_diem_chinh_tri"],
  ],
  ["tat ca 12 muc (doi chung: phai thay het)", MUC.map((m) => m.ma)],
];

// Muc quyen cua tung cot SQL bang quan_nhan (lay tu bang khai bao duy nhat)
const MUC_CUA_COT = {};
for (const t of TRUONG) {
  if (t.bang === "quan_nhan") {
    for (const c of t.cot) {
      MUC_CUA_COT[c] = t.muc;
    }
  }
}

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

// Dat CHINH XAC cac muc cua "motso" (cac muc con lai tat). Muc nhay cam luon kem xac nhan.
async function datMuc(may, admin, dsMuc) {
  const muc = Object.fromEntries(
    MUC.map((m) => [m.ma, m.ma === "thong_tin_co_ban" || dsMuc.includes(m.ma)]),
  );
  const kq = await admin.goi(
    "PUT",
    "/api/tai-khoan/nguoi-dung/" + may.id.motso + "/quyen",
    { muc, xacNhan: MUC_NHAY_CAM.map((m) => "muc:" + m) },
  );
  assert.strictEqual(kq.ma, 200, JSON.stringify(kq.du));
}

// Gan canary vao ho so "id". Tra ve [{ gia_tri, muc, bang, cot, chu }]; "chu" = true neu la truong chu (tim duoc bang tu khoa).
function taoCanary(db, id) {
  const ds = [];
  let dem = 0;
  const moi = (muc, bang, cot) => {
    dem += 1;
    const giaTri = "zzcanary" + String(dem).padStart(3, "0") + "x"; // khong la tien to cua canary khac
    ds.push({ gia_tri: giaTri, muc, bang, cot, chu: true });
    return giaTri;
  };
  const dm = (loai, ma) =>
    db
      .prepare("SELECT id FROM danh_muc WHERE loai = ? AND ma = ?")
      .get(loai, ma).id;

  // 1) bang quan_nhan: moi cot chu (tru ma_quan_nhan de khong pha khoa duy nhat)
  for (const t of TRUONG) {
    if (
      t.bang === "quan_nhan" &&
      t.kieu === "chu" &&
      t.truong !== "ma_quan_nhan"
    ) {
      db.prepare("UPDATE quan_nhan SET " + t.cot[0] + " = ? WHERE id = ?").run(
        moi(t.muc, "quan_nhan", t.cot[0]),
        id,
      );
    }
  }
  // so va ngay: gia tri khong the trung voi du lieu gia
  db.prepare(
    "UPDATE quan_nhan SET he_so_luong = 987.654, phu_cap_chuc_vu = 876.543, ngay_cap_can_cuoc = ?, " +
      "ngay_vao_dang_nam = 1901, ngay_vao_dang_thang = 3, ngay_vao_dang_ngay = 4, ngay_vao_dang_chuan = ? WHERE id = ?",
  ).run("1901-02-03", "1901-03-04", id);
  ds.push({
    gia_tri: "987.654",
    muc: "luong",
    bang: "quan_nhan",
    cot: "he_so_luong",
    chu: false,
  });
  ds.push({
    gia_tri: "876.543",
    muc: "luong",
    bang: "quan_nhan",
    cot: "phu_cap_chuc_vu",
    chu: false,
  });
  ds.push({
    gia_tri: "1901-02-03",
    muc: "so_dinh_danh",
    bang: "quan_nhan",
    cot: "ngay_cap_can_cuoc",
    chu: false,
  });
  ds.push({
    gia_tri: "1901-03-04",
    muc: "dac_diem_chinh_tri",
    bang: "quan_nhan",
    cot: "ngay_vao_dang_chuan",
    chu: false,
  });

  // 2) bang con: them dong toi thieu (co the ho so gia chua co dong nao), roi gan canary vao moi cot chu
  const chen = (bang, cot, tri) =>
    db
      .prepare(
        "INSERT INTO " +
          bang +
          " (" +
          cot.join(", ") +
          ") VALUES (" +
          cot.map(() => "?").join(", ") +
          ")",
      )
      .run(...tri);
  chen(
    "qua_trinh_truoc_tuyen_dung",
    [
      "quan_nhan_id",
      "tu_nam",
      "tu_thang",
      "den_nam",
      "den_thang",
      "hoc_tap_lam_gi_o_dau",
    ],
    [id, 2010, 9, 2013, 8, "x"],
  );
  chen(
    "qua_trinh_cong_tac",
    ["quan_nhan_id", "tu_nam", "tu_thang", "chuc_danh_chuc_vu_don_vi"],
    [id, 2016, 9, "x"],
  );
  chen("dao_tao", ["quan_nhan_id", "ten_truong_co_so"], [id, "x"]);
  chen(
    "khen_thuong",
    ["quan_nhan_id", "thoi_diem_nam", "thoi_diem_thang"],
    [id, 2020, 12],
  );
  for (const loai of ["ky_luat", "tien_an", "tien_su"]) {
    chen("ky_luat_tien_an_tien_su", ["quan_nhan_id", "loai"], [id, loai]);
  }
  chen(
    "luong",
    [
      "quan_nhan_id",
      "tu_nam",
      "tu_thang",
      "he_so_luong",
      "tien_luong_theo_vi_tri",
    ],
    [id, 2020, 1, 4.0, 765432.1],
  );
  ds.push({
    gia_tri: "765432.1",
    muc: "luong",
    bang: "luong",
    cot: "tien_luong_theo_vi_tri",
    chu: false,
  });
  chen(
    "than_nhan",
    ["quan_nhan_id", "nhom", "quan_he", "ho_ten"],
    [id, "ban_than", "con", "x"],
  );
  chen(
    "trang_thai_quan_nhan",
    ["quan_nhan_id", "trang_thai_id", "tu_ngay", "den_ngay"],
    [id, dm("trang_thai", "benh_xa"), "2000-01-01", "2000-01-05"],
  );

  for (const t of TRUONG) {
    if (t.bang === "quan_nhan" || t.kieu !== "chu") {
      continue;
    }
    const theoDong = PHAN_QUYEN_THEO_DONG[t.bang];
    if (theoDong) {
      // bang ky luat / tien an / tien su: moi LOAI dong co muc rieng, nen canary rieng cho tung loai
      for (const [loai, muc] of Object.entries(theoDong.mucTheoGiaTri)) {
        db.prepare(
          "UPDATE " +
            t.bang +
            " SET " +
            t.cot[0] +
            " = ? WHERE quan_nhan_id = ? AND " +
            theoDong.cot +
            " = ?",
        ).run(moi(muc, t.bang, t.cot[0]), id, loai);
      }
    } else {
      db.prepare(
        "UPDATE " + t.bang + " SET " + t.cot[0] + " = ? WHERE quan_nhan_id = ?",
      ).run(moi(t.muc, t.bang, t.cot[0]), id);
    }
  }
  // cot tim_kiem (ten + ma + so dien thoai khong dau) phai khop voi canary vua gan
  const hang = db.prepare("SELECT * FROM quan_nhan WHERE id = ?").get(id);
  db.prepare("UPDATE quan_nhan SET tim_kiem = ? WHERE id = ?").run(
    taoTimKiem(hang),
    id,
  );
  return ds;
}

// Goi moi API co the tra du lieu ho so; tra ve MOT chuoi gom toan bo noi dung phan hoi (ke ca phan hoi 403).
async function thuNoiDung(khach, id) {
  const duongDan = [
    "/api/quan-nhan/" + id,
    "/api/quan-nhan?soDong=100",
    "/api/quan-nhan/" + id + "/so-dinh-danh",
    "/api/trang-thai/quan-nhan/" + id,
    DUONG_DAN + "?soDong=100",
    DUONG_DAN + "/dinh-nghia",
    ...CAC_COT.map((c) => DUONG_DAN + "?soDong=100&sapXep=" + c.ma),
    ...CAC_COT.map((c) => DUONG_DAN + "?soDong=100&huong=giam&sapXep=" + c.ma),
  ];
  const phan = [];
  for (const d of duongDan) {
    const kq = await khach.goi("GET", d);
    phan.push(d + " -> " + kq.ma + " " + JSON.stringify(kq.du));
  }
  return phan.join("\n");
}

const cheSo = (c) => (TRUONG_CHE_SO[c.bang] || []).includes(c.cot);
const tenCanary = (c) =>
  c.bang + "." + c.cot + (c.muc ? " (muc " + c.muc + ")" : "");

test("ro ri quyen: canary cua MOI muc ngoai quyen khong xuat hien trong BAT KY phan hoi nao; canary trong quyen phai thay du", async () => {
  const may = await dungMayThu();
  try {
    const id = may.db
      .prepare("SELECT id FROM quan_nhan WHERE ma_quan_nhan = 'GIA.010'")
      .get().id;
    const canary = taoCanary(may.db, id);
    assert.ok(
      canary.length >= 50,
      "phai gan canary vao nhieu cot: " + canary.length,
    );
    assert.ok(
      new Set(canary.map((c) => c.muc)).size === 12,
      "phai co canary o ca 12 muc",
    );
    const admin = await dang(may, "qtri");
    const motso = await dang(may, "motso");

    for (const [ten, dsMuc] of BIEN_THE) {
      await datMuc(may, admin, dsMuc);
      const duoc = new Set(["thong_tin_co_ban", ...dsMuc]);
      const noiDung = await thuNoiDung(motso, id);

      const roRi = canary
        .filter((c) => !duoc.has(c.muc) && noiDung.includes(c.gia_tri))
        .map(tenCanary);
      assert.deepStrictEqual(roRi, [], "[" + ten + "] LO du lieu ngoai quyen");

      // Doi chung: du lieu TRONG quyen phai thay du (neu khong, test "khong lo" chi la vi chan het)
      const thieu = canary
        .filter((c) => duoc.has(c.muc) && !noiDung.includes(c.gia_tri))
        .map(tenCanary);
      assert.deepStrictEqual(
        thieu,
        [],
        "[" + ten + "] khong thay du lieu LE RA duoc xem",
      );
    }
  } finally {
    await may.dong();
  }
});

test("ro ri quyen qua TIM KIEM: tim nhanh, tim trong tung muc, sap xep, so can cuoc khong lo cot ngoai quyen", async () => {
  const may = await dungMayThu();
  try {
    const id = may.db
      .prepare("SELECT id FROM quan_nhan WHERE ma_quan_nhan = 'GIA.010'")
      .get().id;
    const canary = taoCanary(may.db, id);
    const dsChu = canary.filter((c) => c.chu);
    const admin = await dang(may, "qtri");
    const motso = await dang(may, "motso");

    for (const [ten, dsMuc] of BIEN_THE) {
      await datMuc(may, admin, dsMuc);
      const duoc = new Set(["thong_tin_co_ban", ...dsMuc]);

      // 1. Tim nhanh: chi ten, ten goi khac, ma (va so dien thoai NEU co muc lien_he). Khong cot nao khac.
      for (const c of dsChu) {
        const timDuoc =
          (c.bang === "quan_nhan" &&
            ["ho_ten_khai_sinh", "ten_goi_khac"].includes(c.cot)) ||
          (c.cot === "so_dien_thoai" && duoc.has("lien_he"));
        const kq = await hoi(motso, { q: c.gia_tri });
        assert.strictEqual(kq.ma, 200, ten + " / tim nhanh " + tenCanary(c));
        assert.strictEqual(
          kq.du.tong,
          timDuoc ? 1 : 0,
          "[" + ten + "] tim nhanh " + tenCanary(c),
        );
      }

      // 2. Tim trong muc: muc ngoai quyen -> 403; muc trong quyen chi tim DUNG cot thuoc muc do (ke ca theo tung dong ky luat / tien an)
      for (const m of MUC) {
        if (!duoc.has(m.ma)) {
          const kq = await hoi(motso, { muc: m.ma, q: "zzcanary" });
          assert.strictEqual(kq.ma, 403, "[" + ten + "] tim trong muc " + m.ma);
          assert.strictEqual(kq.du.ma, "THIEU_QUYEN_MUC");
          assert.ok(!("dong" in kq.du) && !("tong" in kq.du));
          continue;
        }
        for (const c of dsChu) {
          const mong = c.muc === m.ma && !cheSo(c) ? 1 : 0; // so can cuoc / BHXH / BHYT khong tim mo duoc
          const kq = await hoi(motso, { muc: m.ma, q: c.gia_tri });
          assert.strictEqual(kq.ma, 200, "[" + ten + "] tim trong muc " + m.ma);
          assert.strictEqual(
            kq.du.tong,
            mong,
            "[" +
              ten +
              "] tim trong muc " +
              m.ma +
              " voi canary " +
              tenCanary(c),
          );
        }
      }

      // 3. Sap xep theo tung cot: cot ngoai quyen -> 403 (thu tu cung lam lo gia tri)
      for (const c of CAC_COT) {
        const kq = await hoi(motso, { sapXep: c.ma });
        const mong = duoc.has(MUC_CUA_COT[c.ma]) ? 200 : 403;
        assert.strictEqual(kq.ma, mong, "[" + ten + "] sap xep theo " + c.ma);
        if (mong === 403) {
          assert.strictEqual(kq.du.ma, "THIEU_QUYEN_COT");
        }
      }

      // 4. So can cuoc va endpoint "hien so" can muc so_dinh_danh
      const mongDinhDanh = duoc.has("so_dinh_danh") ? 200 : 403;
      assert.strictEqual(
        (await hoi(motso, { canCuoc: "123456" })).ma,
        mongDinhDanh,
        "[" + ten + "] canCuoc",
      );
      assert.strictEqual(
        (await motso.goi("GET", "/api/quan-nhan/" + id + "/so-dinh-danh")).ma,
        mongDinhDanh,
        "[" + ten + "] hien so",
      );
    }
  } finally {
    await may.dong();
  }
});

test("moi phan hoi /api khong duoc luu cache (may con dung chung nhieu nguoi)", async () => {
  const may = await dungMayThu();
  try {
    const daydu = await dang(may, "daydu");
    for (const duong of [
      "/api/quan-nhan/1",
      DUONG_DAN + "?soDong=5",
      "/api/tai-khoan/toi",
      "/api/suc-khoe",
      "/api/khong-co-duong-dan-nay",
    ]) {
      const kq = await daydu.guiTep("GET", duong);
      assert.match(kq.tieuDe.get("cache-control") || "", /no-store/, duong);
    }
    const an = await new Khach(may.goc).guiTep("GET", "/api/quan-nhan/1");
    assert.strictEqual(an.ma, 401);
    assert.match(an.tieuDe.get("cache-control") || "", /no-store/);
  } finally {
    await may.dong();
  }
});
