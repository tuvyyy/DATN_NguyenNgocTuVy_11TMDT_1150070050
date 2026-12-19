using Microsoft.Data.SqlClient;
using System.Text.Json;

internal static class V74Database
{
    public static async Task CheckSchema(SqlConnection db, string step, string output)
    {
        const string sql = """
            SELECT (SELECT COUNT(*) FROM sys.tables WHERE is_ms_shipped=0),
                (SELECT COUNT(*) FROM sys.key_constraints WHERE type='PK'),
                (SELECT COUNT(*) FROM sys.foreign_keys),
                (SELECT COUNT(*) FROM sys.foreign_keys WHERE is_disabled=1 OR is_not_trusted=1),
                COL_LENGTH('dbo.dvkt_ket_qua','xac_nhan_luc'), COL_LENGTH('dbo.don_thuoc','ma_don_in'),
                COL_LENGTH('dbo.benh_nhan','gioi_tinh'), COL_LENGTH('dbo.ho_so_benh_an','id_doan_kham')
            """;
        using var query = new SqlCommand(sql,db);
        using var row = await query.ExecuteReaderAsync();
        await row.ReadAsync();
        var info = new {step, tables=row[0], primaryKeys=row[1], foreignKeys=row[2], untrusted=row[3],
            ct=row[4] is not DBNull, prescription=row[5] is not DBNull, sexBytes=row[6], groupVisit=row[7] is not DBNull};
        await File.AppendAllTextAsync(Path.Combine(output,"schema.jsonl"),JsonSerializer.Serialize(info)+"\n");
    }

    public static async Task Index(SqlConnection db,string root,bool duplicate,Action<bool,string> check)
    {
        var dir = Path.Combine(root,"DATN_HANDOFF","V74_FINAL","CODEX","sql");
        var apply = await File.ReadAllTextAsync(Path.Combine(dir,"02_apply_test.sql"));
        var undo = await File.ReadAllTextAsync(Path.Combine(dir,"03_rollback_test.sql"));
        var audit = await File.ReadAllTextAsync(Path.Combine(dir,"01_check.sql"));
        async Task<string> Scalar(string sql)
        {
            using var cmd = new SqlCommand(sql, db);
            return Convert.ToString(await cmd.ExecuteScalarAsync()) ?? "";
        }
        async Task<int> Error(string sql)
        {
            using var cmd = new SqlCommand(sql, db);
            try { await cmd.ExecuteNonQueryAsync(); return 0; }
            catch (SqlException ex) { return ex.Number; }
        }
        async Task Audit(bool expectedIndex,bool expectedDuplicates)
        {
            using var query = new SqlCommand(audit,db);
            using var reader = await query.ExecuteReaderAsync();
            check(await reader.ReadAsync() && Convert.ToBoolean(reader[1])==expectedIndex &&
                reader.GetInt32(2)==(expectedIndex?1:0), "P11 · chỉ mục và bộ lọc khớp trạng thái mong đợi "+expectedIndex);
            await reader.NextResultAsync();
            bool found=await reader.ReadAsync();
            check(found==expectedDuplicates && (!found || (reader.GetInt64(1)==2 && reader.GetInt32(2)==2 && !await reader.ReadAsync())),
                "P11 · kiểm tra nhóm ẩn danh, trùng = "+expectedDuplicates);
        }
        await Scalar("""
            INSERT dbo.benh_nhan(ma_bn) VALUES('FIXTURE-V74');
            DECLARE @id bigint=SCOPE_IDENTITY();
            INSERT dbo.ho_so_benh_an(id_benh_nhan,ma_hs,ngay_tao,trang_thai) VALUES
             (@id,'FIX-1','20261210','CHO_KHAM'),(@id,'FIX-2','20261210','DA_KHAM'),
             (@id,'FIX-3','20261210','HUY'),(@id,'FIX-4','20261211','CHO_KHAM');
            """);
        const string collision = """
            INSERT dbo.ho_so_benh_an(id_benh_nhan,ma_hs,ngay_tao,trang_thai)
            SELECT id,'FIX-5','2026-12-10T21:00:00','CHI_DINH' FROM dbo.benh_nhan WHERE ma_bn='FIXTURE-V74';
            """;
        if (duplicate)
        {
            await Scalar(collision);
            await Audit(false,true);
            check(await Error(apply)==51743,"P11 · từ chối DDL khi trùng, SQL 51743");
            await Audit(false,true);
            check(await Scalar("SELECT COUNT(*) FROM dbo.ho_so_benh_an WHERE ma_hs LIKE 'FIX-%'")=="5","P11 · giữ nguyên năm hồ sơ giả");
            return;
        }
        await Audit(false,false);
        check(await Scalar(apply)=="created","P11 · tạo mới chỉ mục ở bộ sạch");
        await Audit(true,false);
        check(await Scalar(apply)=="unchanged","P11 · chạy lại không thay chỉ mục");
        check(await Error(collision) is 2601 or 2627,"P11 · SQL chặn trạng thái bí danh đang mở cùng người và ngày");
        check(await Scalar(undo)=="removed_owned" && await Scalar(undo)=="unchanged","P11 · hoàn tác đúng chỉ mục do lần triển khai tạo, lặp an toàn");
        await Audit(false,false);
        await Scalar("CREATE INDEX UX_ho_so_benh_an_bn_day_active ON dbo.ho_so_benh_an(ma_hs)");
        check(await Error(apply)==51745 && await Scalar(undo)=="unchanged" &&
            await Scalar("SELECT COUNT(*) FROM sys.indexes WHERE name='UX_ho_so_benh_an_bn_day_active' AND is_unique=0")=="1",
            "P11 · không thay hoặc xóa chỉ mục cùng tên khác định nghĩa");
    }
}

internal sealed class BillingTestClock : TimeProvider
{
    public int Days { get; set; }
    public override DateTimeOffset GetUtcNow() => DateTimeOffset.UtcNow.AddDays(Days);
}
