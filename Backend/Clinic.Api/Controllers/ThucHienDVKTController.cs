using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Clinic.Api.Data;
using Clinic.Api.Models;
using Clinic.Api.Dtos;
using Clinic.Api.Services;
using System.Security.Claims;
using Clinic.Api.Controllers.PDF;
using Microsoft.AspNetCore.Authorization;

namespace DACN.Controllers
    {
    [ApiController]
    [Authorize]
    [RequireFeature("DVKT")]
    [Route("api/ktv/dvkt")]
    public class ThucHienDVKTController : ControllerBase
    {
        private readonly DACNDbContext _db;
        private readonly IKhamBenhAuditService _audit;
        private readonly IWebHostEnvironment _environment;

        // ===========================
        // TRẠNG THÁI CHUẨN
        // ===========================
        private const string TRANG_THAI_PENDING = "pending";      // Chờ thực hiện
        private const string TRANG_THAI_PROCESSING = "processing"; // Đang thực hiện
        private const string TRANG_THAI_DONE = "done";            // Đã hoàn thành
        private const string TRANG_THAI_SENT = "sent";            // Đã gửi kết quả

        private const string KQ_STATUS_DRAFT = "draft";
        private const string KQ_STATUS_COMPLETED = "completed";
        private const string KQ_STATUS_DONE = "done";
        private const string KQ_STATUS_APPROVED = "approved";
        private const string KQ_STATUS_SENT = "sent";

        public ThucHienDVKTController(DACNDbContext db, IKhamBenhAuditService audit, IWebHostEnvironment environment)
        {
            _db = db;
            _audit = audit;
            _environment = environment;
        }

        // ============================================================
        // HELPER: LẤY ID KTV TỪ TOKEN
        // ============================================================
        private long GetKtvId()
        {
            var raw = User.FindFirstValue("sub")
                ?? User.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? User.FindFirstValue("nameid");

            if (!long.TryParse(raw, out var id))
            {
                throw new InvalidOperationException("Không tìm thấy thông tin người thực hiện trong token.");
            }

            return id;
        }

        private IActionResult ForbiddenMessage(string message)
            => StatusCode(403, new { message });

        private static string NormalizeResultStatus(string? status)
            => string.IsNullOrWhiteSpace(status) ? KQ_STATUS_DRAFT : status.Trim().ToLowerInvariant();

        private static bool IsLockedResultStatus(string? status)
        {
            var normalized = NormalizeResultStatus(status);
            return normalized == KQ_STATUS_APPROVED || normalized == KQ_STATUS_SENT;
        }

        private async Task<bool> HasKetQuaContentAsync(DvktKetQua kq)
        {
            if (!string.IsNullOrWhiteSpace(kq.KetQuaText) || !string.IsNullOrWhiteSpace(kq.FileUrl))
                return true;

            return await _db.DvktKetQuaChiTiets
                .AnyAsync(x => x.IdKetQua == kq.Id && x.GiaTri != null && x.GiaTri.Trim() != "");
        }

        private IConfiguration Config => HttpContext.RequestServices.GetRequiredService<IConfiguration>();
        private Task<bool> IsDvktPaidAsync(long idChiDinh) => Paid(_db,idChiDinh);
        internal static Task<bool> Paid(DACNDbContext db, long idChiDinh) =>
            PaidOrders(db).AnyAsync(cd => cd.Id == idChiDinh);

        private static IQueryable<ChiDinhDvkt> PaidOrders(DACNDbContext db) =>
            from cd in db.ChiDinhDvkts
            where (from ct in db.ChiTietHoaDons
                   join hd in db.HoaDons on ct.IdHoaDon equals hd.Id
                   where ct.IdThamChieu == (long)cd.IdDvkt
                         && hd.IdLanKham == cd.IdLanKham
                         && hd.LoaiHoaDon == "DVKT"
                         && ct.LoaiThamChieu == "DVKT"
                         && hd.TrangThai == "DA_THANH_TOAN"
                   select hd.Id).Any()
            select cd;

        private IActionResult PaymentRequiredForDvkt()
            => StatusCode(StatusCodes.Status402PaymentRequired, new
            {
                code = "DVKT_CHUA_THANH_TOAN",
                ma = "CS02_CHUA_THANH_TOAN", thong_bao = ClinicPolicy.PaymentRequired,
                message = ClinicPolicy.PaymentRequired
            });

        // ============================================================
        // HELPER: GHI LOG THAO TÁC
        // (Bạn nhớ add DbSet<DvktThucHienLog> vào DACNDbContext + migration)
        // ============================================================
        private async Task AddLog(long idChiDinh, string action, string? note = null)
        {
            var ktvId = GetKtvId();

            var log = new DvktThucHienLog
            {
                IdChiDinhDvkt = idChiDinh,
                IdNguoiThucHien = ktvId,
                Action = action,
                Note = note,
                CreatedAt = ClinicClock.Now
            };

            _db.DvktThucHienLogs.Add(log);
            await _db.SaveChangesAsync();
        }

        // ============================================================
        // 1) DANH SÁCH DVKT CHỜ THỰC HIỆN (CHƯA AI NHẬN)
        // ============================================================
        [HttpGet("pending")]
        public async Task<IActionResult> GetPending()
        {
            var data = await (
                from cd in PaidOrders(_db)
                join dv in _db.Dvkts on cd.IdDvkt equals dv.Id

                join lk in _db.LanKhams on cd.IdLanKham equals lk.Id
                join bn in _db.BenhNhans on lk.IdBenhNhan equals bn.Id

                from p in _db.DvktPhongs
                    .Where(x => x.IdDvkt == dv.Id && x.IdPhongNavigation != null && x.IdPhongNavigation.HoatDong != false)
                    .OrderBy(x => x.IdPhong)
                    .Select(x => x.IdPhongNavigation)
                    .Take(1).DefaultIfEmpty()

                from g in _db.DvktGia.Where(x => x.IdDvkt == dv.Id)
                    .OrderByDescending(x => x.TuNgay).ThenByDescending(x => x.Id)
                    .Take(1).DefaultIfEmpty()

                where cd.TrangThai == TRANG_THAI_PENDING
                      && cd.IdNguoiThucHien == null

                orderby cd.CreatedAt descending

                select new
                {
                    cd.Id,
                    cd.IdLanKham,
                    dv.TenDvkt,
                    dv.MaDvkt,
                    cd.SoLuong,
                    ChanDoan = cd.ChanDoanChiDinh != null && cd.ChanDoanChiDinh != "" ? cd.ChanDoanChiDinh : lk.ChanDoanSoBo,
                    YeuCau = cd.GhiChu,
                    Gia = g != null ? g.DonGia : 0,

                    // 🔥 Thông tin bệnh nhân
                    BenhNhan = bn.HoTen,
                    MaBenhNhan = bn.MaBn,
                    GioiTinh = bn.GioiTinh,
                    NgaySinh = bn.NgaySinh,

                    Phong = p != null ? p.TenPhong : "Chưa gán phòng",
                    Tang = p != null ? (p.Tang.HasValue ? p.Tang.Value : 0) : 0,
                    TrangThai = cd.TrangThai,
                    IdNguoiThucHien = cd.IdNguoiThucHien
                }
            ).ToListAsync();

            return Ok(data);
        }


        // ============================================================
        // 2) DANH SÁCH DVKT ĐANG THỰC HIỆN CỦA KTV
        [HttpGet("processing")]
        public async Task<IActionResult> GetProcessing()
        {
            var ktvId = GetKtvId();

            var data = await (
                from cd in _db.ChiDinhDvkts
                join dv in _db.Dvkts on cd.IdDvkt equals dv.Id
                join lk in _db.LanKhams on cd.IdLanKham equals lk.Id
                join bn in _db.BenhNhans on lk.IdBenhNhan equals bn.Id

                // Một dịch vụ có thể gán nhiều phòng: chỉ lấy một, nếu không phiếu bị lặp dòng.
                from p in _db.DvktPhongs
                    .Where(x => x.IdDvkt == dv.Id && x.IdPhongNavigation != null && x.IdPhongNavigation.HoatDong != false)
                    .OrderBy(x => x.IdPhong)
                    .Select(x => x.IdPhongNavigation)
                    .Take(1).DefaultIfEmpty()

                join g in _db.DvktGia on dv.Id equals g.IdDvkt into grp3
                from g in grp3
                    .OrderByDescending(x => x.TuNgay)
                    .Take(1)
                    .DefaultIfEmpty()

                where cd.TrangThai == TRANG_THAI_PROCESSING
                      && cd.IdNguoiThucHien == ktvId

                orderby cd.NhanLuc descending

                select new
                {
                    cd.Id,
                    cd.IdLanKham,
                    dv.TenDvkt,
                    dv.MaDvkt,
                    cd.SoLuong,
                    ChanDoan = cd.ChanDoanChiDinh != null && cd.ChanDoanChiDinh != "" ? cd.ChanDoanChiDinh : lk.ChanDoanSoBo,
                    YeuCau = cd.GhiChu,
                    Gia = g != null ? g.DonGia : 0,

                    // 🔥 Thông tin bệnh nhân
                    BenhNhan = bn.HoTen,
                    MaBenhNhan = bn.MaBn,
                    GioiTinh = bn.GioiTinh,
                    NgaySinh = bn.NgaySinh,

                    Phong = p != null ? p.TenPhong : "Chưa gán phòng",
                    Tang = p != null ? (p.Tang.HasValue ? p.Tang.Value : 0) : 0,
                    TrangThai = cd.TrangThai,
                    IdNguoiThucHien = cd.IdNguoiThucHien,
                    NhanLuc = cd.NhanLuc
                }
            ).ToListAsync();

            return Ok(data);
        }


        // ============================================================
        // 3) DANH SÁCH DVKT ĐÃ HOÀN THÀNH CỦA KTV (CÓ LỌC NGÀY)
        [HttpGet("done")]
        public async Task<IActionResult> GetDone([FromQuery] DateTime? from, [FromQuery] DateTime? to)
        {
            var ktvId = GetKtvId();
            var tuNgay = from ?? ClinicClock.Today.AddDays(-30);
            var denNgay = to ?? ClinicClock.Today.AddDays(1);

            var data = await (
                from cd in _db.ChiDinhDvkts
                join dv in _db.Dvkts on cd.IdDvkt equals dv.Id

                // ⭐ THÊM 2 JOIN QUAN TRỌNG
                join lk in _db.LanKhams on cd.IdLanKham equals lk.Id
                join bn in _db.BenhNhans on lk.IdBenhNhan equals bn.Id

                select new
                {
                    cd,
                    dv,
                    bn,
                    kq = _db.DvktKetQuas
                        .Where(x => x.IdChiDinhDvkt == cd.Id)
                        .OrderByDescending(x => x.Id)
                        .FirstOrDefault()
                }
            )
            .Where(x =>
                (x.cd.TrangThai == TRANG_THAI_DONE || x.cd.TrangThai == TRANG_THAI_SENT) &&
                x.cd.IdNguoiThucHien == ktvId &&
                x.cd.HoanThanhLuc >= tuNgay &&
                x.cd.HoanThanhLuc < denNgay
            )
            .OrderByDescending(x => x.cd.HoanThanhLuc)
            .Select(x => new
            {
                x.cd.Id,
                x.cd.IdLanKham,
                x.dv.TenDvkt,
                x.dv.MaDvkt,

                // ⭐ Thêm thông tin bệnh nhân
                MaBenhNhan = x.bn.MaBn,
                BenhNhan = x.bn.HoTen,
                NgaySinh = x.bn.NgaySinh,
                GioiTinh = x.bn.GioiTinh,

                trangThai = x.cd.TrangThai,
                xacNhanLuc=x.kq!=null?x.kq.XacNhanLuc:null,
                trangThaiKQ = x.kq != null ? x.kq.TrangThai : "draft",
                x.cd.HoanThanhLuc,

                ketQuaText = x.kq != null ? x.kq.KetQuaText : null,
                fileUrl = x.kq != null ? x.kq.FileUrl : null
            })
            .ToListAsync();

            return Ok(data);
        }


        // ============================================================
        // 4) KTV NHẬN DVKT (CHỐNG 2 KTV NHẬN TRÙNG)
        // ============================================================
        [HttpPatch("nhan/{id}")]
        public async Task<IActionResult> NhanDVKT(long id)
        {
            if (!await IsDvktPaidAsync(id))
                return PaymentRequiredForDvkt();

            var ktvId = GetKtvId();

            await using var transaction = await _db.Database.BeginTransactionAsync();
            var receivedAt = ClinicClock.Now;
            var affected = await _db.ChiDinhDvkts
                .Where(x => x.Id == id
                            && x.TrangThai == TRANG_THAI_PENDING
                            && x.IdNguoiThucHien == null)
                .ExecuteUpdateAsync(update => update
                    .SetProperty(x => x.TrangThai, TRANG_THAI_PROCESSING)
                    .SetProperty(x => x.IdNguoiThucHien, ktvId)
                    .SetProperty(x => x.NhanLuc, receivedAt));

            if (affected == 0)
                return Conflict("DVKT đã được nhận bởi người khác hoặc không ở trạng thái chờ.");

            await AddLog(id, "nhan", "Nhận DVKT để thực hiện");
            await transaction.CommitAsync();

            return Ok(new { message = "Đã nhận DVKT.", id, TrangThai = TRANG_THAI_PROCESSING });
        }

        // ============================================================
        // 5) HỦY NHẬN DVKT (TRẢ VỀ HÀNG CHỜ)
        // ============================================================
        [HttpPatch("huy-nhan/{id}")]
        public async Task<IActionResult> HuyNhanDVKT(long id)
        {
            var ktvId = GetKtvId();

            var cd = await _db.ChiDinhDvkts.FindAsync(id);
            if (cd == null) return NotFound("Không tìm thấy DVKT.");

            if (cd.TrangThai != TRANG_THAI_PROCESSING)
                return BadRequest("Chỉ được hủy nhận khi DVKT đang ở trạng thái 'đang thực hiện'.");

            if (cd.IdNguoiThucHien != ktvId)
                return ForbiddenMessage("Bạn không phải người đang thực hiện DVKT này.");

            var existingResult = await _db.DvktKetQuas.FirstOrDefaultAsync(x => x.IdChiDinhDvkt == id);
            if (existingResult != null && await HasKetQuaContentAsync(existingResult))
                return BadRequest("DVKT đã có kết quả, không thể hủy nhận và trả về hàng chờ.");

            cd.TrangThai = TRANG_THAI_PENDING;
            cd.IdNguoiThucHien = null;
            cd.NhanLuc = null;

            await _db.SaveChangesAsync();
            await AddLog(id, "huy_nhan", "Hủy nhận DVKT, trả về hàng chờ");

            return Ok(new { message = "Đã hủy nhận DVKT, trả về trạng thái chờ." });
        }

        // ============================================================
        // 6) TẠO / CẬP NHẬT KẾT QUẢ TỔNG CHO DVKT
        // ============================================================
        [HttpPost("ketqua")]
        public async Task<IActionResult> TaoHoacCapNhatKetQua([FromBody] CreateKetQuaDVKTDto dto)
        {
            var ktvId = GetKtvId();

            if (!await IsDvktPaidAsync(dto.IdChiDinhDVKT))
                return PaymentRequiredForDvkt();

            // Kiểm tra chỉ định DVKT
            var cd = await _db.ChiDinhDvkts.FindAsync(dto.IdChiDinhDVKT);
            if (cd == null) return NotFound("Không tìm thấy chỉ định DVKT.");

            // Chỉ người đang thực hiện mới được nhập kết quả
            if (cd.IdNguoiThucHien != ktvId)
                return ForbiddenMessage("Bạn không phải người thực hiện DVKT này.");

            if (cd.TrangThai == TRANG_THAI_SENT)
                return BadRequest("Kết quả đã gửi về phòng khám, không thể chỉnh sửa.");

            if (cd.TrangThai != TRANG_THAI_PROCESSING && cd.TrangThai != TRANG_THAI_DONE)
                return BadRequest("Chỉ được nhập kết quả khi DVKT đang thực hiện hoặc đã hoàn thành.");

            var kind=FormRules.Template(await _db.Dvkts.FindAsync(cd.IdDvkt));
            if(kind==null)return UnprocessableEntity(new {message="Chưa cấu hình loại dịch vụ cho mẫu kết quả."});
            if(kind=="CT" && (dto.LanChup is <=0 || dto.DiUngCt?.Length>500 || dto.DanDoCt?.Length>1000 || dto.KetLuanCt?.Length>2000))
                return BadRequest(new{message="Kiểm tra lần chụp và độ dài nội dung CT."});
            if(kind=="CT" && dto.BacSiDocId is long reviewer && (reviewer==ktvId || !await CtReviewController.Eligible(_db,Config,reviewer)))
                return ForbiddenMessage("Bác sĩ chưa được phân quyền đọc CT.");
            // Check đã có kết quả chưa
            var kq = await _db.DvktKetQuas
                .FirstOrDefaultAsync(x => x.IdChiDinhDvkt == cd.Id);

            if (kq != null && IsLockedResultStatus(kq.TrangThai))
                return BadRequest("Kết quả đã được duyệt hoặc đã gửi, vui lòng hủy duyệt trước khi chỉnh sửa.");

            if (kq == null)
            {
                kq = new DvktKetQua
                {
                    IdChiDinhDvkt = dto.IdChiDinhDVKT,
                    KetQuaText = dto.KetQuaText,
                    FileUrl = dto.FileUrl,
                    TrangThai = string.IsNullOrWhiteSpace(dto.KetQuaText) && string.IsNullOrWhiteSpace(dto.FileUrl)
                        ? KQ_STATUS_DRAFT
                        : KQ_STATUS_COMPLETED,
                    ThoiGianThucHien = ClinicClock.Now
                };
                _db.DvktKetQuas.Add(kq);
            }
            else
            {
                kq.KetQuaText = dto.KetQuaText;
                kq.FileUrl = dto.FileUrl;
                kq.TrangThai = string.IsNullOrWhiteSpace(dto.KetQuaText) && string.IsNullOrWhiteSpace(dto.FileUrl)
                    ? KQ_STATUS_DRAFT
                    : KQ_STATUS_COMPLETED;
                kq.ThoiGianThucHien = ClinicClock.Now;
            }

            kq.MauKetQua=kind;
            kq.NhapLuc=ClinicClock.Now;
            kq.NguoiNhapId=ktvId;
            if(kind=="CT"){
                kq.LanChup=dto.LanChup; kq.BacSiDocId=dto.BacSiDocId;
                kq.KetLuanCt=dto.KetLuanCt; kq.DanDoCt=dto.DanDoCt; kq.DiUngCt=dto.DiUngCt;
            }
            await _db.SaveChangesAsync();
            await AddLog(cd.Id, "ket_qua_tong", "Nhập/ cập nhật kết quả tổng DVKT");

            return Ok(new
            {
                id = kq.Id,
                ketQuaText = kq.KetQuaText,
                fileUrl = kq.FileUrl,
                trangThai = kq.TrangThai,
                thoiGian = kq.ThoiGianThucHien
            });
        }



        // 7) NHẬP / CẬP NHẬT KẾT QUẢ CHỈ TIÊU
        [HttpPost("ketqua/chitiet")]
        public async Task<IActionResult> NhapKetQuaChiTiet([FromBody] CreateKetQuaChiTietDto dto)
        {
            var ktvId = GetKtvId();

            // Lấy kết quả tổng
            var kq = await _db.DvktKetQuas
                .Include(x => x.IdChiDinhDvktNavigation)
                .FirstOrDefaultAsync(x => x.Id == dto.IdKetQua);

            if (kq == null)
                return NotFound("Không tìm thấy kết quả DVKT.");

            if (!await IsDvktPaidAsync(kq.IdChiDinhDvkt))
                return PaymentRequiredForDvkt();

            var cd = kq.IdChiDinhDvktNavigation;
            if (cd == null)
                return BadRequest("Kết quả không gắn với chỉ định DVKT hợp lệ.");

            if (cd.IdNguoiThucHien != ktvId)
                return ForbiddenMessage("Bạn không phải người thực hiện DVKT này.");

            if (cd.TrangThai == TRANG_THAI_SENT || IsLockedResultStatus(kq.TrangThai))
                return BadRequest("Kết quả đã được duyệt hoặc đã gửi, không thể chỉnh sửa chỉ tiêu.");

            if (cd.TrangThai != TRANG_THAI_PROCESSING && cd.TrangThai != TRANG_THAI_DONE)
                return BadRequest("Chỉ được nhập chỉ tiêu khi DVKT đang thực hiện hoặc đã hoàn thành.");

            // Lấy thông tin chỉ tiêu (có min–max)

            var chiTieu = await _db.DvktChiTieus
            .FirstOrDefaultAsync(x => x.Id == dto.IdChiTieu);

            if (chiTieu == null)
                return BadRequest("Chỉ tiêu không hợp lệ.");

            // ============================
            // 🔥 TÍNH DANH GIÁ (LOW/HIGH/NORMAL)
            // ============================
            string? danhGia = null;

            if (!string.IsNullOrEmpty(dto.GiaTri) && double.TryParse(dto.GiaTri, out double val))
            {
                if (chiTieu.GioiHanThap.HasValue && val < chiTieu.GioiHanThap.Value)
                    danhGia = "THẤP";
                else if (chiTieu.GioiHanCao.HasValue && val > chiTieu.GioiHanCao.Value)
                    danhGia = "CAO";
                else
                    danhGia = "BÌNH THƯỜNG";
            }

            // ============================
            // 🔥 UPSERT (IdKetQua + IdChiTieu)
            // ============================
            var existed = await _db.DvktKetQuaChiTiets
                .FirstOrDefaultAsync(x => x.IdKetQua == dto.IdKetQua && x.IdChiTieu == dto.IdChiTieu);

            if (existed == null)
            {
                var ct = new DvktKetQuaChiTiet
                {
                    IdKetQua = dto.IdKetQua,
                    IdChiTieu = (int)dto.IdChiTieu,
                    GiaTri = dto.GiaTri,
                    DanhGia = danhGia
                };

                _db.DvktKetQuaChiTiets.Add(ct);
            }
            else
            {
                existed.GiaTri = dto.GiaTri;
                existed.DanhGia = danhGia;
            }

            if (!string.IsNullOrWhiteSpace(dto.GiaTri) && NormalizeResultStatus(kq.TrangThai) == KQ_STATUS_DRAFT)
                kq.TrangThai = KQ_STATUS_COMPLETED;

            await _db.SaveChangesAsync();
            await AddLog(cd.Id, "ket_qua_chi_tiet", "Nhập/ cập nhật kết quả chỉ tiêu");

            _db.Entry(kq).State = EntityState.Detached;
            _db.Entry(kq.IdChiDinhDvktNavigation).State = EntityState.Detached;

            return Ok(new
            {
                id = kq.Id,
                idChiDinh = kq.IdChiDinhDvkt,
                ketQuaText = kq.KetQuaText,
                fileUrl = kq.FileUrl,
                trangThai = kq.TrangThai,
                thoiGian = kq.ThoiGianThucHien
            });


        }


        [HttpGet("ketqua/full/{idChiDinh}")]
        public async Task<IActionResult> GetFullKetQua(long idChiDinh)
        {
            var ktvId = GetKtvId();

            var cd = await _db.ChiDinhDvkts
                .Include(x => x.IdLanKhamNavigation)
                .ThenInclude(x => x.IdBenhNhanNavigation)
                .FirstOrDefaultAsync(x => x.Id == idChiDinh);

            if (cd == null)
                return NotFound("Không tìm thấy chỉ định DVKT.");

            if (cd.IdNguoiThucHien != ktvId)
                return ForbiddenMessage("Bạn không phải người thực hiện DVKT này.");

            var dvkt = await _db.Dvkts.FindAsync(cd.IdDvkt);

            // Lấy kết quả tổng (nếu có)
            var kq = await _db.DvktKetQuas
                .FirstOrDefaultAsync(x => x.IdChiDinhDvkt == idChiDinh);

            long? ketQuaId = kq?.Id;

            // ============================================
            // 1) LẤY DANH SÁCH CHỈ TIÊU
            // ============================================
            var chiTieus = await _db.DvktChiTieus
                .Where(x => x.IdDvkt == cd.IdDvkt)
                .OrderBy(x => x.ThuTu)
                .ToListAsync();

            // ============================================
            // 2) LẤY DANH SÁCH KẾT QUẢ CHỈ TIÊU (NẾU CÓ)
            // ============================================
            var ketQuaChiTiet = await _db.DvktKetQuaChiTiets
                .Where(x => x.IdKetQua == ketQuaId)
                .ToListAsync();

            // ============================================
            // 3) GHÉP (LEFT JOIN BẰNG LINQ C#)
            // ============================================
            var merged = chiTieus
                .Select(ct =>
                {
                    var ctKq = ketQuaChiTiet
                        .FirstOrDefault(x => x.IdChiTieu == ct.Id);

                    return new
                    {
                        ChiTieuId = ct.Id,
                        ct.TenChiTieu,
                        ct.DonVi,
                        ct.GioiHanThap,
                        ct.GioiHanCao,
                        GiaTri = ctKq?.GiaTri,
                        DanhGia = ctKq?.DanhGia
                    };
                })
                .ToList();

            // ============================================
            // 4) TRẢ VỀ
            // ============================================
            return Ok(new
            {
                thongTin = new
                {
                    cd.Id,
                    dvkt.TenDvkt,
                    cd.IdLanKham,
                    ChanDoan = string.IsNullOrWhiteSpace(cd.ChanDoanChiDinh) ? cd.IdLanKhamNavigation.ChanDoanSoBo : cd.ChanDoanChiDinh,
                    YeuCau = cd.GhiChu,
                    BenhNhan = cd.IdLanKhamNavigation.IdBenhNhanNavigation.HoTen,
                    MaBenhNhan = cd.IdLanKhamNavigation.IdBenhNhanNavigation.MaBn,
                    GioiTinh = cd.IdLanKhamNavigation.IdBenhNhanNavigation.GioiTinh,
                    NgaySinh = cd.IdLanKhamNavigation.IdBenhNhanNavigation.NgaySinh
                },
                ketQuaId = kq?.Id,

                mauKetQua = FormRules.Template(dvkt),
                bacSiDoc = FormRules.Template(dvkt)=="CT" ? await CtReviewController.Doctors(_db,Config)
                    .Where(x=>x.Id!=ktvId).Select(x=>new{x.Id,x.HoTen}).ToListAsync() : null,
                ct = new {lanChup=kq?.LanChup,bacSiDocId=kq?.BacSiDocId,diUngCt=kq?.DiUngCt,
                    ketLuanCt=kq?.KetLuanCt,danDoCt=kq?.DanDoCt},
                xacNhanLuc=kq?.XacNhanLuc,
                ketQuaTong = kq?.KetQuaText,
                fileUrl = kq?.FileUrl,
                trangThai = kq?.TrangThai ?? "draft",

                chiTieus = merged
            });
        }




        [HttpPatch("duyet/{id}")]
        public async Task<IActionResult> DuyetKetQua(long id)
        {
            var ktvId = GetKtvId();

            if (!await IsDvktPaidAsync(id))
                return PaymentRequiredForDvkt();

            var kq = await _db.DvktKetQuas
                .Include(x => x.IdChiDinhDvktNavigation)
                .FirstOrDefaultAsync(x => x.IdChiDinhDvkt == id);

            if (kq == null)
                return BadRequest("Chưa có dữ liệu kết quả để duyệt.");

            var cd = kq.IdChiDinhDvktNavigation;
            if (cd.IdNguoiThucHien != ktvId)
                return ForbiddenMessage("Bạn không phải người thực hiện DVKT này.");

            if (cd.TrangThai != TRANG_THAI_DONE)
                return BadRequest("Chỉ được duyệt kết quả sau khi DVKT đã hoàn thành.");

            var currentStatus = NormalizeResultStatus(kq.TrangThai);
            if (currentStatus == KQ_STATUS_SENT)
                return BadRequest("Kết quả đã gửi về phòng khám, không thể duyệt lại.");

            if (currentStatus == KQ_STATUS_APPROVED)
                return BadRequest("Kết quả đã được duyệt.");

            if (!await HasKetQuaContentAsync(kq))
                return BadRequest("Chưa có nội dung kết quả để duyệt.");

            var duChiTieu = await KiemTraDuChiTieuAsync(id);
            if (!duChiTieu)
                return BadRequest("Chưa nhập đầy đủ kết quả các chỉ tiêu bắt buộc.");

            var kind=FormRules.Template(await _db.Dvkts.FindAsync(cd.IdDvkt));
            if(kind==null || kind!=kq.MauKetQua)return UnprocessableEntity(new {message="Cần cấu hình loại dịch vụ và lưu lại kết quả."});
            if(kind=="CT" && !CtReviewController.Ready(cd,kq))
                return BadRequest(new {message="Thiếu chỉ định, lần chụp, mô tả, kết luận, lời dặn hoặc bác sĩ đọc CT."});
            kq.TrangThai = KQ_STATUS_APPROVED;
            kq.ThoiGianThucHien = ClinicClock.Now;

            await _db.SaveChangesAsync();
            await AddLog(id, "duyet_ket_qua", "Duyệt và khóa kết quả cận lâm sàng");

            return Ok(new { message = "Đã duyệt kết quả." });
        }


        [HttpPatch("huy-duyet/{id}")]
        public async Task<IActionResult> HuyDuyet(long id)
        {
            var ktvId = GetKtvId();

            var kq = await _db.DvktKetQuas
                .Include(x => x.IdChiDinhDvktNavigation)
                .FirstOrDefaultAsync(x => x.IdChiDinhDvkt == id);

            if (kq == null)
                return NotFound("Không tìm thấy kết quả.");

            var cd = kq.IdChiDinhDvktNavigation;
            if (cd.IdNguoiThucHien != ktvId)
                return ForbiddenMessage("Bạn không phải người thực hiện DVKT này.");

            var currentStatus = NormalizeResultStatus(kq.TrangThai);
            if (currentStatus == KQ_STATUS_SENT || cd.TrangThai == TRANG_THAI_SENT)
                return BadRequest("Kết quả đã gửi về phòng khám, không thể hủy duyệt.");

            if (currentStatus != KQ_STATUS_APPROVED)
                return BadRequest("Chỉ được hủy duyệt khi kết quả đang ở trạng thái đã duyệt.");

            kq.TrangThai = KQ_STATUS_COMPLETED;
            kq.XacNhanLuc=null;
            await _db.SaveChangesAsync();
            await AddLog(id, "huy_duyet", "Hủy duyệt để mở lại kết quả cho chỉnh sửa");

            return Ok(new { message = "Đã hủy duyệt." });
        }

        [HttpPatch("send/{id}")]
        public async Task<IActionResult> SendKetQua(long id)
        {
            var ktvId = GetKtvId();

            if (!await IsDvktPaidAsync(id))
                return PaymentRequiredForDvkt();

            var kq = await _db.DvktKetQuas
                .Include(x => x.IdChiDinhDvktNavigation)
                .FirstOrDefaultAsync(x => x.IdChiDinhDvkt == id);

            if (kq == null)
                return BadRequest("KQ chưa có, không thể gửi.");

            var cd = kq.IdChiDinhDvktNavigation;
            if (cd.IdNguoiThucHien != ktvId)
                return ForbiddenMessage("Bạn không phải người thực hiện DVKT này.");

            if (cd.TrangThai == TRANG_THAI_SENT || NormalizeResultStatus(kq.TrangThai) == KQ_STATUS_SENT)
                return BadRequest("Kết quả đã được gửi về phòng khám.");

            if (cd.TrangThai != TRANG_THAI_DONE)
                return BadRequest("Chỉ được gửi kết quả sau khi DVKT đã hoàn thành.");

            if (NormalizeResultStatus(kq.TrangThai) != KQ_STATUS_APPROVED)
                return BadRequest("Kết quả chưa duyệt, không thể gửi.");

            if (!await HasKetQuaContentAsync(kq))
                return BadRequest("Chưa có nội dung kết quả để gửi.");

            // ====== 1) TẠO PDF ======
            var pdfController = new ThucHienDVKTPDFController(_db, _environment){ControllerContext=ControllerContext};
            var render=await pdfController.RenderAsync(id,true);
            if(render is not FileContentResult pdfFile)return render;

            var filePath = ClinicalResultFiles.PathFor(_environment, id);
            Directory.CreateDirectory(Path.GetDirectoryName(filePath)!);

            await System.IO.File.WriteAllBytesAsync(filePath, pdfFile.FileContents);

            var fileUrl = $"/api/pdf/dvkt/{id}";

            // ====== 3) CẬP NHẬT DB ======
            kq.FileUrl = fileUrl;
            kq.TrangThai = KQ_STATUS_SENT;

            cd.TrangThai = TRANG_THAI_SENT;
            cd.HoanThanhLuc = ClinicClock.Now;
            cd.BacSiDaDocKetQua = false;
            cd.BacSiDocKetQuaLuc = null;
            cd.IdBacSiDocKetQua = null;

            await _db.SaveChangesAsync();
            await AddLog(id, "gui_ket_qua", "Gửi kết quả + PDF");

            return Ok(new
            {
                message = "Đã gửi kết quả + PDF về phòng khám.",
                fileUrl = fileUrl
            });
        }



        // HELPER: KIỂM TRA ĐỦ CHỈ TIÊU CHƯA
        // (Dựa vào bảng DvktChiTieu, bạn nhớ add DbSet trong DbContext)
        private async Task<bool> KiemTraDuChiTieuAsync(long idChiDinh)
        {
            var cd = await _db.ChiDinhDvkts.FindAsync(idChiDinh);
            if (cd == null) return false;

            // Lấy DVKT để biết danh sách chỉ tiêu yêu cầu
            var requiredChiTieus = await _db.DvktChiTieus
                .Where(x => x.IdDvkt == cd.IdDvkt)
                .Select(x => x.Id)
                .ToListAsync();

            // Nếu DVKT không cấu hình chỉ tiêu -> coi như không bắt buộc
            if (!requiredChiTieus.Any()) return true;

            var kq = await _db.DvktKetQuas
                .FirstOrDefaultAsync(x => x.IdChiDinhDvkt == cd.Id);

            if (kq == null) return false;

            var filledChiTieus = await _db.DvktKetQuaChiTiets
                .Where(x => x.IdKetQua == kq.Id && x.GiaTri != null && x.GiaTri.Trim() != "")
                .Select(x => x.IdChiTieu)
                .Distinct()
                .ToListAsync();

            // Nếu còn chỉ tiêu bắt buộc mà chưa có kết quả -> false
            var missing = requiredChiTieus.Except(filledChiTieus).Any();
            return !missing;
        }


        // 8) ĐÁNH DẤU HOÀN THÀNH DVKT
        //   - Check đủ chỉ tiêu
        //   - Cập nhật trạng thái DVKT + Kết quả
        [HttpPatch("hoanthanh/{id}")]
        public async Task<IActionResult> HoanThanh(long id)
        {
            var ktvId = GetKtvId();

            if (!await IsDvktPaidAsync(id))
                return PaymentRequiredForDvkt();

            var cd = await _db.ChiDinhDvkts.FindAsync(id);
            if (cd == null) return NotFound("Không tìm thấy DVKT.");

            if (cd.IdNguoiThucHien != ktvId)
                return ForbiddenMessage("Bạn không phải người thực hiện DVKT này.");

            if (cd.TrangThai != TRANG_THAI_PROCESSING)
                return BadRequest("Chỉ được hoàn thành DVKT khi đang ở trạng thái 'đang thực hiện'.");

            var kq = await _db.DvktKetQuas.FirstOrDefaultAsync(x => x.IdChiDinhDvkt == id);
            if (kq == null || !await HasKetQuaContentAsync(kq))
                return BadRequest("Chưa nhập nội dung kết quả, không thể hoàn thành DVKT.");

            if (IsLockedResultStatus(kq.TrangThai))
                return BadRequest("Kết quả đã được duyệt hoặc đã gửi, không thể hoàn thành lại.");

            // Kiểm tra đủ chỉ tiêu chưa
            var duChiTieu = await KiemTraDuChiTieuAsync(id);
            if (!duChiTieu)
                return BadRequest("Chưa nhập đầy đủ kết quả các chỉ tiêu bắt buộc.");

            if (NormalizeResultStatus(kq.TrangThai) == KQ_STATUS_DRAFT)
                kq.TrangThai = KQ_STATUS_COMPLETED;

            cd.TrangThai = TRANG_THAI_DONE;
            cd.HoanThanhLuc = ClinicClock.Now;

            await _db.SaveChangesAsync();
            await AddLog(id, "hoan_thanh", "Hoàn thành DVKT");

            return Ok(new { message = "Đã hoàn thành DVKT.", id = cd.Id });
        }


        // ===========================
        // 10) XUẤT PDF DVKT (XEM PDF)
        // ===========================
        [HttpGet("pdf/{id}")]
        public async Task<IActionResult> ExportPdf(long id, [FromQuery] bool download = false)
        {
            var chiDinh = await _db.ChiDinhDvkts
                .AsNoTracking()
                .Include(x => x.IdDvktNavigation)
                .FirstOrDefaultAsync(x => x.Id == id);

            // gọi lại controller PDF cũ
            var pdfCtrl = new ThucHienDVKTPDFController(_db, _environment) { ControllerContext = ControllerContext };
            var file = await pdfCtrl.Export(id, download: true);

            if (file is FileContentResult pdfFile)
            {
                var downloadName = string.IsNullOrWhiteSpace(pdfFile.FileDownloadName)
                    ? $"KET_QUA_DVKT_{id}.pdf"
                    : pdfFile.FileDownloadName;

                await _audit.WriteAsync(
                    chiDinh?.IdLanKham,
                    "PRINT_DOCUMENT",
                    doiTuong: "KET_QUA_DVKT",
                    idDoiTuong: id,
                    duLieuSau: new
                    {
                        fileName = downloadName,
                        download,
                        maDvkt = chiDinh?.IdDvktNavigation?.MaDvkt,
                        tenDvkt = chiDinh?.IdDvktNavigation?.TenDvkt
                    });

                if (!download)
                {
                    pdfFile.FileDownloadName = null;
                    Response.Headers["Content-Disposition"] = $"inline; filename=\"KET_QUA_DVKT_{id}.pdf\"";
                    return pdfFile;
                }

                pdfFile.FileDownloadName = downloadName;
                return pdfFile;
            }

            return file;
        }



        // 9) XEM LỊCH SỬ THAO TÁC TRÊN 1 DVKT
        [HttpGet("logs/{idChiDinh}")]
        public async Task<IActionResult> GetLogs(long idChiDinh)
        {
            var exists = await _db.ChiDinhDvkts.AnyAsync(x => x.Id == idChiDinh);
            if (!exists)
                return NotFound("Không tìm thấy chỉ định DVKT.");

            var logs = await (
                from log in _db.DvktThucHienLogs
                join user in _db.NguoiDungs on log.IdNguoiThucHien equals user.Id into users
                from user in users.DefaultIfEmpty()
                where log.IdChiDinhDvkt == idChiDinh
                orderby log.CreatedAt descending
                select new
                {
                    log.Id,
                    log.IdChiDinhDvkt,
                    log.IdNguoiThucHien,
                    NguoiThucHien = user != null ? user.HoTen : null,
                    TenDangNhap = user != null ? user.TenDangNhap : null,
                    log.Action,
                    log.Note,
                    log.CreatedAt
                }
            )
                .ToListAsync();

            return Ok(logs);
        }
    }

    
    // DTOs GỢI Ý (BẠN DÙNG DTO SẴN CÓ THÌ CÓ THỂ BỎ QUA PHẦN NÀY)
    public class CreateKetQuaDVKTDto
    {
        public long? BacSiDocId {get;set;}
        public int? LanChup {get;set;}
        public string? KetLuanCt {get;set;}
        public string? DanDoCt {get;set;}
        public string? DiUngCt {get;set;}
        public long IdChiDinhDVKT { get; set; }
        public string? KetQuaText { get; set; }
        public string? FileUrl { get; set; }
    }

    public class CreateKetQuaChiTietDto
    {
        public long IdKetQua { get; set; }
        public long IdChiTieu { get; set; }
        public string? GiaTri { get; set; }
        public string? DanhGia { get; set; }
    }
}
