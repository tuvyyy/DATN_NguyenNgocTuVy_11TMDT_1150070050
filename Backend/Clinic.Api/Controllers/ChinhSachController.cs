using Clinic.Api.Data;
using Clinic.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Controllers;

[Authorize]
[ApiController]
[Route("api/chinh-sach")]
public sealed class ChinhSachController(DACNDbContext db) : ControllerBase
{
    private readonly ClinicPolicy policies = new(db);
    private IActionResult NeedsSchema() => StatusCode(503, new { message = "Cần áp dụng bản cập nhật CSDL chính sách trước khi cấu hình." });

    // Explicit installation only. Reading policies or starting the app never migrates a clinic database.
    [HttpPost("khoi-tao")]
    [Authorize(Roles = "ADMIN,QUAN_TRI")]
    public async Task<IActionResult> Install()
    {
        if (await policies.Ready()) return NoContent();
        await using var source = typeof(ChinhSachController).Assembly.GetManifestResourceStream("Clinic.PolicySchema.sql")
            ?? throw new InvalidOperationException("Missing policy migration resource.");
        using var reader = new StreamReader(source);
        var migration = await reader.ReadToEndAsync();
        try
        {
            await db.Database.ExecuteSqlRawAsync(migration);
            return NoContent();
        }
        catch (Microsoft.Data.SqlClient.SqlException)
        {
            return StatusCode(503, new { message = "Không thể khởi tạo bảng chính sách. Vui lòng nhờ quản trị CSDL kiểm tra và chạy 2026-12-19_chinh_sach.sql." });
        }
    }

    [HttpGet]
    [HttpGet("{ma}")]
    public async Task<IActionResult> Get(string? ma = null)
    {
        var day = DateOnly.FromDateTime(ClinicClock.Today);
        var ready = await policies.Ready();
        List<PolicyState> rows = ready ? await policies.Read(day) : [];
        if (ready && ClinicPolicy.Catalog.Any(d => !rows.Any(r => r.Ma == d.Ma))) return NeedsSchema();
        var items = ClinicPolicy.Catalog.Select(d =>
        {
            var row = rows.FirstOrDefault(r => r.Ma == d.Ma) ?? new PolicyState();
            return new {
                d.Ma, d.Ten, d.NghiepVu, d.QuyTac, d.MucDich, d.DieuKien, d.XuLy, d.ThamSo,
                thongBao = d.Ma == "CS01" && !row.DangApDung ? ClinicPolicy.Disabled : d.ThongBao,
                choPhepTat = d.Ma == "CS01", row.DangApDung, row.NgayHieuLuc,
                row.GiaTriCho, row.NgayCho, row.PhienBan, row.CapNhatBoi
            };
        }).ToList();
        if (ma == null) return Ok(new { items, homNay = day, sanSang = ready, quanTri = User.IsAdministrator() });
        var item = items.Find(x => x.Ma == ma);
        return item == null ? NotFound() : Ok(item);
    }

    [HttpGet("{ma}/lich-su")]
    [Authorize(Roles = "ADMIN,QUAN_TRI")]
    public async Task<IActionResult> History(string ma)
    {
        if (!ClinicPolicy.Catalog.Any(x => x.Ma == ma)) return NotFound();
        if (!await policies.Ready()) return NeedsSchema();
        return Ok(await policies.History(ma));
    }

    public sealed record Change(bool? DangApDung, DateOnly? NgayHieuLuc, string? LyDo, int? PhienBan);

    [HttpPut("{ma}")]
    [Authorize(Roles = "ADMIN,QUAN_TRI")]
    public async Task<IActionResult> Update(string ma, [FromBody] Change input)
    {
        if (!ClinicPolicy.Catalog.Any(x => x.Ma == ma)) return NotFound();
        if (string.IsNullOrWhiteSpace(input.LyDo) || input.LyDo.Trim().Length > 300)
            return BadRequest(new { message = "Vui lòng nhập lý do từ 1 đến 300 ký tự." });
        if (ma != "CS01") return Conflict(new { message = "Chính sách này luôn được áp dụng." });
        if (!await policies.Ready()) return NeedsSchema();
        await using var tx = await db.Database.BeginTransactionAsync();
        var today = DateOnly.FromDateTime(ClinicClock.Today);
        var state = (await policies.Read(today, forUpdate: true)).SingleOrDefault();
        if (state == null) return NeedsSchema();
        if (input.PhienBan != state.PhienBan)
            return Conflict(new { message = "Cấu hình đã thay đổi. Hãy tải lại và kiểm tra trước khi lưu." });
        if (input.DangApDung is not bool value || input.NgayHieuLuc is not DateOnly date || date < today)
            return BadRequest(new { message = "Chọn trạng thái và ngày hiệu lực từ hôm nay." });
        if ((value == state.DangApDung && (state.NgayCho == null || date != today))
            || (value == state.GiaTriCho && date == state.NgayCho))
            return BadRequest(new { message = "Chưa có thay đổi hợp lệ để lưu." });
        await policies.Save(state, value, date, today, input.LyDo.Trim(), User.ActorId());
        await tx.CommitAsync();
        return Ok(new { message = date > today ? "Đã đặt lịch thay đổi CS01." :
            value == state.DangApDung ? "Đã hủy lịch thay đổi CS01." : "Đã áp dụng thay đổi CS01." });
    }
}
