// Sample data for the presentation shortcuts. These helpers only fill forms;
// every save still goes through the normal client and server validation.

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const normalize = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase();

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
    soBo: "Theo dõi viêm xoang",
    ketQua: "Niêm mạc mũi phù nề, ấn điểm xoang hàm đau nhẹ. Không sốt.",
    loiDan: "Rửa mũi nước muối sinh lý ngày 2 lần. Tránh khói bụi, tái khám sau 7 ngày nếu không đỡ.",
  },
  {
    keys: ["dau dau", "dau nua dau", "than kinh"],
    soBo: "Đau đầu chưa rõ nguyên nhân",
    ketQua: "Tỉnh, tiếp xúc tốt. Không dấu thần kinh khu trú. Cổ mềm.",
    loiDan: "Ngủ đủ giấc, hạn chế màn hình. Đến ngay cơ sở y tế nếu đau đầu dữ dội, nôn ói hoặc yếu liệt.",
  },
  {
    keys: ["da day", "tieu hoa", "trao nguoc"],
    soBo: "Theo dõi viêm dạ dày",
    ketQua: "Bụng mềm, ấn thượng vị đau nhẹ. Không phản ứng thành bụng.",
    loiDan: "Ăn đúng giờ, tránh cay nóng, rượu bia. Tái khám nếu đi ngoài phân đen.",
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

const PREFERRED_DISEASES = ["viem hong", "viem xoang", "viem tai giua", "di ung", "viem da", "da day"];

export function createDemoExam(diseaseOptions = []) {
  const options = diseaseOptions.filter((item) => item?.id && item?.ten);
  const preferred = options.filter((item) => PREFERRED_DISEASES.some((key) => normalize(item.ten).includes(key)));
  const disease = preferred.length ? pick(preferred) : options.length ? pick(options) : null;
  const name = normalize(disease?.ten);
  const template = EXAM_TEMPLATES.find((item) => item.keys.some((key) => name.includes(key))) || GENERIC_EXAM;

  return {
    disease,
    form: {
      chan_doan_so_bo: template.soBo,
      chan_doan_cuoi: disease?.ten || template.soBo,
      ket_qua: template.ketQua,
      id_benh: disease ? String(disease.id) : "",
      ghi_chu: "",
    },
    followUp: {
      hinhThucDieuTri: "Cho về",
      ketQua: "Đỡ",
      loiDan: template.loiDan,
    },
  };
}

// Drugs that are generally safe for a demo prescription, in order of preference.
// Each group stands for one active ingredient so the sample never duplicates one.
const PREFERRED_DRUGS = [
  ["cetirizine", "Cetirizine"],
  ["vitamin c", "Acid ascorbic"],
  ["paracetamol", "Paracetamol"],
  ["loratadine", "Loratadine"],
  ["vitamin b", "Vitamin nhóm B"],
];

const STRENGTH_PATTERN = /(\d+(?:[.,]\d+)?\s?(?:mg|mcg|g|ml|ui\/ml|ui))\b/i;

function strengthOf(drug) {
  const name = drug.tenDayDu || drug.ten || drug.tenThuoc || "";
  return String(drug.hamLuong || "").trim() || (name.match(STRENGTH_PATTERN)?.[1] ?? "");
}

// Returns up to two drug rows plus the dosing fields expected by the prescription modal.
export function createDemoPrescription(drugList = []) {
  const usable = drugList.filter((drug) => {
    const name = normalize(drug.tenDayDu || drug.ten || drug.tenThuoc);
    return name && !name.includes("codein") && strengthOf(drug) && (drug.donVi || drug.donViTinh);
  });

  const chosen = [];
  for (const [key, ingredient] of PREFERRED_DRUGS) {
    if (chosen.length === 2) break;
    const drug = usable.find((item) => normalize(item.tenDayDu || item.ten || item.tenThuoc).includes(key));
    if (drug) chosen.push({ drug, ingredient });
  }

  const doses = [
    { sang: 1, trua: 0, chieu: 0, toi: 1, khuya: 0, cachDung: "Uống sau ăn" },
    { sang: 1, trua: 0, chieu: 1, toi: 0, khuya: 0, cachDung: "Uống sau ăn no" },
  ];

  return {
    items: chosen.map(({ drug, ingredient }, index) => ({
      row: drug,
      fields: {
        soNgay: 5,
        loaiTen: "INN",
        hoatChatKe: String(drug.hoatChat || "").trim() || ingredient,
        hamLuongKe: strengthOf(drug),
        duongDung: "Uống",
        ...doses[index],
      },
    })),
    ghiChu: "Uống thuốc đúng giờ, tái khám khi có bất thường.",
  };
}

export function createDemoClinicalOrder(serviceName = "") {
  const isChest = normalize(serviceName).includes("nguc");
  return {
    chanDoanChiDinh: isChest ? "Ho kéo dài, theo dõi tổn thương phổi" : "Đau đầu kéo dài, loại trừ tổn thương nội sọ",
    ghiChu: isChest ? "Chụp CT ngực không tiêm thuốc cản quang" : "Chụp CT sọ não không tiêm thuốc cản quang",
  };
}

export function createDemoCtResult(serviceName = "", doctors = []) {
  const isChest = normalize(serviceName).includes("nguc");
  return {
    ct: {
      lanChup: 1,
      bacSiDocId: doctors[0]?.id ?? null,
      diUngCt: "Chưa ghi nhận tiền sử dị ứng thuốc cản quang.",
      ketLuanCt: isChest
        ? "Không thấy tổn thương nhu mô phổi khu trú. Không tràn dịch màng phổi."
        : "Không thấy hình ảnh xuất huyết hay khối choán chỗ nội sọ.",
      danDoCt: "Đối chiếu lâm sàng, tái khám theo hẹn của bác sĩ điều trị.",
    },
    summary: isChest
      ? "Nhu mô hai phổi sáng đều, không thấy nốt hay đám mờ bất thường. Trung thất cân đối, không hạch to. Không tràn dịch, tràn khí màng phổi."
      : "Nhu mô não không thấy vùng tăng hay giảm tỷ trọng bất thường. Hệ thống não thất cân đối, đường giữa không di lệch. Xương sọ không thấy đường gãy.",
  };
}

// Indicator values inside the reference range; falls back to a neutral value.
export function createDemoIndicatorValue(minimum, maximum) {
  const low = Number.parseFloat(minimum);
  const high = Number.parseFloat(maximum);
  if (Number.isFinite(low) && Number.isFinite(high) && high > low) {
    const value = low + (high - low) * (0.35 + Math.random() * 0.3);
    return String(Math.round(value * 10) / 10);
  }
  if (Number.isFinite(high)) return String(Math.round(high * 0.8 * 10) / 10);
  if (Number.isFinite(low)) return String(Math.round(low * 1.2 * 10) / 10);
  return "Âm tính";
}
