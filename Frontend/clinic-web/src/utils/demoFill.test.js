import {
  createDemoClinicalOrder,
  createDemoCtResult,
  EXAM_CASES,
  createDemoExam,
  createDemoIndicatorValue,
  createDemoIntake,
  createDemoPrescription,
  createDemoPrescriptionCase,
  findDemoOrderService,
  RECEPTION_CASES,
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

  // Catalogue shaped like DACN: most strengths only appear in the name.
  const catalogue = [
    { id: 2, ten: "Amoxicillin 500mg", donVi: "Viên", hanSuDung: "2026-06-30" },
    { id: 3, ten: "Vitamin C 100mg", hamLuong: "100mg", donVi: "Viên", hanSuDung: "2027-01-15" },
    { id: 10, ten: "Ibuprofen 400mg", donVi: "Viên" },
    { id: 14, ten: "Ciprofloxacin 500mg", donVi: "Viên" },
    { id: 15, ten: "Azithromycin 250mg", donVi: "Viên" },
    { id: 16, ten: "Metformin 500mg", donVi: "Viên" },
    { id: 17, ten: "Gliclazide 80mg", donVi: "Viên" },
    { id: 28, ten: "Cetirizine 10mg", donVi: "Viên" },
    { id: 31, ten: "Vitamin C 500mg", donVi: "Viên" },
    { id: 33, ten: "Calcium D3", donVi: "Viên" },
    { id: 35, ten: "Penicillin", hamLuong: "500mg", donVi: "Viên" },
    { id: 36, ten: "Ibuprofen", hamLuong: "200mg", donVi: "Viên" },
  ];
  const today = new Date(2026, 11, 21);
  const idsOf = (caseId) => createDemoPrescriptionCase(catalogue, caseId, today).items.map((item) => item.row.id);
  const dailyDose = ({ fields }) => fields.sang + fields.trua + fields.chieu + fields.toi + fields.khuya;

  test("every prescription case builds the drugs its rule needs", () => {
    expect(idsOf("hop_le")).toEqual([28, 31]);
    expect(idsOf("trung_hoat_chat")).toEqual([10, 36]);
    expect(idsOf("tuong_tac_nang")).toEqual([14, 15]);
    expect(idsOf("tuong_tac_luu_y")).toEqual([17, 16]);
    expect(idsOf("di_ung")).toEqual([35]);
    expect(idsOf("chong_chi_dinh")).toEqual([10]);
    expect(idsOf("het_han")).toEqual([2]);

    const overdose = createDemoPrescriptionCase(catalogue, "qua_lieu", today).items;
    expect(overdose.map((item) => item.row.id)).toEqual([10]);
    expect(dailyDose(overdose[0])).toBe(4);
  });

  test("duplicate-ingredient case gives both drugs the same INN so the client check fires", () => {
    const [first, second] = createDemoPrescriptionCase(catalogue, "trung_hoat_chat", today).items;
    expect(first.fields.hoatChatKe).toBe(second.fields.hoatChatKe);
  });

  test("prescription cases fall back to another pair or report what the catalogue lacks", () => {
    const withCalcium = [...catalogue, { id: 99, ten: "Calcium D3", hamLuong: "500mg", donVi: "Viên" }];
    expect(createDemoPrescriptionCase(withCalcium, "tuong_tac_luu_y", today).items.map((item) => item.row.id)).toEqual([14, 99]);

    const noExpiry = createDemoPrescriptionCase(catalogue.map(({ hanSuDung, ...drug }) => drug), "het_han", today);
    expect(noExpiry.items).toHaveLength(0);
    expect(noExpiry.missing[0]).toMatch(/hết hạn/);
  });

  test("exam cases cover the contraindication, follow-up and missing-diagnosis stories", () => {
    const diseases = [
      { id: 4, ma: "B003", ten: "Loét dạ dày tá tràng" },
      { id: 7, ma: "B033", ten: "Viêm xoang" },
    ];
    expect(createDemoExam(diseases, "loet_da_day").form.id_benh).toBe("4");
    expect(createDemoExam([{ id: 7, ten: "Viêm xoang" }], "loet_da_day").disease).toBeNull();

    const followUp = createDemoExam(diseases, "hen_kham", today).followUp;
    expect(followUp).toMatchObject({ hinhThucDieuTri: "Hẹn khám", ngayHen: "2026-12-28", benhKemTheo: "Viêm xoang" });
    expect(followUp.lyDoHen).toBeTruthy();

    expect(Object.keys(createDemoExam(diseases, "so_bo").form)).toEqual(["ket_qua", "chan_doan_so_bo", "benh_kem_theo"]);

    expect(createDemoExam(diseases, "loet_da_day").form.ket_qua).toMatch(/thuốc giảm đau/);

    // An abnormal head CT shows sinusitis, and one exam case concludes exactly that.
    expect(createDemoCtResult("CT Scan sọ não", [], "bat_thuong").ct.ketLuanCt).toMatch(/viêm xoang/);
    expect(createDemoExam([{ id: 24, ten: "Đau nửa đầu" }, ...diseases], "viem_xoang").form).toMatchObject({ id_benh: "7", chan_doan_cuoi: "Viêm xoang" });

    const missing = createDemoExam(diseases, "thieu_chan_doan").form;
    expect(missing).toMatchObject({ chan_doan_cuoi: "", id_benh: "" });
    expect(missing.ket_qua).toBeTruthy();
  });

  test("every conclusion case fills the required fields of its own paper and nothing from another one", () => {
    const required = {
      cho_ve: ["Cho về", "loiDan"],
      hen_kham: ["Hẹn khám", "lyDoHen", "benhKemTheo", "ngayHen", "gioHen", "loiDan"],
      nhap_vien: ["Nhập viện", "lyDoVaoVien", "khoaNhapVien"],
      chuyen_vien: ["Chuyển viện", "kinhGui", "dauHieuLamSang", "lyDoChuyenTuyen", "huongDieuTriChuyenTuyen", "phuongTienVanChuyen"],
      khong_kham: ["Không khám", "lyDoKhongKham"],
    };
    Object.entries(required).forEach(([id, [treatment, ...fields]]) => {
      const { followUp } = createDemoExam([{ id: 24, ten: "Đau nửa đầu" }], id, today);
      expect(EXAM_CASES.some((item) => item.id === id)).toBe(true);
      expect(followUp.hinhThucDieuTri).toBe(treatment);
      expect(followUp.ketQua).toBeTruthy();
      const filled = Object.keys(followUp).filter((key) => followUp[key] && !["hinhThucDieuTri", "ketQua"].includes(key));
      expect(filled.sort()).toEqual([...fields].sort());
    });
  });

  test("order cases pick the matching service and leave the CT diagnosis empty for the blocked case", () => {
    const services = [
      { id: 1, maDvkt: "CDHA-CT-NGUC", tenDvkt: "CT Scan ngực" },
      { id: 2, maDvkt: "CDHA-CT-SO", tenDvkt: "CT Scan sọ não" },
      { id: 3, maDvkt: "XN-MAU-TONGQUAT", tenDvkt: "Xét nghiệm máu tổng quát (CBC)" },
    ];
    expect(findDemoOrderService(services, "ct_so_nao").id).toBe(2);
    expect(findDemoOrderService(services, "xet_nghiem").id).toBe(3);
    expect(findDemoOrderService([], "ct_so_nao")).toBeNull();
    expect(createDemoClinicalOrder("CT Scan ngực", "ct_thieu")).toMatchObject({ chanDoanChiDinh: "" });
    expect(createDemoClinicalOrder("Xét nghiệm máu", "xet_nghiem").chanDoanChiDinh).toBeTruthy();
  });

  test("abnormal result case gives a lesion on CT and values outside the range", () => {
    expect(createDemoCtResult("CT Scan ngực", [], "bat_thuong").ct.ketLuanCt).toMatch(/viêm phổi/);
    expect(Number(createDemoIndicatorValue("3.5", "5.5", true))).toBeGreaterThan(5.5);
    expect(Number(createDemoIndicatorValue("3.5", null, true))).toBeLessThan(3.5);
  });

  test("indicator values stay inside the reference range", () => {
    for (let i = 0; i < 50; i += 1) {
      const value = Number(createDemoIndicatorValue("3.5", "5.5"));
      expect(value).toBeGreaterThanOrEqual(3.5);
      expect(value).toBeLessThanOrEqual(5.5);
    }
    expect(createDemoIndicatorValue(null, null)).toBe("Âm tính");
    const gravity = Number(createDemoIndicatorValue(1.003, 1.03));
    expect(gravity).toBeGreaterThanOrEqual(1.003);
    expect(gravity).toBeLessThanOrEqual(1.03);
  });
});

describe("neurosurgery story", () => {
  test("reception, order, exam and prescription all follow the headache patient", () => {
    expect(createDemoIntake("moi_hop_le").patient.ly_do_kham).toMatch(/Đau đầu/);
    expect(createDemoClinicalOrder("CT Scan sọ não").chanDoanChiDinh).toMatch(/Đau đầu/);
    const exam = createDemoExam([{ id: 8, ten: "Viêm phế quản cấp" }, { id: 24, ten: "Đau nửa đầu" }, { id: 7, ten: "Viêm xoang" }]);
    expect(exam.form).toMatchObject({ id_benh: "24", chan_doan_cuoi: "Đau nửa đầu" });
    expect(exam.form.ket_qua).toMatch(/thần kinh khu trú/);
    const items = createDemoPrescription([
      { id: 25, ten: "Paracetamol-Codein", hamLuong: "500 mg + 30 mg", donVi: "Viên" },
      { id: 8, ten: "Paracetamol", hamLuong: "500 mg", donVi: "Viên" },
      { id: 28, ten: "Cetirizine 10mg", donVi: "Viên" },
      { id: 31, ten: "Vitamin C 500mg", donVi: "Viên" },
      { id: 32, ten: "Vitamin B1-B6-B12", hamLuong: "10 mg + 5 mg + 5 µg", donVi: "Viên" },
    ]).items;
    expect(items.map((item) => item.row.id)).toEqual([8, 32]);
  });
});

describe("reception demo cases", () => {
  const today = new Date(2026, 11, 21);

  test("every listed case builds a form", () => {
    RECEPTION_CASES.forEach((demoCase) => {
      expect(createDemoIntake(demoCase.id, today).patient).toBeTruthy();
    });
  });

  test("the elderly case is 82 years old and marked as priority", () => {
    const { patient } = createDemoIntake("uu_tien", today);
    expect(patient.ngay_sinh.startsWith("1944-")).toBe(true);
    expect(patient.muc_uu_tien).toBe("Ưu tiên");
  });

  test("duplicate cases only carry the identifiers of seeded patients", () => {
    expect(createDemoIntake("da_ton_tai", today).patient).toEqual({
      cccd: "079091000404", so_dien_thoai: "0909000404", ly_do_kham: "Đau đầu kéo dài, kèm buồn nôn",
    });
    expect(createDemoIntake("trung_trong_ngay", today).patient.cccd).toBe("079090000003");
  });

  test("the missing-field case leaves the required fields empty", () => {
    const { patient } = createDemoIntake("thieu_thong_tin", today);
    expect(Object.keys(patient)).toEqual(["ho_ten"]);
  });
});
