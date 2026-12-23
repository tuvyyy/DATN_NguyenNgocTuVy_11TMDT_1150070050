// Sample data for the presentation shortcuts. These helpers only fill forms;
// every save still goes through the normal client and server validation.
// Each screen offers a list of business cases so the presenter can show both
// the normal flow and the rule that blocks or warns.

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const normalize = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase();

const toDateInput = (date) => {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

// ======================================================
// Reception
// ======================================================

// Existing DACN patients used by the duplicate cases. DEMO-TD-04 has no open record;
// DEMO-SHOW-C is received today by Database/SqlScripts/2026-12-21_seed_demo_show.sql.
const EXISTING_PATIENT = { cccd: "079091000404", phone: "0909000404", code: "DEMO-TD-04" };
const RECEIVED_TODAY_PATIENT = { cccd: "079090000003", phone: "0900000003", code: "DEMO-SHOW-C" };

export const RECEPTION_CASES = [
  {
    id: "moi_hop_le",
    title: "Bệnh nhân mới, đủ thông tin",
    expect: "Lưu được hồ sơ mới rồi chuyển sang chọn phòng khám.",
  },
  {
    id: "uu_tien",
    title: "Người cao tuổi, ưu tiên",
    expect: "Bệnh nhân 82 tuổi, hồ sơ được đánh dấu Ưu tiên khi vào hàng chờ.",
  },
  {
    id: "da_ton_tai",
    title: "CCCD/SĐT đã có mã bệnh nhân",
    expect: `Nhập CCCD của ${EXISTING_PATIENT.code}: báo "Bệnh nhân đã tồn tại" và nạp hồ sơ cũ, không tạo mã mới.`,
  },
  {
    id: "trung_trong_ngay",
    title: "Trùng hồ sơ trong ngày (BR01)",
    expect: `Nhập CCCD của ${RECEIVED_TODAY_PATIENT.code}: báo đã tiếp đón trong ngày và không cho tạo hồ sơ mới.`,
  },
  {
    id: "thieu_thong_tin",
    title: "Thiếu thông tin bắt buộc",
    expect: "Chỉ có họ tên. Bấm Lưu sẽ bị chặn và liệt kê các trường còn thiếu.",
  },
];

const DEMO_PATIENT_NAMES = [
  { name: "Nguyễn Minh Anh", gender: "Nữ" },
  { name: "Trần Ngọc Mai", gender: "Nữ" },
  { name: "Lê Hoài Phương", gender: "Nữ" },
  { name: "Phạm Minh Khang", gender: "Nam" },
  { name: "Võ Quốc Bảo", gender: "Nam" },
  { name: "Đặng Đức Huy", gender: "Nam" },
];
// The demo room is neurosurgery, so every role tells the same story: headache, then head CT, then migraine.
const DEMO_VISIT_REASON = "Đau đầu kéo dài, kèm buồn nôn";

// Printed on every paper, so the samples need one.
const DEMO_ADDRESS = {
  dia_chi_duong: "48 Đường Lê Lợi",
  dia_chi_xa: "Phường Bến Thành",
  dia_chi_huyen: "Quận 1",
  dia_chi_tinh: "Hồ Chí Minh",
};

export function createDemoIntake(caseId = "moi_hop_le", today = new Date(), random = Math.random) {
  const randomInt = (min, max) => min + Math.floor(random() * (max - min + 1));
  const pad = (value) => String(value).padStart(2, "0");

  if (caseId === "da_ton_tai" || caseId === "trung_trong_ngay") {
    const target = caseId === "da_ton_tai" ? EXISTING_PATIENT : RECEIVED_TODAY_PATIENT;
    // Only the identifiers: the lookup loads the stored patient into the form.
    return { patient: { cccd: target.cccd, so_dien_thoai: target.phone, ly_do_kham: DEMO_VISIT_REASON }, vital: {} };
  }

  const patient = DEMO_PATIENT_NAMES[randomInt(0, DEMO_PATIENT_NAMES.length - 1)];
  if (caseId === "thieu_thong_tin") {
    return { patient: { ho_ten: `Mẫu - ${patient.name}` }, vital: {} };
  }

  const digits = String(randomInt(0, 9999999)).padStart(7, "0");
  const elderly = caseId === "uu_tien";
  const year = today.getFullYear() - (elderly ? 82 : randomInt(20, 55));

  return {
    patient: {
      ho_ten: `Mẫu - ${patient.name}`,
      gioi_tinh: patient.gender,
      ngay_sinh: `${year}-${pad(randomInt(1, 12))}-${pad(randomInt(1, 28))}`,
      cccd: `00000${digits}`,
      so_dien_thoai: `030${digits}`,
      email: `benhnhan.${digits}@example.invalid`,
      ...DEMO_ADDRESS,
      ly_do_kham: DEMO_VISIT_REASON,
      ...(elderly ? { muc_uu_tien: "Ưu tiên" } : {}),
      ghi_chu_tiep_don: "Bệnh nhân mẫu dùng để trình diễn.",
    },
    vital: {
      nhietDo: (randomInt(364, 373) / 10).toFixed(1),
      nhipTim: String(randomInt(68, 86)),
      spo2: String(randomInt(97, 100)),
      huyetApTamThu: String(elderly ? randomInt(135, 145) : randomInt(110, 125)),
      huyetApTamTruong: String(randomInt(70, 82)),
      nhipTho: String(randomInt(15, 19)),
      chieuCao: String(randomInt(155, 177)),
      canNang: String(randomInt(52, 74)),
    },
  };
}

// ======================================================
// Forecast
// ======================================================

// Study period used in the thesis and slides. DACN history is complete up to 10/2026;
// later months only hold a few test visits and would distort the forecast.
export const STUDY_PERIOD = { fromDate: "2023-11-01", toDate: "2026-10-31", horizon: 6, testMonths: 6, demo: false };

export const FORECAST_CASES = [
  {
    id: "gio-cao-diem", tab: "analysis", filters: STUDY_PERIOD,
    title: "Thống kê khung giờ cao điểm",
    expect: "Kỳ 11/2023–10/2026. Xếp hạng khung giờ có nhiều lượt khám nhất.",
  },
  {
    id: "ket-qua", tab: "forecast", filters: STUDY_PERIOD,
    title: "Dự báo 6 tháng tới",
    expect: "Đủ 36 tháng lịch sử, xu hướng tuyến tính và dự báo Holt-Winters 11/2026–04/2027.",
  },
  {
    id: "danh-gia", tab: "evaluation", filters: STUDY_PERIOD,
    title: "Đánh giá sai số mô hình",
    expect: "Huấn luyện 30 tháng, kiểm tra 6 tháng. So Holt-Winters với cùng kỳ năm trước.",
  },
  {
    id: "thieu-lich-su", tab: "forecast", filters: { ...STUDY_PERIOD, fromDate: "2025-11-01" },
    title: "Chưa đủ lịch sử để dự báo",
    expect: "Chỉ chọn 12 tháng: hệ thống từ chối dự báo vì cần ít nhất 30 tháng.",
  },
];

// ======================================================
// Exam
// ======================================================

export const EXAM_CASES = [
  { id: "so_bo", title: "Khám ban đầu, chờ cận lâm sàng", expect: "Chưa kết luận. Bấm \"Lưu và chỉ định CLS\"." },
  { id: "cho_ve", title: "Đau nửa đầu, cho về", expect: "Kết quả bình thường. Ký rồi lưu." },
  { id: "hen_kham", title: "Đau nửa đầu, hẹn khám sau 7 ngày", expect: "Đủ ngày, giờ, phòng hẹn. Ký rồi lưu." },
  { id: "viem_xoang", title: "Viêm xoang, cho về", expect: "Dùng khi kết quả chụp bất thường." },
  { id: "nhap_vien", title: "Đau đầu nặng, nhập viện", expect: "Đủ lý do và khoa điều trị. Ký rồi lưu." },
  { id: "chuyen_vien", title: "Đau đầu nặng, chuyển viện", expect: "Đủ nơi nhận, lý do, phương tiện." },
  { id: "khong_kham", title: "Bệnh nhân xin về, không khám", expect: "Lượt đã thanh toán thì bị chặn." },
  { id: "loet_da_day", title: "Loét dạ dày do thuốc giảm đau", expect: "Chọn trước case kê đơn \"Chống chỉ định\"." },
  { id: "thieu_chan_doan", title: "Thiếu chẩn đoán cuối", expect: "Bấm ký hoặc lưu đều bị chặn." },
];

// Diagnosis templates keyed by words found in the disease name.
const EXAM_TEMPLATES = [
  {
    keys: ["viem hong", "viem amidan", "hong"],
    soBo: "Theo dõi viêm họng cấp",
    ketQua: "Họng đỏ, amidan không sưng mủ. Phổi trong, không ran. Tim đều.",
    loiDan: "Uống nhiều nước ấm, súc họng nước muối. Tái khám nếu sốt cao trên 39°C hoặc khó thở.",
  },
  {
    keys: ["xoang", "mui"],
    soBo: "Đau đầu kèm buồn nôn, theo dõi viêm xoang",
    ketQua: "Đau đầu vùng trán, kèm buồn nôn. Ấn điểm xoang hàm và xoang trán đau. Không sốt. Không dấu thần kinh khu trú.",
    loiDan: "Rửa mũi nước muối sinh lý ngày 2 lần. Tránh khói bụi, tái khám sau 7 ngày nếu không đỡ.",
  },
  {
    keys: ["dau dau", "dau nua dau", "than kinh"],
    soBo: "Đau đầu chưa rõ nguyên nhân",
    ketQua: "Đau đầu từng cơn, kèm buồn nôn. Tỉnh, tiếp xúc tốt. Không dấu thần kinh khu trú. Cổ mềm.",
    loiDan: "Ngủ đủ giấc, hạn chế màn hình. Đến ngay cơ sở y tế nếu đau đầu dữ dội, nôn ói hoặc yếu liệt.",
  },
  {
    keys: ["loet da day", "da day", "tieu hoa", "trao nguoc"],
    soBo: "Theo dõi loét dạ dày tá tràng",
    // Same patient as the other cases: the headache was treated with painkillers for too long.
    ketQua: "Đau đầu kéo dài, tự uống thuốc giảm đau nhiều ngày. Buồn nôn, đau thượng vị âm ỉ, tăng khi đói. Bụng mềm, ấn thượng vị đau. Không dấu thần kinh khu trú.",
    loiDan: "Ăn đúng giờ, tránh cay nóng, rượu bia và thuốc giảm đau kháng viêm. Tái khám ngay nếu đi ngoài phân đen.",
  },
  {
    keys: ["di ung", "may day", "da"],
    soBo: "Theo dõi phản ứng dị ứng da",
    ketQua: "Sẩn phù rải rác hai tay, không phù mặt, không khó thở.",
    loiDan: "Tránh tác nhân nghi dị ứng, không gãi. Đến ngay cơ sở y tế nếu phù môi hoặc khó thở.",
  },
];

const GENERIC_EXAM = {
  soBo: "Theo dõi sau khám lâm sàng",
  ketQua: "Tỉnh, tiếp xúc tốt. Tim đều, phổi trong. Bụng mềm. Chưa ghi nhận bất thường cấp tính.",
  loiDan: "Nghỉ ngơi, uống thuốc theo đơn. Tái khám nếu triệu chứng nặng hơn.",
};

const PREFERRED_DISEASES = ["viem hong", "viem xoang", "viem tai giua", "di ung", "viem da"];

function chooseDisease(options, caseId) {
  if (caseId === "loet_da_day") return options.find((item) => normalize(item.ten).includes("loet da day")) || null;
  if (caseId === "viem_xoang") return options.find((item) => normalize(item.ten).includes("viem xoang")) || null;
  const migraine = options.find((item) => normalize(item.ten).includes("dau nua dau"));
  if (migraine) return migraine;
  const preferred = options.filter((item) => PREFERRED_DISEASES.some((key) => normalize(item.ten).includes(key)));
  if (preferred.length) return pick(preferred);
  return options.length ? pick(options) : null;
}

// Every case starts from a clean paper, so nothing stays from a case picked earlier.
const EMPTY_PAPER = {
  loiDan: "", lyDoHen: "", benhKemTheo: "", ngayHen: "", gioHen: "", ghiChu: "", lyDoVaoVien: "",
  kinhGui: "", dauHieuLamSang: "", lyDoChuyenTuyen: "", huongDieuTriChuyenTuyen: "", phuongTienVanChuyen: "",
  lyDoKhongKham: "",
};

export function createDemoExam(diseaseOptions = [], caseId = "cho_ve", today = new Date()) {
  if (caseId === "so_bo") {
    return {
      disease: null,
      form: {
        ket_qua: "Tỉnh, tiếp xúc tốt. Đau đầu từng cơn kèm buồn nôn. Không dấu thần kinh khu trú. Cổ mềm.",
        chan_doan_so_bo: "Đau đầu kéo dài kèm buồn nôn, chưa rõ nguyên nhân",
        benh_kem_theo: "Chưa ghi nhận bệnh nền",
      },
      followUp: {},
    };
  }
  if (caseId === "khong_kham") {
    return {
      disease: null,
      form: { chan_doan_cuoi: "", id_benh: "", id_benh_kem_theo: [] },
      followUp: {
        ...EMPTY_PAPER,
        hinhThucDieuTri: "Không khám",
        ketQua: "Không đánh giá",
        lyDoKhongKham: "Người bệnh có việc gấp, xin về trước khi khám. Đã dặn quay lại nếu đau đầu tăng hoặc nôn nhiều.",
      },
    };
  }
  const options = diseaseOptions.filter((item) => item?.id && item?.ten);
  const disease = chooseDisease(options, caseId);
  const name = normalize(disease?.ten || { loet_da_day: "loet da day", viem_xoang: "viem xoang" }[caseId]);
  const template = EXAM_TEMPLATES.find((item) => item.keys.some((key) => name.includes(key))) || GENERIC_EXAM;
  const diagnosis = disease?.ten || template.soBo;

  const form = {
    chan_doan_so_bo: template.soBo,
    chan_doan_cuoi: diagnosis,
    ket_qua: template.ketQua,
    id_benh: disease ? String(disease.id) : "",
    id_benh_kem_theo: [],
    ghi_chu: "",
  };
  if (caseId === "thieu_chan_doan") {
    form.chan_doan_cuoi = "";
    form.id_benh = "";
  }

  let followUp = { ...EMPTY_PAPER, hinhThucDieuTri: "Cho về", ketQua: "Đỡ", loiDan: template.loiDan };
  if (caseId === "hen_kham") {
    const appointment = new Date(today);
    appointment.setDate(appointment.getDate() + 7);
    followUp = {
      ...EMPTY_PAPER,
      hinhThucDieuTri: "Hẹn khám",
      ketQua: "Đỡ",
      loiDan: "Mang theo giấy hẹn, đơn thuốc và kết quả cận lâm sàng khi tái khám.",
      lyDoHen: `Tái khám đánh giá đáp ứng điều trị ${diagnosis.toLowerCase()} sau 7 ngày dùng thuốc.`,
      benhKemTheo: diagnosis,
      ngayHen: toDateInput(appointment),
      gioHen: "08:00",
    };
  } else if (caseId === "nhap_vien") {
    followUp = {
      ...EMPTY_PAPER,
      hinhThucDieuTri: "Nhập viện",
      ketQua: "Không thay đổi",
      lyDoVaoVien: "Đau đầu dữ dội kéo dài trên 72 giờ, nôn nhiều, không đáp ứng thuốc uống. Cần truyền dịch và theo dõi nội trú.",
      khoaNhapVien: "Ngoại thần kinh",
    };
  } else if (caseId === "chuyen_vien") {
    followUp = {
      ...EMPTY_PAPER,
      hinhThucDieuTri: "Chuyển viện",
      ketQua: "Không thay đổi",
      kinhGui: "Khoa Thần kinh, bệnh viện đa khoa tuyến trên",
      dauHieuLamSang: "Đau đầu dữ dội kéo dài trên 72 giờ, nôn nhiều, không đáp ứng thuốc uống. Tỉnh, không dấu thần kinh khu trú.",
      lyDoChuyenTuyen: "Phù hợp yêu cầu chuyên môn kỹ thuật",
      huongDieuTriChuyenTuyen: "Chụp MRI sọ não, điều trị nội trú chuyên khoa thần kinh",
      phuongTienVanChuyen: "Xe cứu thương, có nhân viên y tế đi cùng",
    };
  }

  return { disease, form, followUp };
}

// ======================================================
// Prescription
// ======================================================

const STRENGTH_PATTERN = /(\d+(?:[.,]\d+)?\s?(?:mg|mcg|g|ml|ui\/ml|ui))\b/i;
const drugName = (drug) => drug.tenDayDu || drug.ten || drug.tenThuoc || "";

function strengthOf(drug) {
  return String(drug.hamLuong || "").trim() || (drugName(drug).match(STRENGTH_PATTERN)?.[1] ?? "");
}

function isExpired(drug, today) {
  const raw = drug.hanSuDung || drug.han_su_dung;
  if (!raw) return false;
  const value = String(raw).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && value < toDateInput(today);
}

const dose = (sang, trua, chieu, toi, cachDung = "Uống sau ăn") => ({ sang, trua, chieu, toi, khuya: 0, cachDung });

// A drug slot matches when every token is in the name and no excluded token is.
const PARACETAMOL = { match: ["paracetamol"], ingredient: "Paracetamol", dose: dose(1, 1, 0, 1) };
const VITAMIN_B = { match: ["vitamin b1"], ingredient: "Thiamine + Pyridoxine + Cyanocobalamin", dose: dose(1, 0, 0, 0) };
const CETIRIZINE = { match: ["cetirizine"], ingredient: "Cetirizine", dose: dose(0, 0, 0, 1, "Uống buổi tối") };
const LORATADINE = { match: ["loratadine"], ingredient: "Loratadine", dose: dose(0, 0, 0, 1, "Uống buổi tối") };
const VITAMIN_C_500 = { match: ["vitamin c", "500"], ingredient: "Acid ascorbic", dose: dose(1, 0, 0, 0) };
const VITAMIN_C_100 = { match: ["vitamin c", "100"], ingredient: "Acid ascorbic", dose: dose(1, 0, 0, 0) };
const VITAMIN_C = { match: ["vitamin c"], ingredient: "Acid ascorbic", dose: dose(1, 0, 0, 0) };
const IBUPROFEN_400 = { match: ["ibuprofen", "400"], ingredient: "Ibuprofen", dose: dose(1, 0, 0, 1) };

export const PRESCRIPTION_CASES = [
  {
    id: "hop_le",
    title: "Đơn hợp lệ, không trùng thuốc",
    expect: "Hai thuốc khác hoạt chất, không tương tác. Kiểm tra an toàn đạt và lưu được.",
    variants: [[PARACETAMOL, VITAMIN_B], [CETIRIZINE, VITAMIN_C_500], [CETIRIZINE, VITAMIN_C], [LORATADINE, VITAMIN_C]],
  },
  {
    id: "trung_hoat_chat",
    title: "Trùng hoạt chất",
    expect: "Ibuprofen 400mg và 200mg cùng hoạt chất. Hệ thống chặn, không cho lưu.",
    variants: [
      [IBUPROFEN_400, { match: ["ibuprofen"], exclude: ["400"], ingredient: "Ibuprofen", dose: dose(0, 0, 0, 1) }],
      [VITAMIN_C_100, VITAMIN_C_500],
    ],
  },
  {
    id: "tuong_tac_nang",
    title: "Tương tác thuốc nghiêm trọng",
    expect: "Ciprofloxacin và Azithromycin cùng kéo dài QT. Tương tác mức 3 nên đơn bị chặn.",
    variants: [[
      { match: ["ciprofloxacin"], ingredient: "Ciprofloxacin", dose: dose(1, 0, 0, 1) },
      { match: ["azithromycin"], ingredient: "Azithromycin", dose: dose(1, 0, 0, 0, "Uống trước ăn 1 giờ") },
    ]],
  },
  {
    id: "tuong_tac_luu_y",
    title: "Tương tác cần lưu ý",
    expect: "Hệ thống chỉ cảnh báo tương tác mức nhẹ hoặc trung bình. Bác sĩ vẫn lưu được đơn.",
    variants: [
      [
        { match: ["ciprofloxacin"], ingredient: "Ciprofloxacin", dose: dose(1, 0, 0, 1) },
        { match: ["calcium"], ingredient: "Calci carbonat + Cholecalciferol", dose: dose(0, 1, 0, 0, "Uống cách ciprofloxacin ít nhất 2 giờ") },
      ],
      [
        { match: ["gliclazide"], ingredient: "Gliclazide", dose: dose(1, 0, 0, 0, "Uống trước ăn sáng") },
        { match: ["metformin"], ingredient: "Metformin", dose: dose(1, 0, 0, 1) },
      ],
    ],
  },
  {
    id: "qua_lieu",
    title: "Vượt liều tối đa trong ngày",
    expect: "Ibuprofen 400mg kê 4 viên/ngày, vượt liều chuẩn. Hệ thống cảnh báo quá liều.",
    variants: [[{ ...IBUPROFEN_400, dose: dose(1, 1, 1, 1) }]],
  },
  {
    id: "di_ung",
    title: "Bệnh nhân dị ứng thuốc",
    expect: "Dùng với DEMO-SHOW-A hoặc DEMO-SHOW-B (dị ứng Penicillin). Đơn bị chặn.",
    variants: [[{ match: ["penicillin"], ingredient: "Phenoxymethylpenicillin", dose: dose(1, 0, 1, 0) }]],
  },
  {
    id: "chong_chi_dinh",
    title: "Chống chỉ định theo bệnh",
    expect: "Chẩn đoán chính Loét dạ dày tá tràng (chọn case khám Loét dạ dày trước), kê Ibuprofen. Đơn bị chặn.",
    variants: [[IBUPROFEN_400]],
  },
  {
    id: "het_han",
    title: "Thuốc đã hết hạn dùng",
    expect: "Chọn thuốc trong danh mục đã quá hạn sử dụng. Đơn bị chặn.",
    variants: [[{ expired: true, dose: dose(1, 0, 0, 1) }]],
  },
];

function findDrug(usable, slot, taken, today) {
  return usable.find((drug) => {
    if (taken.has(drug.id || drug.idThuoc)) return false;
    if (slot.expired) return isExpired(drug, today);
    const name = normalize(drugName(drug));
    return slot.match.every((token) => name.includes(token)) && !(slot.exclude || []).some((token) => name.includes(token));
  });
}

// Returns the drug rows plus the dosing fields expected by the prescription modal.
// `missing` lists the drugs the catalogue lacks when no variant can be built.
export function createDemoPrescriptionCase(drugList = [], caseId = "hop_le", today = new Date()) {
  const demoCase = PRESCRIPTION_CASES.find((item) => item.id === caseId) || PRESCRIPTION_CASES[0];
  const usable = drugList.filter((drug) => {
    const name = normalize(drugName(drug));
    return name && !name.includes("codein") && strengthOf(drug) && (drug.donVi || drug.donViTinh);
  });

  let missing = [];
  for (const variant of demoCase.variants) {
    const taken = new Set();
    const items = [];
    const lacking = [];
    variant.forEach((slot) => {
      const drug = findDrug(usable, slot, taken, today);
      if (!drug) {
        lacking.push(slot.expired ? "thuốc đã hết hạn (danh mục cần trả hạn dùng)" : slot.match.join(" "));
        return;
      }
      taken.add(drug.id || drug.idThuoc);
      const { cachDung, ...doses } = slot.dose;
      items.push({
        row: drug,
        fields: {
          soNgay: 5,
          loaiTen: "INN",
          hoatChatKe: String(drug.hoatChat || "").trim() || slot.ingredient || drugName(drug).replace(STRENGTH_PATTERN, "").trim(),
          hamLuongKe: strengthOf(drug),
          duongDung: "Uống",
          cachDung,
          ...doses,
        },
      });
    });
    if (!lacking.length) return { demoCase, items, missing: [], ghiChu: "Uống thuốc đúng giờ, tái khám khi có bất thường." };
    if (!missing.length) missing = lacking;
  }
  return { demoCase, items: [], missing, ghiChu: "" };
}

export function createDemoPrescription(drugList = []) {
  return createDemoPrescriptionCase(drugList, "hop_le");
}

// ======================================================
// Clinical orders
// ======================================================

export const ORDER_CASES = [
  { id: "ct_so_nao", title: "CT sọ não", expect: "Đủ chẩn đoán và yêu cầu. Kết quả cần bác sĩ đọc CT xác nhận." },
  { id: "xq_xoang", title: "X-quang xoang", expect: "Không phải CT, không cần bác sĩ đọc CT xác nhận." },
  { id: "xet_nghiem", title: "Xét nghiệm máu tổng quát", expect: "Dịch vụ không phải CT. KTV nhập chỉ số, hệ thống tự đánh giá." },
  { id: "ct_thieu", title: "CT thiếu chẩn đoán chỉ định", expect: "Bấm lưu bị chặn: CT bắt buộc có chẩn đoán và yêu cầu kiểm tra." },
];

const ORDER_SERVICE_CODES = {
  xq_xoang: [/^CDHA-XQ-SINH/i],
  ct_so_nao: [/^CDHA-CT-SO/i, /^CDHA-CT-/i],
  xet_nghiem: [/^XN-MAU-TONGQUAT/i, /^XN-/i],
  ct_thieu: [/^CDHA-CT-SO/i, /^CDHA-CT-/i],
};

export function findDemoOrderService(services = [], caseId = "ct_so_nao") {
  for (const pattern of ORDER_SERVICE_CODES[caseId] || ORDER_SERVICE_CODES.ct_so_nao) {
    const service = services.find((item) => pattern.test(item.maDvkt || ""));
    if (service) return service;
  }
  return null;
}

export function createDemoClinicalOrder(serviceName = "", caseId = "") {
  const name = normalize(serviceName);
  if (caseId === "xet_nghiem" || name.includes("xet nghiem")) {
    return { chanDoanChiDinh: "Đau đầu kéo dài, tìm nguyên nhân thiếu máu", ghiChu: "Lấy máu tĩnh mạch, đánh giá hồng cầu và hemoglobin" };
  }
  if (caseId === "xq_xoang" || name.includes("x-quang xoang")) {
    return { chanDoanChiDinh: "Đau đầu kéo dài, theo dõi viêm xoang", ghiChu: "Chụp X-quang xoang tư thế Blondeau và Hirtz" };
  }
  const isChest = name.includes("nguc");
  const order = {
    chanDoanChiDinh: isChest ? "Ho kéo dài, theo dõi tổn thương phổi" : "Đau đầu kéo dài, loại trừ tổn thương nội sọ",
    ghiChu: isChest ? "Chụp CT ngực không tiêm thuốc cản quang" : "Chụp CT sọ não không tiêm thuốc cản quang",
  };
  if (caseId === "ct_thieu") order.chanDoanChiDinh = "";
  return order;
}

// ======================================================
// Results
// ======================================================

export const RESULT_CASES = [
  {
    id: "binh_thuong",
    title: "Kết quả bình thường",
    expect: "Chụp: không tổn thương. Xét nghiệm: mọi chỉ số trong khoảng tham chiếu.",
  },
  {
    id: "bat_thuong",
    title: "Kết quả bất thường",
    expect: "Chụp: hình ảnh viêm xoang, bác sĩ kết luận bằng case \"Viêm xoang\". Xét nghiệm: chỉ số vượt ngưỡng được đánh dấu.",
  },
];

const CT_FINDINGS = {
  chest: {
    binh_thuong: {
      ketLuanCt: "Không thấy tổn thương nhu mô phổi khu trú. Không tràn dịch màng phổi.",
      summary: "Nhu mô hai phổi sáng đều, không thấy nốt hay đám mờ bất thường. Trung thất cân đối, không hạch to. Không tràn dịch, tràn khí màng phổi.",
    },
    bat_thuong: {
      ketLuanCt: "Hình ảnh viêm phổi thùy dưới phổi phải.",
      summary: "Đám mờ dạng kính mờ kèm đông đặc thùy dưới phổi phải, có hình khí phế quản đồ. Không tràn dịch màng phổi. Trung thất không hạch to.",
    },
  },
  brain: {
    binh_thuong: {
      ketLuanCt: "Không thấy hình ảnh xuất huyết hay khối choán chỗ nội sọ.",
      summary: "Nhu mô não không thấy vùng tăng hay giảm tỷ trọng bất thường. Hệ thống não thất cân đối, đường giữa không di lệch. Xương sọ không thấy đường gãy.",
    },
    bat_thuong: {
      // Explains the headache and has a matching diagnosis in the catalogue.
      ketLuanCt: "Hình ảnh viêm xoang trán và xoang sàng hai bên. Không thấy tổn thương nội sọ.",
      summary: "Dày niêm mạc và ứ dịch xoang trán, xoang sàng hai bên. Nhu mô não không thấy vùng tăng hay giảm tỷ trọng bất thường. Đường giữa không di lệch.",
    },
  },
};

// General result of a service that has no indicators to measure.
export function createDemoSummary(serviceName = "", abnormal = false) {
  const name = normalize(serviceName);
  if (abnormal && name.includes("xoang")) return "Mờ xoang hàm và xoang trán hai bên, có mức dịch. Hình ảnh viêm xoang.";
  if (abnormal) return "Kết quả có chỉ số bất thường, đề nghị đối chiếu lâm sàng.";
  if (name.includes("dien tam do") || name.includes("ecg")) return "Nhịp xoang đều, tần số 76 lần/phút. Trục điện tim bình thường. Không thấy ST chênh.";
  if (name.includes("sieu am")) return "Cấu trúc và kích thước trong giới hạn bình thường. Không thấy hình ảnh bất thường khu trú.";
  if (name.includes("x-quang")) return "Cấu trúc xương và phần mềm trong giới hạn bình thường. Không thấy tổn thương khu trú.";
  return "Kết quả trong giới hạn bình thường.";
}

// One line of the general result: "WBC: 7.1 10^9/L (Bình thường)". The catalogue writes "-" for "no unit".
export const indicatorLine = (name, value, unit, assessment) =>
  `${name}: ${value}${unit && unit !== "-" ? ` ${unit}` : ""}${assessment ? ` (${assessment})` : ""}`;

export function evaluateIndicator(value, minimum, maximum) {
  const number = Number.parseFloat(value);
  if (Number.isNaN(number)) return "";
  if (minimum !== null && minimum !== undefined && number < Number(minimum)) return "Thấp";
  if (maximum !== null && maximum !== undefined && number > Number(maximum)) return "Cao";
  return "Bình thường";
}

export function createDemoCtResult(serviceName = "", doctors = [], caseId = "binh_thuong") {
  const region = normalize(serviceName).includes("nguc") ? "chest" : "brain";
  const finding = CT_FINDINGS[region][caseId] || CT_FINDINGS[region].binh_thuong;
  return {
    ct: {
      lanChup: 1,
      bacSiDocId: doctors[0]?.id ?? null,
      diUngCt: "Chưa ghi nhận tiền sử dị ứng thuốc cản quang.",
      ketLuanCt: finding.ketLuanCt,
      danDoCt: caseId === "bat_thuong"
        ? "Đối chiếu lâm sàng, khám thêm tai mũi họng."
        : "Đối chiếu lâm sàng, tái khám theo hẹn của bác sĩ điều trị.",
    },
    summary: finding.summary,
  };
}

// Indicator value inside the reference range, or clearly outside it when abnormal.
export function createDemoIndicatorValue(minimum, maximum, abnormal = false) {
  const low = Number.parseFloat(minimum);
  const high = Number.parseFloat(maximum);
  // Narrow ranges such as 1.003 - 1.030 need more decimals to stay inside.
  const scale = high - low < 0.1 ? 1000 : high - low < 1 ? 100 : 10;
  const round = (value) => String(Math.round(value * scale) / scale);
  if (abnormal) {
    if (Number.isFinite(high)) return round(high * 1.3 + 0.1);
    if (Number.isFinite(low)) return round(low * 0.6);
    return "Dương tính";
  }
  if (Number.isFinite(low) && Number.isFinite(high) && high > low) {
    return round(low + (high - low) * (0.35 + Math.random() * 0.3));
  }
  if (Number.isFinite(high)) return round(high * 0.8);
  if (Number.isFinite(low)) return round(low * 1.2);
  return "Âm tính";
}
