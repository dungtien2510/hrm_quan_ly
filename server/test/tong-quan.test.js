"use strict";
// Kiem thu Buoc 8: GET /api/tong-quan. So tren the khop dem tay tren mot KICH BAN biet truoc; moi the chi tra khi du muc quyen;
// lien ket cua the mo ra dung danh sach. Chay: npm test
const test = require("node:test");
const assert = require("node:assert");
const { dungMayThu, Khach, MAT_KHAU } = require("./tro-giup");
const { ngayDuongLich } = require("../../shared/ngay-chuoi.js");
const { SO_THANG_MAC_DINH } = require("../modules/tong-quan/routes");

async function dang(may, ten) {
  const khach = new Khach(may.goc);
  assert.strictEqual((await khach.dangNhap(ten, MAT_KHAU[ten])).ma, 200);
  return khach;
}
const idTT = (may, ma) =>
  may.db
    .prepare("SELECT id FROM danh_muc WHERE loai = 'trang_thai' AND ma = ?")
    .get(ma).id;
const ngay = (soNgay) => {
  const d = new Date();
  d.setDate(d.getDate() + soNgay);
  return ngayDuongLich(d);
};
const lay = (du, id) => du.the.find((t) => t.id === id);
async function hoiTongQuan(khach) {
  const kq = await khach.goi("GET", "/api/tong-quan");
  assert.strictEqual(kq.ma, 200, JSON.stringify(kq.du));
  return kq.du;
}
const hoiTimKiem = (khach, loc) =>
  khach.goi(
    "GET",
    "/api/quan-nhan/tim-kiem?soDong=100&loc=" +
      encodeURIComponent(JSON.stringify(loc)),
  );
const maTheoId = (db, ids) =>
  ids
    .map(
      (id) =>
        db.prepare("SELECT ma_quan_nhan FROM quan_nhan WHERE id = ?").get(id)
          .ma_quan_nhan,
    )
    .sort();

// Dat lai trang thai thanh mot kich ban biet truoc (dem tay duoc): 100 ho so, trong do
//   vang hom nay = 22: nghi phep 8, cong tac 5, benh vien 3, benh xa 4, khac 2  =>  dang lam viec = 78
// va cac truong hop KHONG duoc tinh vang: khoang da ket thuc, khoang dang ky truoc (tuong lai), "co mat" ghi ro,
// va mot nguoi co HAI khoang cung bao trum hom nay (chi tinh mot trang thai: cong tac, vi bat dau muon hon).
function datKichBan(may) {
  const db = may.db;
  db.prepare("DELETE FROM trang_thai_quan_nhan").run();
  const ids = db
    .prepare("SELECT id FROM quan_nhan ORDER BY id")
    .all()
    .map((r) => r.id);
  const them = (id, ma, tu, den) =>
    db
      .prepare(
        "INSERT INTO trang_thai_quan_nhan (quan_nhan_id, trang_thai_id, tu_ngay, den_ngay) VALUES (?, ?, ?, ?)",
      )
      .run(id, idTT(may, ma), tu, den);
  let vt = 0;
  const nhom = (ma, so, den) => {
    const ds = ids.slice(vt, vt + so);
    vt += so;
    for (const id of ds) {
      them(id, ma, ngay(-1), den);
    }
    return ds;
  };
  const kb = {};
  kb.nghi_phep = nhom("nghi_phep", 8, ngay(3));
  kb.cong_tac = nhom("cong_tac", 5, null);
  kb.benh_vien = nhom("benh_vien", 3, null);
  kb.benh_xa = nhom("benh_xa", 4, null);
  kb.khac = nhom("khac", 2, null);
  them(kb.cong_tac[0], "nghi_phep", ngay(-20), null);
  them(ids[vt], "benh_xa", ngay(-10), ngay(-5));
  them(ids[vt + 1], "nghi_phep", ngay(2), ngay(5));
  them(ids[vt + 2], "co_mat", ngay(-1), null);
  kb.conLai = ids.slice(vt + 3);
  return kb;
}

test("so tren the khop dem tay; tong cac ly do vang bang so vang; moi nguoi chi tinh mot trang thai; xoa mem khong tinh", async () => {
  const may = await dungMayThu();
  try {
    const kb = datKichBan(may);
    const daydu = await dang(may, "daydu");
    const du = await hoiTongQuan(daydu);
    assert.strictEqual(du.homNay, ngayDuongLich());
    assert.deepStrictEqual(
      du.the.map((t) => t.id),
      [
        "quan_so",
        "dang_lam_viec",
        "vang_hom_nay",
        "vang_theo_ly_do",
        "sap_nghi_huu",
      ],
    );
    assert.strictEqual(lay(du, "quan_so").giaTri, 100);
    assert.strictEqual(lay(du, "vang_hom_nay").giaTri, 22);
    assert.strictEqual(lay(du, "dang_lam_viec").giaTri, 78);
    const lyDo = lay(du, "vang_theo_ly_do");
    assert.deepStrictEqual(
      lyDo.dong.map((d) => [d.ma, d.so]),
      [
        ["nghi_phep", 8],
        ["cong_tac", 5],
        ["benh_vien", 3],
        ["benh_xa", 4],
        ["khac", 2],
      ],
    );
    assert.strictEqual(
      lyDo.dong.reduce((s, d) => s + d.so, 0),
      lyDo.tongSo,
    );
    assert.strictEqual(lyDo.tongSo, lay(du, "vang_hom_nay").giaTri);
    assert.ok(
      lyDo.dong.every(
        (d) => !("tinh_la_vang" in d) && typeof d.ten === "string",
      ),
    );

    // Xoa mem mot nguoi dang o Benh xa: khong con tinh o dau ca
    may.db
      .prepare("UPDATE quan_nhan SET da_xoa = 1 WHERE id = ?")
      .run(kb.benh_xa[0]);
    const sau = await hoiTongQuan(daydu);
    assert.strictEqual(lay(sau, "quan_so").giaTri, 99);
    assert.strictEqual(lay(sau, "vang_hom_nay").giaTri, 21);
    assert.strictEqual(lay(sau, "dang_lam_viec").giaTri, 78);
    assert.deepStrictEqual(
      lay(sau, "vang_theo_ly_do").dong.map((d) => d.so),
      [8, 5, 3, 3, 2],
    );
    // Admin (toan quyen) thay giong nhau
    const admin = await dang(may, "qtri");
    assert.deepStrictEqual((await hoiTongQuan(admin)).the, sau.the);
  } finally {
    await may.dong();
  }
});

test("bam vao the / mot dong ly do mo dung danh sach: so nguoi o danh sach bang so tren the", async () => {
  const may = await dungMayThu();
  try {
    const kb = datKichBan(may);
    const daydu = await dang(may, "daydu");
    const du = await hoiTongQuan(daydu);
    assert.strictEqual(lay(du, "quan_so").lienKet.duongDan, "/quan-nhan");
    for (const id of ["vang_hom_nay", "dang_lam_viec"]) {
      const the = lay(du, id);
      assert.strictEqual(the.lienKet.duongDan, "/quan-nhan");
      const kq = await hoiTimKiem(daydu, the.lienKet.loc);
      assert.strictEqual(kq.ma, 200, id + " " + JSON.stringify(kq.du));
      assert.strictEqual(kq.du.tong, the.giaTri, "the " + id);
    }
    for (const d of lay(du, "vang_theo_ly_do").dong) {
      const kq = await hoiTimKiem(daydu, d.lienKet.loc);
      assert.strictEqual(kq.du.tong, d.so, "ly do " + d.ma);
      assert.deepStrictEqual(
        kq.du.dong.map((x) => x.ma_quan_nhan).sort(),
        maTheoId(may.db, kb[d.ma]),
        "dung nhung nguoi o " + d.ma,
      );
    }
  } finally {
    await may.dong();
  }
});

test("co tinh_la_vang quyet dinh thong ke: them trang thai moi tu xuat hien, doi co thi so doi, ngung dung van hien neu con nguoi", async () => {
  const may = await dungMayThu();
  try {
    const kb = datKichBan(may);
    const admin = await dang(may, "qtri");
    const daydu = await dang(may, "daydu");

    // Them trang thai moi, danh dau la vang: hien ngay voi 0 nguoi
    const moi = await admin.goi("POST", "/api/danh-muc", {
      loai: "trang_thai",
      ma: "huan_luyen",
      ten: "Huấn luyện",
      tinh_la_vang: true,
    });
    assert.strictEqual(moi.ma, 201, JSON.stringify(moi.du));
    let du = await hoiTongQuan(daydu);
    const dongMoi = lay(du, "vang_theo_ly_do").dong.find(
      (d) => d.ma === "huan_luyen",
    );
    assert.ok(dongMoi && dongMoi.so === 0);
    assert.strictEqual(lay(du, "vang_hom_nay").giaTri, 22);

    // 3 nguoi vao trang thai moi: tong vang va dang lam viec doi theo, khong sua ma nguon
    const ba = kb.conLai.slice(0, 3);
    for (const id of ba) {
      may.db
        .prepare(
          "INSERT INTO trang_thai_quan_nhan (quan_nhan_id, trang_thai_id, tu_ngay) VALUES (?, ?, ?)",
        )
        .run(id, moi.du.id, ngay(-1));
    }
    du = await hoiTongQuan(daydu);
    assert.strictEqual(
      lay(du, "vang_theo_ly_do").dong.find((d) => d.ma === "huan_luyen").so,
      3,
    );
    assert.strictEqual(lay(du, "vang_hom_nay").giaTri, 25);
    assert.strictEqual(lay(du, "dang_lam_viec").giaTri, 75);
    assert.strictEqual(
      (
        await hoiTimKiem(
          daydu,
          lay(du, "vang_theo_ly_do").dong.find((d) => d.ma === "huan_luyen")
            .lienKet.loc,
        )
      ).du.tong,
      3,
    );

    // Ngung dung nhung con nguoi: van hien (de tong khop); het nguoi thi bien mat
    assert.strictEqual(
      (
        await admin.goi("PUT", "/api/danh-muc/" + moi.du.id, {
          dang_dung: false,
        })
      ).ma,
      200,
    );
    du = await hoiTongQuan(daydu);
    const lyDo = lay(du, "vang_theo_ly_do");
    assert.ok(lyDo.dong.some((d) => d.ma === "huan_luyen" && d.so === 3));
    assert.strictEqual(
      lyDo.dong.reduce((s, d) => s + d.so, 0),
      lay(du, "vang_hom_nay").giaTri,
    );
    may.db
      .prepare("DELETE FROM trang_thai_quan_nhan WHERE trang_thai_id = ?")
      .run(moi.du.id);
    du = await hoiTongQuan(daydu);
    assert.ok(
      !lay(du, "vang_theo_ly_do").dong.some((d) => d.ma === "huan_luyen"),
    );
    assert.strictEqual(lay(du, "vang_hom_nay").giaTri, 22);

    // Bo co "tinh la vang" cua Benh xa: 4 nguoi chuyen sang "dang lam viec"
    assert.strictEqual(
      (
        await admin.goi("PUT", "/api/danh-muc/" + idTT(may, "benh_xa"), {
          tinh_la_vang: false,
        })
      ).ma,
      200,
    );
    du = await hoiTongQuan(daydu);
    assert.strictEqual(lay(du, "vang_hom_nay").giaTri, 18);
    assert.strictEqual(lay(du, "dang_lam_viec").giaTri, 82);
    assert.ok(!lay(du, "vang_theo_ly_do").dong.some((d) => d.ma === "benh_xa"));
    // Dang lam viec van khop danh sach sau khi doi co
    assert.strictEqual(
      (await hoiTimKiem(daydu, lay(du, "dang_lam_viec").lienKet.loc)).du.tong,
      82,
    );
  } finally {
    await may.dong();
  }
});

test("quyen: moi the chi co trong phan hoi khi du muc; lien ket chi co bo loc khi duoc dung bo loc trang_thai", async () => {
  const may = await dungMayThu();
  try {
    datKichBan(may);
    const admin = await dang(may, "qtri");
    const motso = await dang(may, "motso");
    const capQuyen = (noiDung) =>
      admin.goi(
        "PUT",
        "/api/tai-khoan/nguoi-dung/" + may.id.motso + "/quyen",
        noiDung,
      );
    assert.strictEqual(
      (await new Khach(may.goc).goi("GET", "/api/tong-quan")).ma,
      401,
    );

    // Mac dinh chi co thong_tin_co_ban: khong co so lieu trang thai nao trong phan hoi
    let du = await hoiTongQuan(motso);
    assert.deepStrictEqual(
      du.the.map((t) => t.id),
      ["quan_so", "sap_nghi_huu"],
    );
    assert.strictEqual(lay(du, "quan_so").giaTri, 100);
    const chuoi = JSON.stringify(du);
    for (const cam of [
      "benh_xa",
      "nghi_phep",
      "Vắng",
      "dang_lam_viec",
      "vang_",
    ]) {
      assert.ok(
        !chuoi.includes(cam),
        'lo "' + cam + '" khi chua duoc cap muc trang_thai',
      );
    }

    // Cap muc trang_thai (khong nhay cam): co du 5 the, nhung chua duoc dung bo loc trang_thai nen khong co lien ket loc
    assert.strictEqual((await capQuyen({ muc: { trang_thai: true } })).ma, 200);
    du = await hoiTongQuan(motso);
    assert.deepStrictEqual(
      du.the.map((t) => t.id),
      [
        "quan_so",
        "dang_lam_viec",
        "vang_hom_nay",
        "vang_theo_ly_do",
        "sap_nghi_huu",
      ],
    );
    assert.strictEqual(lay(du, "vang_hom_nay").giaTri, 22);
    assert.strictEqual(lay(du, "vang_hom_nay").lienKet, null);
    assert.ok(lay(du, "vang_theo_ly_do").dong.every((d) => d.lienKet === null));
    assert.strictEqual(
      (await hoiTimKiem(motso, { dieuKien: [{ id: "trang_thai", ids: [1] }] }))
        .ma,
      403,
      "dung bo loc chua duoc cap van bi chan",
    );

    // Cap bo loc trang_thai: co lien ket, va bam vao ra dung so nguoi
    assert.strictEqual(
      (await capQuyen({ boLoc: { trang_thai: true } })).ma,
      200,
    );
    du = await hoiTongQuan(motso);
    for (const d of lay(du, "vang_theo_ly_do").dong) {
      assert.ok(d.lienKet && d.lienKet.loc, d.ma);
      assert.strictEqual(
        (await hoiTimKiem(motso, d.lienKet.loc)).du.tong,
        d.so,
        d.ma,
      );
    }
    assert.strictEqual(
      (await hoiTimKiem(motso, lay(du, "vang_hom_nay").lienKet.loc)).du.tong,
      22,
    );

    // Thu hoi thong_tin_co_ban: mat the quan so va the dang lam viec (hai so nay cho phep suy ra quan so)
    const tatBoLocCoBan = {
      don_vi: false,
      quan_ham: false,
      chuc_vu: false,
      gioi_tinh: false,
      do_tuoi: false,
      sap_nghi_huu: false,
    };
    const rut = await capQuyen({
      muc: { thong_tin_co_ban: false, trang_thai: true },
      boLoc: tatBoLocCoBan,
    });
    assert.strictEqual(rut.ma, 200, JSON.stringify(rut.du));
    du = await hoiTongQuan(motso);
    assert.deepStrictEqual(
      du.the.map((t) => t.id),
      ["vang_hom_nay", "vang_theo_ly_do"],
    );
    assert.ok(
      !JSON.stringify(du).includes('"quan_so"') &&
        !JSON.stringify(du).includes("dang_lam_viec"),
    );

    // Khong con muc nao: phan hoi van 200 nhung khong co the nao
    assert.strictEqual(
      (
        await capQuyen({
          muc: { trang_thai: false },
          boLoc: { trang_thai: false },
        })
      ).ma,
      200,
    );
    assert.deepStrictEqual((await hoiTongQuan(motso)).the, []);
  } finally {
    await may.dong();
  }
});

test("canh bao sap nghi huu: so thang doc tu cau_hinh (mac dinh khi thieu hoac sai); chua co quy tac thi danh sach rong", async () => {
  const may = await dungMayThu();
  try {
    const daydu = await dang(may, "daydu");
    let the = lay(await hoiTongQuan(daydu), "sap_nghi_huu");
    assert.strictEqual(the.soThang, SO_THANG_MAC_DINH);
    assert.ok(Array.isArray(the.danhSach));
    assert.strictEqual(typeof the.chuaCoQuyTac, "boolean");
    if (the.chuaCoQuyTac) {
      assert.strictEqual(
        the.danhSach.length,
        0,
        "chua co quy tac nghi huu (Buoc 9) thi khong doan",
      );
    }
    for (const [giaTri, mong] of [
      ["12", 12],
      ["abc", SO_THANG_MAC_DINH],
      ["0", SO_THANG_MAC_DINH],
      ["121", SO_THANG_MAC_DINH],
      ["3", 3],
    ]) {
      may.db
        .prepare(
          "INSERT OR REPLACE INTO cau_hinh (khoa, gia_tri) VALUES ('canh_bao_nghi_huu_thang', ?)",
        )
        .run(giaTri);
      the = lay(await hoiTongQuan(daydu), "sap_nghi_huu");
      assert.strictEqual(the.soThang, mong, "cau_hinh = " + giaTri);
    }
  } finally {
    await may.dong();
  }
});
