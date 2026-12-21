import {
  createDemoClinicalOrder,
  createDemoCtResult,
  createDemoExam,
  createDemoIndicatorValue,
  createDemoPrescription,
} from "./demoFill";

describe("demoFill", () => {
  test("exam sample uses a disease from the catalogue and fills every required field", () => {
    const demo = createDemoExam([
      { id: 7, ma: "B033", ten: "Viêm xoang" },
      { id: 9, ma: "B024", ten: "Sỏi thận" },
    ]);
    expect(demo.disease.id).toBe(7);
    expect(demo.form).toMatchObject({ id_benh: "7", chan_doan_cuoi: "Viêm xoang" });
    expect(demo.form.ket_qua).toBeTruthy();
    expect(demo.form.chan_doan_cuoi).not.toMatch(/[;|\n]/);
    expect(demo.followUp).toMatchObject({ hinhThucDieuTri: "Cho về" });
    expect(demo.followUp.loiDan).toBeTruthy();
  });

  test("exam sample still fills text when the catalogue is empty", () => {
    const demo = createDemoExam([]);
    expect(demo.disease).toBeNull();
    expect(demo.form.id_benh).toBe("");
    expect(demo.form.ket_qua).toBeTruthy();
  });

  test("prescription sample picks two distinct drugs with complete dosing", () => {
    const demo = createDemoPrescription([
      { id: 2, ten: "Amoxicillin 500mg", donVi: "Viên" },
      { id: 8, ten: "Paracetamol", donVi: "Viên" },
      { id: 25, ten: "Paracetamol-Codein 500mg", donVi: "Viên" },
      { id: 28, ten: "Cetirizine 10mg", donVi: "Viên" },
      { id: 3, ten: "Vitamin C 100mg", hamLuong: "100mg", donVi: "Viên" },
    ]);
    expect(demo.items.map((item) => item.row.id)).toEqual([28, 3]);
    demo.items.forEach(({ fields }) => {
      expect(fields).toMatchObject({ soNgay: 5, loaiTen: "INN", duongDung: "Uống" });
      expect(fields.hamLuongKe).toBeTruthy();
      expect(fields.hoatChatKe).toBeTruthy();
      expect(fields.sang + fields.trua + fields.chieu + fields.toi + fields.khuya).toBeGreaterThan(0);
    });
    expect(demo.items[0].fields.hamLuongKe).toBe("10mg");
  });

  test("prescription sample skips drugs without a known strength", () => {
    expect(createDemoPrescription([{ id: 8, ten: "Paracetamol", donVi: "Viên" }]).items).toHaveLength(0);
  });

  test("CT samples fill both required order fields and the reading form", () => {
    const order = createDemoClinicalOrder("CT Scan ngực");
    expect(order.chanDoanChiDinh).toBeTruthy();
    expect(order.ghiChu.length).toBeLessThanOrEqual(250);

    const result = createDemoCtResult("CT Scan sọ não", [{ id: 6, hoTen: "BS. Đọc CT" }]);
    expect(result.ct).toMatchObject({ lanChup: 1, bacSiDocId: 6 });
    expect(result.ct.ketLuanCt && result.ct.danDoCt && result.summary).toBeTruthy();
    expect(createDemoCtResult("CT", []).ct.bacSiDocId).toBeNull();
  });

  test("indicator values stay inside the reference range", () => {
    for (let i = 0; i < 50; i += 1) {
      const value = Number(createDemoIndicatorValue("3.5", "5.5"));
      expect(value).toBeGreaterThanOrEqual(3.5);
      expect(value).toBeLessThanOrEqual(5.5);
    }
    expect(createDemoIndicatorValue(null, null)).toBe("Âm tính");
  });
});
