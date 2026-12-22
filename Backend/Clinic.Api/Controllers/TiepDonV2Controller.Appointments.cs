using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Controllers;

public partial class TiepDonV2Controller
{
    private const string AppointmentScheduled = "DA_DAT";
    private const string AppointmentCheckedIn = "DA_CHECKIN";

    [HttpGet("appointments")]
    public async Task<IActionResult> GetAppointments([FromQuery] DateOnly? date, [FromQuery] int page = 1)
    {
        var denied = await EnsurePermissionAsync("xem");
        if (denied != null) return denied;

        const int pageSize = 20;
        var today = DateOnly.FromDateTime(ClinicClock.Today);
        var selectedDate = date ?? today;
        var query = _db.DatLiches.AsNoTracking().Where(appointment => appointment.Ngay == selectedDate);
        var total = await query.CountAsync();
        var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)pageSize));
        page = Math.Clamp(page, 1, totalPages);

        var appointments = await query
            .Include(appointment => appointment.IdBenhNhanNavigation)
            .Include(appointment => appointment.LanKhams).ThenInclude(visit => visit.IdHoSoNavigation)
            .OrderBy(appointment => appointment.GioBatDau)
            .ThenBy(appointment => appointment.Id)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync();

        return Ok(new { items = appointments.Select(appointment => ToAppointmentRow(appointment, today)), date = selectedDate, today, total, page, totalPages });
    }

    [HttpGet("appointments/{id:long}")]
    public async Task<IActionResult> GetAppointment(long id)
    {
        var denied = await EnsurePermissionAsync("xem");
        if (denied != null) return denied;

        var appointment = await _db.DatLiches.AsNoTracking()
            .Include(item => item.IdBenhNhanNavigation)
            .Include(item => item.LanKhams).ThenInclude(visit => visit.IdHoSoNavigation)
            .FirstOrDefaultAsync(item => item.Id == id);
        if (appointment == null) return NotFound(new { message = "Không tìm thấy lịch hẹn." });

        return Ok(new
        {
            appointment = ToAppointmentRow(appointment, DateOnly.FromDateTime(ClinicClock.Today)),
            patient = appointment.IdBenhNhanNavigation == null ? null : ToPatientDto(appointment.IdBenhNhanNavigation)
        });
    }

    [HttpPost("appointments")]
    public async Task<IActionResult> CreateAppointment([FromBody] AppointmentCreateRequest request)
    {
        var denied = await EnsurePermissionAsync("them");
        if (denied != null) return denied;

        var actorId = GetCurrentUserId();
        if (actorId is null or <= 0) return Unauthorized();

        var now = ClinicClock.Now;
        var today = DateOnly.FromDateTime(now);
        var start = request.GioBatDau;
        if (request.Ngay == default || !start.HasValue)
            return BadRequest(new { message = "Vui lòng nhập ngày và giờ hẹn." });
        if (request.GioKetThuc <= start)
            return BadRequest(new { message = "Giờ kết thúc phải sau giờ bắt đầu." });

        var requestId = request.RequestId ?? Guid.NewGuid();
        var code = $"LH-{requestId:N}"[..30].ToUpperInvariant();
        var existing = await _db.DatLiches.AsNoTracking().FirstOrDefaultAsync(appointment => appointment.MaDatLich == code);
        if (existing != null) return ReplayAppointmentCreate(existing, request, actorId.Value);

        if (request.Ngay < today)
            return BadRequest(new { message = "Ngày hẹn không được trước ngày hiện tại." });
        if (!await _db.BenhNhans.AnyAsync(patient => patient.Id == request.IdBenhNhan))
            return NotFound(new { message = "Không tìm thấy bệnh nhân để đặt lịch." });

        var appointment = new DatLich
        {
            MaDatLich = code,
            IdBenhNhan = request.IdBenhNhan,
            Ngay = request.Ngay,
            GioBatDau = start.Value,
            GioKetThuc = request.GioKetThuc,
            TrangThai = AppointmentScheduled,
            IdNguoiTao = actorId,
            Active = true,
            CreatedAt = now,
            UpdatedAt = now
        };

        _db.DatLiches.Add(appointment);
        try
        {
            await _db.SaveChangesAsync();
        }
        catch (DbUpdateException ex) when (ex.InnerException is SqlException { Number: 2601 or 2627 })
        {
            existing = await _db.DatLiches.AsNoTracking().SingleAsync(item => item.MaDatLich == code);
            return ReplayAppointmentCreate(existing, request, actorId.Value);
        }

        return StatusCode(201, new { appointment.Id, appointment.MaDatLich });
    }

    [HttpGet("encounters/{id:long}/reception")]
    public async Task<IActionResult> GetReceptionEncounter(long id)
    {
        var denied = await EnsurePermissionAsync("xem");
        if (denied != null) return denied;

        var rows = await BuildEncounterRowsAsync(new ReceptionListQueryDto(), id);
        if (rows.Count == 0) return NotFound(new { message = "Không tìm thấy hồ sơ tiếp đón." });
        return Ok(rows[0]);
    }

    private IActionResult ReplayAppointmentCreate(DatLich existing, AppointmentCreateRequest request, long actorId)
    {
        if (existing.IdNguoiTao == actorId && existing.IdBenhNhan == request.IdBenhNhan && existing.Ngay == request.Ngay
            && existing.GioBatDau == request.GioBatDau && existing.GioKetThuc == request.GioKetThuc)
            return Ok(new { existing.Id, existing.MaDatLich });

        return Conflict(new { message = "Yêu cầu đặt lịch này đã được dùng. Vui lòng thử lại." });
    }

    private static object ToAppointmentRow(DatLich appointment, DateOnly today)
    {
        var checkedIn = NormalizeAppointmentStatus(appointment) == AppointmentCheckedIn;
        var available = CanCheckInAppointment(appointment);
        var patient = appointment.IdBenhNhanNavigation;
        var visit = appointment.LanKhams.Where(item => item.IdHoSo.HasValue).OrderBy(item => item.Id).FirstOrDefault();
        return new
        {
            appointment.Id,
            appointment.MaDatLich,
            appointment.Ngay,
            appointment.GioBatDau,
            appointment.GioKetThuc,
            trangThai = checkedIn ? AppointmentCheckedIn : available ? AppointmentScheduled : "DA_HUY",
            canCheckIn = available && appointment.Ngay == today && patient != null,
            idHoSo = visit?.IdHoSo,
            maHs = visit?.IdHoSoNavigation?.MaHs,
            benhNhan = patient == null ? null : new { patient.Id, patient.MaBn, patient.HoTen }
        };
    }

    private static string NormalizeAppointmentStatus(DatLich appointment) =>
        (appointment.TrangThai ?? string.Empty).Trim().ToUpperInvariant();

    private static bool CanCheckInAppointment(DatLich appointment) =>
        appointment.Active != false && NormalizeAppointmentStatus(appointment) is not
            (AppointmentCheckedIn or "DA_HUY" or "HUY" or "CANCELLED" or "CANCELED");

    private IActionResult AppointmentUnavailable() => Conflict(new
    {
        state = "APPOINTMENT_NOT_AVAILABLE",
        message = "Lịch hẹn đã được check-in hoặc không còn hiệu lực. Vui lòng kiểm tra danh sách lịch hẹn."
    });
}
