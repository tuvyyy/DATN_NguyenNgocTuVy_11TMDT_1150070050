using System.Globalization;
using System.Security.Claims;
using Clinic.Api.Data;
using Clinic.Api.Models;
using Clinic.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Controllers;

[Authorize]
[ApiController]
[Route("api/corporate-booking")]
public class CorporateBookingController : ControllerBase
{
    private const string AppointmentScheduled = "DA_DAT";
    private const string AppointmentCheckedIn = "DA_CHECKIN";
    private const string GroupOpen = "DANG_MO";
    private const string GroupSettled = "DA_QUYET_TOAN";

    private readonly DACNDbContext _db;
    private readonly ICodeGenerator _code;

    public CorporateBookingController(DACNDbContext db, ICodeGenerator code)
    {
        _db = db;
        _code = code;
    }

    // =========================================================================
    // 1. GÓI KHÁM DOANH NGHIỆP (COMBO DỊCH VỤ + CLS)
    // =========================================================================

    [HttpGet("packages")]
    public async Task<IActionResult> GetPackages()
    {
        var denied = await EnsureFeaturePermissionAsync("TIEP_DON", "xem");
        if (denied != null) return denied;

        var packages = await _db.GoiKhamDoans.AsNoTracking()
            .Where(p => p.HoatDong)
            .Include(p => p.ChiTiets).ThenInclude(c => c.IdDichVuNavigation)
            .Include(p => p.ChiTiets).ThenInclude(c => c.IdDvktNavigation)
            .OrderBy(p => p.Id)
            .ToListAsync();

        var priceDate = DateOnly.FromDateTime(ClinicClock.Today);
        var dichVuList = await _db.DichVus.AsNoTracking()
            .Where(d => d.HoatDong == true)
            .OrderBy(d => d.Ten)
            .Select(d => new
            {
                d.Id,
                d.Ma,
                d.Ten,
                donGia = _db.DichVuGia
                    .Where(g => g.IdDichVu == d.Id && g.HoatDong == true && g.NgayApDung <= priceDate && (g.NgayHetHan == null || g.NgayHetHan >= priceDate))
                    .OrderByDescending(g => g.NgayApDung).ThenByDescending(g => g.Id)
                    .Select(g => (decimal?)g.DonGia)
                    .FirstOrDefault() ?? 0m
            })
            .ToListAsync();

        var dvktList = await _db.Dvkts.AsNoTracking()
            .Where(d => d.HoatDong)
            .OrderBy(d => d.TenDvkt)
            .Select(d => new
            {
                d.Id,
                ma = d.MaDvkt,
                ten = d.TenDvkt,
                donGia = _db.DvktGia
                    .Where(g => g.IdDvkt == d.Id)
                    .OrderByDescending(g => g.TuNgay)
                    .Select(g => (decimal?)g.DonGia)
                    .FirstOrDefault() ?? 0m
            })
            .ToListAsync();

        return Ok(new
        {
            packages = packages.Select(MapPackageDto),
            catalog = new { dichVuList, dvktList }
        });
    }

    [HttpPost("packages")]
    public async Task<IActionResult> CreatePackage([FromBody] CreateCorporatePackageRequest request)
    {
        var denied = await EnsureFeaturePermissionAsync("TIEP_DON", "them");
        if (denied != null) return denied;

        var tenGoi = (request.TenGoi ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(tenGoi))
            return BadRequest(new { message = "Vui lòng nhập tên gói khám doanh nghiệp." });

        var items = request.Items ?? new List<CorporatePackageItemRequest>();
        if (items.Count == 0)
            return BadRequest(new { message = "Gói khám cần có ít nhất 1 dịch vụ khám hoặc CLS." });

        var maGoi = string.IsNullOrWhiteSpace(request.MaGoi)
            ? $"GOI_DN_{ClinicClock.Now:yyyyMMddHHmmss}"
            : request.MaGoi.Trim().ToUpperInvariant();

        if (await _db.GoiKhamDoans.AnyAsync(p => p.MaGoi == maGoi))
            return Conflict(new { message = $"Mã gói '{maGoi}' đã tồn tại." });

        var package = new GoiKhamDoan
        {
            MaGoi = maGoi,
            TenGoi = tenGoi,
            MoTa = string.IsNullOrWhiteSpace(request.MoTa) ? null : request.MoTa.Trim(),
            HoatDong = true,
            CreatedAt = ClinicClock.Now
        };

        var priceDate = DateOnly.FromDateTime(ClinicClock.Today);
        decimal computedTotal = 0m;
        foreach (var item in items)
        {
            var loai = (item.LoaiMuc ?? string.Empty).Trim().ToUpperInvariant();
            var qty = Math.Max(1, item.SoLuong);
            decimal unitPrice = item.DonGia ?? 0m;

            if (loai == "DICH_VU" && item.IdDichVu.HasValue)
            {
                if (!item.DonGia.HasValue)
                {
                    unitPrice = await _db.DichVuGia.AsNoTracking()
                        .Where(g => g.IdDichVu == item.IdDichVu.Value && g.HoatDong == true && g.NgayApDung <= priceDate && (g.NgayHetHan == null || g.NgayHetHan >= priceDate))
                        .OrderByDescending(g => g.NgayApDung).ThenByDescending(g => g.Id)
                        .Select(g => (decimal?)g.DonGia)
                        .FirstOrDefaultAsync() ?? 0m;
                }
                package.ChiTiets.Add(new GoiKhamDoanCt
                {
                    LoaiMuc = "DICH_VU",
                    IdDichVu = item.IdDichVu.Value,
                    SoLuong = qty,
                    DonGia = unitPrice,
                    GhiChu = item.GhiChu
                });
                computedTotal += unitPrice * qty;
            }
            else if (loai == "DVKT" && item.IdDvkt.HasValue)
            {
                if (!item.DonGia.HasValue)
                {
                    unitPrice = await _db.DvktGia.AsNoTracking()
                        .Where(g => g.IdDvkt == item.IdDvkt.Value)
                        .OrderByDescending(g => g.TuNgay)
                        .Select(g => (decimal?)g.DonGia)
                        .FirstOrDefaultAsync() ?? 0m;
                }
                package.ChiTiets.Add(new GoiKhamDoanCt
                {
                    LoaiMuc = "DVKT",
                    IdDvkt = item.IdDvkt.Value,
                    SoLuong = qty,
                    DonGia = unitPrice,
                    GhiChu = item.GhiChu
                });
                computedTotal += unitPrice * qty;
            }
        }

        if (package.ChiTiets.Count == 0)
            return BadRequest(new { message = "Không có mục dịch vụ/CLS hợp lệ trong gói." });

        package.GiaGoi = request.GiaGoi.HasValue && request.GiaGoi.Value > 0 ? request.GiaGoi.Value : computedTotal;

        _db.GoiKhamDoans.Add(package);
        await _db.SaveChangesAsync();

        var created = await _db.GoiKhamDoans.AsNoTracking()
            .Include(p => p.ChiTiets).ThenInclude(c => c.IdDichVuNavigation)
            .Include(p => p.ChiTiets).ThenInclude(c => c.IdDvktNavigation)
            .SingleAsync(p => p.Id == package.Id);

        return StatusCode(201, MapPackageDto(created));
    }

    [HttpDelete("packages/{id:long}")]
    public async Task<IActionResult> DeletePackage(long id)
    {
        var denied = await EnsureFeaturePermissionAsync("TIEP_DON", "sua");
        if (denied != null) return denied;

        var package = await _db.GoiKhamDoans.FirstOrDefaultAsync(p => p.Id == id);
        if (package == null) return NotFound(new { message = "Không tìm thấy gói khám." });

        package.HoatDong = false;
        package.UpdatedAt = ClinicClock.Now;
        await _db.SaveChangesAsync();
        return Ok(new { message = "Đã ẩn gói khám doanh nghiệp." });
    }

    // =========================================================================
    // 2. QUẢN LÝ ĐOÀN KHÁM & IMPORT EXCEL HÀNG LOẠT + TỰ CHIA KHUNG GIỜ
    // =========================================================================

    [HttpGet("groups")]
    public async Task<IActionResult> GetGroups()
    {
        var denied = await EnsureFeaturePermissionAsync("TIEP_DON", "xem");
        if (denied != null) return denied;

        var groups = await _db.DoanKhams.AsNoTracking()
            .Include(g => g.IdGoiMacDinhNavigation)
            .Include(g => g.IdHoaDonTongNavigation)
            .Include(g => g.DatLiches).ThenInclude(d => d.IdGoiKhamDoanNavigation)
            .OrderByDescending(g => g.NgayKham)
            .ThenByDescending(g => g.Id)
            .ToListAsync();

        var result = groups.Select(g =>
        {
            var activeBookings = g.DatLiches.Where(d => d.Active != false).ToList();
            var checkedIn = activeBookings.Where(d => NormalizeStatus(d.TrangThai) == AppointmentCheckedIn).ToList();
            var estimatedTotal = checkedIn.Sum(d => d.IdGoiKhamDoanNavigation?.GiaGoi ?? g.IdGoiMacDinhNavigation?.GiaGoi ?? 0m);

            return new
            {
                g.Id,
                g.MaDoan,
                g.TenCongTy,
                g.MaSoThue,
                g.NguoiLienHe,
                g.SdtLienHe,
                g.EmailLienHe,
                g.NgayKham,
                gioBatDau = g.GioBatDau.ToString("HH:mm"),
                g.SoNguoiMoiKhung,
                g.ThoiLuongKhungPhut,
                g.IdGoiMacDinh,
                tenGoiMacDinh = g.IdGoiMacDinhNavigation?.TenGoi,
                giaGoiMacDinh = g.IdGoiMacDinhNavigation?.GiaGoi ?? 0m,
                g.TrangThai,
                g.GhiChu,
                totalBooked = activeBookings.Count,
                checkedInCount = checkedIn.Count,
                pendingCount = activeBookings.Count - checkedIn.Count,
                estimatedTotal,
                idHoaDonTong = g.IdHoaDonTong,
                maHoaDonTong = g.IdHoaDonTongNavigation?.MaHd,
                tongTienHoaDon = g.IdHoaDonTongNavigation?.TongTien
            };
        });

        return Ok(new { items = result });
    }

    [HttpPost("groups")]
    public async Task<IActionResult> CreateGroup([FromBody] CreateCorporateGroupRequest request)
    {
        var denied = await EnsureFeaturePermissionAsync("TIEP_DON", "them");
        if (denied != null) return denied;

        var actorId = GetCurrentUserId();
        if (actorId is null or <= 0) return Unauthorized();

        var tenCongTy = (request.TenCongTy ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(tenCongTy))
            return BadRequest(new { message = "Vui lòng nhập tên công ty / doanh nghiệp." });

        var ngayKham = request.NgayKham ?? DateOnly.FromDateTime(ClinicClock.Today);
        var gioBatDau = TimeOnly.TryParse(request.GioBatDau, out var parsedTime) ? parsedTime : new TimeOnly(7, 30);
        var slotSize = Math.Clamp(request.SoNguoiMoiKhung ?? 20, 1, 200);
        var slotMinutes = Math.Clamp(request.ThoiLuongKhungPhut ?? 60, 15, 240);

        long? defaultPackageId = request.IdGoiMacDinh;
        if (!defaultPackageId.HasValue)
        {
            defaultPackageId = await _db.GoiKhamDoans.AsNoTracking()
                .Where(p => p.HoatDong)
                .OrderBy(p => p.Id)
                .Select(p => (long?)p.Id)
                .FirstOrDefaultAsync();
        }

        var maDoan = $"DN-{ClinicClock.Now:yyyyMMdd}-{Guid.NewGuid().ToString("N")[..6].ToUpperInvariant()}";

        var group = new DoanKham
        {
            MaDoan = maDoan,
            TenCongTy = tenCongTy,
            MaSoThue = TrimOrNull(request.MaSoThue),
            NguoiLienHe = TrimOrNull(request.NguoiLienHe),
            SdtLienHe = TrimOrNull(request.SdtLienHe),
            EmailLienHe = TrimOrNull(request.EmailLienHe),
            NgayKham = ngayKham,
            GioBatDau = gioBatDau,
            SoNguoiMoiKhung = slotSize,
            ThoiLuongKhungPhut = slotMinutes,
            IdGoiMacDinh = defaultPackageId,
            TrangThai = GroupOpen,
            GhiChu = TrimOrNull(request.GhiChu),
            IdNguoiTao = actorId,
            CreatedAt = ClinicClock.Now
        };

        _db.DoanKhams.Add(group);
        await _db.SaveChangesAsync();

        return StatusCode(201, new { group.Id, group.MaDoan, group.TenCongTy });
    }

    [HttpGet("groups/{id:long}")]
    public async Task<IActionResult> GetGroupDetail(long id)
    {
        var denied = await EnsureFeaturePermissionAsync("TIEP_DON", "xem");
        if (denied != null) return denied;

        var group = await _db.DoanKhams.AsNoTracking()
            .Include(g => g.IdGoiMacDinhNavigation)
            .Include(g => g.IdHoaDonTongNavigation)
            .Include(g => g.DatLiches).ThenInclude(d => d.IdBenhNhanNavigation)
            .Include(g => g.DatLiches).ThenInclude(d => d.IdGoiKhamDoanNavigation)
            .Include(g => g.DatLiches).ThenInclude(d => d.LanKhams).ThenInclude(l => l.IdHoSoNavigation)
            .Include(g => g.DatLiches).ThenInclude(d => d.LanKhams).ThenInclude(l => l.IdPhongNavigation)
            .FirstOrDefaultAsync(g => g.Id == id);

        if (group == null) return NotFound(new { message = "Không tìm thấy đoàn khám." });

        var members = group.DatLiches
            .Where(d => d.Active != false)
            .OrderBy(d => d.GioBatDau)
            .ThenBy(d => d.Id)
            .Select(d =>
            {
                var patient = d.IdBenhNhanNavigation;
                var pkg = d.IdGoiKhamDoanNavigation ?? group.IdGoiMacDinhNavigation;
                var visit = d.LanKhams.OrderBy(l => l.Id).FirstOrDefault();
                var checkedIn = NormalizeStatus(d.TrangThai) == AppointmentCheckedIn;

                return new
                {
                    appointmentId = d.Id,
                    d.MaDatLich,
                    d.Ngay,
                    gioBatDau = d.GioBatDau.ToString("HH:mm"),
                    gioKetThuc = d.GioKetThuc?.ToString("HH:mm"),
                    trangThai = checkedIn ? AppointmentCheckedIn : AppointmentScheduled,
                    canCheckIn = !checkedIn && group.TrangThai != GroupSettled,
                    goiKham = pkg == null ? null : new { pkg.Id, pkg.MaGoi, pkg.TenGoi, pkg.GiaGoi },
                    benhNhan = patient == null ? null : new
                    {
                        patient.Id,
                        patient.MaBn,
                        patient.HoTen,
                        patient.NgaySinh,
                        patient.GioiTinh,
                        patient.Cccd,
                        patient.SoDienThoai,
                        patient.Email
                    },
                    idHoSo = visit?.IdHoSo,
                    maHs = visit?.IdHoSoNavigation?.MaHs,
                    phongKham = visit?.IdPhongNavigation?.TenPhong,
                    qrPayload = d.MaDatLich
                };
            })
            .ToList();

        var slotSummary = members
            .GroupBy(m => $"{m.gioBatDau} - {m.gioKetThuc}")
            .Select(g => new
            {
                slot = g.Key,
                total = g.Count(),
                checkedIn = g.Count(x => x.trangThai == AppointmentCheckedIn)
            })
            .ToList();

        return Ok(new
        {
            group = new
            {
                group.Id,
                group.MaDoan,
                group.TenCongTy,
                group.MaSoThue,
                group.NguoiLienHe,
                group.SdtLienHe,
                group.EmailLienHe,
                group.NgayKham,
                gioBatDau = group.GioBatDau.ToString("HH:mm"),
                group.SoNguoiMoiKhung,
                group.ThoiLuongKhungPhut,
                group.IdGoiMacDinh,
                tenGoiMacDinh = group.IdGoiMacDinhNavigation?.TenGoi,
                giaGoiMacDinh = group.IdGoiMacDinhNavigation?.GiaGoi ?? 0m,
                group.TrangThai,
                group.GhiChu,
                idHoaDonTong = group.IdHoaDonTong,
                maHoaDonTong = group.IdHoaDonTongNavigation?.MaHd,
                tongTienHoaDon = group.IdHoaDonTongNavigation?.TongTien,
                ngayThanhToan = group.IdHoaDonTongNavigation?.NgayThanhToan
            },
            slotSummary,
            members
        });
    }

    [HttpPost("groups/{id:long}/import")]
    public async Task<IActionResult> ImportEmployees(long id, [FromBody] ImportCorporateEmployeesRequest request)
    {
        var denied = await EnsureFeaturePermissionAsync("TIEP_DON", "them");
        if (denied != null) return denied;

        var actorId = GetCurrentUserId();
        if (actorId is null or <= 0) return Unauthorized();

        var group = await _db.DoanKhams
            .Include(g => g.DatLiches)
            .FirstOrDefaultAsync(g => g.Id == id);
        if (group == null) return NotFound(new { message = "Không tìm thấy đoàn khám." });

        if (group.TrangThai == GroupSettled)
            return Conflict(new { message = "Đoàn khám đã quyết toán, không thể thêm nhân viên." });

        var rows = request.Employees ?? new List<CorporateEmployeeImportRow>();
        if (rows.Count == 0)
            return BadRequest(new { message = "Danh sách nhân viên nhập vào đang trống." });

        var packages = await _db.GoiKhamDoans.AsNoTracking()
            .Where(p => p.HoatDong)
            .ToListAsync();
        var pkgByCode = packages.ToDictionary(p => p.MaGoi, StringComparer.OrdinalIgnoreCase);
        var pkgById = packages.ToDictionary(p => p.Id);

        var existingPatientIdsInGroup = group.DatLiches
            .Where(d => d.Active != false && d.IdBenhNhan.HasValue)
            .Select(d => d.IdBenhNhan!.Value)
            .ToHashSet();

        int currentSlotPosition = group.DatLiches.Count(d => d.Active != false);
        int importedCount = 0;
        int reusedPatientCount = 0;
        int newPatientCount = 0;
        int skippedDuplicateCount = 0;
        var errors = new List<string>();
        var now = ClinicClock.Now;

        for (int i = 0; i < rows.Count; i++)
        {
            var row = rows[i];
            var hoTen = (row.HoTen ?? string.Empty).Trim();
            if (string.IsNullOrWhiteSpace(hoTen))
            {
                errors.Add($"Dòng {i + 1}: thiếu họ tên.");
                continue;
            }

            var cccd = NormalizeDigits(row.Cccd);
            var phone = NormalizeDigits(row.SoDienThoai);
            var email = TrimOrNull(row.Email);
            var gioiTinh = NormalizeGender(row.GioiTinh);
            var ngaySinh = ParseDateOnly(row.NgaySinh);

            // 1. Tự kiểm tra trùng theo CCCD -> hoặc SĐT + Họ tên
            BenhNhan? patient = null;
            if (!string.IsNullOrEmpty(cccd))
            {
                patient = await _db.BenhNhans.FirstOrDefaultAsync(p => p.Cccd == cccd);
            }
            if (patient == null && !string.IsNullOrEmpty(phone))
            {
                patient = await _db.BenhNhans.FirstOrDefaultAsync(p =>
                    p.SoDienThoai == phone && p.HoTen != null && p.HoTen.ToLower() == hoTen.ToLower());
            }

            if (patient != null)
            {
                reusedPatientCount++;
            }
            else
            {
                patient = new BenhNhan
                {
                    MaBn = $"BN-{now:yyyyMMdd}-{Guid.NewGuid().ToString("N")[..6].ToUpperInvariant()}",
                    HoTen = hoTen,
                    NgaySinh = ngaySinh,
                    GioiTinh = gioiTinh,
                    Cccd = string.IsNullOrEmpty(cccd) ? null : cccd,
                    SoDienThoai = string.IsNullOrEmpty(phone) ? null : phone,
                    Email = email,
                    GhiChuDinhDanh = $"Khám đoàn: {group.TenCongTy}",
                    CreatedAt = now,
                    UpdatedAt = now
                };
                _db.BenhNhans.Add(patient);
                await _db.SaveChangesAsync();
                newPatientCount++;
            }

            // Bỏ qua nếu bệnh nhân đã có lịch trong đoàn này
            if (existingPatientIdsInGroup.Contains(patient.Id))
            {
                skippedDuplicateCount++;
                continue;
            }

            // 2. Xác định gói khám của nhân viên
            long? packageId = group.IdGoiMacDinh;
            if (row.IdGoiKhamDoan.HasValue && pkgById.ContainsKey(row.IdGoiKhamDoan.Value))
            {
                packageId = row.IdGoiKhamDoan.Value;
            }
            else if (!string.IsNullOrWhiteSpace(row.MaGoi) && pkgByCode.TryGetValue(row.MaGoi.Trim(), out var matchedPkg))
            {
                packageId = matchedPkg.Id;
            }

            // 3. Tự chia khung giờ (auto-slot)
            int slotIndex = currentSlotPosition / Math.Max(1, group.SoNguoiMoiKhung);
            var startTime = group.GioBatDau.AddMinutes(slotIndex * group.ThoiLuongKhungPhut);
            var endTime = startTime.AddMinutes(group.ThoiLuongKhungPhut);
            currentSlotPosition++;

            var booking = new DatLich
            {
                MaDatLich = $"LD-{group.Id}-{Guid.NewGuid().ToString("N")[..8].ToUpperInvariant()}",
                IdBenhNhan = patient.Id,
                IdDoanKham = group.Id,
                IdGoiKhamDoan = packageId,
                Ngay = group.NgayKham,
                GioBatDau = startTime,
                GioKetThuc = endTime,
                TrangThai = AppointmentScheduled,
                IdNguoiTao = actorId,
                GhiChu = TrimOrNull(row.BoPhan) is { } bp ? $"Bộ phận: {bp}" : $"Đoàn {group.TenCongTy}",
                Active = true,
                CreatedAt = now,
                UpdatedAt = now
            };

            _db.DatLiches.Add(booking);
            existingPatientIdsInGroup.Add(patient.Id);
            importedCount++;
        }

        await _db.SaveChangesAsync();

        return Ok(new
        {
            message = $"Đã nhập {importedCount} lịch hẹn (tạo mới {newPatientCount} BN, tái sử dụng {reusedPatientCount} BN, bỏ qua {skippedDuplicateCount} trùng).",
            importedCount,
            newPatientCount,
            reusedPatientCount,
            skippedDuplicateCount,
            errors
        });
    }

    // =========================================================================
    // 3. CHECK-IN SIÊU TỐC 1 CHẠM / QUÉT QR / CCCD + GÁN GÓI + CHIA PHÒNG ĐỀU
    // =========================================================================

    [HttpPost("groups/{id:long}/quick-checkin")]
    public async Task<IActionResult> QuickCheckIn(long id, [FromBody] QuickCorporateCheckInRequest request)
    {
        var denied = await EnsureFeaturePermissionAsync("TIEP_DON", "them");
        if (denied != null) return denied;

        var actorId = GetCurrentUserId();
        if (actorId is null or <= 0) return Unauthorized();

        await using var tx = await _db.Database.BeginTransactionAsync();
        if (!await EncounterWriteLock.TryAcquireAsync(_db, HttpContext.RequestAborted))
            return Conflict(new { message = "Hệ thống đang tiếp đón. Vui lòng thử lại." });

        var group = await _db.DoanKhams
            .Include(g => g.IdGoiMacDinhNavigation).ThenInclude(p => p!.ChiTiets)
            .Include(g => g.DatLiches).ThenInclude(d => d.IdBenhNhanNavigation)
            .Include(g => g.DatLiches).ThenInclude(d => d.IdGoiKhamDoanNavigation).ThenInclude(p => p!.ChiTiets)
            .FirstOrDefaultAsync(g => g.Id == id);

        if (group == null) return NotFound(new { message = "Không tìm thấy đoàn khám." });
        if (group.TrangThai == GroupSettled)
            return Conflict(new { message = "Đoàn khám đã quyết toán, không thể check-in thêm." });

        var candidates = group.DatLiches.Where(d => d.Active != false).ToList();
        List<DatLich> targets;

        if (request.CheckInAll == true)
        {
            targets = candidates.Where(d => NormalizeStatus(d.TrangThai) != AppointmentCheckedIn).ToList();
        }
        else if (request.AppointmentId.HasValue)
        {
            var one = candidates.FirstOrDefault(d => d.Id == request.AppointmentId.Value);
            if (one == null) return NotFound(new { message = "Không tìm thấy lịch hẹn trong đoàn." });
            if (NormalizeStatus(one.TrangThai) == AppointmentCheckedIn)
                return Conflict(new { message = "Nhân viên này đã check-in rồi." });
            targets = new List<DatLich> { one };
        }
        else if (!string.IsNullOrWhiteSpace(request.CodeOrCccd))
        {
            var key = request.CodeOrCccd.Trim();
            var one = candidates.FirstOrDefault(d =>
                string.Equals(d.MaDatLich, key, StringComparison.OrdinalIgnoreCase) ||
                string.Equals(d.IdBenhNhanNavigation?.Cccd, key, StringComparison.OrdinalIgnoreCase) ||
                string.Equals(d.IdBenhNhanNavigation?.MaBn, key, StringComparison.OrdinalIgnoreCase) ||
                string.Equals(d.IdBenhNhanNavigation?.SoDienThoai, key, StringComparison.OrdinalIgnoreCase));

            if (one == null)
                return NotFound(new { message = $"Không tìm thấy mã/CCCD '{key}' trong danh sách đoàn." });
            if (NormalizeStatus(one.TrangThai) == AppointmentCheckedIn)
                return Conflict(new { message = $"{one.IdBenhNhanNavigation?.HoTen} đã check-in trước đó rồi." });
            targets = new List<DatLich> { one };
        }
        else
        {
            return BadRequest(new { message = "Vui lòng chọn nhân viên, quét mã QR/CCCD hoặc chọn Check-in cả đoàn." });
        }

        if (targets.Count == 0)
            return Ok(new { message = "Tất cả nhân viên trong đoàn đều đã check-in.", checkedInCount = 0, results = Array.Empty<object>() });

        // Lấy danh sách phòng khám đang hoạt động để chia đều tải
        var activeRooms = await _db.PhongKhams.AsNoTracking()
            .Where(r => r.HoatDong == true)
            .OrderBy(r => r.Id)
            .ToListAsync();

        var todayStart = ClinicClock.Today;
        var todayEnd = todayStart.AddDays(1);
        var ids = targets.Where(t => t.IdBenhNhanNavigation != null).Select(t => t.IdBenhNhanNavigation!.Id).ToArray();
        if (ids.Distinct().Count() != ids.Length)
            return Conflict(new { message = "Danh sách có người bệnh lặp lại. Vui lòng kiểm tra lịch hẹn." });
        var status = HttpContext.RequestServices.GetRequiredService<IHoSoTrangThaiService>();
        var records = await _db.HoSoBenhAns.AsNoTracking()
            .Where(h => ids.Contains(h.IdBenhNhan!.Value) && h.NgayTao < todayEnd)
            .Select(h => new { h.IdBenhNhan, h.NgayTao, h.TrangThai, h.MaHs }).ToListAsync();
        var active = records.FirstOrDefault(h => status.IsActiveReceptionFlow(h.TrangThai));
        if (active != null)
            return Conflict(new { state = "ACTIVE_ENCOUNTER_EXISTS", message = $"Hồ sơ {active.MaHs} vẫn đang hoạt động. Vui lòng xử lý trước khi check-in." });
        var repeats = records.Where(h => h.NgayTao >= todayStart && status.IsClosedOrCompleted(h.TrangThai))
            .Select(h => h.IdBenhNhan).ToHashSet();
        if (repeats.Count > 0)
        {
            if (!await new ClinicPolicy(_db).AllowRepeat(todayStart))
                return Conflict(new { state = "ADDITIONAL_VISIT_DISABLED", ma = "CS01_TAT", message = ClinicPolicy.Disabled });
            if (targets.Count != 1 || string.IsNullOrWhiteSpace(request.LyDoTaoThemLuotTrongNgay))
                return Conflict(new { state = "NEED_ADDITIONAL_VISIT_REASON", ma = "CS01_THIEU_LY_DO",
                    message = targets.Count == 1 ? ClinicPolicy.MissingReason : "Có người đã khám xong hôm nay. Hãy check-in riêng từng người để ghi lý do." });
        }
        var roomCounts = await _db.LanKhams.AsNoTracking()
            .Where(l => l.IdPhong.HasValue && l.CreatedAt >= todayStart && l.CreatedAt < todayEnd)
            .GroupBy(l => l.IdPhong!.Value)
            .Select(g => new { RoomId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.RoomId, x => x.Count);

        var roomLoads = activeRooms.ToDictionary(r => r.Id, r => roomCounts.GetValueOrDefault(r.Id, 0));

        // Lấy khu/quầy tiếp đón mặc định nếu có
        var defaultArea = await _db.KhuTiepDons.AsNoTracking().Where(k => k.HoatDong == true).OrderBy(k => k.Id).FirstOrDefaultAsync();
        var defaultCounter = defaultArea == null
            ? null
            : await _db.QuayTiepDons.AsNoTracking().Where(q => q.IdKhuTiepDon == defaultArea.Id && q.HoatDong == true).OrderBy(q => q.ThuTu).FirstOrDefaultAsync();

        var now = ClinicClock.Now;
        var results = new List<object>();

        foreach (var booking in targets)
        {
            var patient = booking.IdBenhNhanNavigation;
            if (patient == null) continue;

            // Chọn phòng ít lượt nhất trong ngày
            PhongKham? chosenRoom = null;
            if (activeRooms.Count > 0)
            {
                var minRoomId = roomLoads.OrderBy(kv => kv.Value).ThenBy(kv => kv.Key).First().Key;
                chosenRoom = activeRooms.First(r => r.Id == minRoomId);
                roomLoads[minRoomId]++;
            }

            var pkg = booking.IdGoiKhamDoanNavigation ?? group.IdGoiMacDinhNavigation;
            var maHs = $"HS-{now:yyyyMMdd}-{Guid.NewGuid().ToString("N")[..6].ToUpperInvariant()}";

            var hoSo = new HoSoBenhAn
            {
                IdBenhNhan = patient.Id,
                IdDoanKham = group.Id,
                MaHs = maHs,
                NgayTao = now,
                IdNguoiTao = actorId,
                IdKhuTiepDon = defaultArea?.Id,
                IdQuayTiepDon = defaultCounter?.Id,
                TrangThai = "DANG_KHAM",
                GhiChu = $"Khám đoàn: {group.TenCongTy} ({group.MaDoan}) · Đối tượng: Hợp đồng công ty"
                    + (repeats.Contains(patient.Id) ? $" · Lý do khám lại: {request.LyDoTaoThemLuotTrongNgay!.Trim()}" : ""),
                UpdatedAt = now
            };
            _db.HoSoBenhAns.Add(hoSo);
            await _db.SaveChangesAsync();

            var lanKham = new LanKham
            {
                IdHoSo = hoSo.Id,
                IdBenhNhan = patient.Id,
                IdDatLich = booking.Id,
                IdTiepDon = actorId,
                IdPhong = chosenRoom?.Id,
                ThoiGianBatDau = now,
                LyDo = $"Khám sức khỏe doanh nghiệp - {group.TenCongTy}",
                GhiChu = pkg != null ? $"Gói: {pkg.TenGoi} ({pkg.MaGoi}) · Hợp đồng công ty" : "Hợp đồng công ty",
                TrangThai = "CHO_KHAM",
                CreatedAt = now,
                UpdatedAt = now
            };
            _db.LanKhams.Add(lanKham);
            await _db.SaveChangesAsync();

            int serviceCount = 0;
            int clsCount = 0;
            if (pkg != null)
            {
                foreach (var item in pkg.ChiTiets)
                {
                    if (item.LoaiMuc == "DICH_VU" && item.IdDichVu.HasValue)
                    {
                        _db.LanKhamDichVus.Add(new LanKhamDichVu
                        {
                            IdLanKham = lanKham.Id,
                            IdDichVu = item.IdDichVu.Value,
                            SoLuong = item.SoLuong,
                            DonGia = item.DonGia,
                            TrangThaiThucHien = "CHO_THUC_HIEN",
                            GhiChu = $"Gói {pkg.MaGoi} - Hợp đồng công ty"
                        });
                        serviceCount++;
                    }
                    else if (item.LoaiMuc == "DVKT" && item.IdDvkt.HasValue)
                    {
                        _db.ChiDinhDvkts.Add(new ChiDinhDvkt
                        {
                            IdLanKham = lanKham.Id,
                            IdDvkt = item.IdDvkt.Value,
                            SoLuong = item.SoLuong,
                            TrangThai = "CHO_THUC_HIEN",
                            GhiChu = $"Gói {pkg.MaGoi} - Hợp đồng công ty",
                            CreatedAt = now
                        });
                        clsCount++;
                    }
                }
            }

            booking.TrangThai = AppointmentCheckedIn;
            booking.IdPhong = chosenRoom?.Id;
            booking.IdNguoiCapNhat = actorId;
            booking.UpdatedAt = now;

            await _db.SaveChangesAsync();

            results.Add(new
            {
                appointmentId = booking.Id,
                booking.MaDatLich,
                hoTen = patient.HoTen,
                maBn = patient.MaBn,
                idHoSo = hoSo.Id,
                maHs = hoSo.MaHs,
                phongKham = chosenRoom?.TenPhong ?? "Chưa phân phòng",
                tenGoi = pkg?.TenGoi,
                serviceCount,
                clsCount
            });
        }

        await tx.CommitAsync();
        return Ok(new
        {
            message = results.Count == 1
                ? $"Check-in thành công cho {targets[0].IdBenhNhanNavigation?.HoTen}."
                : $"Đã check-in nhanh {results.Count} nhân viên và tự động gán gói khám.",
            checkedInCount = results.Count,
            results
        });
    }

    // =========================================================================
    // 4. GỘP THANH TOÁN CÔNG NỢ & XUẤT HÓA ĐƠN TỔNG CÔNG TY
    // =========================================================================

    [HttpGet("groups/{id:long}/billing")]
    public async Task<IActionResult> GetCorporateBilling(long id)
    {
        var denied = await EnsureBillingPermissionAsync("xem");
        if (denied != null) return denied;

        var group = await _db.DoanKhams.AsNoTracking()
            .Include(g => g.IdGoiMacDinhNavigation)
            .Include(g => g.IdHoaDonTongNavigation)
            .Include(g => g.DatLiches).ThenInclude(d => d.IdBenhNhanNavigation)
            .Include(g => g.DatLiches).ThenInclude(d => d.IdGoiKhamDoanNavigation)
            .Include(g => g.DatLiches).ThenInclude(d => d.LanKhams).ThenInclude(l => l.IdHoSoNavigation)
            .Include(g => g.DatLiches).ThenInclude(d => d.LanKhams).ThenInclude(l => l.LanKhamDichVus)
            .Include(g => g.DatLiches).ThenInclude(d => d.LanKhams).ThenInclude(l => l.ChiDinhDvkts)
            .FirstOrDefaultAsync(g => g.Id == id);

        if (group == null) return NotFound(new { message = "Không tìm thấy đoàn khám." });

        var checkedInBookings = group.DatLiches
            .Where(d => d.Active != false && NormalizeStatus(d.TrangThai) == AppointmentCheckedIn)
            .OrderBy(d => d.Id)
            .ToList();

        var lines = checkedInBookings.Select(d =>
        {
            var pkg = d.IdGoiKhamDoanNavigation ?? group.IdGoiMacDinhNavigation;
            var visit = d.LanKhams.OrderBy(l => l.Id).FirstOrDefault();
            var amount = pkg?.GiaGoi ?? 0m;

            return new
            {
                appointmentId = d.Id,
                d.MaDatLich,
                maBn = d.IdBenhNhanNavigation?.MaBn,
                hoTen = d.IdBenhNhanNavigation?.HoTen,
                cccd = d.IdBenhNhanNavigation?.Cccd,
                maHs = visit?.IdHoSoNavigation?.MaHs,
                tenGoi = pkg?.TenGoi ?? "Chưa gắn gói",
                soDichVu = visit?.LanKhamDichVus.Count ?? 0,
                soCls = visit?.ChiDinhDvkts.Count ?? 0,
                thanhTien = amount
            };
        }).ToList();

        var totalBooked = group.DatLiches.Count(d => d.Active != false);
        var grandTotal = lines.Sum(l => l.thanhTien);

        return Ok(new
        {
            group = new
            {
                group.Id,
                group.MaDoan,
                group.TenCongTy,
                group.MaSoThue,
                group.NguoiLienHe,
                group.SdtLienHe,
                group.NgayKham,
                group.TrangThai
            },
            summary = new
            {
                totalBooked,
                checkedInCount = lines.Count,
                notArrivedCount = totalBooked - lines.Count,
                grandTotal
            },
            invoice = group.IdHoaDonTongNavigation == null ? null : new
            {
                group.IdHoaDonTongNavigation.Id,
                group.IdHoaDonTongNavigation.MaHd,
                group.IdHoaDonTongNavigation.HinhThucTt,
                group.IdHoaDonTongNavigation.TongTien,
                group.IdHoaDonTongNavigation.TrangThai,
                group.IdHoaDonTongNavigation.NgayTao,
                group.IdHoaDonTongNavigation.NgayThanhToan,
                group.IdHoaDonTongNavigation.GhiChu
            },
            lines
        });
    }

    [HttpPost("groups/{id:long}/settle")]
    public async Task<IActionResult> SettleCorporateBilling(long id, [FromBody] SettleCorporateBillingRequest request)
    {
        var denied = await EnsureBillingPermissionAsync("them");
        if (denied != null) return denied;

        var actorId = GetCurrentUserId();
        if (actorId is null or <= 0) return Unauthorized();

        var group = await _db.DoanKhams
            .Include(g => g.IdGoiMacDinhNavigation)
            .Include(g => g.DatLiches).ThenInclude(d => d.IdBenhNhanNavigation)
            .Include(g => g.DatLiches).ThenInclude(d => d.IdGoiKhamDoanNavigation)
            .Include(g => g.DatLiches).ThenInclude(d => d.LanKhams)
            .FirstOrDefaultAsync(g => g.Id == id);

        if (group == null) return NotFound(new { message = "Không tìm thấy đoàn khám." });
        if (group.TrangThai == GroupSettled || group.IdHoaDonTong.HasValue)
            return Conflict(new { message = "Đoàn khám này đã được quyết toán trước đó." });

        var checkedInBookings = group.DatLiches
            .Where(d => d.Active != false && NormalizeStatus(d.TrangThai) == AppointmentCheckedIn)
            .OrderBy(d => d.Id)
            .ToList();

        if (checkedInBookings.Count == 0)
            return BadRequest(new { message = "Chưa có nhân viên nào check-in để quyết toán." });

        var now = ClinicClock.Now;
        var discount = Math.Max(0m, request.GiamGia ?? 0m);
        decimal subtotal = 0m;

        var details = new List<ChiTietHoaDon>();
        foreach (var booking in checkedInBookings)
        {
            var pkg = booking.IdGoiKhamDoanNavigation ?? group.IdGoiMacDinhNavigation;
            var price = pkg?.GiaGoi ?? 0m;
            subtotal += price;

            details.Add(new ChiTietHoaDon
            {
                LoaiThamChieu = "KHAM_DOAN",
                IdThamChieu = booking.Id,
                MoTa = $"{booking.IdBenhNhanNavigation?.HoTen} ({booking.IdBenhNhanNavigation?.MaBn}) - {pkg?.TenGoi ?? "Khám đoàn"}",
                SoLuong = 1,
                DonGia = price,
                ThanhTien = price,
                ThueVat = 0m
            });
        }

        var grandTotal = Math.Max(0m, subtotal - discount);
        var firstVisit = checkedInBookings.SelectMany(b => b.LanKhams).FirstOrDefault();

        var hoaDon = new HoaDon
        {
            MaHd = _code.GenMa("HDDN"),
            IdDoanKham = group.Id,
            IdBenhNhan = checkedInBookings[0].IdBenhNhan,
            IdLanKham = firstVisit?.Id,
            IdThuNgan = actorId,
            LoaiHoaDon = "KHAM_DOAN",
            HinhThucTt = string.IsNullOrWhiteSpace(request.HinhThucTt) ? "CHUYEN_KHOAN" : request.HinhThucTt.Trim().ToUpperInvariant(),
            TongTienTruoc = subtotal,
            GiamGia = discount,
            ThueVat = 0m,
            TongTien = grandTotal,
            TrangThai = "DA_THANH_TOAN",
            NgayTao = now,
            NgayThanhToan = now,
            GhiChu = $"Quyết toán khám đoàn: {group.TenCongTy} ({group.MaDoan}) - {checkedInBookings.Count} nhân viên. {request.GhiChu}".Trim(),
            ChiTietHoaDons = details
        };

        _db.HoaDons.Add(hoaDon);
        await _db.SaveChangesAsync();

        group.IdHoaDonTong = hoaDon.Id;
        group.TrangThai = GroupSettled;
        group.UpdatedAt = now;
        await _db.SaveChangesAsync();

        return StatusCode(201, new
        {
            message = $"Đã xuất hóa đơn tổng {hoaDon.MaHd} cho {group.TenCongTy}.",
            invoice = new
            {
                hoaDon.Id,
                hoaDon.MaHd,
                hoaDon.HinhThucTt,
                hoaDon.TongTienTruoc,
                hoaDon.GiamGia,
                hoaDon.TongTien,
                hoaDon.TrangThai,
                hoaDon.NgayThanhToan,
                soNhanVien = checkedInBookings.Count
            }
        });
    }

    // =========================================================================
    // HELPERS & PERMISSIONS
    // =========================================================================

    private static object MapPackageDto(GoiKhamDoan p) => new
    {
        p.Id,
        p.MaGoi,
        p.TenGoi,
        p.MoTa,
        p.GiaGoi,
        items = p.ChiTiets.OrderBy(c => c.LoaiMuc).ThenBy(c => c.Id).Select(c => new
        {
            c.Id,
            c.LoaiMuc,
            c.IdDichVu,
            c.IdDvkt,
            ma = c.LoaiMuc == "DICH_VU" ? c.IdDichVuNavigation?.Ma : c.IdDvktNavigation?.MaDvkt,
            ten = c.LoaiMuc == "DICH_VU" ? c.IdDichVuNavigation?.Ten : c.IdDvktNavigation?.TenDvkt,
            c.SoLuong,
            c.DonGia
        })
    };

    private long? GetCurrentUserId()
    {
        var raw = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("sub");
        return long.TryParse(raw, out var id) ? id : null;
    }

    private async Task<IActionResult?> EnsureFeaturePermissionAsync(string featureCode, string action)
    {
        var userId = GetCurrentUserId();
        if (userId is null or <= 0) return Unauthorized();

        var isAdmin = User.IsInRole("ADMIN") || User.IsInRole("Admin") || await _db.NguoiDungVaiTros.AsNoTracking()
            .AnyAsync(uv => uv.IdNguoiDung == userId.Value && uv.IdVaiTroNavigation != null &&
                uv.IdVaiTroNavigation.Ten.ToUpper() == "ADMIN");
        if (isAdmin) return null;

        var permissions = await _db.NguoiDungVaiTros.AsNoTracking()
            .Where(uv => uv.IdNguoiDung == userId.Value && uv.IdVaiTroNavigation != null)
            .SelectMany(uv => uv.IdVaiTroNavigation!.VaiTroQuyens)
            .Where(vq => vq.IdQuyenNavigation != null &&
                vq.IdQuyenNavigation.IdChucNangNavigation != null &&
                vq.IdQuyenNavigation.IdChucNangNavigation.MaChucNang == featureCode)
            .Select(vq => vq.IdQuyenNavigation!)
            .ToListAsync();

        var hasPerm = action switch
        {
            "xem" => permissions.Any(q => q.Xem == true),
            "them" => permissions.Any(q => q.Them == true),
            "sua" => permissions.Any(q => q.Sua == true),
            "xoa" => permissions.Any(q => q.Xoa == true),
            _ => false
        };

        return hasPerm ? null : StatusCode(403, new { message = "Bạn không có quyền thực hiện thao tác này." });
    }

    private async Task<IActionResult?> EnsureBillingPermissionAsync(string action)
    {
        var reception = await EnsureFeaturePermissionAsync("TIEP_DON", action);
        if (reception == null) return null;
        return await EnsureFeaturePermissionAsync("THU_NGAN", action);
    }

    private static string NormalizeStatus(string? value) => (value ?? string.Empty).Trim().ToUpperInvariant();
    private static string? TrimOrNull(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    private static string NormalizeDigits(string? value) => string.IsNullOrWhiteSpace(value)
        ? string.Empty
        : new string(value.Where(char.IsDigit).ToArray());

    private static string NormalizeGender(string? raw)
    {
        var s = (raw ?? string.Empty).Trim().ToLowerInvariant();
        if (s is "nam" or "m" or "male" or "1") return "Nam";
        if (s is "nữ" or "nu" or "f" or "female" or "0") return "Nữ";
        return "Khác";
    }

    private static DateOnly? ParseDateOnly(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        var s = raw.Trim();
        string[] formats = ["yyyy-MM-dd", "dd/MM/yyyy", "d/M/yyyy", "dd-MM-yyyy", "yyyy/MM/dd"];
        if (DateOnly.TryParseExact(s, formats, CultureInfo.InvariantCulture, DateTimeStyles.None, out var d))
            return d;
        if (DateOnly.TryParse(s, out var d2)) return d2;
        return null;
    }
}

public class CreateCorporatePackageRequest
{
    public string? MaGoi { get; set; }
    public string TenGoi { get; set; } = string.Empty;
    public string? MoTa { get; set; }
    public decimal? GiaGoi { get; set; }
    public List<CorporatePackageItemRequest> Items { get; set; } = new();
}

public class CorporatePackageItemRequest
{
    public string LoaiMuc { get; set; } = "DICH_VU";
    public long? IdDichVu { get; set; }
    public int? IdDvkt { get; set; }
    public int SoLuong { get; set; } = 1;
    public decimal? DonGia { get; set; }
    public string? GhiChu { get; set; }
}

public class CreateCorporateGroupRequest
{
    public string TenCongTy { get; set; } = string.Empty;
    public string? MaSoThue { get; set; }
    public string? NguoiLienHe { get; set; }
    public string? SdtLienHe { get; set; }
    public string? EmailLienHe { get; set; }
    public DateOnly? NgayKham { get; set; }
    public string? GioBatDau { get; set; }
    public int? SoNguoiMoiKhung { get; set; }
    public int? ThoiLuongKhungPhut { get; set; }
    public long? IdGoiMacDinh { get; set; }
    public string? GhiChu { get; set; }
}

public class ImportCorporateEmployeesRequest
{
    public List<CorporateEmployeeImportRow> Employees { get; set; } = new();
}

public class CorporateEmployeeImportRow
{
    public string HoTen { get; set; } = string.Empty;
    public string? NgaySinh { get; set; }
    public string? GioiTinh { get; set; }
    public string? Cccd { get; set; }
    public string? SoDienThoai { get; set; }
    public string? Email { get; set; }
    public string? BoPhan { get; set; }
    public string? MaGoi { get; set; }
    public long? IdGoiKhamDoan { get; set; }
}

public class QuickCorporateCheckInRequest
{
    public long? AppointmentId { get; set; }
    public string? CodeOrCccd { get; set; }
    public bool? CheckInAll { get; set; }
    [System.ComponentModel.DataAnnotations.MaxLength(300)]
    public string? LyDoTaoThemLuotTrongNgay { get; set; }
}

public class SettleCorporateBillingRequest
{
    public string? HinhThucTt { get; set; }
    public decimal? GiamGia { get; set; }
    public string? GhiChu { get; set; }
}
