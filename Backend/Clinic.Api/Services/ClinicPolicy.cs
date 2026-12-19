using Clinic.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Services;

internal record PolicyDefinition(string Ma, string Ten, string NghiepVu, string QuyTac, string MucDich,
    string DieuKien, string XuLy, string ThongBao, string ThamSo = "Luôn áp dụng");

internal sealed class PolicyState
{
    public string Ma { get; set; } = "";
    public bool DangApDung { get; set; } = true;
    public DateOnly? NgayHieuLuc { get; set; }
    public bool? GiaTriCho { get; set; }
    public DateOnly? NgayCho { get; set; }
    public int PhienBan { get; set; }
    public string? CapNhatBoi { get; set; }

    // Resolve on read, including after a restart. No midnight job or write on GET.
    internal void Resolve(DateOnly day)
    {
        if (NgayCho <= day && GiaTriCho.HasValue)
        {
            DangApDung = GiaTriCho.Value;
            NgayHieuLuc = NgayCho;
            GiaTriCho = null;
            NgayCho = null;
        }
    }
}

internal sealed class PolicyChange
{
    public int PhienBan { get; set; }
    public string ThaoTac { get; set; } = "";
    public string HoTen { get; set; } = "";
    public long NguoiThayDoi { get; set; }
    public DateTimeOffset ThoiDiem { get; set; }
    public bool GiaTriCu { get; set; }
    public DateOnly NgayCu { get; set; }
    public bool GiaTriMoi { get; set; }
    public DateOnly NgayHieuLuc { get; set; }
    public string LyDo { get; set; } = "";
}

internal sealed class ClinicPolicy(DACNDbContext db)
{
    // Keep descriptions and the editable allowlist in the same version as the workflow checks.
    internal const string Disabled = "CS01 đang tắt. Không thể tạo thêm lượt sau khi đã khám xong trong ngày.";
    internal const string MissingReason = "Bệnh nhân đã khám xong trong ngày. Cần nhập lý do tạo thêm lượt khám.";
    internal const string PaymentRequired = "Bệnh nhân chưa đóng tiền dịch vụ kỹ thuật. Vui lòng hoàn tất thanh toán trước khi thực hiện và trả kết quả.";
    internal static readonly PolicyDefinition[] Catalog =
    [
        new("CS01", "Khám lại trong ngày", "Tiếp đón", "BR01",
            "Truy vết từng lần quay lại và ngăn mở trùng hồ sơ.",
            "Người bệnh đã hoàn tất một lượt trong ngày và không còn hồ sơ đang mở.",
            "Khi bật, chỉ tạo lượt bổ sung nếu có lý do. Khi tắt, từ chối lượt bổ sung. Hồ sơ đang hoạt động luôn chặn lượt mới.",
            MissingReason, "Cho phép khám lại trong ngày, bắt buộc ghi lý do"),
        new("CS02", "Thu trước, thực hiện sau", "Cận lâm sàng", "",
            "Kiểm soát khoản thu trước khi thực hiện dịch vụ kỹ thuật.",
            "Chỉ định cần thu phí chưa có hóa đơn đã thanh toán.",
            "Chặn kỹ thuật viên tiếp nhận chỉ định cho đến khi xác nhận thanh toán.",
            PaymentRequired, "Khóa bật vì chưa có quy trình thu sau cho bệnh nhân lẻ"),
        new("CS03", "Bảo toàn đơn giá", "Thu ngân", "",
            "Giữ đúng số tiền đã thu khi đối soát và in lại.",
            "Bảng giá thay đổi sau khi người bệnh thanh toán.",
            "Dùng đơn giá đã lưu trên chứng từ để in lại và tính doanh thu. Giá mới chỉ áp dụng cho giao dịch mới.", ""),
        new("CS04", "Đủ kết quả mới kết luận", "Khám bệnh", "",
            "Giúp bác sĩ kiểm tra đủ kết quả trước khi kết luận.",
            "Còn chỉ định cần kết quả hoặc kết quả CT chưa được xác nhận theo quy trình.",
            "Chặn kết luận thông thường, yêu cầu hoàn tất các chỉ định còn thiếu.",
            "Chưa đủ kết quả cận lâm sàng để kết luận."),
        new("CS05", "Tách hóa đơn theo khoản thu", "Thu ngân", "BR03",
            "Đối soát từng khoản mà không làm tăng số lượt khám.",
            "Một lượt khám phát sinh phí khám, dịch vụ kỹ thuật hoặc thuốc.",
            "Lập hóa đơn riêng theo loại khoản thu và gắn với cùng lượt khám. Thu tiền không tạo lượt khám mới.", ""),
        new("CS06", "Xử lý phí khi không khám", "Thu ngân", "",
            "Để thu ngân đối soát khoản phí và truy vết quyết định hủy.",
            "Bác sĩ chọn “Không khám” khi còn phiếu phí khám chờ thu.",
            "Giữ phiếu chờ. Thu ngân quyết định thu hoặc hủy từng phiếu, ghi lý do và lưu vết. Không tự hủy phiếu đã thu.",
            "Cần nhập lý do hủy phiếu chờ thu."),
        new("CS07", "Hủy tiếp đón có điều kiện", "Tiếp đón", "BR07",
            "Tránh làm mất liên kết với khoản đã thu và giữ đúng thống kê.",
            "Nhân viên yêu cầu hủy tiếp đón.",
            "Kiểm tra trạng thái hồ sơ, khoản đã thu và lý do hủy. Loại hồ sơ đã hủy khỏi thống kê lượt khám.",
            "Không hủy tiếp đón khi đã phát sinh khoản thu."),
        new("CS08", "Hiệu lực bảng giá dịch vụ", "Danh mục", "",
            "Tra cứu được các mức giá qua từng lần điều chỉnh.",
            "Quản trị viên thay đổi đơn giá của dịch vụ.",
            "Tạo dòng mới có ngày áp dụng. Ưu tiên mức giá phù hợp gần nhất còn hiệu lực, cùng ngày chọn bản ghi mới hơn.",
            "Ngày hết hạn không được trước ngày áp dụng.")
    ];

    internal Task<bool> Ready() => db.Database.SqlQueryRaw<int>("""
        SELECT CASE WHEN OBJECT_ID(N'dbo.chinh_sach','U') IS NOT NULL
          AND OBJECT_ID(N'dbo.chinh_sach_lich_su','U') IS NOT NULL THEN 1 ELSE 0 END AS [Value]
        """).AnyAsync(x => x == 1);

    internal async Task<List<PolicyState>> Read(DateOnly day, bool forUpdate = false)
    {
        const string columns = """
            SELECT c.ma_chinh_sach Ma, c.dang_ap_dung DangApDung, c.ngay_hieu_luc NgayHieuLuc,
                c.gia_tri_cho GiaTriCho, c.ngay_cho NgayCho, c.phien_ban PhienBan, u.ho_ten CapNhatBoi
            FROM dbo.chinh_sach c
            """;
        const string joins = """

            LEFT JOIN dbo.chinh_sach_lich_su h ON c.ma_chinh_sach=h.ma_chinh_sach AND c.phien_ban=h.phien_ban
            LEFT JOIN dbo.nguoi_dung u ON u.id=h.nguoi_thay_doi
            """;
        var sql = forUpdate ? columns + " WITH (UPDLOCK,HOLDLOCK)" + joins + " WHERE c.ma_chinh_sach='CS01'" : columns + joins;
        var rows = await db.Database.SqlQueryRaw<PolicyState>(sql).ToListAsync();
        foreach (var row in rows) row.Resolve(day);
        return rows;
    }

    internal async Task<bool> AllowRepeat(DateTime day)
    {
        // Existing installations keep the previous mandatory-reason workflow until migration.
        if (!await Ready()) return true;
        return (await Read(DateOnly.FromDateTime(day))).SingleOrDefault(x => x.Ma == "CS01")?.DangApDung == true;
    }

    internal Task<List<PolicyChange>> History(string ma) => db.Database.SqlQuery<PolicyChange>($"""
        SELECT h.phien_ban PhienBan, h.thao_tac ThaoTac, u.ho_ten HoTen, u.id NguoiThayDoi,
            TODATETIMEOFFSET(h.thoi_diem,'+00:00') ThoiDiem, h.gia_tri_cu GiaTriCu, h.ngay_cu NgayCu,
            h.gia_tri_moi GiaTriMoi, h.ngay_hieu_luc NgayHieuLuc, h.ly_do LyDo
        FROM dbo.chinh_sach_lich_su h JOIN dbo.nguoi_dung u ON h.nguoi_thay_doi=u.id
        WHERE h.ma_chinh_sach={ma} ORDER BY h.phien_ban DESC
        """).ToListAsync();

    internal async Task Save(PolicyState current, bool value, DateOnly date, DateOnly today, string reason, long actor)
    {
        bool scheduled = date > today;
        var action = scheduled ? (current.NgayCho.HasValue ? "Đổi lịch" : "Đặt lịch")
            : value == current.DangApDung ? "Hủy lịch" : "Áp dụng ngay";
        var old = current.GiaTriCho ?? current.DangApDung;
        var oldDate = current.NgayCho ?? current.NgayHieuLuc;
        var active = scheduled ? current.DangApDung : value;
        var start = active == current.DangApDung ? current.NgayHieuLuc : date;
        bool? pending = scheduled ? value : null;
        DateOnly? pendingDate = scheduled ? date : null;
        var version = current.PhienBan + 1;
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE dbo.chinh_sach SET dang_ap_dung={active}, ngay_hieu_luc={start},
                gia_tri_cho={pending}, ngay_cho={pendingDate}, phien_ban={version}
            WHERE ma_chinh_sach='CS01' AND phien_ban={current.PhienBan};
            IF @@ROWCOUNT <> 1 THROW 51001, 'Policy changed', 1;
            INSERT dbo.chinh_sach_lich_su(ma_chinh_sach, phien_ban, gia_tri_cu, ngay_cu,
                gia_tri_moi, ngay_hieu_luc, thao_tac, ly_do, nguoi_thay_doi)
            VALUES ('CS01',{version},{old},{oldDate},{value},{date},{action},{reason},{actor});
            """);
    }
}
