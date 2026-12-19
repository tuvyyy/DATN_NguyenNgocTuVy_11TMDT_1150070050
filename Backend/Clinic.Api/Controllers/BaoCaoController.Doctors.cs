using Clinic.Api.Services;
using Microsoft.AspNetCore.Mvc;

namespace Clinic.Api.Controllers;

public partial class BaoCaoController
{
    [HttpGet("doctors")]
    [RequireFeature("BAO_CAO")]
    public async Task<IActionResult> Doctors(
        [FromQuery] DateTime? fromDate,
        [FromQuery] DateTime? toDate,
        [FromQuery] string? department,
        [FromQuery] long? doctorId,
        [FromQuery] bool includeDemo = false,
        CancellationToken ct = default)
    {
        var result = await LoadDoctorReportAsync(fromDate, toDate, department, doctorId, includeDemo, false, ct);
        if (result.Error != null) return result.Error;
        var report = result.Report!;
        return Ok(new
        {
            report.From,
            report.To,
            report.IncludeDemo,
            report.Totals,
            report.DepartmentCount,
            report.DoctorCount,
            report.RoomCount,
            report.ByDepartment,
            report.ByDoctor,
            report.ByMonth,
            report.ByDisposition,
            report.ByService,
            RecentVisits = report.Visits.Take(200).ToList(),
            TotalVisitsCount = report.Visits.Count,
            report.DepartmentOptions,
            report.DoctorOptions
        });
    }

    [HttpGet("doctors/examinations")]
    [RequireFeature("BAO_CAO")]
    public async Task<IActionResult> DoctorExaminations(
        [FromQuery] DateTime? fromDate,
        [FromQuery] DateTime? toDate,
        [FromQuery] string? department,
        [FromQuery] long? doctorId,
        [FromQuery] bool includeDemo = false,
        [FromQuery] string? keyword = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 25,
        CancellationToken ct = default)
    {
        var scope = await ResolveDoctorReportScopeAsync(fromDate, toDate, doctorId, false);
        if (scope.Error != null) return scope.Error;
        if (page < 1 || pageSize < 1 || pageSize > 100 || keyword?.Length > 150)
            return BadRequest(new { message = "Số trang, số lượt mỗi trang hoặc từ khóa tìm kiếm không hợp lệ." });

        var (total, items) = await new DoctorReportService(_db).BuildExaminationsAsync(
            scope.From, scope.To, scope.DoctorId, department, doctorId, includeDemo, keyword, page, pageSize, ct);
        return Ok(new { total, items, page, pageSize });
    }

    [HttpGet("doctors/export")]
    [RequireFeature("BAO_CAO")]
    public async Task<IActionResult> ExportDoctors(
        [FromQuery] DateTime? fromDate,
        [FromQuery] DateTime? toDate,
        [FromQuery] string? department,
        [FromQuery] long? doctorId,
        [FromQuery] bool includeDemo = false,
        CancellationToken ct = default)
    {
        var result = await LoadDoctorReportAsync(fromDate, toDate, department, doctorId, includeDemo, true, ct);
        if (result.Error != null) return result.Error;
        var report = result.Report!;

        // Cập nhật báo cáo Google Sheets nếu cấu hình đã bật AutoSync.
        var scopeFactory = HttpContext?.RequestServices?.GetService<IServiceScopeFactory>();
        if (scopeFactory != null && IsAdmin(await GetCurrentRolesAsync()))
            DoctorSheetSyncService.TriggerAutoSyncInBackground(scopeFactory, "EXPORT_EXCEL", report);

        return File(
            DoctorReportWorkbook.Export(report),
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            $"bao-cao-bac-si-theo-khoa-{report.From:yyyyMMdd}-{report.To:yyyyMMdd}.xlsx");
    }

    [HttpGet("doctors/google-sheet/status")]
    [RequireFeature("BAO_CAO")]
    public async Task<IActionResult> GoogleSheetStatus(CancellationToken ct = default)
    {
        var cfg=HttpContext.RequestServices.GetRequiredService<IConfiguration>();
        var mode=DoctorSheetSyncService.Mode(cfg);
        var admin=IsAdmin(await GetCurrentRolesAsync());
        return Ok(new {mode,canConfigure=admin,webhookConfigured=admin && mode!="Off",autoSync=admin && DoctorSheetSyncService.Automatic(cfg)});
    }

    [HttpPost("doctors/google-sheet/sync")]
    [RequireFeature("BAO_CAO")]
    public async Task<IActionResult> SyncGoogleSheet(
        [FromQuery] DateTime? fromDate,
        [FromQuery] DateTime? toDate,
        [FromQuery] string? department,
        [FromQuery] long? doctorId,
        [FromQuery] bool includeDemo = false,
        CancellationToken ct = default)
    {
        var result = await LoadDoctorReportAsync(fromDate, toDate, department, doctorId, includeDemo, true, ct);
        if (result.Error != null) return result.Error;

        if(!IsAdmin(await GetCurrentRolesAsync()))return Forbid();
        var syncResult=await DoctorSheetSyncService.SyncReportAsync(HttpContext.RequestServices.GetRequiredService<IConfiguration>(),result.Report!,ct);
        if(!syncResult.Ok)return BadRequest(syncResult);
        return Ok(syncResult);
    }

    private async Task<(DoctorReport? Report, IActionResult? Error)> LoadDoctorReportAsync(
        DateTime? fromDate, DateTime? toDate, string? department, long? doctorId,
        bool includeDemo, bool export, CancellationToken ct)
    {
        var scope = await ResolveDoctorReportScopeAsync(fromDate, toDate, doctorId, export);
        if (scope.Error != null) return (null, scope.Error);

        var report = await new DoctorReportService(_db).BuildAsync(
            scope.From, scope.To, scope.DoctorId, department, doctorId, includeDemo, ct);
        return (report, null);
    }

    private async Task<(DateTime From, DateTime To, long? DoctorId, IActionResult? Error)> ResolveDoctorReportScopeAsync(
        DateTime? fromDate, DateTime? toDate, long? doctorId, bool export)
    {
        var roles = await GetCurrentRolesAsync();
        var actorId = GetCurrentUserId()!.Value;
        var isAdmin = IsAdmin(roles);
        if (!isAdmin && !roles.Overlaps(DoctorReportService.DoctorRoles))
            return (default, default, null, StatusCode(403, new { message = "Báo cáo này dành cho quản trị và bác sĩ." }));
        if (!isAdmin && (doctorId.HasValue && doctorId != actorId ||
            export && !await FeaturePermissionFilter.HasPermissionAsync(_db, actorId, "BAO_CAO", "EXPORT")))
            return (default, default, null, StatusCode(403, new { message = "Bạn không có quyền xem hoặc xuất báo cáo này." }));

        var today = DateTime.UtcNow.AddHours(7).Date;
        var from = fromDate?.Date ?? new DateTime(today.Year, 1, 1);
        var to = toDate?.Date ?? today;
        if (from > to || from.Year < 1900 || to > today || (to - from).TotalDays > 3660)
            return (default, default, null, BadRequest(new { message = "Chọn khoảng ngày hợp lệ, tối đa 10 năm và không vượt quá hôm nay." }));

        return (from, to, isAdmin ? null : actorId, null);
    }
}
