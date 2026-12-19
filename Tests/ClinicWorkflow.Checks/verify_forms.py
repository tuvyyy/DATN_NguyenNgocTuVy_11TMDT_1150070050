"""Run after --forms. PyMuPDF only, checks the real HTTP response files."""
from pathlib import Path
import pymupdf as pdf
import sys

root = Path(__file__).resolve().parents[2]
samples = root / "output/pdf"
proof = root / "TestResults/Forms"
if len(sys.argv) == 2:
    proof = Path(sys.argv[1]).resolve()
    samples = proof / "pdf"
label = "DỮ LIỆU MÔ PHỎNG – KHÔNG DÙNG ĐỂ KHÁM CHỮA BỆNH"


def read(path):
    with pdf.open(path) as doc:
        pages = []
        for page in doc:
            text = page.get_text()
            assert label in text and "�" not in text and "KHAC-LUOT-TEST" not in text, path
            assert all(doc.extract_font(f[0])[-1] for f in page.get_fonts()), path
            assert all(page.rect.contains(pdf.Rect(b[:4])) for b in page.get_text("blocks")), path
            assert not any(s in text.lower() for s in ["https://", "webhook", "bearer ", "script.google"]), path
            pages.append(text)
        return pages


def extra(name):
    return "".join(read(proof / (name + ".pdf")))


pairs = {
    "PL4.1-CT": ("PHIẾU CHỤP CẮT LỚP VI TÍNH", "CT-in-lai"),
    "PL4.2-Don-thuoc": ("ĐƠN THUỐC", "Don-in-lai"),
    "PL4.3-Tom-tat": ("PHIẾU TÓM TẮT KHÁM BỆNH", "Tom-tat-in-lai"),
    "PL4.4-Phieu-thu": ("PHIẾU THU NỘI BỘ", "Thu-1"),
    "PL4.5-Hen-kham": ("PHIẾU HẸN KHÁM LẠI", "Hen-in-lai"),
    "PL4-XN": ("KẾT QUẢ XÉT NGHIỆM", "XN-in-lai")
}
texts = []
for name, (title, again) in pairs.items():
    pages = read(samples / (name + ".pdf"))
    text = "".join(pages)
    assert title in text and "BẢN NHÁP" not in text and extra(again) == text, name
    texts.append(text)
    print("PASS", name, len(pages), "page(s), embedded fonts, label, bounds, reprint")
ct, rx, summary, receipt, appointment, lab = texts
assert "Chỉ tiêu" not in ct and "KẾT QUẢ XÉT NGHIỆM" not in ct
assert all(s in ct for s in ["Mô tả", "Kết luận", "Thông tin dị ứng   Chưa ghi nhận", "Bác sĩ chuyên khoa xác nhận"])
assert "BẢN NHÁP" in extra("CT-nhap") and "Trần Minh" not in extra("CT-nhap")
assert "BẢN NHÁP" in extra("Don-cu") and "Dữ liệu gốc" in extra("Don-cu")
assert all(s in rx for s in ["06", "Sáng 2 viên", "3 ngày", "1 lần/ngày", "Đường uống"])
assert not any(s in rx for s in ["Đơn giá", "Tổng tiền", "Tự phí", "Thành tiền"])
assert all(s in summary for s in ["Mã người bệnh", "Mã hồ sơ", "Cận lâm sàng", "Dịch vụ kỹ thuật", "36.7", "162 cm"])
assert "39.9" not in summary and "Z00 · Dữ liệu chẩn đoán mô phỏng" in summary and "Z00 · Dữ liệu chẩn đoán mô phỏng" in rx
assert "71 tháng" in extra("Tre-71") and "18 kg" in extra("Tre-71") and "Người đưa trẻ" not in extra("Tre-72")
assert "Giới tính   Nữ" in appointment and "08:30" in appointment and "Chưa xác định" in extra("Hen-khong-ro")
assert not any(s in appointment.lower() for s in ["10 ngày", "bảo hiểm", "chuyển tuyến", "n?"])
assert "Nam" in lab and "Chỉ tiêu" in lab and "560.000" in receipt and receipt == extra("Thu-2")
long_table = read(proof / "XN-dai.pdf")
assert len(long_table)>1 and "phân trang 68" in "".join(long_table)
print("PASS cross-visit, drafts, dose, Unicode, receipt, age, long table", len(long_table), "pages")

# Compare both the SQL/API evidence and extracted monetary columns from the real receipts.
import json
proof_prices = json.loads((proof / "price-proof.json").read_text(encoding="utf-8-sig"))
price_docs = [extra(name) for name in ("Gia-01-ban-dau", "Gia-02-in-lai", "Gia-03-giao-dich-moi")]
assert price_docs[0] == price_docs[1] and price_docs[2] != price_docs[0]
assert proof_prices["initial"] == proof_prices["reprint"]
assert proof_prices["initial"]["code"] != proof_prices["current"]["code"]
for key, doc in zip(("initial", "reprint", "current"), price_docs):
    evidence = proof_prices[key]
    amount = f'{evidence["unit"]:,.0f}'.replace(",", ".")
    assert evidence["code"] in doc and doc.count(amount) == 3, key
    assert evidence["unit"] == evidence["total"]
assert proof_prices["current"]["revenue"] == proof_prices["initial"]["total"] + proof_prices["current"]["total"]
print("PASS PRICE original, reprint, new receipt, report delta")
