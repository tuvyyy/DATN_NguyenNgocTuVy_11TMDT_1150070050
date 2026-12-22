using Clinic.Api.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Clinic.Api.Data;
using VNPAY.NET;
using VNPAY.NET.Enums;
using VNPAY.NET.Models;
using VNPAY.NET.Utilities;
using System.Globalization;
using System.Net;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;

namespace Clinic.Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class VnpayController : ControllerBase
    {
        private readonly IVnpay _vnpay;
        private readonly IConfiguration _config;
        private readonly DACNDbContext _db;
        private readonly HoaDonController _payments;


        public VnpayController(IConfiguration config, DACNDbContext db, ICodeGenerator code,
            PricingService pricing, IHoSoTrangThaiService status)
        {
            _config = config;
            _db = db;
            _payments = new HoaDonController(db, code, pricing, status);

            _vnpay = new Vnpay();

            _vnpay.Initialize(
                _config["Vnpay:TmnCode"],
                _config["Vnpay:HashSecret"],
                _config["Vnpay:BaseUrl"],
                _config["Vnpay:CallbackUrl"]
            );
        }

        [HttpPost("CreatePaymentUrl")]
        [Authorize]
        [RequireFeature("THANH_TOAN")]
        public async Task<IActionResult> CreatePaymentUrl([FromQuery] string maHd)
        {
            if (string.IsNullOrWhiteSpace(maHd))
                return BadRequest(new { message = "Thiếu mã hóa đơn." });

            var rawId = User.FindFirstValue("sub") ?? User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("nameid");
            if (!long.TryParse(rawId, out var cashierId)) return Unauthorized();
            await using var tx = await _db.Database.BeginTransactionAsync();
            var invoice = await LockInvoiceAsync(maHd);
            if (invoice == null)
                return NotFound(new { message = "Không tìm thấy hóa đơn." });
            if (string.Equals(invoice.TrangThai, "DA_THANH_TOAN", StringComparison.OrdinalIgnoreCase))
                return Conflict(new { message = "Hóa đơn đã thanh toán." });
            if (string.Equals(invoice.TrangThai, "DANG_THANH_TOAN", StringComparison.OrdinalIgnoreCase))
                return Conflict(new
                {
                    message = "Hóa đơn đang có giao dịch VNPay chờ kết quả. Vui lòng hủy giao dịch đang chờ trước khi tạo giao dịch mới.",
                    state = "PAYMENT_TRANSACTION_PENDING"
                });
            if (invoice.TrangThai is not ("CHUA_THANH_TOAN" or "CHO_THANH_TOAN" or "TAO"))
                return Conflict(new { message = "Trạng thái hóa đơn không cho phép tạo giao dịch." });
            if (!invoice.TongTien.HasValue || invoice.TongTien.Value <= 0)
                return BadRequest(new { message = "Hóa đơn không có số tiền hợp lệ để thanh toán." });

            var ip = NetworkHelper.GetIpAddress(HttpContext);
            var paymentId = ClinicClock.Now.Ticks;

            var request = new PaymentRequest
            {
                PaymentId = paymentId,
                Money = Convert.ToDouble(invoice.TongTien.Value),
                Description = $"Thanh toán hóa đơn {maHd}",
                IpAddress = ip,
                BankCode = BankCode.ANY,
                Currency = Currency.VND,
                Language = DisplayLanguage.Vietnamese
            };

            var url = _vnpay.GetPaymentUrl(request);
            invoice.HinhThucTt = "VNPAY";
            invoice.MaGiaoDichVnpay = paymentId.ToString();
            invoice.TrangThai = "DANG_THANH_TOAN";
            invoice.IdThuNgan = cashierId;
            await _db.SaveChangesAsync();
            await tx.CommitAsync();

            return Ok(new { paymentUrl = url, transactionId = paymentId, amount = invoice.TongTien.Value });
        }

        [HttpPatch("CancelPending/{maHd}")]
        [Authorize]
        [RequireFeature("THANH_TOAN")]
        public async Task<IActionResult> CancelPending(string maHd)
        {
            await using var tx = await _db.Database.BeginTransactionAsync();
            var invoice = await LockInvoiceAsync(maHd);
            if (invoice == null)
                return NotFound(new { message = "Không tìm thấy hóa đơn." });
            if (invoice.TrangThai != "DANG_THANH_TOAN" || invoice.HinhThucTt != "VNPAY")
                return Conflict(new { message = "Hóa đơn không có giao dịch VNPay đang chờ để hủy." });

            invoice.TrangThai = "CHO_THANH_TOAN";
            invoice.HinhThucTt = null;
            invoice.MaGiaoDichVnpay = null;
            invoice.IdThuNgan = null;
            await _db.SaveChangesAsync();
            await tx.CommitAsync();

            return Ok(new { message = "Đã hủy giao dịch VNPay đang chờ. Hóa đơn có thể được thanh toán lại." });
        }

        [HttpGet("Callback")]
        [AllowAnonymous]
        public async Task<IActionResult> Callback()
        {
            if (!HasValidSignature(Request.Query))
                return BadRequest(new { state = "VNPAY_INVALID_CALLBACK" });

            bool succeeded;
            try
            {
                succeeded = _vnpay.GetPaymentResult(Request.Query).IsSuccess;
            }
            catch (Exception)
            {
                return BadRequest(new { state = "VNPAY_INVALID_CALLBACK" });
            }

            var reference = Request.Query["vnp_TxnRef"].ToString();
            if (!string.Equals(Request.Query["vnp_TmnCode"], _config["Vnpay:TmnCode"], StringComparison.Ordinal) ||
                !long.TryParse(reference, NumberStyles.None, CultureInfo.InvariantCulture, out _) ||
                !long.TryParse(Request.Query["vnp_Amount"], NumberStyles.None, CultureInfo.InvariantCulture, out var amount) || amount <= 0)
                return BadRequest(new { state = "VNPAY_INVALID_CALLBACK" });

            const string orderPrefix = "Thanh toán hóa đơn ";
            var description = Request.Query["vnp_OrderInfo"].ToString();
            if (!description.StartsWith(orderPrefix, StringComparison.Ordinal)) return BadRequest(new { state = "VNPAY_INVALID_CALLBACK" });
            var code = description[orderPrefix.Length..];
            var invoiceId = await _db.HoaDons.Where(x => x.MaHd == code && x.MaGiaoDichVnpay == reference)
                .Select(x => (long?)x.Id).SingleOrDefaultAsync();
            if (!invoiceId.HasValue) return BadRequest(new { state = "VNPAY_TRANSACTION_MISMATCH" });

            if (!succeeded && Request.Query["vnp_TransactionStatus"] != "02")
                return Conflict(new { state = "VNPAY_TRANSACTION_UNRESOLVED" });

            var result = await _payments.SettleVnpayAsync(invoiceId.Value, reference, amount, succeeded);
            if (result is not OkObjectResult) return result;

            return succeeded
                ? Redirect($"http://localhost:3000/thu-ngan/detail/{Uri.EscapeDataString(code)}?success=1")
                : Redirect("http://localhost:3000/payment-failed");
        }

        private bool HasValidSignature(IQueryCollection query)
        {
            var key = _config["Vnpay:HashSecret"];
            var received = query["vnp_SecureHash"].ToString();
            if (string.IsNullOrWhiteSpace(key) || received.Length != 128 || !received.All(Uri.IsHexDigit)) return false;

            var fields = query.Where(x => x.Key.StartsWith("vnp_", StringComparison.Ordinal) &&
                x.Key is not ("vnp_SecureHash" or "vnp_SecureHashType")).ToList();
            if (fields.Any(x => x.Value.Count != 1)) return false;
            var signed = string.Join("&", fields.Where(x => !string.IsNullOrEmpty(x.Value[0]))
                .OrderBy(x => x.Key, StringComparer.Ordinal)
                .Select(x => $"{WebUtility.UrlEncode(x.Key)}={WebUtility.UrlEncode(x.Value[0])}"));
            var expected = HMACSHA512.HashData(Encoding.UTF8.GetBytes(key), Encoding.UTF8.GetBytes(signed));
            return CryptographicOperations.FixedTimeEquals(expected, Convert.FromHexString(received));
        }

        private Task<Clinic.Api.Models.HoaDon?> LockInvoiceAsync(string code) => _db.HoaDons.FromSqlInterpolated(
            $"SELECT * FROM dbo.hoa_don WITH (UPDLOCK, ROWLOCK) WHERE ma_hd = {code}").SingleOrDefaultAsync();
    }
}
