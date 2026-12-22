using QuestPDF.Fluent;
using static Clinic.Api.Services.ClinicalForms;
using Clinic.Api.Data;
using Clinic.Api.Models;
using Clinic.Api.Dtos;
using Clinic.Api.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;
using System.Text.Json;

namespace Clinic.Api.Controllers
{
    [ApiController]
    [Authorize]
    [RequireFeature("THANH_TOAN")]
    [Route("api/[controller]")]
    public class HoaDonController : ControllerBase
    {
        private readonly DACNDbContext _db;
        private readonly ICodeGenerator _code;
        private readonly PricingService _pricing;
        private readonly IHoSoTrangThaiService _status;

        public HoaDonController(
            DACNDbContext db,
            ICodeGenerator code,
            PricingService pricing,
            IHoSoTrangThaiService status)
        {
            _db = db;
            _code = code;
            _pricing = pricing;
            _status = status;
        }

        // ===========================================================
        // ✅ LẤY HÓA ĐƠN THEO MÃ (Dành cho frontend Thu Ngân)
        // ===========================================================
        [HttpGet("ma/{maHoaDon}")]
        public async Task<IActionResult> GetByMaHoaDon(string maHoaDon)
        {
            if (string.IsNullOrWhiteSpace(maHoaDon))
                return BadRequest("Thiếu mã hóa đơn.");

            var hoaDon = await _db.HoaDons
                .Include(h => h.ChiTietHoaDons)
                .Include(h => h.IdBenhNhanNavigation)
                .FirstOrDefaultAsync(h => h.MaHd == maHoaDon);

            if (hoaDon == null)
                return NotFound("Không tìm thấy hóa đơn.");

            return Ok(await BuildHoaDonDetailDtoAsync(hoaDon));
        }

        // ===========================================================
        // 0️⃣ DANH SÁCH BỆNH NHÂN CHỜ THANH TOÁN (lọc theo loại)
        // ===========================================================
        [HttpGet("benh-nhan-cho-thanh-toan")]
        public Task<IActionResult> GetPatientsWaitingForPayment([FromQuery] string? loai, [FromQuery] string? search,
            [FromQuery] string? status, [FromQuery] string? area, [FromQuery] DateTime? tuNgay, [FromQuery] DateTime? denNgay,
            [FromQuery] bool includeDemo = false, [FromQuery] int? page = null, [FromQuery] int pageSize = 50) =>
            ReadInvoicePageAsync(loai, search, status, area, tuNgay, denNgay, includeDemo, page, pageSize);

        [HttpGet("cho-thanh-toan")]
        public Task<IActionResult> GetWaitingBills([FromQuery] DateTime? tuNgay, [FromQuery] DateTime? denNgay,
            [FromQuery] string? loai, [FromQuery] string? search, [FromQuery] string? area,
            [FromQuery] int? page = null, [FromQuery] int pageSize = 50) =>
            ReadInvoicePageAsync(loai, search, "CHUA_THANH_TOAN", area, tuNgay, denNgay, false, page, pageSize);

        private async Task<IActionResult> ReadInvoicePageAsync(string? loai, string? search, string? status,
            string? area, DateTime? tuNgay, DateTime? denNgay, bool includeDemo, int? page, int pageSize)
        {
            if (page is < 1 || pageSize is < 1 or > 100 || tuNgay?.Date > denNgay?.Date || denNgay?.Date == DateTime.MaxValue.Date)
                return BadRequest(new { message = "Trang, kích thước trang hoặc khoảng ngày không hợp lệ." });

            var allowedStates = new[] { "CHUA_THANH_TOAN", "CHO_THANH_TOAN", "DANG_THANH_TOAN", "TAO", "DA_THANH_TOAN" };
            var query = _db.HoaDons.AsNoTracking().Where(h => allowedStates.Contains(h.TrangThai));
            if (!includeDemo)
                query = query.Where(h => h.TrangThai != "DA_THANH_TOAN" || !h.MaHd.StartsWith("HD-DEMO-HIST-"));
            if (!string.IsNullOrWhiteSpace(loai))
            {
                var type = loai.Trim().ToUpperInvariant();
                query = query.Where(h => h.LoaiHoaDon == type);
            }
            if (!string.IsNullOrWhiteSpace(search))
            {
                var term = search.Trim();
                query = query.Where(h => h.MaHd.Contains(term) || h.IdBenhNhanNavigation!.HoTen.Contains(term) ||
                    h.IdBenhNhanNavigation.SoDienThoai!.Contains(term));
            }
            if (tuNgay.HasValue) query = query.Where(h => h.NgayTao >= tuNgay.Value.Date);
            if (denNgay.HasValue)
            {
                var end = denNgay.Value.Date.AddDays(1);
                query = query.Where(h => h.NgayTao < end);
            }
            if (!string.IsNullOrWhiteSpace(area))
            {
                var unmapped = area == "UNMAPPED";
                if (!int.TryParse(area, out var areaId) && !unmapped)
                    return BadRequest(new { message = "Khu tiếp đón không hợp lệ." });

                var legacyMapped = query.Where(h => h.IdLanKham == null && h.LoaiHoaDon == "THUOC" &&
                    h.ChiTietHoaDons.Any(ct => ct.LoaiThamChieu == "THUOC") &&
                    _db.DonThuocs.Any(d => d.IdLanKhamNavigation!.IdBenhNhan != null &&
                        (h.IdBenhNhan == null || d.IdLanKhamNavigation.IdBenhNhan == h.IdBenhNhan) &&
                        (d.IdBenhNhan == null || d.IdBenhNhan == d.IdLanKhamNavigation.IdBenhNhan) &&
                        (unmapped ? d.IdLanKhamNavigation.IdHoSoNavigation!.IdKhuTiepDon != null
                            : d.IdLanKhamNavigation.IdHoSoNavigation!.IdKhuTiepDon == areaId) &&
                        h.ChiTietHoaDons.Where(ct => ct.LoaiThamChieu == "THUOC")
                            .All(ct => d.ChiTietDonThuocs.Any(line => line.Id == ct.IdThamChieu))))
                    .Select(h => h.Id);
                query = unmapped
                    ? query.Where(h => h.IdLanKhamNavigation!.IdHoSoNavigation!.IdKhuTiepDon == null && !legacyMapped.Contains(h.Id))
                    : query.Where(h => h.IdLanKhamNavigation!.IdHoSoNavigation!.IdKhuTiepDon == areaId || legacyMapped.Contains(h.Id));
            }

            var groups = page.HasValue ? await query.GroupBy(h => h.TrangThai)
                .Select(g => new { State = g.Key, Count = g.Count() }).ToListAsync() : [];
            if (status == "CHUA_THANH_TOAN") query = query.Where(h => h.TrangThai != "DA_THANH_TOAN");
            else if (!string.IsNullOrWhiteSpace(status)) query = query.Where(h => h.TrangThai == status);

            var total = page.HasValue ? groups.Where(g => string.IsNullOrWhiteSpace(status) || g.State == status ||
                (status == "CHUA_THANH_TOAN" && g.State != "DA_THANH_TOAN")).Sum(g => g.Count) : 0;
            var pageCount = Math.Max(1, (int)Math.Ceiling((double)total / pageSize));
            var currentPage = Math.Min(page ?? 1, pageCount);
            var bills = await query.OrderByDescending(h => h.NgayTao).ThenByDescending(h => h.Id)
                .Skip((currentPage - 1) * pageSize).Take(pageSize)
                .Include(h => h.IdBenhNhanNavigation).Include(h => h.ChiTietHoaDons).ToListAsync();
            var items = await BuildInvoicePageAsync(bills);
            if (!page.HasValue) return Ok(items);

            var areas = await _db.KhuTiepDons.AsNoTracking().OrderBy(x => x.TenKhu)
                .Select(x => new { x.Id, Name = x.TenKhu }).ToListAsync();
            var paid = groups.Where(g => g.State == "DA_THANH_TOAN").Sum(g => g.Count);
            return Ok(new { items, page = currentPage, pageSize, total, totalPages = pageCount, areas,
                counts = new { total = groups.Sum(g => g.Count), paid, unpaid = groups.Sum(g => g.Count) - paid } });
        }

        // ===========================================================
        // 2️⃣ XEM CHI TIẾT HÓA ĐƠN THEO ID
        // ===========================================================
        [HttpGet("{id:long}")]
        public async Task<IActionResult> GetBillDetail(long id)
        {
            var hoaDon = await _db.HoaDons
                .Include(h => h.IdBenhNhanNavigation)
                .FirstOrDefaultAsync(h => h.Id == id);

            if (hoaDon == null) return NotFound("Không tìm thấy hóa đơn.");

            var chiTiet = await _db.ChiTietHoaDons
                .Where(ct => ct.IdHoaDon == id)
                .ToListAsync();

            hoaDon.ChiTietHoaDons = chiTiet;

            return Ok(await BuildHoaDonDetailDtoAsync(hoaDon));
        }

        // ===========================================================
        // 3️⃣ XÁC NHẬN THANH TOÁN
        // ===========================================================

        // ✅ Xác nhận thanh toán bằng ID (long)
        [HttpPut("xac-nhan-thanh-toan/{id:long}")]
        [Authorize]
        public async Task<IActionResult> ConfirmPayment(long id, [FromBody] long idThuNgan)
        {
            var actorId = GetCurrentUserId();
            if (!actorId.HasValue)
                return Unauthorized(new { message = "Không xác định được tài khoản thu ngân đang đăng nhập." });

            return await ConfirmPaymentCoreAsync(id, actorId.Value, null);
        }

        // ✅ Xác nhận thanh toán bằng MÃ HÓA ĐƠN (chuỗi)
        [HttpPut("xac-nhan-thanh-toan/ma/{maHd}")]
        [Authorize]
        public async Task<IActionResult> ConfirmPaymentByCode(string maHd, [FromBody] ConfirmPaymentRequest req)
        {
            if (string.IsNullOrWhiteSpace(maHd))
                return BadRequest("Thiếu mã hóa đơn.");

            if (req == null)
                return BadRequest("Thiếu thông tin thanh toán.");

            var actorId = GetCurrentUserId();
            if (!actorId.HasValue)
                return Unauthorized(new { message = "Không xác định được tài khoản thu ngân đang đăng nhập." });

            var invoiceId = await _db.HoaDons.Where(x => x.MaHd == maHd).Select(x => (long?)x.Id).SingleOrDefaultAsync();
            if (!invoiceId.HasValue)
                return NotFound("Không tìm thấy hóa đơn.");

            return await ConfirmPaymentCoreAsync(invoiceId.Value, actorId.Value, req.HinhThucThanhToan);
        }

        internal Task<IActionResult> SettleVnpayAsync(long invoiceId, string reference, long amountInHundredths, bool succeeded) =>
            ConfirmPaymentCoreAsync(invoiceId, null, "VNPAY", new VnpaySettlement(reference, amountInHundredths, succeeded));

        public sealed record CancelExamFeeRequest(string? LyDo);

        private Task<bool> IsCashierAsync() =>
            _db.NguoiDungVaiTros.AnyAsync(r => r.IdNguoiDung == GetCurrentUserId()
                && r.IdVaiTroNavigation!.Ten == "THU_NGAN");

        private static bool CanCancelExamFee(HoaDon bill, LanKham? visit) =>
            bill.LoaiHoaDon == "KHAM" && bill.TrangThai is "CHO_THANH_TOAN" or "CHUA_THANH_TOAN" or "TAO"
            && bill.NgayThanhToan == null && string.IsNullOrWhiteSpace(bill.MaGiaoDichVnpay)
            && visit is { TrangThai: "DA_KHAM", ThoiGianKetThuc: not null, IdBenhNhan: not null }
            && visit.Id == bill.IdLanKham && visit.IdBenhNhan == bill.IdBenhNhan
            && LanKhamController.IsNoExam(visit.HuongXuTri);

        [HttpPatch("{id:long}/huy-phi-kham")]
        public async Task<IActionResult> CancelExamFee(long id, [FromBody] CancelExamFeeRequest request,
            [FromServices] IKhamBenhAuditService audit)
        {
            if (!await IsCashierAsync()) return Forbid();
            var reason = request.LyDo?.Trim();
            if (string.IsNullOrEmpty(reason) || reason.Length > 500)
                return BadRequest(new { message = "Cần nhập lý do hủy phí khám, tối đa 500 ký tự." });

            var visitId = await _db.HoaDons.Where(h => h.Id == id).Select(h => h.IdLanKham).SingleOrDefaultAsync();
            if (visitId == null) return NotFound(new { message = "Không tìm thấy hóa đơn gắn với lượt khám." });

            // Same lock order as clinical updates. Recheck both rows after waiting for payment or reopen.
            await using var tx = await _db.Database.BeginTransactionAsync();
            var visit = await _db.LanKhams.FromSqlInterpolated(
                $"SELECT * FROM dbo.lan_kham WITH (UPDLOCK, ROWLOCK) WHERE id = {visitId}")
                .SingleOrDefaultAsync();
            var bill = await _db.HoaDons.FromSqlInterpolated(
                $"SELECT * FROM dbo.hoa_don WITH (UPDLOCK, ROWLOCK) WHERE id = {id}")
                .SingleOrDefaultAsync();
            if (bill == null || !CanCancelExamFee(bill, visit))
                return Conflict(new { state = "EXAM_FEE_NOT_CANCELLABLE",
                    message = "Chỉ được hủy phí khám chưa thu của lượt đã kết luận Không khám và không có giao dịch chờ." });

            var before = new { bill.TrangThai, bill.TongTien };
            bill.TrangThai = "HUY";
            await _db.SaveChangesAsync();
            await audit.WriteAsync(visitId, "CANCEL_EXAM_FEE", "HOA_DON", id, reason,
                before, new { bill.TrangThai, bill.TongTien });
            await tx.CommitAsync();
            return Ok(new { message = "Đã hủy phí khám và lưu lý do.", bill.TrangThai });
        }

        private sealed record VnpaySettlement(string Reference, long AmountInHundredths, bool Succeeded);

        private async Task<IActionResult> ConfirmPaymentCoreAsync(long invoiceId, long? idThuNgan, string? paymentMethod,
            VnpaySettlement? vnpay = null)
        {
            if (vnpay == null && idThuNgan is not > 0)
                return BadRequest("Thiếu idThuNgan hợp lệ.");

            // Hold an update lock through validation, queue creation and commit. A second
            // payment request must read the committed status before it can proceed.
            await using var tx = await _db.Database.BeginTransactionAsync();
            var hd = await _db.HoaDons.FromSqlInterpolated(
                $"SELECT * FROM dbo.hoa_don WITH (UPDLOCK, ROWLOCK) WHERE id = {invoiceId}")
                .SingleOrDefaultAsync();
            if (hd == null)
                return NotFound("Không tìm thấy hóa đơn.");

            if (vnpay != null)
            {
                if (hd.HinhThucTt != "VNPAY" || !string.Equals(hd.MaGiaoDichVnpay, vnpay.Reference, StringComparison.Ordinal) ||
                    hd.TongTien is not > 0 || hd.TongTien.Value * 100 != vnpay.AmountInHundredths)
                    return BadRequest(new { state = "VNPAY_TRANSACTION_MISMATCH", message = "Thông tin giao dịch VNPay không khớp hóa đơn." });

                if (hd.TrangThai == "DA_THANH_TOAN" && vnpay.Succeeded)
                    return Ok(new { hd.MaHd, alreadyPaid = true });
                if (hd.TrangThai != "DANG_THANH_TOAN")
                    return Conflict(new { state = "VNPAY_TRANSACTION_NOT_PENDING" });
                if (!vnpay.Succeeded)
                {
                    hd.TrangThai = "CHO_THANH_TOAN";
                    hd.HinhThucTt = null;
                    hd.MaGiaoDichVnpay = null;
                    hd.IdThuNgan = null;
                    await _db.SaveChangesAsync();
                    await tx.CommitAsync();
                    return Ok(new { hd.MaHd, paid = false });
                }
                idThuNgan = hd.IdThuNgan;
            }
            else if (string.Equals(hd.TrangThai, "DA_THANH_TOAN", StringComparison.OrdinalIgnoreCase))
                return BadRequest("Hóa đơn này đã được thanh toán rồi.");

            if (vnpay == null && string.Equals(hd.TrangThai, "DANG_THANH_TOAN", StringComparison.OrdinalIgnoreCase))
            {
                return Conflict(new
                {
                    state = "PAYMENT_TRANSACTION_PENDING",
                    message = "Hóa đơn đang có giao dịch QR/VNPay chờ kết quả. Không được xác nhận thêm bằng phương thức khác."
                });
            }

            var normalizedPaymentMethod = NormalizePaymentMethod(paymentMethod);
            var allowedManualPaymentMethods = new[] { "TIEN_MAT", "CHUYEN_KHOAN", "MOMO" };
            if (vnpay == null && !allowedManualPaymentMethods.Contains(normalizedPaymentMethod, StringComparer.OrdinalIgnoreCase))
            {
                return BadRequest(new
                {
                    state = "PAYMENT_METHOD_NOT_ALLOWED",
                    message = "Phương thức thanh toán không hợp lệ. VNPay chỉ được xác nhận bằng callback của cổng thanh toán."
                });
            }

            if (vnpay == null && hd.TrangThai is not ("CHUA_THANH_TOAN" or "CHO_THANH_TOAN" or "TAO"))
                return Conflict(new { state = "INVOICE_NOT_PAYABLE" });

            await _db.Entry(hd).Collection(x => x.ChiTietHoaDons).LoadAsync();
            if (hd.ChiTietHoaDons.Count == 0)
            {
                return BadRequest(new
                {
                    state = "INVOICE_HAS_NO_LINES",
                    message = "Hóa đơn chưa có dòng chi phí, không thể xác nhận thanh toán."
                });
            }

            var calculatedTotal = hd.ChiTietHoaDons.Sum(x => x.ThanhTien ?? 0m)
                - (hd.GiamGia ?? 0m)
                + (hd.ThueVat ?? 0m);
            var storedTotal = hd.TongTien ?? 0m;
            if (decimal.Round(calculatedTotal, 2) != decimal.Round(storedTotal, 2))
            {
                return Conflict(new
                {
                    state = "INVOICE_TOTAL_MISMATCH",
                    message = "Tổng hóa đơn không khớp tổng chi tiết. Vui lòng kiểm tra/lập lại hóa đơn trước khi thu tiền.",
                    storedTotal,
                    calculatedTotal
                });
            }

            var now = _pricing.LocalNow;

            hd.TrangThai = "DA_THANH_TOAN";
            hd.IdThuNgan = idThuNgan;
            hd.NgayThanhToan = now;
            hd.HinhThucTt = normalizedPaymentMethod;

            var postProcess = await CompleteServiceOrderAfterPaymentAsync(hd, idThuNgan, now);
            if (!postProcess.Success)
            {
                await tx.RollbackAsync();
                return BadRequest(new
                {
                    state = postProcess.State,
                    message = postProcess.ErrorMessage,
                    invalidServices = postProcess.InvalidServices
                });
            }

            await _db.SaveChangesAsync();
            await tx.CommitAsync();

            return Ok(new
            {
                Message = "Thanh toán thành công!",
                hd.MaHd,
                queueCreated = postProcess.QueueCreated,
                queueTicketCount = postProcess.QueueTicketCount,
                encounterId = postProcess.EncounterId,
                encounterStatus = postProcess.EncounterStatus
            });
        }

        private async Task<PaymentPostProcessResult> CompleteServiceOrderAfterPaymentAsync(HoaDon hd, long? actorId, DateTime now)
        {
            if (!IsServiceOrder(hd))
                return PaymentPostProcessResult.Ok(false, 0);

            var order = await _db.HoaDons
                .Include(h => h.ChiTietHoaDons)
                .Include(h => h.IdLanKhamNavigation)
                    .ThenInclude(l => l!.IdHoSoNavigation)
                        .ThenInclude(hs => hs!.IdKhuTiepDonNavigation)
                .FirstOrDefaultAsync(h => h.Id == hd.Id);

            var baseVisit = order?.IdLanKhamNavigation;
            var encounter = baseVisit?.IdHoSoNavigation;
            if (order == null || baseVisit == null || encounter == null)
            {
                return PaymentPostProcessResult.Fail(
                    "SERVICE_ORDER_ENCOUNTER_MISSING",
                    "Phiếu dịch vụ chưa gắn được hồ sơ tiếp đón, không thể tạo hàng đợi sau thanh toán.");
            }

            if (!hd.IdBenhNhan.HasValue || hd.IdBenhNhan != baseVisit.IdBenhNhan || hd.IdBenhNhan != encounter.IdBenhNhan)
                return PaymentPostProcessResult.Fail("PATIENT_LINK_MISMATCH", "Hóa đơn, lượt khám và hồ sơ phải cùng người bệnh.");

            if (!encounter.IdKhuTiepDon.HasValue)
            {
                return PaymentPostProcessResult.Fail(
                    "ENCOUNTER_AREA_MISSING",
                    "Hồ sơ chưa có khu tiếp đón. Vui lòng cập nhật khu tiếp đón trước khi thanh toán.");
            }

            var lines = await ResolveServiceOrderLinesAsync(order, encounter.IdKhuTiepDon.Value);
            if (lines.Count == 0)
            {
                return PaymentPostProcessResult.Fail(
                    "SERVICE_ORDER_EMPTY",
                    "Phiếu dịch vụ chưa có dòng dịch vụ hợp lệ để tạo hàng đợi.");
            }

            var invalidLines = lines.Where(x => !x.KhuHopLe).ToList();
            if (invalidLines.Count > 0)
            {
                return PaymentPostProcessResult.Fail(
                    invalidLines.Any(x => x.Reason == "ROOM_AREA_MISSING") ? "ROOM_AREA_MISSING" : "SERVICE_AREA_MISMATCH",
                    "Có dịch vụ/phòng không thuộc khu tiếp đón của hồ sơ. Vui lòng kiểm tra lại trước khi thanh toán.",
                    invalidLines.Select(x => new
                    {
                        serviceId = x.ServiceId,
                        serviceCode = x.ServiceCode,
                        serviceName = x.ServiceName,
                        roomId = x.RoomId,
                        roomName = x.RoomName,
                        roomAreaId = x.RoomAreaId,
                        roomAreaCode = x.RoomAreaCode,
                        roomAreaName = x.RoomAreaName,
                        reason = x.Reason
                    }).Cast<object>().ToList());
            }

            var normalizedEncounterStatus = _status.NormalizeStatus(encounter.TrangThai);
            if (string.Equals(normalizedEncounterStatus, HoSoTrangThaiService.ChoThanhToan, StringComparison.OrdinalIgnoreCase))
            {
                var paidTransition = _status.ApplyTransition(
                    encounter,
                    HoSoTrangThaiService.DaThanhToan,
                    actorId,
                    "PAYMENT_CONFIRMED",
                    $"Thanh toán phiếu {order.MaHd}",
                    new
                    {
                        orderCode = order.MaHd,
                        paymentMethod = hd.HinhThucTt,
                        total = hd.TongTien
                    });

                if (!paidTransition.Success)
                    return PaymentPostProcessResult.Fail("STATUS_TRANSITION_FAILED", paidTransition.ErrorMessage ?? "Không cập nhật được trạng thái hồ sơ sau thanh toán.");
            }
            else if (!string.Equals(normalizedEncounterStatus, HoSoTrangThaiService.DaThanhToan, StringComparison.OrdinalIgnoreCase)
                && !string.Equals(normalizedEncounterStatus, HoSoTrangThaiService.ChoKham, StringComparison.OrdinalIgnoreCase))
            {
                return PaymentPostProcessResult.Fail(
                    "ENCOUNTER_STATUS_INVALID",
                    $"Hồ sơ đang ở trạng thái '{normalizedEncounterStatus}', không thể xác nhận thanh toán phiếu dịch vụ.");
            }

            normalizedEncounterStatus = _status.NormalizeStatus(encounter.TrangThai);
            if (string.Equals(normalizedEncounterStatus, HoSoTrangThaiService.DaThanhToan, StringComparison.OrdinalIgnoreCase))
            {
                var queueTransition = _status.ApplyTransition(
                    encounter,
                    HoSoTrangThaiService.ChoKham,
                    actorId,
                    "QUEUE_READY_AFTER_PAYMENT",
                    $"Đã thanh toán phiếu {order.MaHd}, chuyển sang chờ khám.",
                    new
                    {
                        orderCode = order.MaHd,
                        serviceCount = lines.Count,
                        paymentMethod = hd.HinhThucTt
                    });

                if (!queueTransition.Success)
                    return PaymentPostProcessResult.Fail("STATUS_TRANSITION_FAILED", queueTransition.ErrorMessage ?? "Không chuyển được hồ sơ sang chờ khám.");
            }

            var createdTickets = 0;
            var intakeVitalId = await _db.LanKhams
                .Where(x => x.IdHoSo == encounter.Id && x.IdSinhHieu.HasValue)
                .OrderByDescending(x => x.CreatedAt)
                .Select(x => x.IdSinhHieu).FirstOrDefaultAsync();
            var appointmentId = await _db.LanKhams
                .Where(visit => visit.IdHoSo == encounter.Id && visit.IdDatLich.HasValue)
                .OrderBy(visit => visit.Id)
                .Select(visit => visit.IdDatLich)
                .FirstOrDefaultAsync();
            foreach (var line in lines)
            {
                var queueVisit = await _db.LanKhams
                    .Where(l =>
                        l.IdHoSo == encounter.Id &&
                        l.IdPhong == line.RoomId &&
                        l.TrangThai != "DA_HUY")
                    .OrderByDescending(l => l.CreatedAt ?? l.ThoiGianBatDau)
                    .FirstOrDefaultAsync();

                if (queueVisit == null)
                {
                    var assignedDoctor = await DoctorRoomAssignments.FindDefaultAsync(_db, line.RoomId);

                    queueVisit = new LanKham
                    {
                        IdHoSo = encounter.Id,
                        IdBenhNhan = encounter.IdBenhNhan,
                        IdPhong = line.RoomId,
                        IdBacSi = assignedDoctor,
                        IdSinhHieu = intakeVitalId,
                        IdDatLich = appointmentId,
                        TrangThai = "CHO_KHAM",
                        CreatedAt = now,
                        UpdatedAt = now,
                        ThoiGianBatDau = now,
                        LyDo = "DANG_KY_DICH_VU",
                        IdTiepDon = actorId
                    };
                    _db.LanKhams.Add(queueVisit);
                    await _db.SaveChangesAsync();
                }
                else if (string.IsNullOrWhiteSpace(queueVisit.TrangThai)
                    || string.Equals(queueVisit.TrangThai, "TIEP_DON", StringComparison.OrdinalIgnoreCase)
                    || string.Equals(queueVisit.TrangThai, "DA_THANH_TOAN", StringComparison.OrdinalIgnoreCase))
                {
                    queueVisit.TrangThai = "CHO_KHAM";
                    queueVisit.UpdatedAt = now;
                }

                queueVisit.IdSinhHieu ??= intakeVitalId;
                queueVisit.IdDatLich ??= appointmentId;
                var duplicateLine = await _db.LanKhamDichVus.AnyAsync(x =>
                    x.IdLanKham == queueVisit.Id &&
                    x.IdDichVu == line.ServiceId &&
                    x.TrangThaiThucHien != "DA_HUY");
                if (duplicateLine) continue;

                _db.LanKhamDichVus.Add(new LanKhamDichVu
                {
                    IdLanKham = queueVisit.Id,
                    IdDichVu = line.ServiceId,
                    SoLuong = 1,
                    DonGia = line.UnitPrice,
                    TrangThaiThucHien = "CHO_THUC_HIEN",
                    GhiChu = $"PDV:{order.MaHd}"
                });
                createdTickets++;
            }

            _db.TiepDonTrangThaiLogs.Add(new TiepDonTrangThaiLog
            {
                IdHoSo = encounter.Id,
                FromTrangThai = _status.NormalizeStatus(encounter.TrangThai),
                ToTrangThai = _status.NormalizeStatus(encounter.TrangThai),
                Action = "QUEUE_TICKETS_CREATED_AFTER_PAYMENT",
                Note = "Đã tạo hàng đợi khám sau khi thu ngân xác nhận thanh toán.",
                IdNguoiDung = actorId,
                CreatedAt = now,
                Metadata = JsonSerializer.Serialize(new
                {
                    orderCode = order.MaHd,
                    createdTickets,
                    serviceCount = lines.Count,
                    areaId = encounter.IdKhuTiepDon,
                    areaCode = encounter.IdKhuTiepDonNavigation?.MaKhu,
                    rooms = lines.Select(x => new { x.RoomId, x.RoomName, x.RoomAreaId }).Distinct()
                })
            });

            return PaymentPostProcessResult.Ok(
                queueCreated: lines.Count > 0,
                queueTicketCount: createdTickets,
                encounterId: encounter.Id,
                encounterStatus: _status.NormalizeStatus(encounter.TrangThai));
        }

        // ===========================================================
        // 4️⃣ IN PHIẾU THU
        // ===========================================================
        [HttpGet("phieu-thu/{id}")]
        public async Task<IActionResult> PrintReceipt(long id,[FromQuery] bool pdf=false)
        {
            var hoaDon = await _db.HoaDons
                .Include(h => h.IdThuNganNavigation).Include(h => h.ChiTietHoaDons)
                .Include(h => h.IdBenhNhanNavigation)
                .FirstOrDefaultAsync(h => h.Id == id);

            if (hoaDon == null) return NotFound("Không tìm thấy hóa đơn.");

            return await Receipt(hoaDon,pdf);
        }

        [HttpGet("phieu-thu/ma/{maHd}")]
        public async Task<IActionResult> PrintReceiptByCode(string maHd,[FromQuery] bool pdf=false)
        {
            var hoaDon = await _db.HoaDons
                .Include(h => h.IdThuNganNavigation).Include(h => h.ChiTietHoaDons)
                .Include(h => h.IdBenhNhanNavigation)
                .FirstOrDefaultAsync(h => h.MaHd == maHd);

            if (hoaDon == null) return NotFound("Không tìm thấy hóa đơn.");

            return await Receipt(hoaDon,pdf);
        }

        private async Task<IActionResult> Receipt(HoaDon h,bool pdf)
        {
            Response.Headers.CacheControl="private, no-store";
            if(h.TrangThai!="DA_THANH_TOAN" || h.NgayThanhToan==null || h.TongTien==null)
                return Conflict(new {message="Chỉ in phiếu thu cho giao dịch đã xác nhận."});
            if (!h.ChiTietHoaDons.Any() || h.ChiTietHoaDons.Any(row =>
                row.DonGia == null || row.SoLuong == null || row.ThanhTien == null))
                return UnprocessableEntity(new { message = "Thiếu chi tiết giá đã ghi nhận. Cần đối chiếu chứng từ gốc." });
            if(!pdf)return Ok(await BuildReceiptPayloadAsync(h));
            if(h.IdThuNganNavigation==null || h.IdBenhNhanNavigation==null)
                return UnprocessableEntity(new {message="Thiếu người thu hoặc người nộp."});
            var detail=await BuildHoaDonDetailDtoAsync(h);
            var form=new ClinicalForms(HttpContext.RequestServices.GetRequiredService<IConfiguration>());
            string Amount(decimal? n)=>n?.ToString("N0",System.Globalization.CultureInfo.GetCultureInfo("vi-VN"))??"";
            var data=form.Render("PHIẾU THU NỘI BỘ",$"Số phiếu {h.MaHd}",c=>{
                Section(c,"Thông tin giao dịch");
                Field(c,"Người nộp",detail.BenhNhan);
                Field(c,"Mã người bệnh",h.IdBenhNhanNavigation.MaBn);
                Field(c,"Thời gian thu",h.NgayThanhToan?.ToString("HH:mm:ss · dd/MM/yyyy"));
                Field(c,"Hình thức thanh toán",h.HinhThucTt switch {"TIEN_MAT"=>"Tiền mặt","CHUYEN_KHOAN"=>"Chuyển khoản",_=>h.HinhThucTt});
                Section(c,"Khoản thu (đồng)");
                c.Item().Table(t=>{
                    t.ColumnsDefinition(cols=>{cols.RelativeColumn(3);cols.ConstantColumn(65);cols.RelativeColumn();cols.RelativeColumn();});
                    t.Header(head=>{foreach(var key in new[]{"Nội dung","Số lượng","Đơn giá","Thành tiền"})Cell(head.Cell(),key,true);});
                    foreach(var x in detail.ChiTiet){
                        Cell(t.Cell(),x.MoTa?.Replace("CLS: ","Cận lâm sàng · ").Replace("DVKT: ","Dịch vụ kỹ thuật · "));Cell(t.Cell(),x.SoLuong.ToString());
                        Cell(t.Cell(),Amount(x.DonGia));Cell(t.Cell(),Amount(x.ThanhTien));
                    }
                });
                c.Item().AlignRight().Text($"Tổng tiền đã thu    {Amount(h.TongTien)} đồng").Bold().FontSize(13);
                c.Item().Text("Phiếu thu nội bộ, không thay thế hóa đơn điện tử.").Italic();
                Sign(c,"Người thu tiền",h.IdThuNganNavigation.HoTen,h.NgayThanhToan);
            },form.MissingClinic?"Thiếu cấu hình cơ sở":null);
            return File(data,"application/pdf",$"PhieuThu-{h.Id}.pdf");
        }

        private async Task<object> BuildReceiptPayloadAsync(HoaDon hoaDon)
        {
            var detail = await BuildHoaDonDetailDtoAsync(hoaDon);

            return new
            {
                detail.MaHd,
                TenBenhNhan = detail.BenhNhan,
                detail.NgayThanhToan,
                NgayThu = detail.NgayThanhToan,
                detail.LoaiHoaDon,
                detail.TongTien,
                KhuTiepDon = detail.TenKhuTiepDon,
                PhongKham = detail.PhongKham,
                ChiTiet = detail.ChiTiet.Select(x => new
                {
                    x.MoTa,
                    x.TenPhong,
                    x.TenKhuTiepDon,
                    x.SoLuong,
                    x.DonGia,
                    x.ThanhTien
                })
            };
        }

        [HttpPost("fix-dvkt-invoices")]
        public IActionResult FixDvktInvoices() =>
            StatusCode(StatusCodes.Status410Gone, new
            {
                message = "Không tự tạo lại chi tiết từ giá hiện tại. Cần đối chiếu chứng từ gốc."
            });

        // ===========================================================
        // 5️⃣ TẠO HÓA ĐƠN KHÁM
        // ===========================================================
        [HttpPost("tao-hoa-don-kham")]
        public IActionResult RejectManualExamBill() =>
            StatusCode(403, new { message = "Hóa đơn khám được lập khi bác sĩ xác nhận dịch vụ từ lượt khám." });

        // ===========================================================
        // 6️⃣ TẠO HÓA ĐƠN CLS (DỊCH VỤ KỸ THUẬT)
        // ===========================================================
        [HttpPost("tao-hoa-don-cls")]
        public async Task<IActionResult> CreateCLSBill([FromBody] CLSRequest req)
        {
            var hoaDonKham = await _db.HoaDons
                .Where(h => h.IdBenhNhan == req.IdBenhNhan && h.LoaiHoaDon == "KHAM")
                .OrderByDescending(h => h.NgayTao)
                .FirstOrDefaultAsync();

            if (hoaDonKham == null)
                return BadRequest("Bệnh nhân chưa có hóa đơn khám.");
            if (hoaDonKham.TrangThai != "DA_THANH_TOAN")
                return BadRequest("Chưa thanh toán tiền khám, không thể tạo hóa đơn CLS.");

            var now = ClinicClock.Now;
            var maHd = _code.GenMa("HDCLS");

            var hd = new HoaDon
            {
                MaHd = maHd,
                IdBenhNhan = req.IdBenhNhan,
                LoaiHoaDon = "DVKT",
                HinhThucTt = "TIEN_MAT",
                TrangThai = "CHUA_THANH_TOAN",
                NgayTao = now
            };
            _db.HoaDons.Add(hd);
            await _db.SaveChangesAsync();

            decimal tong = 0;
            foreach (var dv in req.DichVus)
            {
                var gia = await _pricing.GetCurrentPriceAsync(dv.IdDichVu, dv.IdPhong);
                if (!gia.HasValue) continue;

                _db.ChiTietHoaDons.Add(new ChiTietHoaDon
                {
                    IdHoaDon = hd.Id,
                    LoaiThamChieu = "DVKT",
                    IdThamChieu = dv.IdDichVu,
                    MoTa = $"CLS: {dv.TenDichVu}",
                    SoLuong = dv.SoLuong,
                    DonGia = gia.Value,
                    ThanhTien = gia.Value * dv.SoLuong
                });
                tong += gia.Value * dv.SoLuong;
            }

            hd.TongTienTruoc = tong;
            hd.TongTien = tong;
            await _db.SaveChangesAsync();

            return Ok(new { Message = "✅ Tạo hóa đơn CLS thành công", hd.MaHd, hd.TongTien, hd.Id });
        }

        // ===========================================================
        // 7️⃣ TẠO HÓA ĐƠN THUỐC
        // ===========================================================
        [HttpGet("don-thuoc")]
        public async Task<IActionResult> GetMedicinePrescriptions([FromQuery] string? search, [FromQuery] int page = 1)
        {
            const int pageSize = 20;
            var query = _db.DonThuocs.AsNoTracking()
                .Where(don => don.IdLanKhamNavigation != null && don.IdLanKhamNavigation.IdBenhNhan.HasValue
                    && (!don.IdBenhNhan.HasValue || don.IdBenhNhan == don.IdLanKhamNavigation.IdBenhNhan)
                    && don.ChiTietDonThuocs.Any());

            var term = search?.Trim();
            if (!string.IsNullOrEmpty(term))
            {
                long.TryParse(term, out var id);
                query = query.Where(don => don.Id == id || don.IdLanKham == id
                    || don.IdLanKhamNavigation!.IdBenhNhanNavigation!.HoTen!.Contains(term)
                    || don.IdLanKhamNavigation!.IdBenhNhanNavigation!.MaBn.Contains(term)
                    || don.IdLanKhamNavigation!.IdBenhNhanNavigation!.SoDienThoai!.Contains(term));
            }

            var total = await query.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)pageSize));
            page = Math.Clamp(page, 1, totalPages);
            var invoiceLinks = GetMedicineInvoiceLinks();
            var rows = await query.OrderByDescending(don => don.NgayKe).ThenByDescending(don => don.Id)
                .Skip((page - 1) * pageSize).Take(pageSize)
                .Select(don => new
                {
                    IdDonThuoc = don.Id,
                    don.IdLanKham,
                    don.NgayKe,
                    BenhNhan = don.IdLanKhamNavigation!.IdBenhNhanNavigation!.HoTen,
                    MaBenhNhan = don.IdLanKhamNavigation.IdBenhNhanNavigation!.MaBn,
                    PhongKham = don.IdLanKhamNavigation.IdPhongNavigation!.TenPhong,
                    MaHd = invoiceLinks.Where(link => link.PrescriptionId == don.Id)
                        .Select(link => link.Invoice.MaHd).FirstOrDefault()
                }).ToListAsync();

            return Ok(new
            {
                items = rows.Select(row => new
                {
                    row.IdDonThuoc,
                    row.IdLanKham,
                    row.NgayKe,
                    row.MaBenhNhan,
                    BenhNhan = RepairInvoiceText(row.BenhNhan),
                    PhongKham = RepairInvoiceText(row.PhongKham),
                    row.MaHd
                }),
                total,
                page,
                totalPages
            });
        }

        [HttpPost("tao-hoa-don-thuoc")]
        public async Task<IActionResult> CreateMedicineBill([FromBody] TaoHoaDonThuocRequest req)
        {
            var don = await _db.DonThuocs.AsNoTracking()
                .Include(x => x.IdLanKhamNavigation)
                .FirstOrDefaultAsync(x => x.Id == req.IdDonThuoc);
            if (don == null) return NotFound("Không tìm thấy đơn thuốc.");

            await using var transaction = await _db.Database.BeginTransactionAsync();
            // Keep the lookup, shared HDTHUOC sequence, and insert under the same database lock.
            var lockResults = await _db.Database.SqlQueryRaw<int>("""
                DECLARE @result int;
                EXEC @result = sys.sp_getapplock
                    @Resource = N'HoaDon:HDTHUOC', @LockMode = 'Exclusive',
                    @LockOwner = 'Transaction', @LockTimeout = 10000;
                SELECT @result AS [Value];
                """).ToListAsync();
            if (lockResults.Single() < 0)
                return StatusCode(StatusCodes.Status503ServiceUnavailable,
                    new { message = "Hệ thống đang lập hóa đơn thuốc. Vui lòng thử lại." });

            var existing = await GetMedicineInvoiceLinks()
                .Where(link => link.PrescriptionId == don.Id)
                .Select(link => link.Invoice)
                .FirstOrDefaultAsync();
            if (existing != null)
            {
                await transaction.CommitAsync();
                return Ok(new { Message = "Đơn thuốc đã có hóa đơn.", existing.MaHd, existing.TongTien, existing.Id, DaTonTai = true });
            }

            if (don.IdLanKhamNavigation is not { IdBenhNhan: long patientId } visit
                || (don.IdBenhNhan.HasValue && don.IdBenhNhan != patientId))
                return Conflict(new { message = "Đơn thuốc chưa liên kết với lượt khám của đúng bệnh nhân." });

            var chiTietThuoc = await _db.ChiTietDonThuocs
                .Include(x => x.IdThuocNavigation)
                .Where(x => x.IdDonThuoc == don.Id)
                .ToListAsync();
            if (chiTietThuoc.Count == 0)
                return BadRequest("Đơn thuốc chưa có dòng thuốc để lập hóa đơn.");

            decimal tong = chiTietThuoc.Sum(x => x.SoLuong.GetValueOrDefault() * (decimal)(x.IdThuocNavigation?.DonGia ?? 0));

            var hd = new HoaDon
            {
                MaHd = _code.GenMa("HDTHUOC"),
                IdLanKham = visit.Id,
                IdBenhNhan = patientId,
                LoaiHoaDon = "THUOC",
                HinhThucTt = "TIEN_MAT",
                TrangThai = "CHUA_THANH_TOAN",
                NgayTao = ClinicClock.Now,
                TongTienTruoc = tong,
                TongTien = tong,
                GhiChu = "Thanh toán thuốc"
            };

            foreach (var ct in chiTietThuoc)
            {
                hd.ChiTietHoaDons.Add(new ChiTietHoaDon
                {
                    LoaiThamChieu = "THUOC",
                    IdThamChieu = ct.Id,
                    MoTa = $"Thuốc: {ct.IdThuocNavigation?.Ten}",
                    SoLuong = ct.SoLuong,
                    DonGia = (decimal)(ct.IdThuocNavigation?.DonGia ?? 0),
                    ThanhTien = ct.SoLuong.GetValueOrDefault() * (decimal)(ct.IdThuocNavigation?.DonGia ?? 0)
                });
            }

            _db.HoaDons.Add(hd);
            await _db.SaveChangesAsync();
            await transaction.CommitAsync();
            return Ok(new { Message = "✅ Tạo hóa đơn thuốc thành công", hd.MaHd, hd.TongTien, hd.Id, DaTonTai = false });
        }

        private IQueryable<MedicineInvoiceLink> GetMedicineInvoiceLinks()
        {
            var canceledStatuses = new[] { "HUY", "DA_HUY", "CANCELED", "CANCELLED" };
            var paidStatuses = new[] { "DA_THANH_TOAN", "THANH_TOAN", "PAID", "SUCCESS" };
            return from invoice in _db.HoaDons.AsNoTracking()
                   where invoice.LoaiHoaDon == "THUOC" && !canceledStatuses.Contains((invoice.TrangThai ?? "").ToUpper())
                   from invoiceLine in invoice.ChiTietHoaDons
                   where invoiceLine.LoaiThamChieu == "THUOC"
                   join medicineLine in _db.ChiTietDonThuocs on invoiceLine.IdThamChieu equals (long?)medicineLine.Id
                   orderby paidStatuses.Contains((invoice.TrangThai ?? "").ToUpper()) descending,
                       invoice.TrangThai == "DANG_THANH_TOAN" descending, invoice.Id
                   select new MedicineInvoiceLink { Invoice = invoice, PrescriptionId = medicineLine.IdDonThuoc };
        }

        private async Task<List<HoaDonListDto>> BuildInvoicePageAsync(List<HoaDon> bills)
        {
            if (bills.Count == 0) return [];

            var oldMedicineBills = bills.Where(h => !h.IdLanKham.HasValue && IsMedicineBill(h)).ToList();
            var legacyLineIds = oldMedicineBills.SelectMany(h => h.ChiTietHoaDons.Where(IsMedicineBillLine))
                .Where(x => x.IdThamChieu.HasValue).Select(x => x.IdThamChieu!.Value).Distinct().ToArray();
            var legacyLines = legacyLineIds.Length == 0 ? [] : await _db.ChiTietDonThuocs.AsNoTracking()
                .Where(x => legacyLineIds.Contains(x.Id))
                .Select(x => new { x.Id, x.IdDonThuoc, x.IdDonThuocNavigation!.IdLanKham, x.IdDonThuocNavigation.IdBenhNhan })
                .ToListAsync();
            var lines = legacyLines.ToDictionary(x => x.Id);
            var legacyVisits = new Dictionary<long, long>();
            foreach (var bill in oldMedicineBills)
            {
                var references = bill.ChiTietHoaDons.Where(IsMedicineBillLine).Select(x => x.IdThamChieu).Distinct().ToArray();
                if (references.Length == 0 || references.Any(id => !id.HasValue || !lines.ContainsKey(id.Value))) continue;
                var prescriptions = references.Select(id => lines[id!.Value]).DistinctBy(x => x.IdDonThuoc).ToArray();
                if (prescriptions.Length == 1 && prescriptions[0].IdLanKham is long visitId &&
                    (!prescriptions[0].IdBenhNhan.HasValue || !bill.IdBenhNhan.HasValue || prescriptions[0].IdBenhNhan == bill.IdBenhNhan))
                    legacyVisits.Add(bill.Id, visitId);
            }

            var visitIds = bills.Where(h => h.IdLanKham.HasValue).Select(h => h.IdLanKham!.Value)
                .Concat(legacyVisits.Values).Distinct().ToArray();
            var visits = visitIds.Length == 0 ? [] : await _db.LanKhams.AsNoTracking()
                .Where(x => visitIds.Contains(x.Id))
                .Include(x => x.IdHoSoNavigation).ThenInclude(x => x!.IdKhuTiepDonNavigation)
                .Include(x => x.IdPhongNavigation).Include(x => x.IdBenhNhanNavigation)
                .ToDictionaryAsync(x => x.Id);
            var serviceLookup = await LoadBillServicesAsync(bills.SelectMany(h => h.ChiTietHoaDons));
            var markers = bills.Where(IsServiceOrder).Select(h => $"PDV:{h.MaHd}").ToArray();
            var queueMarkers = markers.Length == 0 ? [] : await _db.LanKhamDichVus.AsNoTracking()
                .Where(x => x.GhiChu != null && markers.Contains(x.GhiChu) && x.TrangThaiThucHien != "DA_HUY")
                .Select(x => x.GhiChu!).Distinct().ToListAsync();
            var existingQueues = queueMarkers.ToHashSet(StringComparer.OrdinalIgnoreCase);

            var results = new List<HoaDonListDto>(bills.Count);
            foreach (var bill in bills)
            {
                visits.TryGetValue(bill.IdLanKham ?? legacyVisits.GetValueOrDefault(bill.Id), out var visit);
                if (IsMedicineBill(bill) && (visit?.IdBenhNhan == null ||
                    (bill.IdBenhNhan.HasValue && visit.IdBenhNhan != bill.IdBenhNhan))) visit = null;
                var area = ToBillAreaContext(visit);
                var items = BuildHoaDonItems(bill, area, serviceLookup);
                results.Add(ToListDto(BuildHoaDonDetail(bill, area, items, existingQueues.Contains($"PDV:{bill.MaHd}"))));
            }
            return results;
        }

        private static HoaDonListDto ToListDto(HoaDonDetailDto detail) => new()
            {
                Id = detail.Id,
                MaHd = detail.MaHd,
                LoaiHoaDon = detail.LoaiHoaDon,
                BenhNhan = detail.BenhNhan,
                IdBenhNhan = detail.IdBenhNhan,
                IdLanKham = detail.IdLanKham,
                SoDienThoai = detail.SoDienThoai,
                IdHoSo = detail.IdHoSo,
                IdKhuTiepDon = detail.IdKhuTiepDon,
                MaKhuTiepDon = detail.MaKhuTiepDon,
                TenKhuTiepDon = detail.TenKhuTiepDon,
                PhongKham = detail.PhongKham,
                CanThanhToan = detail.CanThanhToan,
                LyDoKhongThanhToan = detail.LyDoKhongThanhToan,
                QueueCreated = detail.QueueCreated,
                TongTien = detail.TongTien,
                NgayTao = detail.NgayTao,
                TrangThai = detail.TrangThai
            };
        private async Task<HoaDonDetailDto> BuildHoaDonDetailDtoAsync(HoaDon hoaDon)
        {
            if (hoaDon.ChiTietHoaDons.Count == 0)
            {
                await _db.Entry(hoaDon).Collection(h => h.ChiTietHoaDons).LoadAsync();
            }

            var area = await GetBillAreaContextAsync(hoaDon);
            var services = await LoadBillServicesAsync(hoaDon.ChiTietHoaDons);
            var items = BuildHoaDonItems(hoaDon, area, services);
            var detail = BuildHoaDonDetail(hoaDon, area, items, await HasQueueForBillAsync(hoaDon));
            detail.CanHuyPhiKham = CanCancelExamFee(hoaDon, area.Visit) && await IsCashierAsync()
                && await FeaturePermissionFilter.HasPermissionAsync(_db, GetCurrentUserId()!.Value, "THANH_TOAN", "PATCH");
            return detail;
        }

        private static HoaDonDetailDto BuildHoaDonDetail(HoaDon hoaDon, BillAreaContext area, List<HoaDonItemDto> items,
            bool queueCreated)
        {
            var isMedicineBill = IsMedicineBill(hoaDon);
            var patient = hoaDon.IdBenhNhanNavigation ?? (isMedicineBill ? area.Visit?.IdBenhNhanNavigation : null);
            var isServiceOrder = IsServiceOrder(hoaDon);
            var invalidItem = items.FirstOrDefault(x => !x.KhuHopLe);
            var hasPendingTransaction = string.Equals(hoaDon.TrangThai, "DANG_THANH_TOAN", StringComparison.OrdinalIgnoreCase);
            var cancelled = hoaDon.TrangThai is "HUY" or "DA_HUY" or "CANCELLED" or "CANCELED";
            var canPay = !cancelled && !hasPendingTransaction && (!isServiceOrder || (area.IdKhuTiepDon.HasValue && invalidItem == null));
            var phongKham = isMedicineBill
                ? RepairInvoiceText(area.Visit?.IdPhongNavigation?.TenPhong)
                : string.Join(", ", items.Select(x => x.TenPhong)
                    .Where(x => !string.IsNullOrWhiteSpace(x))
                    .Distinct());

            return new HoaDonDetailDto
            {
                Id = hoaDon.Id,
                MaHd = hoaDon.MaHd,
                LoaiHoaDon = hoaDon.LoaiHoaDon,
                TongTien = hoaDon.TongTien,
                TrangThai = hoaDon.TrangThai,
                NgayTao = hoaDon.NgayTao,
                NgayThanhToan = hoaDon.NgayThanhToan,
                BenhNhan = RepairInvoiceText(patient?.HoTen),
                IdBenhNhan = hoaDon.IdBenhNhan ?? patient?.Id,
                IdLanKham = area.Visit?.Id,
                SoDienThoai = patient?.SoDienThoai,
                IdHoSo = area.IdHoSo,
                IdKhuTiepDon = area.IdKhuTiepDon,
                MaKhuTiepDon = RepairInvoiceText(area.MaKhuTiepDon),
                TenKhuTiepDon = RepairInvoiceText(area.TenKhuTiepDon),
                PhongKham = phongKham,
                CanThanhToan = canPay,
                LyDoKhongThanhToan = canPay
                    ? null
                    : cancelled ? "Hóa đơn đã hủy, không thể thu tiền."
                    : hasPendingTransaction
                        ? "Giao dịch QR/VNPay đang chờ kết quả."
                    : !area.IdKhuTiepDon.HasValue
                        ? "Hồ sơ chưa có khu tiếp đón."
                        : RepairInvoiceText(invalidItem?.LyDoKhongHopLe),
                QueueCreated = queueCreated,
                ChiTiet = items
            };
        }

        private async Task<BillAreaContext> GetBillAreaContextAsync(HoaDon hoaDon)
        {
            var isMedicineBill = IsMedicineBill(hoaDon);
            if (!hoaDon.IdLanKham.HasValue && !isMedicineBill)
                return new BillAreaContext();

            IQueryable<LanKham> visits = _db.LanKhams
                .AsNoTracking()
                .Include(l => l.IdHoSoNavigation)
                    .ThenInclude(h => h!.IdKhuTiepDonNavigation);
            if (isMedicineBill || hoaDon.LoaiHoaDon == "KHAM")
                visits = visits.Include(l => l.IdPhongNavigation).ThenInclude(p => p!.IdKhuTiepDonNavigation);
            if (isMedicineBill)
            {
                visits = visits
                    .Include(l => l.IdBenhNhanNavigation)
                    .Where(l => l.IdBenhNhan.HasValue
                        && (!hoaDon.IdBenhNhan.HasValue || l.IdBenhNhan == hoaDon.IdBenhNhan));
            }

            if (hoaDon.IdLanKham.HasValue)
            {
                visits = visits.Where(l => l.Id == hoaDon.IdLanKham.Value);
            }
            else
            {
                // Older medicine bills only link to a prescription through their invoice lines.
                var lineIds = hoaDon.ChiTietHoaDons.Where(IsMedicineBillLine)
                    .Select(line => line.IdThamChieu).Distinct().ToArray();
                if (lineIds.Length == 0 || lineIds.Any(id => !id.HasValue))
                    return new BillAreaContext();

                var prescriptionIds = _db.ChiTietDonThuocs.Where(line => lineIds.Contains(line.Id))
                    .GroupBy(line => line.IdDonThuoc)
                    .Where(group => group.Count() == lineIds.Length)
                    .Select(group => group.Key);
                visits = visits.Where(l => l.DonThuocs.Any(don => prescriptionIds.Contains(don.Id)
                    && (!don.IdBenhNhan.HasValue || don.IdBenhNhan == l.IdBenhNhan)));
            }

            var matchingVisits = await visits.Take(2).ToListAsync();
            return ToBillAreaContext(matchingVisits.Count == 1 ? matchingVisits[0] : null);
        }

        private static BillAreaContext ToBillAreaContext(LanKham? visit)
        {
            var encounter = visit?.IdHoSoNavigation;
            return new BillAreaContext
            {
                Visit = visit,
                IdHoSo = encounter?.Id,
                IdKhuTiepDon = encounter?.IdKhuTiepDon,
                MaKhuTiepDon = encounter?.IdKhuTiepDonNavigation?.MaKhu,
                TenKhuTiepDon = encounter?.IdKhuTiepDonNavigation?.TenKhu
            };
        }

        private async Task<Dictionary<long, DichVu>> LoadBillServicesAsync(IEnumerable<ChiTietHoaDon> details)
        {
            var serviceIds = details
                .Where(IsServiceOrderLine)
                .Select(x => x.IdThamChieu ?? TryReadJsonLong(x.MoTa, "serviceId"))
                .Where(x => x.HasValue)
                .Select(x => x!.Value)
                .Distinct()
                .ToList();

            return serviceIds.Count == 0
                ? new Dictionary<long, DichVu>()
                : await _db.DichVus
                    .AsNoTracking()
                    .Include(d => d.IdPhongNavigation)
                        .ThenInclude(p => p!.IdKhuTiepDonNavigation)
                    .Where(d => serviceIds.Contains(d.Id))
                    .ToDictionaryAsync(d => d.Id);
        }

        private static List<HoaDonItemDto> BuildHoaDonItems(HoaDon hoaDon, BillAreaContext area,
            Dictionary<long, DichVu> serviceLookup)
        {
            var isMedicineBill = IsMedicineBill(hoaDon);
            var items = new List<HoaDonItemDto>();
            foreach (var ct in hoaDon.ChiTietHoaDons)
            {
                var isMedicineLine = isMedicineBill && IsMedicineBillLine(ct);
                var isServiceLine = IsServiceOrderLine(ct);
                var serviceId = isServiceLine
                    ? ct.IdThamChieu ?? TryReadJsonLong(ct.MoTa, "serviceId")
                    : ct.IdThamChieu;

                serviceLookup.TryGetValue(serviceId ?? 0, out var service);
                var isExamLine = hoaDon.LoaiHoaDon == "KHAM" && ct.LoaiThamChieu == "PHONG_KHAM";
                var room = isMedicineLine || isExamLine ? area.Visit?.IdPhongNavigation : service?.IdPhongNavigation;
                var roomArea = room?.IdKhuTiepDonNavigation;
                var roomMetadata = isMedicineLine ? null : ct.MoTa;

                var roomId = room?.Id ?? (int?)TryReadJsonLong(roomMetadata, "roomId");
                var roomAreaId = room?.IdKhuTiepDon ?? (int?)TryReadJsonLong(roomMetadata, "roomAreaId");
                var roomName = room?.TenPhong ?? TryReadJsonString(roomMetadata, "roomName");
                var serviceName = service?.Ten ?? TryReadJsonString(ct.MoTa, "serviceName");
                var serviceCode = service?.Ma ?? TryReadJsonString(ct.MoTa, "serviceCode");
                var roomAreaCode = roomArea?.MaKhu ?? TryReadJsonString(roomMetadata, "roomAreaCode");
                var roomAreaName = roomArea?.TenKhu ?? TryReadJsonString(roomMetadata, "roomAreaName");

                if (isServiceLine && hoaDon.TrangThai == "DA_THANH_TOAN")
                {
                    roomId = (int?)TryReadJsonLong(roomMetadata, "roomId") ?? roomId;
                    roomAreaId = (int?)TryReadJsonLong(roomMetadata, "roomAreaId") ?? roomAreaId;
                    roomName = TryReadJsonString(roomMetadata, "roomName") ?? roomName;
                    serviceName = TryReadJsonString(ct.MoTa, "serviceName") ?? serviceName;
                    roomAreaCode = TryReadJsonString(roomMetadata, "roomAreaCode") ?? roomAreaCode;
                    roomAreaName = TryReadJsonString(roomMetadata, "roomAreaName") ?? roomAreaName;
                }

                var khuHopLe = true;
                string? lyDoKhongHopLe = null;
                if (isServiceLine && area.IdKhuTiepDon.HasValue)
                {
                    if (!roomAreaId.HasValue)
                    {
                        khuHopLe = false;
                        lyDoKhongHopLe = "Phòng chưa được map khu tiếp đón.";
                    }
                    else if (roomAreaId.Value != area.IdKhuTiepDon.Value)
                    {
                        khuHopLe = false;
                        lyDoKhongHopLe = "Phòng thuộc khu khác với khu tiếp đón của hồ sơ.";
                    }
                }

                items.Add(new HoaDonItemDto
                {
                    MoTa = RepairInvoiceText(serviceName ?? ct.MoTa),
                    IdDichVu = serviceId,
                    MaDichVu = RepairInvoiceText(serviceCode),
                    TenDichVu = RepairInvoiceText(serviceName),
                    IdPhong = roomId,
                    TenPhong = RepairInvoiceText(roomName),
                    IdKhuTiepDon = roomAreaId,
                    MaKhuTiepDon = RepairInvoiceText(roomAreaCode),
                    TenKhuTiepDon = RepairInvoiceText(roomAreaName),
                    KhuHopLe = khuHopLe,
                    LyDoKhongHopLe = RepairInvoiceText(lyDoKhongHopLe),
                    SoLuong = ct.SoLuong,
                    DonGia = ct.DonGia,
                    ThanhTien = ct.ThanhTien
                });
            }

            return items;
        }

        private async Task<List<ResolvedServiceOrderLine>> ResolveServiceOrderLinesAsync(HoaDon order, int encounterAreaId)
        {
            var details = order.ChiTietHoaDons
                .Where(IsServiceOrderLine)
                .ToList();

            var serviceIds = details
                .Select(x => x.IdThamChieu ?? TryReadJsonLong(x.MoTa, "serviceId"))
                .Where(x => x.HasValue)
                .Select(x => x!.Value)
                .Distinct()
                .ToList();

            var serviceLookup = serviceIds.Count == 0
                ? new Dictionary<long, DichVu>()
                : await _db.DichVus
                    .Include(d => d.IdPhongNavigation)
                        .ThenInclude(p => p!.IdKhuTiepDonNavigation)
                    .Where(d => serviceIds.Contains(d.Id))
                    .ToDictionaryAsync(d => d.Id);

            var lines = new List<ResolvedServiceOrderLine>();
            foreach (var detail in details)
            {
                var serviceId = detail.IdThamChieu ?? TryReadJsonLong(detail.MoTa, "serviceId");
                serviceLookup.TryGetValue(serviceId ?? 0, out var service);

                var room = service?.IdPhongNavigation;
                var roomArea = room?.IdKhuTiepDonNavigation;
                var roomId = room?.Id ?? (int?)TryReadJsonLong(detail.MoTa, "roomId");
                var roomAreaId = room?.IdKhuTiepDon ?? (int?)TryReadJsonLong(detail.MoTa, "roomAreaId");

                string? reason = null;
                if (!serviceId.HasValue || service == null)
                    reason = "SERVICE_NOT_FOUND";
                else if (!roomId.HasValue)
                    reason = "ROOM_MISSING";
                else if (!roomAreaId.HasValue)
                    reason = "ROOM_AREA_MISSING";
                else if (roomAreaId.Value != encounterAreaId)
                    reason = "ROOM_AREA_MISMATCH";

                lines.Add(new ResolvedServiceOrderLine
                {
                    ServiceId = serviceId ?? 0,
                    ServiceCode = service?.Ma ?? TryReadJsonString(detail.MoTa, "serviceCode"),
                    ServiceName = service?.Ten ?? TryReadJsonString(detail.MoTa, "serviceName"),
                    RoomId = roomId ?? 0,
                    RoomName = room?.TenPhong ?? TryReadJsonString(detail.MoTa, "roomName"),
                    RoomAreaId = roomAreaId,
                    RoomAreaCode = roomArea?.MaKhu ?? TryReadJsonString(detail.MoTa, "roomAreaCode"),
                    RoomAreaName = roomArea?.TenKhu ?? TryReadJsonString(detail.MoTa, "roomAreaName"),
                    UnitPrice = detail.DonGia ?? 0m,
                    KhuHopLe = reason == null,
                    Reason = reason
                });
            }

            return lines;
        }

        private async Task<bool> HasQueueForBillAsync(HoaDon hoaDon)
        {
            if (!IsServiceOrder(hoaDon) || string.IsNullOrWhiteSpace(hoaDon.MaHd))
                return false;

            var marker = $"PDV:{hoaDon.MaHd}";
            return await _db.LanKhamDichVus
                .AsNoTracking()
                .AnyAsync(x =>
                    x.GhiChu != null &&
                    x.GhiChu.Contains(marker) &&
                    x.TrangThaiThucHien != "DA_HUY");
        }

        private static bool IsServiceOrder(HoaDon hoaDon) =>
            string.Equals(hoaDon.LoaiHoaDon, "DANG_KY_DICH_VU", StringComparison.OrdinalIgnoreCase);

        private static bool IsServiceOrderLine(ChiTietHoaDon detail) =>
            string.Equals(detail.LoaiThamChieu, "SERVICE_ORDER_LINE", StringComparison.OrdinalIgnoreCase);

        private static bool IsMedicineBill(HoaDon hoaDon) =>
            string.Equals(hoaDon.LoaiHoaDon, "THUOC", StringComparison.OrdinalIgnoreCase);

        private static bool IsMedicineBillLine(ChiTietHoaDon detail) =>
            string.Equals(detail.LoaiThamChieu, "THUOC", StringComparison.OrdinalIgnoreCase);

        private static string NormalizePaymentMethod(string? paymentMethod)
        {
            var normalized = (paymentMethod ?? string.Empty).Trim().ToUpperInvariant();
            return string.IsNullOrWhiteSpace(normalized) ? "TIEN_MAT" : normalized;
        }

        private long? GetCurrentUserId()
        {
            var raw = User.FindFirstValue("sub")
                ?? User.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? User.FindFirstValue("nameid")
                ?? User.FindFirstValue("userId")
                ?? User.FindFirstValue("id");

            return long.TryParse(raw, out var id) && id > 0 ? id : null;
        }

        private static string? TryReadJsonString(string? raw, string propertyName)
        {
            if (string.IsNullOrWhiteSpace(raw) || !raw.TrimStart().StartsWith("{", StringComparison.Ordinal))
                return null;

            try
            {
                using var doc = JsonDocument.Parse(raw);
                return doc.RootElement.TryGetProperty(propertyName, out var value)
                    ? value.GetString()
                    : null;
            }
            catch
            {
                return null;
            }
        }

        private static long? TryReadJsonLong(string? raw, string propertyName)
        {
            if (string.IsNullOrWhiteSpace(raw) || !raw.TrimStart().StartsWith("{", StringComparison.Ordinal))
                return null;

            try
            {
                using var doc = JsonDocument.Parse(raw);
                if (!doc.RootElement.TryGetProperty(propertyName, out var value))
                    return null;

                if (value.ValueKind == JsonValueKind.Number && value.TryGetInt64(out var number))
                    return number;

                if (value.ValueKind == JsonValueKind.String && long.TryParse(value.GetString(), out var parsed))
                    return parsed;
            }
            catch
            {
                return null;
            }

            return null;
        }

        private static string? RepairInvoiceText(string? value)
        {
            var text = TextEncodingRepair.Repair(value);
            if (string.IsNullOrWhiteSpace(text))
                return text;

            return text
                .Replace("Nguy?n", "Nguyễn")
                .Replace("Khám t?i ph?ng", "Khám tại phòng")
                .Replace("Khám t?i phòng", "Khám tại phòng")
                .Replace("Khám tại ph?ng", "Khám tại phòng")
                .Replace("Khám t?i Ph?ng", "Khám tại Phòng")
                .Replace("Ph?ng khám", "Phòng khám")
                .Replace("N?i t?ng quát", "Nội tổng quát")
                .Replace("Ngo?i th?n kinh", "Ngoại thần kinh")
                .Replace("Tai M?i H?ng", "Tai Mũi Họng")
                .Replace("Da Li?u", "Da Liễu")
                .Replace("N?i Ti?t", "Nội Tiết")
                .Replace("Răng Hàm M?t", "Răng Hàm Mặt")
                .Replace("S?n Ph? khoa", "Sản Phụ khoa")
                .Replace("Ki?m tra máu t?ng quát", "Kiểm tra máu tổng quát");
        }

        private sealed class MedicineInvoiceLink
        {
            public required HoaDon Invoice { get; init; }
            public long? PrescriptionId { get; init; }
        }

        private sealed class BillAreaContext
        {
            public LanKham? Visit { get; init; }
            public long? IdHoSo { get; init; }
            public int? IdKhuTiepDon { get; init; }
            public string? MaKhuTiepDon { get; init; }
            public string? TenKhuTiepDon { get; init; }
        }

        private sealed class ResolvedServiceOrderLine
        {
            public long ServiceId { get; init; }
            public string? ServiceCode { get; init; }
            public string? ServiceName { get; init; }
            public int RoomId { get; init; }
            public string? RoomName { get; init; }
            public int? RoomAreaId { get; init; }
            public string? RoomAreaCode { get; init; }
            public string? RoomAreaName { get; init; }
            public decimal UnitPrice { get; init; }
            public bool KhuHopLe { get; init; }
            public string? Reason { get; init; }
        }

        private sealed class PaymentPostProcessResult
        {
            public bool Success { get; init; }
            public string? State { get; init; }
            public string? ErrorMessage { get; init; }
            public bool QueueCreated { get; init; }
            public int QueueTicketCount { get; init; }
            public long? EncounterId { get; init; }
            public string? EncounterStatus { get; init; }
            public List<object> InvalidServices { get; init; } = new();

            public static PaymentPostProcessResult Ok(
                bool queueCreated,
                int queueTicketCount,
                long? encounterId = null,
                string? encounterStatus = null) =>
                new()
                {
                    Success = true,
                    QueueCreated = queueCreated,
                    QueueTicketCount = queueTicketCount,
                    EncounterId = encounterId,
                    EncounterStatus = encounterStatus
                };

            public static PaymentPostProcessResult Fail(
                string state,
                string message,
                List<object>? invalidServices = null) =>
                new()
                {
                    Success = false,
                    State = state,
                    ErrorMessage = message,
                    InvalidServices = invalidServices ?? new List<object>()
                };
        }
    }
}
