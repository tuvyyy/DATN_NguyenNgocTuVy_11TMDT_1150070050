using System.Net;
using System.Diagnostics;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.AspNetCore.Http;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.IdentityModel.Tokens;
using ClosedXML.Excel;
using Clinic.Api.Controllers;
using Clinic.Api.Data;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Clinic.Api.Services;

if (args.SequenceEqual(["--dacn-prescriptions"]))
{
    await DacnPrescriptions.Run();
    return;
}

var root = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "../../../../../"));
var browserCt=args.Contains("--browser") && args.Contains("--ct");
var dbCase = args.Contains("--v74-clean") ? "clean" : args.Contains("--v74-duplicate") ? "duplicate" : null;
var ui74 = args.Contains("--v74-ui");
var policyUi = args.Contains("--policy-ui");
var policies = policyUi || args.Contains("--policies") || args.Contains("--policy-only");
var v74 = policies || ui74 || dbCase != null || args.Contains("--v74");
var runId = DateTimeOffset.Now.ToString("yyyyMMdd-HHmmss-fff");
var output = policies ? Path.Combine(root,"DATN_HANDOFF","CHINH_SACH","runs",runId+(policyUi ? "-ui" : "-api")) : v74 ? Path.Combine(root,"DATN_HANDOFF","V74_FINAL","CODEX","runs",runId+"-"+(dbCase ?? (ui74 ? "ui" : "api")))
    : Path.Combine(args.Contains("--local-results") ? AppContext.BaseDirectory : root, "TestResults", "Forms", browserCt ? "CT" : "");
if (v74) Console.WriteLine("V74 run: "+Path.GetFileName(output));
Directory.CreateDirectory(output);
var checks = new List<object>();
var passed = 0;
void Check(bool condition, string name)
{
    checks.Add(new { name, passed = condition });
    if (!condition) throw new Exception("FAIL: " + name);
    passed++; Console.WriteLine("PASS: " + name);
}
var name = "DACN_E2E_" + Guid.NewGuid().ToString("N")[..12];
var master = new SqlConnectionStringBuilder { DataSource = @"lpc:.\SQLEXPRESS", InitialCatalog = "master", IntegratedSecurity = true, TrustServerCertificate = true, ConnectTimeout = 10 };
var options = new SqlConnectionStringBuilder(master.ConnectionString) { InitialCatalog = name };
async Task VerifyTarget(SqlConnection connection, string catalog)
{
    if (!Regex.IsMatch(name, "^DACN_E2E_[a-f0-9]{12}$") || (catalog != "master" && catalog != name) ||
        !string.Equals(connection.DataSource, @"lpc:.\SQLEXPRESS", StringComparison.OrdinalIgnoreCase))
        throw new InvalidOperationException("Unexpected SQL test destination.");
    using var query = new SqlCommand("SELECT CONVERT(nvarchar(128),SERVERPROPERTY('ServerName')), DB_NAME()", connection);
    using var row = await query.ExecuteReaderAsync();
    if (!await row.ReadAsync() || !string.Equals(row.GetString(0), Environment.MachineName + @"\SQLEXPRESS",
            StringComparison.OrdinalIgnoreCase) || row.GetString(1) != catalog)
        throw new InvalidOperationException("Wrong server or database. Refusing to write.");
    Console.WriteLine($"SQL target verified: {row.GetString(0)} / {catalog} (isolated {name})");
}
var created = false;
WebApplication? app = null;
var originalDirectory = Directory.GetCurrentDirectory();
var scratch = Path.Combine(Path.GetTempPath(), name);
var started = DateTimeOffset.UtcNow;
try
{
    using (var connection = new SqlConnection(master.ConnectionString))
    {
        await connection.OpenAsync();
        await VerifyTarget(connection, "master");
        using var command = new SqlCommand($"CREATE DATABASE [{name}]", connection);
        await command.ExecuteNonQueryAsync(); created = true;
    }
    using (var connection = new SqlConnection(options.ConnectionString))
    {
        await connection.OpenAsync();
        await VerifyTarget(connection, name);
        foreach (var file in new[] { "01_Schema.sql", "02_SeedBase.sql","SqlScripts/2026-12-18_kham_doan_cong_ty.sql","SqlScripts/2026-12-19_bieu_mau.sql","SqlScripts/2026-12-19_bieu_mau.sql","SqlScripts/2026-12-19_chinh_sach.sql","SqlScripts/2026-12-19_chinh_sach.sql" })
        {
            if ((policyUi || args.Contains("--policy-only")) && file.EndsWith("chinh_sach.sql")) continue;
            foreach (var batch in Regex.Split(await File.ReadAllTextAsync(Path.Combine(root, "Database", file)), @"^\s*GO\s*$", RegexOptions.Multiline | RegexOptions.IgnoreCase))
            {
                if (string.IsNullOrWhiteSpace(batch)) continue;
                using var command = new SqlCommand(batch, connection) { CommandTimeout = 60 };
                await command.ExecuteNonQueryAsync();
            }
            if (v74) await V74Database.CheckSchema(connection,file,output);
        }
        if (dbCase != null)
        {
            await V74Database.Index(connection,root,dbCase=="duplicate",Check);
            return;
        }
    }
    Check(true, "Dựng database kiểm thử mới từ schema và seed công khai");
    if (!args.Contains("--browser"))
    {
        await using var migrationConnection = new SqlConnection(options.ConnectionString);
        await migrationConnection.OpenAsync();
        await VerifyTarget(migrationConnection, name);
        var migration = await File.ReadAllTextAsync(Path.Combine(root, "Database", "SqlScripts", "2026-12-01_lan_kham_unicode.sql"));
        await using var legacySchema = new SqlCommand(migration.Replace("nvarchar(", "varchar(") + "\n" + """
            INSERT dbo.lan_kham (chan_doan_so_bo, chan_doan_cuoi, huong_xu_tri, ly_do)
            VALUES ('legacy-preliminary', 'legacy-final', 'legacy-guidance', 'legacy-reason');
            INSERT dbo.ho_so_benh_an (ma_hs, chan_doan) VALUES ('HS-UNICODE-FIXTURE', 'legacy-chart');
            """, migrationConnection);
        await legacySchema.ExecuteNonQueryAsync();
        await using var upgrade = new SqlCommand(migration, migrationConnection);
        await upgrade.ExecuteNonQueryAsync();
        await using var verifyUpgrade = new SqlCommand("""
            SELECT COUNT(*) FROM sys.columns WHERE system_type_id = TYPE_ID('nvarchar') AND
                ((is_nullable = 1 AND ((object_id = OBJECT_ID('dbo.lan_kham') AND ((name IN ('chan_doan_so_bo','chan_doan_cuoi','ly_do') AND max_length=510)
                  OR (name='huong_xu_tri' AND max_length=100)))
                OR (object_id = OBJECT_ID('dbo.ho_so_benh_an') AND name='chan_doan' AND max_length=510)
                OR (object_id IN (OBJECT_ID('dbo.don_thuoc'),OBJECT_ID('dbo.hoa_don'),OBJECT_ID('dbo.dat_lich')) AND name='ghi_chu' AND max_length=510)))
                OR (object_id = OBJECT_ID('dbo.thuoc') AND name='ten' AND max_length=300 AND is_nullable = 0));
            """, migrationConnection);
        Check((int)(await verifyUpgrade.ExecuteScalarAsync())! == 9, "BUG05 — migration kiểm thử cập nhật đúng độ dài chín cột Unicode");
        await using var preserveLegacy = new SqlCommand("""
            IF EXISTS (SELECT 1 FROM dbo.lan_kham WHERE chan_doan_so_bo='legacy-preliminary' AND chan_doan_cuoi='legacy-final'
                AND huong_xu_tri='legacy-guidance' AND ly_do='legacy-reason') AND
                EXISTS (SELECT 1 FROM dbo.ho_so_benh_an WHERE ma_hs='HS-UNICODE-FIXTURE' AND chan_doan='legacy-chart')
                SELECT 1; ELSE SELECT 0;
            """, migrationConnection);
        Check((int)(await preserveLegacy.ExecuteScalarAsync())! == 1, "BUG05 — nâng cấp giữ nguyên chuỗi đã lưu của schema cũ");
        await using var removeUpgradeFixtures = new SqlCommand("DELETE dbo.lan_kham WHERE chan_doan_so_bo='legacy-preliminary'; DELETE dbo.ho_so_benh_an WHERE ma_hs='HS-UNICODE-FIXTURE';", migrationConnection);
        await removeUpgradeFixtures.ExecuteNonQueryAsync();
    }
    var dbOptions = new DbContextOptionsBuilder<DACNDbContext>().UseSqlServer(options.ConnectionString).Options;
    await using var db = new DACNDbContext(dbOptions);
    var trace = new V74Trace(db, output);
    var users = new Dictionary<string, long>();
    var password = "E2E-only-" + Guid.NewGuid().ToString("N");
    var passwordHasher = new PasswordHasher();
    foreach (var (username, role) in new[] { ("admin_e2e", "ADMIN"), ("reception_e2e", "TIEP_DON"), ("doctor_e2e", "BAC_SI"), ("doctor2_e2e", "BAC_SI"), ("lab_e2e", "KY_THUAT_VIEN"), ("lab2_e2e", "KY_THUAT_VIEN"), ("cashier_e2e", "THU_NGAN"), ("cashier2_e2e", "THU_NGAN") })
    {
        var (hash, salt) = passwordHasher.Hash(password);
        var user = new NguoiDung { TenDangNhap = username, HoTen = username switch { "doctor_e2e"=>"Nguyễn An (mô phỏng)", "doctor2_e2e"=>"Trần Minh (mô phỏng)", "lab_e2e"=>"Lê Hạnh (mô phỏng)", "cashier_e2e"=>"Hoàng Thu (mô phỏng)", _=>"Tài khoản kiểm thử "+role }, MatKhau = hash, Salt = salt, MaNv = username, HoatDong = true, CreatedAt = DateTime.Now };
        db.NguoiDungs.Add(user); await db.SaveChangesAsync();
        users[username] = user.Id;
        var roleId = await db.VaiTros.Where(r => r.Ten == role).Select(r => r.Id).SingleAsync();
        db.NguoiDungVaiTros.Add(new() { IdNguoiDung = user.Id, IdVaiTro = roleId });
    }
    await db.SaveChangesAsync();
    var area = await db.KhuTiepDons.SingleAsync(x => x.MaKhu == "KHU_A");
    var otherArea = await db.KhuTiepDons.SingleAsync(x => x.MaKhu == "KHU_B");
    var counter = await db.QuayTiepDons.FirstAsync(x => x.IdKhuTiepDon == area.Id);
    db.NguoiDungKhus.Add(new() { IdNguoiDung = users["reception_e2e"], IdKhuTiepDon = area.Id, HoatDong = true, LaMacDinh = true, CreatedAt = DateTime.Now });
    var room = new PhongKham { MaPhong = "E2E_A", TenPhong = "Phòng kiểm thử A", KhoaPhong = "Nội", IdKhuTiepDon = area.Id, HoatDong = true };
    var otherRoom = new PhongKham { MaPhong = "E2E_B", TenPhong = "Phòng kiểm thử B", KhoaPhong = "Nội", IdKhuTiepDon = otherArea.Id, HoatDong = true };
    db.PhongKhams.AddRange(room, otherRoom); await db.SaveChangesAsync();
    foreach (var doctor in new[] { "doctor_e2e", "doctor2_e2e" }) db.BacSiPhongs.Add(new() { IdBacSi = users[doctor], IdPhong = room.Id });
    var service = new DichVu { Ma = "E2E_KHAM", Ten = "Dịch vụ khám mô phỏng", IdPhong = room.Id, HoatDong = true };
    var otherService = new DichVu { Ma = "E2E_OTHER", Ten = "Dịch vụ khu khác", IdPhong = otherRoom.Id, HoatDong = true };
    db.DichVus.AddRange(service, otherService); await db.SaveChangesAsync();
    foreach (var item in new[] { service, otherService }) db.DichVuGia.Add(new() { IdDichVu = item.Id, IdPhong = item.IdPhong, DonGia = 100000m, NgayApDung = DateOnly.FromDateTime(DateTime.Today.AddYears(-1)), HoatDong = true });
    var group = new NhomDvkt { TenNhom = "Nhóm kiểm thử", HoatDong = true };
    db.NhomDvkts.Add(group); await db.SaveChangesAsync();
    var legacyPrice = new DichVuGium { IdDichVu = service.Id, IdPhong = service.IdPhong, DoiTuongApDung = "BHYT",
        DonGia = 1000m, NgayApDung = DateOnly.FromDateTime(DateTime.Today), HoatDong = true };
    db.DichVuGia.Add(legacyPrice);
    await db.SaveChangesAsync();
    var billingClock = new BillingTestClock();
    var pricing = new PricingService(db, billingClock);
    Check(await pricing.GetCurrentPriceAsync(service.Id, room.Id, "Tự phí") == 100000m
        && await pricing.GetCurrentPriceAsync(service.Id, room.Id) == 100000m, "Bỏ qua giá BHYT khi tính giá khám");
    var selfPayPrice = await db.DichVuGia.SingleAsync(p => p.IdDichVu == service.Id && p.Id != legacyPrice.Id);
    selfPayPrice.HoatDong = false;
    await db.SaveChangesAsync();
    Check(await pricing.GetCurrentPriceAsync(service.Id, room.Id, "Tự phí") == null
        && (await pricing.GetCurrentPricesForRoomsAsync(new[] { room.Id }, "Tự phí"))[room.Id].Single(s => s.Id == service.Id).DonGia == null,
        "Không lấy giá BHYT thay giá còn thiếu khi chọn phòng và lưu dịch vụ");
    selfPayPrice.HoatDong = true;
    db.DichVuGia.Remove(legacyPrice);
    await db.SaveChangesAsync();
    var labService = new Dvkt { MaDvkt = "XN-E2E", TenDvkt = "Cận lâm sàng mô phỏng", IdNhom = group.Id, HoatDong = true };
    if(browserCt){labService.MaDvkt="CDHA-CT-NGUC";labService.TenDvkt="Chụp cắt lớp vi tính lồng ngực";}
    db.Dvkts.Add(labService); await db.SaveChangesAsync();
    db.DvktGia.Add(new() { IdDvkt = labService.Id, DonGia = 50000m, TuNgay = DateOnly.FromDateTime(DateTime.Today.AddYears(-1)) });
    var drug = new Thuoc { Ma = "E2E_THUOC", Ten = "Thuốc mô phỏng chỉ dùng kiểm thử", DonVi = "vien", SoLuongTon = 100, DonGia = 1000m, HanSuDung = DateOnly.FromDateTime(DateTime.Today.AddYears(1)), HoatDong = true };
    var disease = new Benh { Ma = "Z00", Ten = "Dữ liệu chẩn đoán mô phỏng" };
    db.Thuocs.Add(drug); db.Benhs.Add(disease); await db.SaveChangesAsync();
    db.ChangeTracker.Clear();

    if (args.Contains("--browser"))
    {
        var portProbe = new System.Net.Sockets.TcpListener(IPAddress.Loopback, 0);
        portProbe.Start();
        var apiOrigin = $"https://localhost:{((IPEndPoint)portProbe.LocalEndpoint).Port}";
        portProbe.Stop();
        Directory.CreateDirectory(Path.Combine(scratch, "wwwroot"));
        var apiStart = new ProcessStartInfo("dotnet")
        {
            WorkingDirectory = Path.Combine(root, "Backend", "Clinic.Api"),
            UseShellExecute = false,
            CreateNoWindow = true
        };
        apiStart.Environment["Clinic__CtReviewerIds"]=users["doctor2_e2e"].ToString();
        apiStart.Environment["Sheets__Mode"]="Mock";
        apiStart.Environment["Sheets__AutoSync"]="false";
        apiStart.Environment["Clinic__Name"]="Phòng khám đa khoa Tú Vy · Mô phỏng";
        apiStart.Environment["Clinic__Phone"]="0000 000 000";
        apiStart.Environment["Clinic__Address"]="Khu thực hành, cơ sở mô phỏng";
        apiStart.Environment["Clinic__FacilityCode"]="";
        foreach (var argument in new[] { "run", "-c",new DirectoryInfo(AppContext.BaseDirectory).Parent!.Name, "--no-build", "--no-launch-profile", "--", "--contentRoot", scratch })
            apiStart.ArgumentList.Add(argument);
        apiStart.Environment["ASPNETCORE_URLS"] = apiOrigin;
        apiStart.Environment["ASPNETCORE_ENVIRONMENT"] = "Development";
        apiStart.Environment["ConnectionStrings__DefaultConnection"] = options.ConnectionString;
        apiStart.Environment["Logging__LogLevel__Microsoft.EntityFrameworkCore.Database.Command"] = "Warning";
        apiStart.Environment["Jwt__Key"] = "Isolated-browser-fixture-" + Guid.NewGuid().ToString("N");
        apiStart.Environment["Jwt__Issuer"] = "clinic-browser-fixture";
        apiStart.Environment["Jwt__Audience"] = "clinic-browser-fixture";
        apiStart.Environment["Jwt__ExpireMinutes"] = "30";
        using var apiProcess = Process.Start(apiStart) ?? throw new InvalidOperationException("Không khởi động được Clinic.Api.");
        try
        {
            using var readiness = new HttpClient(new HttpClientHandler { ServerCertificateCustomValidationCallback =
                HttpClientHandler.DangerousAcceptAnyServerCertificateValidator }) { Timeout = TimeSpan.FromSeconds(2) };
            var ready = false;
            for (var attempt = 0; attempt < 60 && !apiProcess.HasExited; attempt++)
            {
                try
                {
                    using var response = await readiness.GetAsync($"{apiOrigin}/swagger/index.html");
                    if (response.IsSuccessStatusCode) { ready = true; break; }
                }
                catch (HttpRequestException) { }
                catch (TaskCanceledException) { }
                await Task.Delay(250);
            }
            if (!ready || apiProcess.HasExited) throw new InvalidOperationException($"Clinic.Api chưa sẵn sàng tại {apiOrigin}.");
            var script = Path.Combine(root, "docs", "thesis", "final-release", "MINH_CHUNG", "browser-e2e.mjs");
            var evidence = Directory.CreateDirectory(Path.Combine(output, "ClinicWorkflow.Browser")).FullName;
            var browserStart = new ProcessStartInfo("node") { WorkingDirectory = root, UseShellExecute = false,
                CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true };
            browserStart.ArgumentList.Add(script);
            browserStart.Environment["CLINIC_BROWSER_CT"]=browserCt?"1":"0";
            browserStart.Environment["CLINIC_BROWSER_TEST_PASSWORD"] = password;
            browserStart.Environment["CLINIC_BROWSER_EVIDENCE_DIR"] = evidence;
            browserStart.Environment["CLINIC_BROWSER_API_ORIGIN"] = apiOrigin;
            using var browserProcess = Process.Start(browserStart) ?? throw new InvalidOperationException("Không khởi động được kịch bản Chrome.");
            var browserOutput = browserProcess.StandardOutput.ReadToEndAsync();
            var browserErrors = browserProcess.StandardError.ReadToEndAsync();
            await browserProcess.WaitForExitAsync();
            Console.Write(await browserOutput);
            Console.Write(await browserErrors);
            var workflows = await db.LanKhams.AsNoTracking().Where(x => x.IdPhong == room.Id &&
                x.IdBenhNhanNavigation!.HoTen!.StartsWith("Bệnh nhân trình duyệt")).Select(x => new
                {
                    x.TrangThai, x.ChanDoanSoBo, x.ChanDoanCuoi, x.HuongXuTri,
                    Cls = x.ChiDinhDvkts.Count(), Drugs = x.DonThuocs.Count(),
                    Invoices = db.HoaDons.Count(h => h.IdBenhNhan == x.IdBenhNhan)
                }).ToListAsync();
            var paidBills = await db.HoaDons.AsNoTracking().Where(x => x.IdBenhNhanNavigation!.HoTen!.StartsWith("Bệnh nhân trình duyệt"))
                .Select(x => new { x.LoaiHoaDon, x.TrangThai, x.TongTien }).ToListAsync();
            await File.WriteAllTextAsync(Path.Combine(evidence, "browser-sql.json"), JsonSerializer.Serialize(new { workflows, paidBills }, new JsonSerializerOptions { WriteIndented = true }));
            Check(browserProcess.ExitCode == 0 && workflows.Count == 2 && workflows.All(x => x.TrangThai == "DA_KHAM") &&
                workflows.Count(x => x.Cls == 0 && x.Drugs == 0) == 1 && workflows.Count(x => x.Cls > 0 && x.Drugs > 0) == 1 &&
                workflows.All(x => x.ChanDoanSoBo == "Đánh giá sơ bộ có dấu tiếng Việt" &&
                    x.ChanDoanCuoi == "Chẩn đoán thử nghiệm tiếng Việt ở phòng khám" && x.HuongXuTri == (browserCt && x.Cls>0?"Hẹn khám":"Cho về")) &&
                paidBills.Count == 4 && paidBills.All(x => x.TrangThai == "DA_THANH_TOAN"), "Chrome → Clinic.Api → SQL: hai ca kết thúc với đúng chứng từ và chữ tiếng Việt");
            return;
        }
        finally
        {
            if (!apiProcess.HasExited) apiProcess.Kill(true);
            await apiProcess.WaitForExitAsync();
        }
    }

    Directory.CreateDirectory(scratch);
    Directory.CreateDirectory(Path.Combine(scratch, "wwwroot"));
    Directory.SetCurrentDirectory(scratch);
    var builder = WebApplication.CreateBuilder(new WebApplicationOptions { ContentRootPath = scratch, WebRootPath = "wwwroot", EnvironmentName = "Development" });
    builder.Logging.ClearProviders(); builder.WebHost.UseUrls("http://127.0.0.1:0");
    const string testKey = "Workflow-host-key-only-not-valid-for-production-2026";
    const string terminal = "E2ETEST1";
    var gatewayTestKey = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
    builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?> { ["Jwt:Key"] = testKey, ["Jwt:Issuer"] = "workflow-checks", ["Jwt:Audience"] = "workflow-checks", ["Jwt:ExpireMinutes"] = "30" });
    builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?> { ["Vnpay:TmnCode"] = terminal,
        ["Vnpay:HashSecret"] = gatewayTestKey, ["Vnpay:BaseUrl"] = "https://fixture.invalid/pay",
        ["Vnpay:CallbackUrl"] = "http://127.0.0.1/api/Vnpay/Callback" });
    builder.Configuration.AddInMemoryCollection(new Dictionary<string,string?> {
        ["Clinic:Name"]="Phòng khám đa khoa Tú Vy · Mô phỏng",["Clinic:Address"]="Khu thực hành, cơ sở mô phỏng",["Clinic:Phone"]="Điện thoại 0000 000 000",
        ["Clinic:CtReviewerIds"]=users["doctor2_e2e"].ToString(),["Clinic:FacilityCode"]="",["Sheets:Mode"]="Off",["Sheets:AutoSync"]="false"});
    builder.Services.AddDbContext<DACNDbContext>(o => o.UseSqlServer(options.ConnectionString));
    builder.Services.AddSingleton<TimeProvider>(billingClock);
    builder.Services.AddScoped<ICodeGenerator, CodeGenerator>(); builder.Services.AddScoped<PricingService>();
    builder.Services.AddScoped<IPasswordHasher, PasswordHasher>(); builder.Services.AddScoped<DonThuocValidatorService>();
    builder.Services.AddScoped<IHoaDonService, HoaDonService>(); builder.Services.AddScoped<IHoSoTrangThaiService, HoSoTrangThaiService>();
    builder.Services.AddScoped<IKhamBenhAuditService, KhamBenhAuditService>(); builder.Services.AddHttpContextAccessor();
    builder.Services.AddMemoryCache(); builder.Services.AddSignalR();
    builder.Services.AddControllers().AddApplicationPart(typeof(AuthController).Assembly).AddJsonOptions(o => o.JsonSerializerOptions.ReferenceHandler = System.Text.Json.Serialization.ReferenceHandler.IgnoreCycles);
    builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o => o.TokenValidationParameters = new()
    { ValidateIssuer = true, ValidIssuer = "workflow-checks", ValidateAudience = true, ValidAudience = "workflow-checks", ValidateLifetime = true, ValidateIssuerSigningKey = true, IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(testKey)) });
    if (ui74 || policyUi) builder.Services.AddCors();
    builder.Services.AddClinicAuthorization(); app = builder.Build();
    if (ui74 || policyUi) app.UseCors(policy => policy.SetIsOriginAllowed(o => Uri.TryCreate(o, UriKind.Absolute, out var uri)
        && uri.Host == "127.0.0.1").AllowAnyHeader().AllowAnyMethod().AllowCredentials());
    app.Use(async (context, next) => { try { await next(); } catch (Exception ex) { Console.WriteLine("TEST HOST: " + ex.GetType().Name + " " + ex.StackTrace?.Split('\n')[0]); throw; } });
    app.UseStaticFiles(new StaticFileOptions { FileProvider = new ClinicalResultFiles(app.Environment.WebRootFileProvider) });
    app.UseAuthentication(); app.UseAuthorization(); app.MapControllers();
    app.MapHub<Clinic.Api.Hubs.OperationsHub>("/hubs/operations");
    app.MapGet("/default-auth-check", () => Results.Ok());
    await app.StartAsync();
    var address = app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.Single();
    using var anonymous = new HttpClient { BaseAddress = new Uri(address) };
    async Task<HttpClient> Login(string username)
    {
        var response = await anonymous.PostAsJsonAsync("/api/Auth/login", new { tenDangNhap = username, matKhau = password });
        Check(response.IsSuccessStatusCode, "Đăng nhập bằng mật khẩu thật: " + username);
        var data = await response.Content.ReadFromJsonAsync<JsonObject>();
        var client = new HttpClient { BaseAddress = new Uri(address) };
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", data!["token"]!.GetValue<string>());
        return client;
    }
    async Task<JsonObject> Request(HttpClient client, HttpMethod method, string path, object? body, string label, params int[] statuses)
    {
        using var request = new HttpRequestMessage(method, path);
        if (body != null) request.Content = JsonContent.Create(body);
        using var response = await client.SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();
        var code = (int)response.StatusCode;
        if (!statuses.Contains(code)) Console.WriteLine($"Unexpected HTTP {code} at {path.Split('?')[0]}");
        Check(statuses.Contains(code), label);
        try { return JsonNode.Parse(text) as JsonObject ?? new(); } catch (JsonException) { return new(); }
    }
    foreach (var path in new[] { "/api/LanKham/lan-kham/1/detail", "/api/DonThuoc/lan-kham/1", "/api/HoaDon/1", "/api/bacsi/dvkt/lankham/1", "/api/pdf/dvkt/1", "/api/users/vaitro" })
        await Request(anonymous, HttpMethod.Get, path, null, "Chặn truy cập chưa đăng nhập: " + path, 401);
    var adminRole = await db.VaiTros.Where(x => x.Ten == "ADMIN").Select(x => x.Id).SingleAsync();
    await Request(anonymous, HttpMethod.Post, "/api/Auth/register", new { tenDangNhap = "self_admin", matKhau = password, vaiTroIds = new[] { adminRole } }, "Không tự cấp quyền ADMIN khi đăng ký công khai", 403);
    using var admin = await Login("admin_e2e"); using var reception = await Login("reception_e2e");
    using var doctorClient = await Login("doctor_e2e"); using var doctor2 = await Login("doctor2_e2e");
    using var lab = await Login("lab_e2e"); using var lab2 = await Login("lab2_e2e"); using var cashier = await Login("cashier_e2e");
    await Request(anonymous, HttpMethod.Post, "/api/Auth/register", new { tenDangNhap = "pending_e2e", matKhau = password }, "Đăng ký công khai tạo tài khoản chưa có vai trò", 200);
    Check(!await db.NguoiDungVaiTros.AnyAsync(x => x.IdNguoiDungNavigation!.TenDangNhap == "pending_e2e"), "Đăng ký công khai không nhận quyền nghiệp vụ ngầm định");
    if (policyUi || args.Contains("--policy-only"))
    {
        var preview = await Request(reception,HttpMethod.Get,"/api/chinh-sach",null,"CS · chưa cài vẫn tra cứu được",200);
        Check(!preview["sanSang"]!.GetValue<bool>() && await new ClinicPolicy(db).AllowRepeat(DateTime.Today),
            "CS · cài đặt cũ giữ nguyên mặc định");
        await Request(reception,HttpMethod.Post,"/api/chinh-sach/khoi-tao",null,"CS · nhân viên không thể tạo bảng",403);
        for(int attempt=0;attempt<2;attempt++)
            await Request(admin,HttpMethod.Post,"/api/chinh-sach/khoi-tao",null,"CS · quản trị khởi tạo không lặp",204);
    }
    if (policyUi)
    {
        var browser = new ProcessStartInfo("node") { WorkingDirectory=root, UseShellExecute=false };
        browser.ArgumentList.Add("Tests/ClinicWorkflow.Checks/V74Browser.mjs");
        browser.Environment["CLINIC_TEST_POLICIES"]="1";
        browser.Environment["CLINIC_BROWSER_EVIDENCE_DIR"]=output;
        browser.Environment["CLINIC_BROWSER_TEST_PASSWORD"]=password;
        browser.Environment["CLINIC_BROWSER_API_ORIGIN"]=address;
        using var proc = Process.Start(browser) ?? throw new Exception("Chrome unavailable.");
        await proc.WaitForExitAsync();
        Check(proc.ExitCode==0, "CS01 · Chrome tra cứu, cấu hình, kiểm tra lý do và lịch sử");
        Check(!(await new ClinicPolicy(db).AllowRepeat(DateTime.Today))
            && (await new ClinicPolicy(db).History("CS01")).Single().NguoiThayDoi==users["admin_e2e"],
            "CS01 · Đối chiếu trạng thái và người thao tác với SQL sau khi lưu trên giao diện");
        return;
    }
    if (policies)
    {
        const string listPath = "/api/chinh-sach";
        const string cs = listPath + "/CS01";
        var day = DateOnly.FromDateTime(DateTime.Today);
        object Change(bool enabled, int version, int days=0, string reason="Đối chiếu CS01 trên CSDL mô phỏng")
            => new { dangApDung=enabled, ngayHieuLuc=day.AddDays(days), lyDo=reason, phienBan=version };
        await Request(anonymous,HttpMethod.Get,listPath,null,"CS · từ chối truy cập ẩn danh",401);
        var list = await Request(reception,HttpMethod.Get,listPath,null,"CS · nhân viên đọc danh sách",200);
        Check(list["items"]!.AsArray().Count==8 && list["quanTri"]!.GetValue<bool>()==false && list["sanSang"]!.GetValue<bool>(),
            "CS · migration chạy hai lần, đủ tám mục và đúng quyền đọc");
        await Request(doctorClient,HttpMethod.Get,cs,null,"CS · bác sĩ xem chi tiết",200);
        await Request(doctorClient,HttpMethod.Put,cs,Change(false,0),"CS · bác sĩ không thể sửa",403);
        await Request(cashier,HttpMethod.Get,cs+"/lich-su",null,"CS · thu ngân không đọc lịch sử",403);
        await Request(admin,HttpMethod.Get,listPath+"/CS99",null,"CS · mã không tồn tại",404);
        await Request(admin,HttpMethod.Put,cs,Change(false,0,0,"  "),"CS01 · chặn lý do trống",400);
        await Request(admin,HttpMethod.Put,cs,Change(false,0,-1),"CS01 · chặn hồi tố",400);
        await Request(admin,HttpMethod.Put,cs,Change(true,0),"CS01 · không ghi lịch sử rỗng",400);
        foreach (var n in Enumerable.Range(2,7))
            await Request(admin,HttpMethod.Put,listPath+"/CS0"+n,Change(false,0),$"CS0{n} · chặn tắt chính sách cố định",409);
        var saved = await Task.WhenAll(Enumerable.Range(0,2).Select(_=>admin.PutAsJsonAsync(cs,Change(false,0,2))));
        Check(saved.Select(r=>(int)r.StatusCode).Order().SequenceEqual([200,409]),"CS01 · hai yêu cầu cùng phiên bản chỉ lưu một lần");
        var rules = new ClinicPolicy(db);
        Check(await rules.AllowRepeat(day.ToDateTime(TimeOnly.MinValue)) && !await rules.AllowRepeat(day.AddDays(2).ToDateTime(TimeOnly.MinValue)),
            "CS01 · áp dụng đúng mốc tương lai");
        await Request(admin,HttpMethod.Put,cs,Change(false,1,3),"CS01 · đổi lịch",200);
        await Request(admin,HttpMethod.Put,cs,Change(true,2),"CS01 · hủy lịch",200);
        Check(await rules.AllowRepeat(DateTime.Today.AddDays(4)),"CS01 · lịch cũ không kích hoạt trở lại");
        var logs = await admin.GetFromJsonAsync<JsonArray>(cs+"/lich-su");
        Check(logs!.Count==3 && logs.All(x=>x!["nguoiThayDoi"]!.GetValue<long>()==users["admin_e2e"])
            && logs[0]!["thaoTac"]!.GetValue<string>()=="Hủy lịch", "CS01 · lịch sử lưu đúng tác giả và thao tác");
        if (args.Contains("--policy-only"))
        {
            var groupPatient = new BenhNhan { HoTen="Đoàn kiểm thử chính sách", MaBn="E2E-POLICY", GioiTinh="Nam",
                NgaySinh=new(1996,5,1), DiaChiDuong="Đường mẫu", DiaChiXa="Xã mô phỏng", DiaChiTinh="Tỉnh mẫu", SoDienThoai="0000000071" };
            var company = new DoanKham { MaDoan="CS01-TEST", TenCongTy="Đơn vị mô phỏng", NgayKham=day,
                GioBatDau=new TimeOnly(8,0), CreatedAt=DateTime.Now };
            db.Add(groupPatient); db.Add(company);
            await db.SaveChangesAsync();
            DatLich Booking(string code) => new() { IdDoanKham=company.Id, IdBenhNhan=groupPatient.Id, MaDatLich=code,
                Ngay=day, GioBatDau=new TimeOnly(8,0), TrangThai="DA_DAT", Active=true, CreatedAt=DateTime.Now };
            var groupAppointment=Booking("CS01-AP1");
            db.Add(groupAppointment);
            db.Add(new HoSoBenhAn { IdBenhNhan=groupPatient.Id, MaHs="CS01-HS1", TrangThai="DA_KHAM", NgayTao=DateTime.Today,
                IdKhuTiepDon=area.Id, IdQuayTiepDon=counter.Id, IdNguoiTao=users["reception_e2e"] });
            await db.SaveChangesAsync();
            var checkin=$"/api/corporate-booking/groups/{company.Id}/quick-checkin";
            var repeat=new { appointmentId=groupAppointment.Id, lyDoTaoThemLuotTrongNgay="Bổ sung khám đoàn" };
            await Request(admin,HttpMethod.Put,cs,Change(false,3),"CS01 · tắt trước check-in đoàn",200);
            var reject=await Request(reception,HttpMethod.Post,checkin,repeat,"CS01 · đoàn không bỏ qua cấu hình tắt",409);
            Check(reject["state"]?.ToString()=="ADDITIONAL_VISIT_DISABLED","CS01 · đúng nguyên nhân từ chối đoàn");
            await Request(admin,HttpMethod.Put,cs,Change(true,4),"CS01 · bật trước check-in đoàn",200);
            var missing=await Request(reception,HttpMethod.Post,checkin,new {appointmentId=groupAppointment.Id},"CS01 · đoàn thiếu lý do",409);
            Check(missing["state"]?.ToString()=="NEED_ADDITIONAL_VISIT_REASON","CS01 · yêu cầu bổ sung lý do");
            await Request(reception,HttpMethod.Post,checkin,repeat,"CS01 · check-in lại có lý do",200);
            Check(await db.HoSoBenhAns.AnyAsync(h=>h.IdDoanKham==company.Id && h.GhiChu!.Contains("Bổ sung khám đoàn")),
                "CS01 · lý do được lưu trên hồ sơ khám đoàn");
            var other=Booking("CS01-AP2");
            other.GioBatDau=new TimeOnly(10,0);
            db.Add(other); await db.SaveChangesAsync();
            await Request(reception,HttpMethod.Post,checkin,new {appointmentId=other.Id},"BR01 · không được tạo thêm khi còn hồ sơ đoàn hoạt động",409);
            Check(await db.HoSoBenhAns.CountAsync(h=>h.IdDoanKham==company.Id)==1,"BR01 · đoàn không có ghi dở dang");

            var pricePath = $"/api/DanhMucDichVu/dich-vu-gia/{selfPayPrice.Id}";
            object Version(decimal amount, int offset) => new { idDichVu=service.Id, idPhong=room.Id,
                donGia=amount, ngayApDung=DateTime.Today.AddDays(offset), hoatDong=true };
            await Request(admin,HttpMethod.Put,pricePath,Version(121000,-1),"CS08 · từ chối sửa giá hồi tố",400);
            await Request(admin,HttpMethod.Put,pricePath,Version(122000,1),"CS08 · thêm giá ngày mai",200);
            Check(await pricing.GetCurrentPriceAsync(service.Id,room.Id,"Tự phí")==100000,"CS08 · giá ngày mai không áp dụng hôm nay");
            await Request(admin,HttpMethod.Put,pricePath,Version(123000,0),"CS08 · tạo phiên bản trong ngày",200);
            await Request(admin,HttpMethod.Put,pricePath,Version(124000,0),"CS08 · điều chỉnh lần hai cùng ngày",200);
            Check(await pricing.GetCurrentPriceAsync(service.Id,room.Id,"Tự phí")==124000,
                "CS08 · cùng ngày ưu tiên bản ghi mới nhất");
            billingClock.Days=1;
            Check(await pricing.GetCurrentPriceAsync(service.Id,room.Id,"Tự phí")==122000,
                "CS08 · qua ngày ưu tiên ngày mới hơn kể cả khi id nhỏ hơn");
            return;
        }
    }
    if (ui74)
    {
        var ui = new V74Cancellation(db,new V74Trace(db,output),output,Check,reception,doctorClient,cashier,admin,
            users["reception_e2e"],users["doctor_e2e"],users["cashier_e2e"],area.Id,otherArea.Id,counter.Id,room.Id,service.Id,labService.Id,drug.Id);
        await ui.VerifyBrowser(root,password);
        return;
    }
    using var pending = await Login("pending_e2e");
    await Request(pending, HttpMethod.Get, "/api/LanKham/cho-kham", null, "Tài khoản chưa được cấp vai trò không được mở khám bệnh", 403);
    var doctorRole = await db.VaiTros.Where(x => x.Ten == "BAC_SI").Select(x => x.Id).SingleAsync();
    await Request(admin, HttpMethod.Post, "/api/Auth/register", new { tenDangNhap = "assigned_e2e", matKhau = password, vaiTroIds = new[] { doctorRole } }, "Quản trị viên được tạo tài khoản kèm vai trò", 200);
    await Request(reception, HttpMethod.Patch, "/api/users/vaitroquyen/" + adminRole, Array.Empty<object>(), "Tiếp đón không được sửa phân quyền", 403);
    // Authentication, role grants and ownership are exercised through the same policy as Clinic.Api.
    var actorId = users["reception_e2e"];
    var adminId = users["admin_e2e"];
    foreach (var endpoint in new[] { "/default-auth-check", "/api/users", "/api/nguoidung", "/api/Auth/me",
        "/api/DanhMucThuoc/thuoc", "/api/DanhMucDichVu/dich-vu", "/api/Thuoc", "/api/sinhhieu/lankham/1" })
        await Request(anonymous, HttpMethod.Get, endpoint, null, "F01–03 · yêu cầu phiên " + endpoint, 401);
    await Request(anonymous, HttpMethod.Post, "/api/users", new {}, "F01 · tạo tài khoản cần đăng nhập", 401);
    await Request(anonymous, HttpMethod.Post, "/api/sinhhieu", new {}, "F03 · ghi sinh hiệu cần đăng nhập", 401);
    await Request(anonymous, HttpMethod.Post, "/hubs/operations/negotiate?negotiateVersion=1", null, "SignalR · không có phiên", 401);
    await Request(reception, HttpMethod.Post, "/hubs/operations/negotiate?negotiateVersion=1", null, "SignalR · phiên hợp lệ", 200);
    await Request(anonymous, HttpMethod.Get, "/api/operations/health", null, "Health · chỉ báo trạng thái công khai", 200);
    await Request(admin, HttpMethod.Get, "/api/users", null, "F01 · quản trị đọc danh sách", 200);
    await Request(admin, HttpMethod.Get, "/api/nguoidung", null, "F01 · quản trị mở màn hình người dùng", 200);
    await Request(reception, HttpMethod.Get, "/api/users", null, "F01 · thiếu NGUOI_DUNG", 403);
    await Request(reception, HttpMethod.Patch, $"/api/users/{adminId}/lock", new { khoa=true }, "F01 · không khóa người khác",403);
    await Request(admin, HttpMethod.Patch, $"/api/users/{adminId}/lock", new { khoa=true }, "F01 · tránh tự khóa quản trị",403);
    await Request(reception, HttpMethod.Get, $"/api/users/{adminId}/permissions", null, "F01 · sai phạm vi quyền",403);
    await Request(reception, HttpMethod.Get, $"/api/users/{actorId}/permissions", null, "F01 · xem quyền của mình",200);
    var me = await Request(reception, HttpMethod.Get, "/api/Auth/me", null, "F02 · hồ sơ không cần id",200);
    Check(me["id"]!.GetValue<long>() == actorId, "F02 · danh tính lấy từ phiên");
    await Request(reception,HttpMethod.Get,$"/api/Auth/me?id={adminId}",null,"F02 · từ chối đọc sai người",403);
    await Request(reception,HttpMethod.Put,$"/api/Auth/me/{adminId}",new { tenDangNhap="changed" },"F02 · từ chối sửa sai người",403);
    using (var multipart = new MultipartFormDataContent { { new ByteArrayContent(new byte[]{1,2,3}), "file", "fixture.png" } })
        Check((await reception.PostAsync($"/api/Auth/me/{adminId}/avatar",multipart)).StatusCode == HttpStatusCode.Forbidden,
            "F02 · từ chối avatar sai người");
    Check(await db.NguoiDungs.AnyAsync(u=>u.Id==adminId && u.HoatDong==true && u.TenDangNhap=="admin_e2e" && u.AnhDaiDien==null),
        "F01–02 · tài khoản đích nguyên vẹn sau từ chối");
    await Request(reception,HttpMethod.Put,$"/api/Auth/me/{actorId}",new { tenDangNhap="reception_e2e",hoTen="Tiếp đón mô phỏng" },
        "F02 · cập nhật hồ sơ chính mình",200);
    await Request(doctorClient,HttpMethod.Delete,$"/api/DanhMucThuoc/thuoc/{drug.Id}",null,"F03 · tra thuốc không cho phép xóa",403);
    await Request(anonymous,HttpMethod.Post,"/api/DanhMucThuoc/thuoc-gia",new {},"F03 · giá thuốc yêu cầu phiên",401);
    await Request(admin,HttpMethod.Get,"/api/DanhMucThuoc/thuoc",null,"F03 · quản trị xem danh mục",200);
    await Request(cashier,HttpMethod.Get,"/api/Thuoc",null,"F03 · thu ngân không tra tồn phục vụ kê đơn",403);
    Check(await db.Thuocs.AnyAsync(t=>t.Id==drug.Id && t.HoatDong==true), "F03 · không đổi thuốc khi thiếu quyền");
    var patientRequest = new PatientCreateRequest { Ho_ten = "Bệnh nhân mô phỏng E2E", Ngay_sinh = new(1995, 1, 1), Gioi_tinh = "Nam", CCCD = "000000900001", So_dien_thoai = "0909000901", Dia_chi_tinh = "Kiểm thử", Dia_chi_xa = "Kiểm thử", IdempotencyKey = "patient-e2e" };
    await Request(cashier, HttpMethod.Post, "/api/tiepdon/v2/patients/upsert", patientRequest, "Thu ngân không được tạo tiếp đón", 403);
    var patient = await Request(reception, HttpMethod.Post, "/api/tiepdon/v2/patients/upsert", patientRequest, "Tiếp đón tạo bệnh nhân mô phỏng", 200);
    var patientId = patient["patient"]!["id"]!.GetValue<long>();
    await Request(reception, HttpMethod.Post, "/api/tiepdon/v2/patients/upsert", patientRequest, "Lưu lặp bệnh nhân với cùng khóa yêu cầu", 200);
    patientRequest.ExpectedPatientId = patientId + 1;
    await Request(reception, HttpMethod.Post, "/api/tiepdon/v2/patients/upsert", patientRequest, "Check-in không được ghi vào bệnh nhân khác với lịch đã chọn", 409);
    Check(await db.BenhNhans.CountAsync() == 1, "Lưu lặp không tạo trùng bệnh nhân");
    const string appointmentsPath = "/api/tiepdon/v2/appointments";
    const string receptionSavePath = "/api/tiepdon/v2/encounters/save";
    var appointmentDate = DateOnly.FromDateTime(DateTime.Today);
    var booking = new AppointmentCreateRequest { RequestId = Guid.NewGuid(), IdBenhNhan = patientId, Ngay = appointmentDate, GioBatDau = new(9, 0), GioKetThuc = new(9, 15) };
    await Request(cashier, HttpMethod.Post, appointmentsPath, booking, "Thu ngân không được tạo lịch hẹn", 403);
    var appointment = await Request(reception, HttpMethod.Post, appointmentsPath, booking, "Tiếp đón đặt lịch cho bệnh nhân", 201);
    var appointmentId = appointment["id"]!.GetValue<long>();
    var appointmentCode = appointment["maDatLich"]!.GetValue<string>();
    var replay = await Request(reception, HttpMethod.Post, appointmentsPath, booking, "Gửi lại yêu cầu đặt lịch", 200);
    Check(replay["id"]!.GetValue<long>() == appointmentId && await db.DatLiches.CountAsync() == 1, "Gửi lại yêu cầu giữ nguyên lịch hẹn");
    var appointmentList = await Request(reception, HttpMethod.Get, $"{appointmentsPath}?date={appointmentDate:yyyy-MM-dd}", null, "Tải danh sách lịch theo ngày", 200);
    var listed = appointmentList["items"]![0]!;
    Check(listed["canCheckIn"]!.GetValue<bool>() && listed["trangThai"]!.GetValue<string>() == "DA_DAT", "Lịch trong ngày sẵn sàng check-in");
    var bookingDetail = await Request(reception, HttpMethod.Get, $"{appointmentsPath}/{appointmentId}", null, "Nạp bệnh nhân và giờ hẹn vào màn check-in", 200);
    Check(bookingDetail["patient"]!["id"]!.GetValue<long>() == patientId
        && bookingDetail["appointment"]!["maDatLich"]!.GetValue<string>() == appointmentCode,
        "Chi tiết lịch trả đúng bệnh nhân và mã hẹn");

    var otherBooking = new AppointmentCreateRequest { IdBenhNhan = patientId, Ngay = appointmentDate.AddDays(1), GioBatDau = new(9, 0) };
    var tomorrow = await Request(reception, HttpMethod.Post, appointmentsPath, otherBooking, "Tạo lịch ngày mai", 201);
    var intake = new ReceptionCreateRecordRequest { IdBenhNhan = patientId, IdNguoiTao = users["reception_e2e"], ChuyenSangDangKyDichVu = true, IdempotencyKey = "encounter-e2e", SinhHieu = new() { NhietDo = 37, NhipTim = 75, HuyetApTamThu = 120, HuyetApTamTruong = 80, NhipTho = 18, SpO2 = 98, ChieuCao = 170, CanNang = 65 }, ThongTinTiepDon = new() { IdKhuTiepDon = area.Id, IdQuayTiepDon = counter.Id, NguonTiepNhan = "Đặt lịch", AppointmentCode = tomorrow["maDatLich"]!.GetValue<string>(), LoaiKham = "Khám mới", LyDoKham = "Ca mô phỏng phục vụ kiểm thử", MucUuTien = "Thường", DoiTuongThanhToan = "Tự phí" } };
    var wrongDate = await Request(reception, HttpMethod.Post, receptionSavePath, intake, "Chặn check-in sai ngày", 409);
    Check(wrongDate["state"]!.GetValue<string>() == "APPOINTMENT_WRONG_DATE", "Check-in sai ngày trả lý do rõ ràng");

    intake.ThongTinTiepDon!.AppointmentCode = appointmentCode;
    var dictionaries = await Request(reception, HttpMethod.Get, "/api/tiepdon/v2/dictionaries", null, "Danh mục tiếp đón", 200);
    var paymentOptions = dictionaries["doiTuongThanhToan"]!.AsArray().Select(x => x!.GetValue<string>()).ToArray();
    Check(paymentOptions.Contains("Tự phí") && !paymentOptions.Contains("Bảo hiểm"), "Tiếp đón không có lựa chọn BHYT");
    intake.ThongTinTiepDon.DoiTuongThanhToan = "Bảo hiểm";
    var unsupported = await Request(reception, HttpMethod.Post, receptionSavePath, intake, "Không tạo tiếp đón BHYT qua API", 400);
    Check(unsupported["errors"]?["doi_tuong_thanh_toan"] != null, "API từ chối đối tượng thanh toán đã bỏ");
    intake.ThongTinTiepDon.DoiTuongThanhToan = "Tự phí";
    var encounter = await Request(reception, HttpMethod.Post, receptionSavePath, intake, "Check-in, lưu hồ sơ và sinh hiệu", 200);
    var encounterId = encounter["encounter"]!["id"]!.GetValue<long>();
    var listToday = await Request(reception, HttpMethod.Get, "/api/tiepdon/v2/encounters?tab=today", null,
        "Tiếp đón tải hồ sơ hôm nay", 200);
    Check(listToday["items"]!.AsArray().Any(x => x!["id"]!.GetValue<long>() == encounterId
        && x["appointmentCode"]?.ToString() == appointmentCode && x["sttTiepDon"]!.GetValue<int>() > 0),
        "Danh sách giữ mã lịch hẹn và số thứ tự");
    var listPending = await Request(reception, HttpMethod.Get, "/api/tiepdon/v2/encounters?tab=pending", null,
        "Tiếp đón tải hồ sơ chờ từ ngày trước", 200);
    Check(!listPending["items"]!.AsArray().Any(x => x!["id"]!.GetValue<long>() == encounterId),
        "Hồ sơ mới không lặp trong danh sách từ ngày trước");
    var encounterMeta = await db.HoSoBenhAns.Where(h => h.Id == encounterId).Select(h => h.GhiChu).SingleAsync();
    var savedMeta = JsonNode.Parse(encounterMeta!["[RECEPTION_META]".Length..])!.AsObject();
    Check(savedMeta["paymentObject"]!.GetValue<string>() == "Tự phí" && !savedMeta.ContainsKey("insurance"),
        "Lượt khám mới chỉ lưu đối tượng thanh toán, không lưu thẻ BHYT");
    await Request(reception, HttpMethod.Post, receptionSavePath, intake, "Lưu lặp hồ sơ có cùng khóa yêu cầu", 200);
    intake.IdempotencyKey = "duplicate-appointment-check-in";
    var duplicateCheckIn = await Request(reception, HttpMethod.Post, receptionSavePath, intake, "Chặn dùng lại lịch đã check-in", 409);
    Check(duplicateCheckIn["state"]!.GetValue<string>() == "APPOINTMENT_NOT_AVAILABLE", "Lịch hẹn chỉ được check-in một lần");
    var reopened = await Request(reception, HttpMethod.Get, $"/api/tiepdon/v2/encounters/{encounterId}/reception", null, "Mở lại lượt khám từ lịch hẹn", 200);
    Check(reopened["appointment"]!["id"]!.GetValue<long>() == appointmentId
        && reopened["appointment"]!["maDatLich"]!.GetValue<string>() == appointmentCode
        && await db.LanKhams.AnyAsync(visit => visit.IdHoSo == encounterId && visit.IdDatLich == appointmentId),
        "Mở lại lượt khám đọc mã hẹn từ khóa ngoại đã lưu");
    var checkedInList = await Request(reception, HttpMethod.Get, $"{appointmentsPath}?date={appointmentDate:yyyy-MM-dd}", null, "Tải lại danh sách sau check-in", 200);
    var checkedInRow = checkedInList["items"]![0]!;
    Check(checkedInRow["trangThai"]!.GetValue<string>() == "DA_CHECKIN" && checkedInRow["idHoSo"]!.GetValue<long>() == encounterId,
        "Danh sách lịch hẹn giữ đúng hồ sơ để mở lại");

    otherBooking.Ngay = appointmentDate;
    otherBooking.GioBatDau = new(14, 0);
    var extraAppointment = await Request(reception, HttpMethod.Post, appointmentsPath, otherBooking, "Tạo lịch khác cùng ngày", 201);
    var extraAppointmentId = extraAppointment["id"]!.GetValue<long>();
    intake.ThongTinTiepDon.AppointmentCode = extraAppointment["maDatLich"]!.GetValue<string>();
    await Request(reception, HttpMethod.Post, receptionSavePath, intake, "Chặn check-in khi đã có hồ sơ đang hoạt động", 409);
    Check(await db.DatLiches.AnyAsync(item => item.Id == extraAppointmentId && item.TrangThai == "DA_DAT"),
        "Check-in thất bại trả lịch về trạng thái đã đặt");
    Check(await db.HoSoBenhAns.CountAsync() == 1, "Không tạo trùng hồ sơ đang hoạt động");
    var roomPath = $"/api/tiepdon/v2/encounters/{encounterId}/exam-room";
    var roomOptions = await Request(reception, HttpMethod.Get, roomPath, null, "Tiếp đón tải phòng khám trong khu", 200);
    Check(roomOptions["rooms"]!.AsArray().All(x => x!["idPhong"]!.GetValue<int>() != otherRoom.Id) &&
        roomOptions["serviceOrder"] == null, "Màn tiếp đón chỉ nhận danh sách phòng cùng khu");
    var roomPrice = roomOptions["rooms"]!.AsArray().Single(x => x!["idPhong"]!.GetValue<int>() == room.Id)!
        ["dichVuKham"]!.AsArray().Single()!;
    Check(roomPrice["id"]!.GetValue<long>() == service.Id && roomPrice["donGia"]!.GetValue<decimal>() == 100000m,
        "Tiếp đón thấy đơn giá hiện hành của dịch vụ tại phòng");
    await Request(reception, HttpMethod.Post, roomPath, new { idPhong = otherRoom.Id }, "Chặn chọn phòng thuộc khu khác", 400);
    await Request(cashier, HttpMethod.Post, roomPath, new { idPhong = room.Id }, "Thu ngân không được chuyển phòng", 403);
    var order = new ServiceOrderRequestDto { EncounterId = encounterId, PatientId = patientId, ServiceIds = new() { service.Id } };
    await Request(reception, HttpMethod.Post, "/api/chidinh/v2/service-orders/confirm", order, "Tiếp đón không được gọi API cũ để chọn dịch vụ", 403);
    var roomRequests = await Task.WhenAll(Enumerable.Range(0, 2).Select(_ =>
        reception.PostAsJsonAsync(roomPath, new { idPhong = room.Id })));
    try { Check(roomRequests.All(x => x.IsSuccessStatusCode), "Hai yêu cầu chọn cùng phòng trả về cùng một lượt"); }
    finally { foreach (var response in roomRequests) response.Dispose(); }
    var visit = await db.LanKhams.AsNoTracking().SingleAsync(x => x.IdHoSo == encounterId);
    Check(visit.IdPhong == room.Id && visit.TrangThai == "CHO_KHAM" && visit.IdBacSi == null &&
        !await db.HoaDons.AnyAsync() && !await db.LanKhamDichVus.AnyAsync(),
        "Chọn phòng đưa đúng một lượt vào hàng đợi và chưa chọn dịch vụ, bác sĩ hoặc lập hóa đơn");
    Check(visit.IdSinhHieu.HasValue, "Lượt vào phòng khám giữ liên kết sinh hiệu tiếp đón");
    Check(visit.IdDatLich == appointmentId, "Lượt vào phòng khám giữ liên kết lịch hẹn");
    var servicePath = $"/api/LanKham/{visit.Id}/dich-vu-kham";
    var chooseService = new { idDichVus = new[] { service.Id } };
    await Request(reception, HttpMethod.Post, servicePath, chooseService, "Tiếp đón không được chọn dịch vụ trên lượt", 403);
    await Request(doctorClient, HttpMethod.Patch, $"/api/LanKham/{visit.Id}/start", null, "Bác sĩ bắt đầu khám đúng phòng", 200);
    Check(await db.LanKhams.AnyAsync(x => x.Id == visit.Id && x.IdBacSi == users["doctor_e2e"]), "Bắt đầu khám gán bác sĩ đang phụ trách");
    var vitalsUrl = $"/api/sinhhieu/lankham/{visit.Id}";
    await Request(reception,HttpMethod.Get,vitalsUrl,null,"F03 · tiếp đón đúng khu",200);
    await Request(doctorClient,HttpMethod.Get,vitalsUrl,null,"F03 · bác sĩ phụ trách",200);
    await Request(doctor2,HttpMethod.Get,vitalsUrl,null,"F03 · bác sĩ khác cùng phòng",403);
    await Request(cashier,HttpMethod.Get,vitalsUrl,null,"F03 · thu ngân không đọc sinh hiệu",403);
    var vitalCount = await db.SinhHieus.CountAsync();
    var measurement = new { idLanKham=visit.Id, nhietDo=37, nhipTim=75 };
    await Request(doctor2,HttpMethod.Post,"/api/sinhhieu",measurement,"F03 · không thêm sinh hiệu ngoài lượt",403);
    Check(await db.SinhHieus.CountAsync()==vitalCount, "F03 · SQL không phát sinh số đo khi từ chối");
    await Request(doctorClient,HttpMethod.Post,"/api/sinhhieu",measurement,"F03 · bác sĩ thêm sinh hiệu đúng lượt",200);
    await Request(doctorClient,HttpMethod.Patch,$"/api/LanKham/{visit.Id}/reopen",new {lyDo="Kiểm thử"},"BR05 · không mở lại lượt đang khám",409);
    var examCatalog = await Request(doctorClient, HttpMethod.Get, servicePath, null, "Bác sĩ tải danh mục dịch vụ theo phòng", 200);
    Check(examCatalog["catalog"]!.AsArray().Single()!["id"]!.GetValue<long>() == service.Id, "Danh mục bác sĩ có đúng dịch vụ của phòng");
    Check(examCatalog["catalog"]!.AsArray().Single()!["donGia"]!.GetValue<decimal>() == roomPrice["donGia"]!.GetValue<decimal>(),
        "Đơn giá tại màn chọn phòng trùng đơn giá bác sĩ thấy");
    await Request(doctor2, HttpMethod.Post, servicePath, chooseService, "Bác sĩ khác không được chọn dịch vụ của lượt", 403);
    await Request(doctorClient, HttpMethod.Post, servicePath, new { idDichVus = new[] { otherService.Id } }, "Chặn chọn dịch vụ thuộc phòng khác", 400);
    var serviceRequests = await Task.WhenAll(Enumerable.Range(0, 2).Select(_ =>
        doctorClient.PostAsJsonAsync(servicePath, chooseService)));
    try { Check(serviceRequests.All(x => x.IsSuccessStatusCode), "Bác sĩ xác nhận đồng thời nhận lại cùng hóa đơn"); }
    finally { foreach (var response in serviceRequests) response.Dispose(); }
    Check(await db.LanKhamDichVus.CountAsync(x => x.IdLanKham == visit.Id) == 1, "Dịch vụ khám chỉ ghi một lần");
    var examInvoice = await db.HoaDons.AsNoTracking().SingleAsync();
    Check(examInvoice.TongTien == 100000 && examInvoice.LoaiHoaDon == "KHAM" &&
        examInvoice.IdLanKham == visit.Id && examInvoice.IdBenhNhan == patientId,
        "Hóa đơn khám có giá từ CSDL và đúng lượt, đúng bệnh nhân");
    await Request(reception, HttpMethod.Put, $"/api/HoaDon/xac-nhan-thanh-toan/{examInvoice.Id}", users["cashier_e2e"], "Tiếp đón không thể xác nhận thu tiền", 403);
    await Request(cashier, HttpMethod.Put, $"/api/HoaDon/xac-nhan-thanh-toan/ma/{examInvoice.MaHd}", new { hinhThucThanhToan = "VNPAY" }, "Không cho xác nhận VNPay thủ công thay callback", 400);
    using var secondCashier = await Login("cashier2_e2e");
    var payExam = $"/api/HoaDon/xac-nhan-thanh-toan/{examInvoice.Id}";
    var simultaneousPayments = await Task.WhenAll(
        cashier.PutAsJsonAsync(payExam, users["cashier_e2e"]),
        secondCashier.PutAsJsonAsync(payExam, users["cashier2_e2e"]));
    try
    {
        Check(simultaneousPayments.Count(x => x.IsSuccessStatusCode) == 1
            && simultaneousPayments.Count(x => x.StatusCode is HttpStatusCode.BadRequest or HttpStatusCode.Conflict) == 1,
            "Hai yêu cầu thu tiền đồng thời chỉ có một yêu cầu thành công");
    }
    finally { foreach (var response in simultaneousPayments) response.Dispose(); }
    var winner = simultaneousPayments[0].IsSuccessStatusCode ? users["cashier_e2e"] : users["cashier2_e2e"];
    Check(await db.HoaDons.CountAsync(x => x.Id == examInvoice.Id && x.IdThuNgan == winner &&
        x.TrangThai == "DA_THANH_TOAN" && x.NgayThanhToan != null) == 1, "BR06 · hai tài khoản thu ngân, lưu đúng người thắng");
    Check(await db.LanKhams.CountAsync(x => x.IdHoSo == encounterId && x.IdPhong == room.Id && x.TrangThai == "DANG_KHAM") == 1,
        "Thanh toán phí khám không tạo thêm lượt hoặc đưa bệnh nhân trở lại hàng đợi");
    await Request(cashier, HttpMethod.Put, $"/api/HoaDon/xac-nhan-thanh-toan/{examInvoice.Id}", users["cashier_e2e"], "Chặn thanh toán hóa đơn hai lần", 400);
    await CheckPrescriptionSafety();

    async Task CheckPrescriptionSafety()
    {
        Thuoc Sample(string code, string ingredient, int days = 100) => new()
        {
            Ma = "RX_" + code, Ten = "Mẫu " + code, HoatChat = ingredient, DonVi = "Viên",
            HanSuDung = DateOnly.FromDateTime(DateTime.Today.AddDays(days)),
            SoLuongTon = 100, HoatDong = true, DonGia = 1000
        };
        var first = Sample("A", "A");
        var second = Sample("B", "B");
        var duplicate = Sample("B2", "B");
        var severe = Sample("C", "C");
        var caution = Sample("D", "D");
        var limited = Sample("E", "E");
        var allergen = Sample("F", "F");
        var expired = Sample("G", "G", -1);
        db.AddRange(first, second, duplicate, severe, caution, limited, allergen, expired);
        await db.SaveChangesAsync();
        db.AddRange(
            new TuongTacThuoc { IdThuoc1 = first.Id, IdThuoc2 = severe.Id, MucDo = 3, CanhBao = "QT" },
            new TuongTacThuoc { IdThuoc1 = first.Id, IdThuoc2 = caution.Id, MucDo = 2, CanhBao = "Giảm hấp thu" },
            new ThuocLieuChuan { IdThuoc = limited.Id, LieuToiDaNgay = 3 },
            new BenhNhanDiUngThuoc { IdBenhNhan = patientId, IdThuoc = allergen.Id },
            new ChongChiDinhBenhThuoc { IdBenh = disease.Id, IdThuoc = limited.Id });
        await db.SaveChangesAsync();

        async Task Expect(string label, Thuoc[] items, string? error = null, string? warning = null,
            int quantity = 1, long? diagnosis = null)
        {
            var response = await doctorClient.PostAsJsonAsync("/api/DonThuoc/check", new DonThuocCreateDto
            {
                IdLanKham = visit.Id, IdBenhNhan = patientId, IdBacSi = users["doctor_e2e"],
                IdBenh = diagnosis, SoNgayUong = 1,
                ChiTiet = items.Select(t => new DonThuocChiTietCreateDto
                    { IdThuoc = t.Id, SoLuong = quantity, Sang = quantity }).ToList()
            });
            using (response)
            {
                response.EnsureSuccessStatusCode();
                var result = await response.Content.ReadFromJsonAsync<JsonObject>();
                static bool Matches(JsonNode? node, string? expected) => node is JsonArray messages &&
                    (expected == null ? messages.Count == 0 :
                        messages.Count == 1 && messages[0]!.ToString().Contains(expected));
                Check(result!["isSafe"]!.GetValue<bool>() == (error == null)
                    && Matches(result["errors"], error) && Matches(result["warnings"], warning), "Đơn thuốc · " + label);
            }
        }
        await Expect("hợp lệ", [first, second]);
        await Expect("trùng hoạt chất", [second, duplicate], error: "Trùng hoạt chất");
        await Expect("tương tác mức 3", [first, severe], error: "QT");
        await Expect("tương tác mức 2", [first, caution], warning: "Giảm hấp thu");
        await Expect("vượt liều", [limited], warning: "Quá liều", quantity: 4);
        await Expect("dị ứng", [allergen], error: "Dị ứng");
        await Expect("chống chỉ định trên màn hình", [limited], error: "Chống chỉ định", diagnosis: disease.Id);
        await Expect("hết hạn", [expired], error: "hết hạn");
        await Expect("bỏ qua bệnh không tồn tại", [limited], diagnosis: -1);
        var current = db.LanKhams.Where(x => x.Id == visit.Id);
        await current.ExecuteUpdateAsync(u => u.SetProperty(x => x.IdBenh, disease.Id));
        try
        {
            await Expect("vẫn kiểm tra bệnh đã lưu", [limited], error: "Chống chỉ định", diagnosis: -1);
        }
        finally { await current.ExecuteUpdateAsync(u => u.SetProperty(x => x.IdBenh, visit.IdBenh)); }
        var catalog = await doctorClient.GetFromJsonAsync<JsonArray>("/api/thuoc");
        Check(catalog!.Any(t => t!["id"]!.GetValue<long>() == expired.Id &&
            t["hanSuDung"]!.GetValue<string>() == expired.HanSuDung!.Value.ToString("yyyy-MM-dd")), "Danh mục giữ thuốc hoạt động đã hết hạn");
    }

    var visitDetail = await Request(doctorClient, HttpMethod.Get, $"/api/LanKham/lan-kham/{visit.Id}/detail", null, "Bác sĩ mở lại chi tiết lượt khám đã đặt lịch", 200);
    var signer = await doctorClient.GetFromJsonAsync<JsonObject>("/api/Auth/me");
    var mark = signer?["sampleSignature"]?.GetValue<string>();
    Check(mark == SampleSignature.DataUri(users["doctor_e2e"]) &&
        mark == visitDetail["bacSi"]?["sampleSignature"]?.GetValue<string>(),
        "Chữ ký mẫu trên lượt khám khớp tài khoản bác sĩ");
    Check(users.Values.Select(SampleSignature.DataUri).Distinct().Count() == users.Count,
        "Mỗi tài khoản kiểm thử có nét ký riêng");
    Check(visitDetail["appointment"]!["maDatLich"]!.GetValue<string>() == appointmentCode, "Chi tiết khám trả đúng mã lịch hẹn");
    await Request(doctor2, HttpMethod.Patch, $"/api/LanKham/{visit.Id}/start", null, "Bác sĩ khác không chiếm lượt đã nhận", 400, 403);
    await Request(doctor2, HttpMethod.Get, $"/api/LanKham/lan-kham/{visit.Id}/detail", null, "Bác sĩ khác không đọc chi tiết lượt ngoài phạm vi", 400, 403);
    await Request(doctorClient, HttpMethod.Put, $"/api/LanKham/{visit.Id}", new LanKhamUpdateDto(), "Chặn kết luận thiếu dữ liệu", 400);
    await Request(doctorClient, HttpMethod.Post, "/api/bacsi/dvkt/chidinh", new CreateChiDinhDVKTDto { IdLanKham = visit.Id, IdBacSi = users["doctor_e2e"], IdDVKT = labService.Id, SoLuong = 1, ChanDoanChiDinh="Đánh giá sức khỏe mô phỏng", GhiChu="Kiểm tra chỉ số trên mẫu thực hành" }, "Bác sĩ chỉ định cận lâm sàng", 200);
    var indication = await db.ChiDinhDvkts.AsNoTracking().SingleAsync();
    foreach(var endpoint in new[] { $"/api/bacsi/dvkt/lankham/{visit.Id}", $"/api/bacsi/dvkt/lankham/{visit.Id}/tonghop",
        $"/api/DonThuoc/lan-kham/{visit.Id}", $"/api/DonThuoc/tong-hop/lan-kham/{visit.Id}" })
        await Request(doctor2,HttpMethod.Get,endpoint,null,"BR04 · từ chối khác bác sĩ "+endpoint,403);
    var labInvoice = await db.HoaDons.AsNoTracking().SingleAsync(x => x.LoaiHoaDon == "DVKT");
    async Task<int> PendingCount()
    {
        var queue = await lab.GetFromJsonAsync<JsonArray>("/api/ktv/dvkt/pending");
        return queue!.Count(item => item!["id"]!.GetValue<long>() == indication.Id);
    }
    Check(await PendingCount() == 0, "KTV không thấy chỉ định chưa thu tiền");
    var unpaidOrder = await Request(lab, HttpMethod.Patch, $"/api/ktv/dvkt/nhan/{indication.Id}", null, "Cận lâm sàng chưa thu tiền phải bị chặn", 402);
    Check(unpaidOrder["ma"]?.ToString()=="CS02_CHUA_THANH_TOAN", "CS02 · trả mã chính sách thu trước");
    await Request(cashier, HttpMethod.Put, $"/api/HoaDon/xac-nhan-thanh-toan/{labInvoice.Id}", users["cashier_e2e"], "Thu ngân xác nhận tiền cận lâm sàng", 200);
    Check(await PendingCount() == 1, "KTV thấy đúng một dòng sau thanh toán");
    await Request(cashier, HttpMethod.Patch, $"/api/ktv/dvkt/nhan/{indication.Id}", null, "Thu ngân không được nhận làm cận lâm sàng", 403);
    await Request(lab, HttpMethod.Patch, $"/api/ktv/dvkt/nhan/{indication.Id}", null, "Kỹ thuật viên nhận chỉ định đã thanh toán", 200);
    await Request(lab2, HttpMethod.Patch, $"/api/ktv/dvkt/nhan/{indication.Id}", null, "Chặn hai kỹ thuật viên nhận cùng chỉ định", 409);
    var conclusion = new LanKhamUpdateDto { ChanDoanSoBo = "Đánh giá sơ bộ ở phòng khám", ChanDoanCuoi = "Chẩn đoán mô phỏng", IdBenh = disease.Id, KetQuaKham = "Kết quả mô phỏng chỉ phục vụ kiểm thử", HuongXuTri = "Dặn dò, theo dõi và tái khám", GhiChu = "Lời dặn mô phỏng, không sử dụng để điều trị." };
    var noExam = new LanKhamUpdateDto { HuongXuTri="Không khám", KetQuaKham="Người bệnh xin về trước khi khám",
        KetThucKham=new() { HuongDieuTri="Không khám", LyDoKhongKham="Người bệnh mô phỏng xin về" }};
    await Request(doctorClient,HttpMethod.Put,$"/api/LanKham/{visit.Id}",noExam,
        "BR05 · không dùng Không khám để bỏ qua khoản đã thu hoặc CLS đang xử lý",409);
    var noResult = await Request(doctorClient, HttpMethod.Put, $"/api/LanKham/{visit.Id}", conclusion, "Chặn kết luận khi cận lâm sàng chưa có kết quả", 400);
    Check(noResult["ma"]?.ToString()=="CS04_THIEU_KET_QUA", "CS04 · trả mã chính sách đủ kết quả");
    await Request(lab, HttpMethod.Patch, $"/api/ktv/dvkt/hoanthanh/{indication.Id}", null, "Chặn hoàn thành cận lâm sàng chưa nhập kết quả", 400);
    var marker=new DvktChiTieu{IdDvkt=labService.Id,TenChiTieu="Chỉ số mô phỏng",DonVi="đơn vị",ThuTu=1,HoatDong=true,GioiHanThap=1,GioiHanCao=8};
    db.DvktChiTieus.Add(marker);await db.SaveChangesAsync();
    var result = new { idChiDinhDVKT = indication.Id, ketQuaText = "Kết quả mô phỏng E2E, không dùng cho chăm sóc người bệnh." };
    await Request(lab2, HttpMethod.Post, "/api/ktv/dvkt/ketqua", result, "Kỹ thuật viên khác không sửa kết quả đang phụ trách", 403);
    await Request(lab, HttpMethod.Post, "/api/ktv/dvkt/ketqua", result, "Nhập nội dung kết quả mô phỏng", 200);
    var resultId=await db.DvktKetQuas.Where(q=>q.IdChiDinhDvkt==indication.Id).Select(q=>q.Id).SingleAsync();
    await Request(lab,HttpMethod.Post,"/api/ktv/dvkt/ketqua/chitiet",new{idKetQua=resultId,idChiTieu=marker.Id,giaTri="5"},"Chỉ tiêu xét nghiệm",200);
    await Request(lab, HttpMethod.Patch, $"/api/ktv/dvkt/hoanthanh/{indication.Id}", null, "Hoàn thành cận lâm sàng", 200);
    await Request(doctorClient,HttpMethod.Put,$"/api/LanKham/{visit.Id}",conclusion,"BR05 · done chưa duyệt chưa gửi",400);
    await Request(lab, HttpMethod.Patch, $"/api/ktv/dvkt/duyet/{indication.Id}", null, "Duyệt kết quả", 200);
    await Request(doctorClient,HttpMethod.Put,$"/api/LanKham/{visit.Id}",conclusion,"BR05 · đã duyệt XN chưa gửi",400);
    Check(await db.LanKhams.AnyAsync(x=>x.Id==visit.Id && x.TrangThai=="DANG_KHAM" && x.ThoiGianKetThuc==null),"BR05 · từ chối không kết thúc lượt");
    await Request(lab, HttpMethod.Patch, $"/api/ktv/dvkt/send/{indication.Id}", null, "Gửi kết quả và tạo PDF", 200);
    var storedPdf = ClinicalResultFiles.PathFor(app.Environment, indication.Id);
    Check(new FileInfo(storedPdf).Length > 1000, "PDF mô phỏng được lưu ngoài wwwroot");
    var legacyDirectory = Directory.CreateDirectory(Path.Combine(scratch, "wwwroot", "pdf-ketqua"));
    File.Copy(storedPdf, Path.Combine(legacyDirectory.FullName, "fixture.pdf"));
    await Request(anonymous, HttpMethod.Get, "/pdf-ketqua/fixture.pdf", null, "A01 · fallback yêu cầu phiên khi truy cập PDF tĩnh", 401);
    await Request(admin, HttpMethod.Get, "/pdf-ketqua/fixture.pdf", null, "A01 — chặn PDF tĩnh lịch sử có tệp trên ổ đĩa", 404);
    var pdfPath = $"/api/pdf/dvkt/{indication.Id}";
    await Request(anonymous, HttpMethod.Get, pdfPath, null, "A01 — PDF yêu cầu đăng nhập", 401);
    await Request(cashier, HttpMethod.Get, pdfPath, null, "A01 — thu ngân không có quyền xuất kết quả", 403);
    await Request(lab2, HttpMethod.Get, $"/api/ktv/dvkt/pdf/{indication.Id}", null, "A01 — route cũ cũng kiểm phạm vi kỹ thuật viên", 403);
    await Request(doctor2, HttpMethod.Get, pdfPath, null, "A01 — bác sĩ không phụ trách không xem kết quả", 403);
    foreach (var client in new[] { lab, doctorClient })
    {
        using var pdfResponse = await client.GetAsync(pdfPath + "?download=true");
        Check(pdfResponse.IsSuccessStatusCode && pdfResponse.Content.Headers.ContentType?.MediaType == "application/pdf"
            && pdfResponse.Headers.CacheControl?.NoStore == true && pdfResponse.Content.Headers.ContentDisposition?.DispositionType == "attachment",
            "A01 — người phụ trách tải PDF qua endpoint xác thực và no-store");
    }
    var labRoleId = await db.VaiTros.Where(x => x.Ten == "KY_THUAT_VIEN").Select(x => x.Id).SingleAsync();
    var exportPermission = db.VaiTroQuyens.Where(x => x.IdVaiTro == labRoleId && x.IdQuyenNavigation!.MaQuyen == "DVKT_FULL");
    await exportPermission.ExecuteUpdateAsync(update => update.SetProperty(x => x.Xuat, false));
    await Request(lab, HttpMethod.Get, pdfPath, null, "A01 — quyền xuất đã thu hồi dù token còn hạn", 403);
    await exportPermission.ExecuteUpdateAsync(update => update.SetProperty(x => x.Xuat, true));
    await Request(lab, HttpMethod.Post, "/api/ktv/dvkt/ketqua", result, "Kết quả đã gửi không được sửa trực tiếp", 400);
    var prescription = new DonThuocCreateDto { IdLanKham = visit.Id, IdBenhNhan = patientId, IdBacSi = users["doctor_e2e"], SoNgayUong = 1, GhiChu = "Đơn mô phỏng kiểm thử", ChiTiet = new() { new() { IdThuoc = drug.Id, SoLuong = 2, Sang = 1, Toi = 1, SoNgayUong = 1, DonVi = "vien" } } };
    await Request(doctorClient, HttpMethod.Post, "/api/DonThuoc", prescription, "Bác sĩ tạo đơn thuốc mô phỏng", 200);
    Check(await db.Thuocs.Where(x => x.Id == drug.Id).Select(x => x.SoLuongTon).SingleAsync() == 98, "Tồn thuốc trừ đúng số lượng kê");
    await Request(doctorClient, HttpMethod.Post, "/api/DonThuoc", prescription, "Chặn tạo trùng đơn thuốc", 400);
    await Request(doctorClient, HttpMethod.Put, $"/api/LanKham/{visit.Id}", conclusion, "Kết luận sau khi nhận đầy đủ kết quả cận lâm sàng", 200);
    var storedConclusion = await db.LanKhams.AsNoTracking().SingleAsync(x => x.Id == visit.Id);
    var rereadConclusion = await Request(doctorClient, HttpMethod.Get, $"/api/LanKham/lan-kham/{visit.Id}/detail", null, "AUDIT-11 — đọc lại kết luận qua API", 200);
    Check(storedConclusion.ChanDoanSoBo == conclusion.ChanDoanSoBo && storedConclusion.ChanDoanCuoi == conclusion.ChanDoanCuoi &&
        storedConclusion.HuongXuTri == conclusion.HuongXuTri &&
        rereadConclusion["chanDoanSoBo"]!.GetValue<string>() == conclusion.ChanDoanSoBo &&
        rereadConclusion["chanDoanCuoi"]!.GetValue<string>() == conclusion.ChanDoanCuoi &&
        rereadConclusion["huongXuTri"]!.GetValue<string>() == conclusion.HuongXuTri,
        "AUDIT-11 — ba trường chẩn đoán và hướng xử trí bảo toàn tiếng Việt qua SQL và API");
    var prescriptionId = await db.DonThuocs.Select(x => x.Id).SingleAsync();
    var pharmacyList = await doctorClient.GetFromJsonAsync<JsonArray>("/api/Thuoc");
    Check(pharmacyList!.AsArray().Any(x => x!["ten"]!.GetValue<string>() == drug.Ten) &&
        await db.DonThuocs.AnyAsync(x => x.Id == prescriptionId && x.GhiChu == prescription.GhiChu),
        "BUG05 — danh mục thuốc qua API và ghi chú đơn đã lưu giữ nguyên tiếng Việt");
    const string medicineBillPath = "/api/HoaDon/tao-hoa-don-thuoc";
    const string prescriptionListPath = "/api/HoaDon/don-thuoc";
    var medicineBillRequest = new { idDonThuoc = prescriptionId };
    await Request(reception, HttpMethod.Get, prescriptionListPath, null, "Danh sách đơn thuốc thu ngân yêu cầu quyền thanh toán", 403);
    var prescriptions = await Request(cashier, HttpMethod.Get, $"{prescriptionListPath}?search={prescriptionId}", null,
        "Thu ngân tìm đơn thuốc chưa lập hóa đơn", 200);
    var prescriptionItem = prescriptions["items"]!.AsArray().Single();
    Check(prescriptionItem!["idDonThuoc"]!.GetValue<long>() == prescriptionId
        && prescriptionItem["phongKham"]!.GetValue<string>() == room.TenPhong && prescriptionItem["maHd"] == null,
        "Danh sách đơn thuốc trả đúng phòng và chưa có mã hóa đơn");
    var noPrescription = await Request(cashier, HttpMethod.Get, $"{prescriptionListPath}?search=khong-ton-tai-e2e&page=999", null,
        "Tìm đơn thuốc không khớp trả danh sách rỗng", 200);
    Check(noPrescription["items"]!.AsArray().Count == 0 && noPrescription["page"]!.GetValue<int>() == 1,
        "Tìm đơn thuốc rỗng trả thông tin phân trang hợp lệ");
    var otherPatient = new BenhNhan { MaBn = "BN-E2E-INVOICE-MISMATCH", HoTen = "Bệnh nhân kiểm thử đối chiếu" };
    db.BenhNhans.Add(otherPatient);
    await db.SaveChangesAsync();
    var prescriptionRow = db.DonThuocs.Where(x => x.Id == prescriptionId);
    await prescriptionRow.ExecuteUpdateAsync(setters => setters.SetProperty(x => x.IdBenhNhan, otherPatient.Id));
    await Request(cashier, HttpMethod.Post, medicineBillPath, medicineBillRequest,
        "Chặn lập hóa đơn thuốc nếu đơn thuốc và lượt khám khác bệnh nhân", 409);
    Check(!await db.HoaDons.AnyAsync(x => x.LoaiHoaDon == "THUOC"), "Sai bệnh nhân không tạo hóa đơn thuốc");
    await prescriptionRow.ExecuteUpdateAsync(setters => setters.SetProperty(x => x.IdBenhNhan, patientId));

    var simultaneousMedicineBills = await Task.WhenAll(
        cashier.PostAsJsonAsync(medicineBillPath, medicineBillRequest),
        cashier.PostAsJsonAsync(medicineBillPath, medicineBillRequest));
    JsonObject[] medicineBillResults;
    try
    {
        Check(simultaneousMedicineBills.All(x => x.StatusCode == HttpStatusCode.OK),
            "Hai yêu cầu lập hóa đơn thuốc đồng thời đều trả thành công");
        medicineBillResults = await Task.WhenAll(simultaneousMedicineBills.Select(async response =>
            (await response.Content.ReadFromJsonAsync<JsonObject>())!));
    }
    finally { foreach (var response in simultaneousMedicineBills) response.Dispose(); }

    var drugInvoice = await db.HoaDons.AsNoTracking().SingleAsync(x => x.LoaiHoaDon == "THUOC");
    Check(medicineBillResults.All(x => x["id"]!.GetValue<long>() == drugInvoice.Id
            && x["maHd"]!.GetValue<string>() == drugInvoice.MaHd)
        && medicineBillResults.Count(x => x["daTonTai"]!.GetValue<bool>()) == 1,
        "Lập hóa đơn đồng thời chỉ tạo một hóa đơn thuốc và trả cùng mã");
    Check(await db.ChiTietHoaDons.CountAsync(x => x.IdHoaDon == drugInvoice.Id) == 1,
        "Lập hóa đơn đồng thời không tạo trùng dòng thuốc");
    Check(drugInvoice.IdLanKham == visit.Id && drugInvoice.IdBenhNhan == patientId,
        "Hóa đơn thuốc lưu đúng khóa ngoại lượt khám và bệnh nhân");
    var medicineDetailPath = $"/api/HoaDon/ma/{drugInvoice.MaHd}";
    var medicineDetail = await Request(cashier, HttpMethod.Get, medicineDetailPath, null, "Mở chi tiết hóa đơn thuốc", 200);
    Check(medicineDetail["idLanKham"]!.GetValue<long>() == visit.Id
        && medicineDetail["idBenhNhan"]!.GetValue<long>() == patientId
        && medicineDetail["idHoSo"]!.GetValue<long>() == encounterId
        && medicineDetail["phongKham"]!.GetValue<string>() == room.TenPhong
        && medicineDetail["chiTiet"]![0]!["idPhong"]!.GetValue<int>() == room.Id,
        "Chi tiết hóa đơn thuốc lấy hồ sơ và phòng từ đúng lượt khám");
    var medicineBills = await cashier.GetFromJsonAsync<JsonArray>("/api/HoaDon/benh-nhan-cho-thanh-toan?loai=THUOC");
    Check(medicineBills is { Count: 1 } && medicineBills[0]!["idLanKham"]!.GetValue<long>() == visit.Id
        && medicineBills[0]!["phongKham"]!.GetValue<string>() == room.TenPhong,
        "Danh sách thu ngân hiển thị phòng của lượt khám kê đơn");
    Check(drugInvoice.TongTien == 2000, "Giá thuốc tính từ dữ liệu đơn thuốc");
    Check(drugInvoice.GhiChu == "Thanh toán thuốc", "BUG05 — lưu đúng ghi chú tiếng Việt ở hóa đơn thuốc");
    await Request(cashier, HttpMethod.Put, $"/api/HoaDon/xac-nhan-thanh-toan/{drugInvoice.Id}", users["cashier_e2e"], "Thanh toán thuốc hoàn tất ca mô phỏng", 200);
    var medicineReceipt = await Request(cashier, HttpMethod.Get, $"/api/HoaDon/phieu-thu/ma/{drugInvoice.MaHd}", null,
        "Mở phiếu thu thuốc sau khi thanh toán", 200);
    Check(medicineReceipt["tenBenhNhan"]!.GetValue<string>() == medicineDetail["benhNhan"]!.GetValue<string>()
        && medicineReceipt["phongKham"]!.GetValue<string>() == room.TenPhong
        && medicineReceipt["chiTiet"]![0]!["tenPhong"]!.GetValue<string>() == room.TenPhong,
        "Phiếu thu thuốc hiển thị đúng tên bệnh nhân và phòng khám");
    var paidMedicineBill = await Request(cashier, HttpMethod.Post, medicineBillPath, medicineBillRequest,
        "Yêu cầu lập lại sau khi đã thanh toán thuốc", 200);
    Check(paidMedicineBill["id"]!.GetValue<long>() == drugInvoice.Id && paidMedicineBill["daTonTai"]!.GetValue<bool>()
        && await db.HoaDons.CountAsync(x => x.LoaiHoaDon == "THUOC") == 1,
        "Lập lại sau thanh toán trả hóa đơn cũ và không tạo thêm hóa đơn");
    var medicineInvoiceRow = db.HoaDons.Where(x => x.Id == drugInvoice.Id);
    await medicineInvoiceRow.ExecuteUpdateAsync(setters => setters.SetProperty(x => x.IdLanKham, (long?)null));
    var legacyMedicineDetail = await Request(cashier, HttpMethod.Get, medicineDetailPath, null,
        "Mở hóa đơn thuốc cũ thiếu khóa ngoại lượt khám", 200);
    Check(legacyMedicineDetail["idLanKham"]!.GetValue<long>() == visit.Id
        && legacyMedicineDetail["idBenhNhan"]!.GetValue<long>() == patientId
        && legacyMedicineDetail["phongKham"]!.GetValue<string>() == room.TenPhong,
        "Hóa đơn thuốc cũ tìm lại đúng lượt khám, bệnh nhân và phòng từ các dòng thuốc");
    var patientCode = await db.BenhNhans.Where(x => x.Id == patientId).Select(x => x.MaBn).SingleAsync();
    var billedPrescriptions = await Request(cashier, HttpMethod.Get, $"{prescriptionListPath}?search={patientCode}", null,
        "Thu ngân tìm đơn thuốc đã có hóa đơn theo mã bệnh nhân", 200);
    Check(billedPrescriptions["items"]!.AsArray().Single()!["maHd"]!.GetValue<string>() == drugInvoice.MaHd,
        "Danh sách đơn thuốc trả mã hóa đơn cũ đã thanh toán để mở lại");
    var legacyList = await Request(cashier, HttpMethod.Get,
        $"/api/HoaDon/benh-nhan-cho-thanh-toan?page=1&area={area.Id}&search={drugInvoice.MaHd}", null,
        "BUG06 — danh sách lọc khu vẫn tìm hóa đơn thuốc lịch sử", 200);
    Check(legacyList["items"]!.AsArray().Single()!["idLanKham"]!.GetValue<long>() == visit.Id,
        "BUG06 — phân trang và chi tiết suy ra cùng khóa lượt khám");
    await using (var repairConnection = new SqlConnection(options.ConnectionString))
    {
        await repairConnection.OpenAsync();
        var scriptPath = Path.Combine(root, "Database", "SqlScripts", "2026-12-01_backfill_hoa_don_thuoc.sql");
        var repairSql = await File.ReadAllTextAsync(scriptPath);
        await using var repair = new SqlCommand(repairSql.Replace("DECLARE @Apply bit = 0;", "DECLARE @Apply bit = 1;"), repairConnection);
        await repair.ExecuteNonQueryAsync();
    }
    Check(await medicineInvoiceRow.AnyAsync(x => x.IdLanKham == visit.Id && x.IdBenhNhan == patientId),
        "BUG06 — script backfill phục hồi khóa khi đủ bằng chứng trên database thử nghiệm");
    Check(await db.HoaDons.CountAsync(x => x.TrangThai == "DA_THANH_TOAN") == 3, "Cả ba hóa đơn khám, cận lâm sàng, thuốc đều đã thu");
    Check(await db.HoaDons.SumAsync(x => x.TongTien) == 152000, "Đối chiếu tổng tiền xuyên suốt 152000 đồng mô phỏng");
    Check(await db.KhamBenhAuditLogs.AnyAsync(x => x.IdLanKham == visit.Id), "Có nhật ký thao tác khám bệnh");
    var analytics = await new VisitAnalyticsService(db).BuildAsync(DateTime.Today, DateTime.Today, 6, 6, default);
    Check(analytics.ValidCount == 1, "Thống kê một lượt khám thực, không đếm thêm lượt nền của tiếp đón");
    Check(visitDetail["sinhHieu"]!["coSoDoHopLe"]!.GetValue<bool>(), "AUDIT-18 — số đo tiếp đón hợp lệ được chuyển sang lượt khám");

    intake.IdBenhNhan = otherPatient.Id;
    intake.IdempotencyKey = "release-intake-invalid-vital";
    intake.ThongTinTiepDon!.AppointmentCode = null;
    intake.ThongTinTiepDon.NguonTiepNhan = "Trực tiếp";
    intake.SinhHieu = new() { NhipTim = -1 };
    await Request(reception, HttpMethod.Post, receptionSavePath, intake, "AUDIT-18 — tiếp đón từ chối số đo không hợp lệ", 400);
    intake.IdempotencyKey = "release-intake-empty-vital";
    intake.SinhHieu = new();
    var quickEncounter = await Request(reception, HttpMethod.Post, receptionSavePath, intake, "AUDIT-18 — tiếp đón không có số đo", 200);
    var quickRecord = quickEncounter["encounter"]!["id"]!.GetValue<long>();
    Check(!await db.SinhHieus.AnyAsync(x => x.IdLanKhamNavigation.IdHoSo == quickRecord), "AUDIT-18 — biểu mẫu trắng không tạo dòng sinh hiệu");
    var quickBase = db.LanKhams.Where(x => x.IdHoSo == quickRecord);
    var quickBaseId = await quickBase.Select(x => x.Id).SingleAsync();
    await db.HoSoBenhAns.Where(x => x.Id == quickRecord)
        .ExecuteUpdateAsync(update => update.SetProperty(x => x.TrangThai, "CHO_THANH_TOAN"));
    var quickBill = new HoaDon
    {
        MaHd = "PDV-LEGACY-E2E", IdLanKham = quickBaseId, IdBenhNhan = otherPatient.Id,
        LoaiHoaDon = "DANG_KY_DICH_VU", TrangThai = "CHO_THANH_TOAN", TongTien = 100000, TongTienTruoc = 100000,
        NgayTao = DateTime.Now,
        ChiTietHoaDons = { new ChiTietHoaDon
        {
            LoaiThamChieu = "SERVICE_ORDER_LINE", IdThamChieu = service.Id, SoLuong = 1,
            DonGia = 100000, ThanhTien = 100000
        } }
    };
    db.HoaDons.Add(quickBill);
    await db.SaveChangesAsync();
    await Request(reception, HttpMethod.Post, $"/api/tiepdon/v2/encounters/{quickRecord}/exam-room",
        new { idPhong = room.Id }, "Phiếu dịch vụ cũ đang chờ thu tiếp tục theo luồng hiện có", 409);
    var quickPayPath = $"/api/HoaDon/xac-nhan-thanh-toan/{quickBill.Id}";
    var roomFixture = db.PhongKhams.Where(x => x.Id == room.Id);
    await roomFixture.ExecuteUpdateAsync(update => update.SetProperty(x => x.IdKhuTiepDon, otherArea.Id));
    try
    {
        var rollback = await Request(cashier, HttpMethod.Put, quickPayPath, users["cashier_e2e"], "Thu phí rollback khi phòng vừa đổi khu", 400);
        Check(rollback["state"]!.GetValue<string>() == "SERVICE_AREA_MISMATCH" &&
            await db.HoaDons.AnyAsync(x => x.Id == quickBill.Id && x.TrangThai == "CHO_THANH_TOAN" && x.NgayThanhToan == null) &&
            !await db.LanKhams.AnyAsync(x => x.IdHoSo == quickRecord && x.IdPhong != null), "Rollback giữ hóa đơn chờ và không tạo lượt khám");
    }
    finally { await roomFixture.ExecuteUpdateAsync(update => update.SetProperty(x => x.IdKhuTiepDon, area.Id)); }
    await Request(cashier, HttpMethod.Put, quickPayPath, users["cashier_e2e"], "Thu phí ca không CLS/thuốc sau khi phục hồi cấu hình", 200);
    var quickVisit = await db.LanKhams.AsNoTracking().SingleAsync(x => x.IdHoSo == quickRecord && x.IdPhong == room.Id);
    var quickVisitRow = db.LanKhams.Where(x => x.Id == quickVisit.Id);
    await quickVisitRow.ExecuteUpdateAsync(update => update.SetProperty(x => x.IdBenhNhan, patientId));
    var mismatch = await Request(doctorClient, HttpMethod.Patch, $"/api/LanKham/{quickVisit.Id}/start", null,
        "A03 — API chặn ghi khi lượt và hồ sơ khác người bệnh", 409);
    Check(mismatch["state"]!.GetValue<string>() == "PATIENT_LINK_MISMATCH" &&
        await quickVisitRow.AnyAsync(x => x.TrangThai == "CHO_KHAM"), "A03 — lượt liên kết sai giữ nguyên trạng thái");
    await quickVisitRow.ExecuteUpdateAsync(update => update.SetProperty(x => x.IdBenhNhan, otherPatient.Id));
    await Request(doctorClient, HttpMethod.Patch, $"/api/LanKham/{quickVisit.Id}/start", null, "Bác sĩ bắt đầu ca không CLS/thuốc", 200);
    var quickVisitPath = $"/api/LanKham/{quickVisit.Id}";
    var missingVital = await Request(doctorClient, HttpMethod.Put, quickVisitPath, conclusion, "AUDIT-18 — chặn kết luận khi không có dòng sinh hiệu", 400);
    Check(missingVital["code"]!.GetValue<string>() == "MISSING_VITAL", "AUDIT-18 — trả mã yêu cầu xác nhận khi thiếu số đo");
    var historicalEmptyVital = new SinhHieu { IdLanKham = quickVisit.Id, ThoiGianDo = DateTime.Now };
    db.SinhHieus.Add(historicalEmptyVital);
    await db.SaveChangesAsync();
    await db.LanKhams.Where(x => x.Id == quickVisit.Id).ExecuteUpdateAsync(update => update.SetProperty(x => x.IdSinhHieu, historicalEmptyVital.Id));
    var emptyDetail = await Request(doctorClient, HttpMethod.Get, $"/api/LanKham/lan-kham/{quickVisit.Id}/detail", null, "AUDIT-18 — đọc lại dòng sinh hiệu lịch sử rỗng", 200);
    Check(emptyDetail["sinhHieu"]!["huyetAp"] == null && !emptyDetail["sinhHieu"]!["coSoDoHopLe"]!.GetValue<bool>(),
        "AUDIT-18 — payload UI phân biệt dòng có ID và số đo hợp lệ");
    var emptyVitalResult = await Request(doctorClient, HttpMethod.Put, quickVisitPath, conclusion, "AUDIT-18 — có ID nhưng mọi số đo NULL vẫn bị chặn", 400);
    Check(emptyVitalResult["code"]!.GetValue<string>() == "MISSING_VITAL", "AUDIT-18 — lỗi đã tái hiện trong kiểm toán hiện bị chặn");
    await db.SinhHieus.Where(x => x.Id == historicalEmptyVital.Id).ExecuteUpdateAsync(update => update.SetProperty(x => x.NhipTim, -1));
    var invalidVital = await Request(doctorClient, HttpMethod.Put, quickVisitPath, conclusion, "AUDIT-18 — số đo lịch sử không hợp lệ cũng bị chặn", 400);
    Check(invalidVital["code"]!.GetValue<string>() == "MISSING_VITAL", "AUDIT-18 — số đo âm không thay thế xác nhận thiếu sinh hiệu");
    conclusion.ConfirmNoVital = true;
    await Request(doctorClient, HttpMethod.Put, quickVisitPath, conclusion, "AUDIT-18 — bác sĩ đã xác nhận thiếu sinh hiệu được kết luận", 200);
    Check(await db.LanKhams.AnyAsync(x => x.Id == quickVisit.Id && x.TrangThai == "DA_KHAM") &&
        !await db.ChiDinhDvkts.AnyAsync(x => x.IdLanKham == quickVisit.Id) && !await db.DonThuocs.AnyAsync(x => x.IdLanKham == quickVisit.Id),
        "Ca tích hợp không CLS hoặc thuốc hoàn tất với một hóa đơn khám");

    var reportDate = DateTime.UtcNow.AddHours(7).Date;
    var reportFinishedAt = reportDate.AddHours(9);
    var receptionAssignment = new NguoiDungVaiTro
    {
        IdNguoiDung = users["doctor2_e2e"],
        IdVaiTro = await db.VaiTros.Where(v => v.Ten == "TIEP_DON").Select(v => v.Id).SingleAsync()
    };
    var misassignedDemoRecord = new HoSoBenhAn
    {
        MaHs = "HS-DEMO-HIST-REPORT", IdBenhNhan = patientId, NgayTao = reportDate, TrangThai = "DA_KHAM"
    };
    db.AddRange(receptionAssignment, misassignedDemoRecord);
    await db.SaveChangesAsync();
    var extraReportVisits = new[]
    {
        new LanKham { IdBenhNhan = patientId, IdBacSi = users["doctor2_e2e"], IdPhong = otherRoom.Id,
            ChanDoanCuoi="=1+2", TrangThai = "DA_KHAM", ThoiGianBatDau = reportDate.AddDays(-1), ThoiGianKetThuc = reportFinishedAt },
        new LanKham { IdBenhNhan = patientId, IdBacSi = users["reception_e2e"], IdPhong = room.Id,
            TrangThai = "DA_KHAM", ThoiGianKetThuc = reportFinishedAt },
        new LanKham { IdBenhNhan = patientId, IdBacSi = users["doctor2_e2e"], IdPhong = otherRoom.Id,
            TrangThai = "DA_KHAM", ThoiGianKetThuc = reportFinishedAt, HuongXuTri = "Không khám" },
        new LanKham { IdHoSo = misassignedDemoRecord.Id, IdBenhNhan = patientId, IdBacSi = users["doctor2_e2e"],
            IdPhong = otherRoom.Id, TrangThai = "DA_KHAM", ThoiGianKetThuc = reportFinishedAt }
    };
    db.LanKhams.AddRange(extraReportVisits);
    await db.SaveChangesAsync();
    await db.Database.ExecuteSqlInterpolatedAsync($"""
        INSERT dbo.khoa(ma_khoa,ten_khoa,loai,hoat_dong) VALUES ('REPORT',N'Khoa liên khoa mô phỏng','KHOA',1);
        UPDATE dbo.phong_kham SET id_khoa = SCOPE_IDENTITY() WHERE id = {otherRoom.Id};
        """);
    var reportPeriod = $"fromDate={reportDate:yyyy-MM-dd}&toDate={reportDate:yyyy-MM-dd}";
    const string doctorReportPath = "/api/bao-cao/doctors";
    var reportOptions = await Request(admin, HttpMethod.Get, "/api/bao-cao/options", null, "Quản trị tải danh sách báo cáo", 200);
    Check(reportOptions["reports"]!.AsArray().Select(option => option!["type"]!.GetValue<string>()).ToHashSet()
        .SetEquals(["visit-analytics", "doctor-department"]),
        "Danh sách báo cáo có Lượt khám và dự báo cùng Báo cáo bác sĩ theo khoa");
    var wholeReport = await Request(admin, HttpMethod.Get, $"{doctorReportPath}?{reportPeriod}", null, "Quản trị xem thống kê bác sĩ theo khoa", 200);
    Check(wholeReport["totals"]!["completed"]!.GetValue<int>() == 3 &&
        wholeReport["totals"]!["patients"]!.GetValue<int>() == 2 &&
        wholeReport["totals"]!["lab"]!.GetValue<int>() == 1 &&
        wholeReport["totals"]!["prescriptions"]!.GetValue<int>() == 1 &&
        wholeReport["byDepartment"]!.AsArray().Count == 2,
        "Đếm theo ngày hoàn thành, gộp bệnh nhân khác nhau và loại lượt ký Không khám hoặc không do bác sĩ phụ trách");
    var syncPath=$"{doctorReportPath}/google-sheet/sync?{reportPeriod}";
    await Request(admin,HttpMethod.Post,syncPath,null,"Mặc định từ chối đồng bộ",400);
    builder.Configuration["Sheets:Mode"]="External";
    builder.Configuration["Sheets:DeploymentId"]="https://invalid.test/";
    await Request(admin,HttpMethod.Post,syncPath,null,"Từ chối đích tùy ý",400);
    builder.Configuration["Sheets:Mode"]="Mock";
    await Request(doctorClient,HttpMethod.Post,syncPath,null,"Bác sĩ không được đẩy báo cáo",403);
    var mock=await Request(admin,HttpMethod.Post,syncPath,null,"Ghi bản tổng hợp mô phỏng",200);
    var summary=mock["summary"]!.AsObject();
    Check(summary.Select(k=>k.Key).Order().SequenceEqual(new[]{"completed","from","patients","revenue","to"}) &&
        new[]{"completed","patients","revenue"}.All(k=>JsonNode.DeepEquals(summary[k],wholeReport["totals"]![k])),"Chỉ năm trường cho phép và khớp bộ lọc web");
    var retryMock=await Request(admin,HttpMethod.Post,syncPath,null,"Thử gửi lại cùng bộ lọc",200);
    Check(retryMock["duplicate"]!.GetValue<bool>() && !mock["duplicate"]!.GetValue<bool>(),"Không ghi lặp");
    var ownReport = await Request(doctor2, HttpMethod.Get, $"{doctorReportPath}?{reportPeriod}", null, "Bác sĩ chỉ xem báo cáo của mình", 200);
    Check(ownReport["totals"]!["completed"]!.GetValue<int>() == 1 &&
        ownReport["totals"]!["demo"]!.GetValue<int>() == 0 &&
        ownReport["byDepartment"]![0]!["department"]!.GetValue<string>() == "Khoa liên khoa mô phỏng",
        "Báo cáo giữ lượt khám thật và bỏ lượt mô phỏng gán cho tài khoản tiếp đón kiêm quyền bác sĩ");
    await Request(reception, HttpMethod.Get, $"{doctorReportPath}?{reportPeriod}", null, "Quyền báo cáo tiếp đón không cấp quyền đọc số liệu bác sĩ", 403);
    await Request(doctor2, HttpMethod.Get, $"{doctorReportPath}/export?{reportPeriod}&doctorId={users["doctor_e2e"]}", null,
        "Bác sĩ không tải được Excel của bác sĩ khác", 403);
    var examinationPath = $"{doctorReportPath}/examinations?{reportPeriod}";
    var firstPage = await Request(admin, HttpMethod.Get, $"{examinationPath}&pageSize=1", null, "Quản trị mở báo cáo khám bệnh", 200);
    var secondPage = await Request(admin, HttpMethod.Get, $"{examinationPath}&pageSize=1&page=2", null, "Quản trị xem trang tiếp theo", 200);
    Check(firstPage["total"]!.GetValue<int>() == 3 && firstPage["items"]!.AsArray().Count == 1 &&
        secondPage["items"]!.AsArray().Count == 1 &&
        firstPage["items"]![0]!["id"]!.GetValue<long>() != secondPage["items"]![0]!["id"]!.GetValue<long>(),
        "Báo cáo khám bệnh phân trang ổn định và tổng số lượt khớp báo cáo hiện có");
    var ownExaminations = await Request(doctor2, HttpMethod.Get, examinationPath, null, "Bác sĩ xem chi tiết lượt khám của mình", 200);
    var ownVisit = ownExaminations["items"]!.AsArray().Single()!;
    Check(ownExaminations["total"]!.GetValue<int>() == 1 && ownVisit["id"]!.GetValue<long>() == extraReportVisits[0].Id &&
        ownVisit["doctorId"]!.GetValue<long>() == users["doctor2_e2e"] && ownVisit["patientId"]!.GetValue<long>() == patientId &&
        ownVisit["department"]!.GetValue<string>() == "Khoa liên khoa mô phỏng" && ownVisit["room"]!.GetValue<string>() == otherRoom.TenPhong &&
        ownVisit["startedAt"]!.GetValue<DateTime>() == reportDate.AddDays(-1) && ownVisit["completedAt"]!.GetValue<DateTime>() == reportFinishedAt,
        "Báo cáo khám bệnh gắn đúng bác sĩ, bệnh nhân, khoa, phòng và hai mốc giờ của lượt khám");
    await Request(doctor2, HttpMethod.Get, $"{examinationPath}&doctorId={users["doctor_e2e"]}", null, "Bác sĩ không xem được lượt khám của bác sĩ khác", 403);
    await Request(reception, HttpMethod.Get, examinationPath, null, "Tiếp đón không đọc được báo cáo khám bệnh", 403);
    using (var reportResponse = await admin.GetAsync($"{doctorReportPath}/export?{reportPeriod}"))
    {
        Check(reportResponse.IsSuccessStatusCode && reportResponse.Content.Headers.ContentType?.MediaType ==
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "API tải Excel báo cáo bác sĩ");
        var bytes = await reportResponse.Content.ReadAsByteArrayAsync();
        using var excel = new XLWorkbook(new MemoryStream(bytes));
        Check(excel.Worksheets.Select(sheet => sheet.Name).SequenceEqual(new[] { "Tổng quan", "Theo khoa", "Theo bác sĩ", "Nghiệp vụ & CLS", "Theo tháng", "Chi tiết lượt khám", "BÁO CÁO KHÁM BỆNH" }),
            "Excel giữ đủ sáu sheet trước đó và thêm sheet BÁO CÁO KHÁM BỆNH");
        var detailSheet = excel.Worksheet("Chi tiết lượt khám");
        Check(detailSheet.Range("C8:C10").Cells().All(cell => cell.DataType == XLDataType.DateTime) &&
            detailSheet.Cell("C11").DataType != XLDataType.DateTime &&
            excel.Worksheet("Theo khoa").Cell("E8").GetValue<int>() + excel.Worksheet("Theo khoa").Cell("E9").GetValue<int>() == 3,
            "Excel có ngày giờ đúng kiểu, đủ lượt chi tiết và tổng khoa khớp API");
        Check(excel.Worksheets.All(sheet => !sheet.ShowGridLines) && detailSheet.Cell("K8").Style.Alignment.WrapText &&
            detailSheet.PageSetup.PaperSize == XLPaperSize.A3Paper && excel.Worksheet("Tổng quan").PageSetup.PagesTall == 1,
            "Excel có Tổng quan một trang và trang in rộng cho lượt khám chi tiết");
        var examinationSheet = excel.Worksheet("BÁO CÁO KHÁM BỆNH");
        var examData = examinationSheet.Range("G8:G10").Cells().Single(cell => cell.GetString() == extraReportVisits[0].Id.ToString()).Address.RowNumber;
        var formulaProbe=examinationSheet.Cell(examData,11);
        Check(!formulaProbe.HasFormula && formulaProbe.GetString()=="=1+2" && formulaProbe.Style.IncludeQuotePrefix &&
            examinationSheet.Cell(examData,15).DataType==XLDataType.Number,"Excel giữ chuỗi giống công thức ở dạng văn bản và tiền ở dạng số");
        Check(examinationSheet.AutoFilter.IsEnabled && examinationSheet.AutoFilter.Range!.RowCount() == 4 &&
            examinationSheet.Cell(examData, 1).GetString() == "Khoa liên khoa mô phỏng" &&
            examinationSheet.Cell(examData, 8).GetString() == otherRoom.TenPhong &&
            examinationSheet.Cell(examData, 9).GetDateTime() == reportDate.AddDays(-1) &&
            examinationSheet.Cell(examData, 10).GetDateTime() == reportFinishedAt,
            "Sheet báo cáo khám bệnh có bộ lọc, khoa/phòng đúng và ngày giờ dùng kiểu Excel");
        Directory.CreateDirectory(output);
        await File.WriteAllBytesAsync(Path.Combine(output, "bao-cao-bac-si-mau.xlsx"), bytes);
    }
    var pagingVisits = Enumerable.Range(0, 205).Select(_ => new LanKham
    {
        IdBenhNhan = patientId, IdBacSi = users["doctor2_e2e"], IdPhong = otherRoom.Id,
        TrangThai = "DA_KHAM", ThoiGianKetThuc = reportFinishedAt
    }).ToList();
    pagingVisits[0].ChanDoanCuoi = "Kiểm tra tìm lượt cũ";
    db.LanKhams.AddRange(pagingVisits);
    await db.SaveChangesAsync();
    var lastPage = await Request(admin, HttpMethod.Get, $"{examinationPath}&doctorId={users["doctor2_e2e"]}&pageSize=25&page=9", null,
        "Xem các lượt vượt giới hạn 200 của tab cũ", 200);
    Check(lastPage["total"]!.GetValue<int>() == 206 && lastPage["items"]!.AsArray().Count == 6,
        "Tab báo cáo khám bệnh lấy đủ toàn bộ lượt của bác sĩ trong kỳ");
    var keyword = Uri.EscapeDataString("tìm lượt cũ");
    var searched = await Request(admin, HttpMethod.Get, $"{examinationPath}&keyword={keyword}", null, "Tìm trên toàn bộ kỳ báo cáo", 200);
    Check(searched["total"]!.GetValue<int>() == 1 && searched["items"]![0]!["id"]!.GetValue<long>() == pagingVisits[0].Id &&
        searched["items"]![0]!["startedAt"] == null, "Tìm được lượt cũ ngoài 200 mục và giữ trống giờ bắt đầu chưa ghi nhận");
    db.LanKhams.RemoveRange(pagingVisits);
    db.LanKhams.RemoveRange(extraReportVisits);
    db.RemoveRange(receptionAssignment, misassignedDemoRecord);
    await db.SaveChangesAsync();

    var gatewayPatient = new BenhNhan { MaBn = "BN-VNPAY-FIXTURE", HoTen = "Người bệnh mô phỏng VNPay" };
    db.BenhNhans.Add(gatewayPatient);
    await db.SaveChangesAsync();
    intake.IdBenhNhan = gatewayPatient.Id;
    intake.IdempotencyKey = "release-vnpay-intake";
    var gatewayEncounter = await Request(reception, HttpMethod.Post, receptionSavePath, intake, "Tạo tiếp đón kiểm thử VNPay", 200);
    var gatewayRecord = gatewayEncounter["encounter"]!["id"]!.GetValue<long>();
    var gatewayRoute = await Request(reception, HttpMethod.Post, $"/api/tiepdon/v2/encounters/{gatewayRecord}/exam-room",
        new { idPhong = room.Id }, "Chuyển phòng khám cho ca VNPay", 200);
    var gatewayVisit = gatewayRoute["idLanKham"]!.GetValue<long>();
    await Request(doctorClient, HttpMethod.Patch, $"/api/LanKham/{gatewayVisit}/start", null, "Bắt đầu khám cho ca VNPay", 200);
    await Request(doctorClient, HttpMethod.Post, $"/api/LanKham/{gatewayVisit}/dich-vu-kham",
        chooseService, "Lập hóa đơn khám kiểm thử VNPay", 200);
    var gatewayBill = await db.HoaDons.AsNoTracking().SingleAsync(x => x.IdBenhNhan == gatewayPatient.Id);
    var gatewayCreate = $"/api/Vnpay/CreatePaymentUrl?maHd={gatewayBill.MaHd}";
    var gatewayCancel = $"/api/Vnpay/CancelPending/{gatewayBill.MaHd}";
    await Request(anonymous, HttpMethod.Post, gatewayCreate, null, "A04 — khách chưa đăng nhập không tạo URL VNPay", 401);
    await Request(doctorClient, HttpMethod.Post, gatewayCreate, null, "A04 — bác sĩ không tạo URL thanh toán", 403);
    await Request(lab, HttpMethod.Patch, gatewayCancel, null, "A04 — kỹ thuật viên không hủy giao dịch thanh toán", 403);
    var initiated = await Request(cashier, HttpMethod.Post, gatewayCreate, null, "A04 — thu ngân tạo giao dịch qua fixture cục bộ", 200);
    var firstRef = initiated["transactionId"]!.GetValue<long>();
    await Request(cashier, HttpMethod.Post, gatewayCreate, null, "A02 — không tạo giao dịch thứ hai khi đang chờ", 409);
    await Request(cashier, HttpMethod.Patch, gatewayCancel, null, "A04 — thu ngân hủy giao dịch đang chờ", 200);
    using var gatewayCallback = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false }) { BaseAddress = new Uri(address) };
    string GatewayResponse(long reference, long amount, bool success = true, bool validSignature = true, string? transactionStatus = null)
    {
        var response = new SortedDictionary<string, string>(StringComparer.Ordinal)
        {
            ["vnp_Amount"] = amount.ToString(System.Globalization.CultureInfo.InvariantCulture), ["vnp_BankCode"] = "TEST",
            ["vnp_OrderInfo"] = $"Thanh toán hóa đơn {gatewayBill.MaHd}", ["vnp_ResponseCode"] = success ? "00" : "24",
            ["vnp_TmnCode"] = terminal, ["vnp_TransactionNo"] = "10001", ["vnp_TransactionStatus"] = transactionStatus ?? (success ? "00" : "02"),
            ["vnp_TxnRef"] = reference.ToString(System.Globalization.CultureInfo.InvariantCulture)
        };
        var signed = string.Join("&", response.Select(x => $"{WebUtility.UrlEncode(x.Key)}={WebUtility.UrlEncode(x.Value)}"));
        var signature = Convert.ToHexString(HMACSHA512.HashData(Encoding.UTF8.GetBytes(gatewayTestKey), Encoding.UTF8.GetBytes(signed)));
        return "/api/Vnpay/Callback?" + signed + "&vnp_SecureHash=" + (validSignature ? signature : new string('0', 128));
    }
    var correctAmount = (long)(gatewayBill.TongTien!.Value * 100m);
    await Request(gatewayCallback, HttpMethod.Get, GatewayResponse(firstRef, correctAmount), null, "A02 — callback giao dịch đã hủy bị từ chối", 400);
    var failing = await Request(cashier, HttpMethod.Post, gatewayCreate, null, "Tạo fixture cho callback thất bại", 200);
    var failRef = failing["transactionId"]!.GetValue<long>();
    await Request(gatewayCallback, HttpMethod.Get, GatewayResponse(failRef, correctAmount, false, false), null, "A02 — callback sai chữ ký không đổi trạng thái chờ", 400);
    await Request(gatewayCallback, HttpMethod.Get, GatewayResponse(failRef, correctAmount, false, transactionStatus: "01"), null,
        "A02 — callback giao dịch chưa hoàn tất giữ trạng thái chờ", 409);
    Check(await db.HoaDons.AnyAsync(x => x.Id == gatewayBill.Id && x.TrangThai == "DANG_THANH_TOAN"), "A02 — giao dịch vẫn đang chờ sau callback sai chữ ký");
    await Request(gatewayCallback, HttpMethod.Get, GatewayResponse(failRef, correctAmount, false), null, "A02 — callback thất bại hợp lệ trả hóa đơn về trạng thái chờ thu", 302);
    var next = await Request(cashier, HttpMethod.Post, gatewayCreate, null, "Tạo fixture cho callback thành công", 200);
    var validRef = next["transactionId"]!.GetValue<long>();
    await Request(gatewayCallback, HttpMethod.Get, GatewayResponse(validRef, correctAmount - 100), null, "A02 — chữ ký đúng nhưng số tiền sai bị chặn", 400);
    await Request(gatewayCallback, HttpMethod.Get, GatewayResponse(failRef, correctAmount), null, "A02 — mã tham chiếu cũ bị chặn", 400);
    var successPath = GatewayResponse(validRef, correctAmount);
    var gatewayReplays = await Task.WhenAll(Enumerable.Range(0, 2).Select(_ => gatewayCallback.GetAsync(successPath)));
    try { Check(gatewayReplays.All(x => x.StatusCode == HttpStatusCode.Redirect), "A02 — callback thành công gửi đồng thời trả cùng kết quả"); }
    finally { foreach (var response in gatewayReplays) response.Dispose(); }
    Check(await db.HoaDons.AnyAsync(x => x.Id == gatewayBill.Id && x.TrangThai == "DA_THANH_TOAN" && x.HinhThucTt == "VNPAY") &&
        await db.LanKhams.CountAsync(x => x.IdHoSo == gatewayRecord && x.IdPhong == room.Id && x.TrangThai == "DANG_KHAM") == 1,
        "A02 — callback VNPay ghi nhận thanh toán của đúng lượt đang khám");
    await Request(cashier, HttpMethod.Patch, gatewayCancel, null, "A04 — không hủy được hóa đơn đã thanh toán", 409);

    async Task<HttpStatusCode[]> Compete(HttpClient first, HttpClient second, string route)
    {
        var start = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        async Task<HttpStatusCode> Claim(HttpClient client)
        {
            await start.Task;
            using var response = await client.PatchAsync(route, null);
            return response.StatusCode;
        }
        var firstClaim = Claim(first);
        var secondClaim = Claim(second);
        start.SetResult();
        return await Task.WhenAll(firstClaim, secondClaim);
    }
    var unassigned = new LanKham { IdBenhNhan = patientId, IdPhong = room.Id, TrangThai = "CHO_KHAM", CreatedAt = DateTime.Now };
    var unclaimed = new ChiDinhDvkt { IdLanKham = visit.Id, IdDvkt = labService.Id, SoLuong = 1, TrangThai = "pending" };
    db.AddRange(unassigned, unclaimed);
    await db.SaveChangesAsync();
    var doctorClaims = await Compete(doctorClient, doctor2, $"/api/LanKham/{unassigned.Id}/start");
    var labClaims = await Compete(lab, lab2, $"/api/ktv/dvkt/nhan/{unclaimed.Id}");
    Console.WriteLine($"A05: claims doctor [{string.Join(",", doctorClaims.Select(x => (int)x))}], CLS [{string.Join(",", labClaims.Select(x => (int)x))}]");
    if (args.Contains("--reproduce-claims")) return;
    Check(doctorClaims.Count(x => x == HttpStatusCode.OK) == 1 && doctorClaims.Any(x => x is HttpStatusCode.BadRequest or HttpStatusCode.Conflict),
        "A05 — hai bác sĩ nhận cùng lượt đồng thời, chỉ một người thành công");
    Check(labClaims.Count(x => x == HttpStatusCode.OK) == 1 && labClaims.Contains(HttpStatusCode.Conflict),
        "A05 — hai kỹ thuật viên nhận cùng chỉ định đồng thời, chỉ một người thành công");
    var winnerDoctor = doctorClaims[0] == HttpStatusCode.OK ? "doctor_e2e" : "doctor2_e2e";
    var winnerLab = labClaims[0] == HttpStatusCode.OK ? "lab_e2e" : "lab2_e2e";
    Check(await db.LanKhams.AnyAsync(x => x.Id == unassigned.Id && x.IdBacSi == users[winnerDoctor] && x.TrangThai == "DANG_KHAM") &&
        await db.ChiDinhDvkts.AnyAsync(x => x.Id == unclaimed.Id && x.IdNguoiThucHien == users[winnerLab] && x.TrangThai == "processing"),
        "A05 — SQL lưu người thắng và trạng thái tương ứng cho cả hai luồng");

    await db.NguoiDungVaiTros.Where(x => x.IdNguoiDung == users["doctor2_e2e"]).ExecuteDeleteAsync();
    await Request(doctor2, HttpMethod.Get, "/api/LanKham/cho-kham", null, "Vai trò đã thu hồi bị chặn dù JWT chưa hết hạn", 403);
    Check(true, "Hoàn tất luồng tiếp đón → phòng khám → bác sĩ chọn dịch vụ → thu phí khám → cận lâm sàng → đơn thuốc");
    var historySql = await File.ReadAllTextAsync(Path.Combine(root, "Database/04_SeedVisitHistory.sql"));
    async Task SeedHistory()
    {
        using var seedConnection = new SqlConnection(options.ConnectionString);
        await seedConnection.OpenAsync();
        using var seedCommand = new SqlCommand(historySql, seedConnection) { CommandTimeout = 180 };
        await seedCommand.ExecuteNonQueryAsync();
    }
    await SeedHistory();
    var historyVisits = await db.LanKhams.AsNoTracking().CountAsync(x => x.IdHoSoNavigation != null && x.IdHoSoNavigation.MaHs.StartsWith("HS-DEMO-HIST-"));
    var historyInvoices = await db.HoaDons.AsNoTracking().Where(x => x.MaHd.StartsWith("HD-DEMO-HIST-")).ToListAsync();
    Check(historyVisits > 10000 && historyInvoices.Count == historyVisits && historyInvoices.All(x => x.TrangThai == "DA_THANH_TOAN" && x.TongTien == 100000),
        "Lịch sử demo có lượt khám gắn với hóa đơn đã thanh toán tương ứng");
    Check(await db.HoaDons.Where(x => !x.MaHd.StartsWith("HD-DEMO-HIST-")).SumAsync(x => x.TongTien) == 352000
        && await db.Thuocs.Where(x => x.Id == drug.Id).Select(x => x.SoLuongTon).SingleAsync() == 98,
        "Nạp lịch sử không sửa hóa đơn cũ hoặc tồn thuốc");
    var historyEnd = new DateTime(DateTime.Today.Year, DateTime.Today.Month, 1);
    var historicalReport = await new VisitAnalyticsService(db).BuildAsync(historyEnd.AddMonths(-36), historyEnd.AddDays(-1), 6, 6, default);
    Check(historicalReport.Monthly.Count == 36 && historicalReport.Monthly.All(x => x.Count > 0)
        && historicalReport.Forecast.Available && historicalReport.Forecast.TrainCount == 30 && historicalReport.Forecast.TestCount == 6
        && historicalReport.DemoCount == historyVisits, "Dữ liệu SQL có đủ 36 tháng, được nhận diện demo và chạy Holt-Winters trực tiếp");
    using (var reportDeadline = new CancellationTokenSource(TimeSpan.FromSeconds(15)))
    using (var longRangeReport = await admin.GetAsync(
        $"{doctorReportPath}?fromDate={historyEnd.AddMonths(-36):yyyy-MM-dd}&toDate={historyEnd.AddDays(-1):yyyy-MM-dd}&includeDemo=true",
        reportDeadline.Token))
    {
        Check(longRangeReport.IsSuccessStatusCode, "Báo cáo bác sĩ tải 36 tháng trong thời hạn của giao diện");
        var body = JsonNode.Parse(await longRangeReport.Content.ReadAsStringAsync(reportDeadline.Token))!;
        Check(body["totalVisitsCount"]!.GetValue<int>() == historyVisits &&
            body["totals"]!["revenue"]!.GetValue<decimal>() == historyInvoices.Sum(invoice => invoice.TongTien),
            "Báo cáo khoảng dài giữ đủ lượt và tổng tiền khớp hóa đơn");
    }
    Check(await db.LanKhams.CountAsync(x => x.IdHoSoNavigation != null && x.IdHoSoNavigation.MaHs.StartsWith("HS-DEMO-HIST-") && x.ThoiGianBatDau >= historyEnd) == 0,
        "Lịch sử demo không tạo lượt khám trong tháng hiện tại hoặc tương lai");
    var patientsAfterSeed = await db.BenhNhans.CountAsync();
    var visitsAfterSeed = await db.LanKhams.CountAsync();
    var invoicesAfterSeed = await db.HoaDons.CountAsync();
    await SeedHistory();
    Check(await db.BenhNhans.CountAsync() == patientsAfterSeed && await db.LanKhams.CountAsync() == visitsAfterSeed
        && await db.HoaDons.CountAsync() == invoicesAfterSeed, "Chạy lại bộ nạp lịch sử không tạo trùng bệnh nhân, lượt khám hoặc hóa đơn");

    await using (var constraintsConnection = new SqlConnection(options.ConnectionString))
    {
        await constraintsConnection.OpenAsync();
        var previewSql = await File.ReadAllTextAsync(Path.Combine(root, "Database", "SqlScripts", "2026-12-01_doi_soat_lien_ket.sql"));
        var reviewSql = previewSql.Replace("DECLARE @Apply bit = 0;", "DECLARE @Apply bit = 1;")
            .Replace("DECLARE @VerifyConstraints bit = 0;", "DECLARE @VerifyConstraints bit = 1;");
        await using var review = new SqlCommand(reviewSql, constraintsConnection);
        await review.ExecuteNonQueryAsync();
        await using var constraints = new SqlCommand("""
            SELECT COUNT(*) FROM sys.foreign_keys WHERE parent_object_id=OBJECT_ID('dbo.ho_so_benh_an')
                AND (is_not_trusted=1 OR is_disabled=1);
            """, constraintsConnection);
        Check((int)(await constraints.ExecuteScalarAsync())! == 0, "A03 — script xác minh lại FK trên database thử nghiệm sạch");
    }

    if (args.Contains("--forms"))
    {
        // Additional form fixtures run after all existing accounting and history assertions.
        await RunFormsAsync();
    }
    async Task RunFormsAsync()
    {
        var pdfDir=Directory.CreateDirectory(v74 ? Path.Combine(output,"pdf") : Path.Combine(root,"output","pdf")).FullName;
        async Task Pdf(HttpClient client,string path,string file,bool evidence=true)
        {
            using var response=await client.GetAsync(path);
            if(!response.IsSuccessStatusCode)Console.WriteLine($"Unexpected HTTP {response.StatusCode} {file}");
            var bytes=await response.Content.ReadAsByteArrayAsync();
            Check(response.IsSuccessStatusCode && response.Content.Headers.ContentType?.MediaType=="application/pdf" &&
                bytes.AsSpan().StartsWith("%PDF"u8),file+" · PDF qua API");
            await File.WriteAllBytesAsync(Path.Combine(evidence?pdfDir:output,file+".pdf"),bytes);
        }
        Check(new[]{1,6,9,10}.Select(n=>FormRules.Quantity(n)).SequenceEqual(["01","06","09","10"]),"Số lượng hiển thị giữ 10, thêm 0 cho 1–9");
        Check(FormRules.Template(new(){MaDvkt="CDHA-CT-NGUC",TenDvkt="Tên thay đổi"})=="CT" &&
            FormRules.Template(new(){MaDvkt="XN-HH",TenDvkt="CT"})=="XN" && FormRules.Template(new(){MaDvkt="?",TenDvkt="CT"})==null,"Chọn theo mã, thiếu mã không suy đoán");
        Check(FormRules.Sex("N?")=="Chưa xác định" && FormRules.Sex(null)=="Chưa xác định" && FormRules.Sex("Nam")=="Nam" && FormRules.Sex("Nữ")=="Nữ","Unicode và dữ liệu giới tính hỏng");
        Check(FormRules.Restricted(new(){LoaiThuoc="Thuốc gây nghiện"}) && FormRules.Restricted(new(){LoaiThuoc="Hướng thần"}),"Thuốc đặc biệt không in mẫu C");
        var today=DateOnly.FromDateTime(DateTime.Today);
        var birth=today.AddYears(-6);
        Check(FormRules.Months(birth,today.AddDays(-1))==71 && FormRules.Months(birth,today)==72,"Ranh giới 71/72 tháng");
        Check(FormRules.NewCode("BAD")==null && FormRules.ValidCode(FormRules.NewCode("ABCDE")) && !FormRules.ValidCode("ABCDEFGHIJKL-H"),"Kiểm tra mã và hậu tố đơn thường");
        Check(FormRules.Exempt(new(){QuocTich="Việt Nam",Cccd="000000000000"}) && !FormRules.Exempt(new(){QuocTich="VN",Cccd="123"}),"Ngoại lệ chú thích 3");
        await Pdf(lab,pdfPath,"PL4-XN");
        await Pdf(doctorClient,pdfPath,"XN-in-lai",false);
        await Request(doctorClient,HttpMethod.Get,$"/api/pdf/donthuoc/{prescriptionId}",null,"Đơn cũ thiếu đường dùng bị chặn phát hành",422);
        await Pdf(doctorClient,$"/api/pdf/donthuoc/{prescriptionId}?draft=true","Don-cu",false);
        db.ChangeTracker.Clear();
        db.NguoiDungVaiTros.Add(new(){IdNguoiDung=users["doctor2_e2e"],IdVaiTro=doctorRole});
        var person=new BenhNhan{HoTen="Nguyễn Hà Vy (mô phỏng)",MaBn="BN-DEMO-CT",NgaySinh=new(1998,3,18),
            GioiTinh="Nữ",DiaChiDuong="Đường Thực Hành",DiaChiXa="Phường Mô Phỏng",DiaChiTinh="Thành phố Mẫu",SoDienThoai="0000000000"};
        var scanner=new Dvkt{MaDvkt="CDHA-CT-NGUC",TenDvkt="Chụp cắt lớp vi tính lồng ngực",IdNhom=group.Id,HoatDong=true};
        var medicine=new Thuoc{Ma="TH-DEMO",Ten="Viên mô phỏng A",HoatChat="Hoạt chất minh họa",HamLuong="10 mg",DonVi="viên",
            DonGia=1200m,SoLuongTon=60,HanSuDung=today.AddYears(1),HoatDong=true};
        db.AddRange(person,scanner,medicine);await db.SaveChangesAsync();
        db.DvktGia.Add(new(){IdDvkt=scanner.Id,DonGia=560000m,TuNgay=today.AddYears(-1)});
        var record=new HoSoBenhAn{MaHs="HS-DEMO-CT",IdBenhNhan=person.Id,NgayTao=DateTime.Now,TrangThai="DANG_KHAM",IdKhuTiepDon=area.Id};
        db.Add(record);await db.SaveChangesAsync();
        var current=new LanKham{IdBenhNhan=person.Id,IdHoSo=record.Id,IdBacSi=users["doctor_e2e"],IdPhong=room.Id,
            ThoiGianBatDau=DateTime.Now,TrangThai="DANG_KHAM",LyDo="Khám sức khỏe theo tình huống thực hành"};
        db.Add(current);await db.SaveChangesAsync();
        db.SinhHieus.Add(new(){IdLanKham=current.Id,ThoiGianDo=DateTime.Now,NhietDo=36.7,NhipTim=76,HuyetApTamThu=116,HuyetApTamTruong=74,
            NhipTho=17,SpO2=98,CanNang=56,ChieuCao=162});
        await db.SaveChangesAsync();
        var orderDto=new CreateChiDinhDVKTDto{IdLanKham=current.Id,IdDVKT=scanner.Id,SoLuong=1,IdBacSi=users["doctor_e2e"]};
        await Request(doctorClient,HttpMethod.Post,"/api/bacsi/dvkt/chidinh",orderDto,"Từ chối CT thiếu yêu cầu",400);
        orderDto.ChanDoanChiDinh="Đánh giá lồng ngực trong tình huống mô phỏng";
        orderDto.GhiChu="Khảo sát hình ảnh lồng ngực trên bộ dữ liệu thực hành.";
        await Request(doctorClient,HttpMethod.Post,"/api/bacsi/dvkt/chidinh",orderDto,"Chỉ định CT theo lượt",200);
        var ctId=await db.ChiDinhDvkts.Where(x=>x.IdLanKham==current.Id).Select(x=>x.Id).SingleAsync();
        var bill=await db.HoaDons.AsNoTracking().SingleAsync(x=>x.IdLanKham==current.Id);
        var receipt=$"/api/HoaDon/phieu-thu/{bill.Id}?pdf=true";
        await Request(cashier,HttpMethod.Get,receipt,null,"Phiếu chưa thu bị chặn",409);
        await Request(cashier,HttpMethod.Put,$"/api/HoaDon/xac-nhan-thanh-toan/{bill.Id}",users["cashier_e2e"],"Xác nhận giao dịch CT",200);
        await Request(lab,HttpMethod.Patch,$"/api/ktv/dvkt/nhan/{ctId}",null,"Phân công kỹ thuật viên CT",200);
        if(v74)
        {
            var release=$"/api/ktv/dvkt/huy-nhan/{ctId}";
            await trace.Call("P06-N1","Sai vai trò hủy nhận",current.Id,cashier,HttpMethod.Patch,release,null,403);
            await trace.Call("P06-N2","Sai kỹ thuật viên hủy nhận",current.Id,lab2,HttpMethod.Patch,release,null,403);
            await trace.Call("P06-N3","Trả chỉ định chưa có kết quả về chờ",current.Id,lab,HttpMethod.Patch,release,null,200,
                ()=>db.ChiDinhDvkts.AnyAsync(x=>x.Id==ctId && x.TrangThai=="pending" && x.NhanLuc==null && x.IdNguoiThucHien==null));
            await trace.Call("P06-N4","Lặp hủy nhận",current.Id,lab,HttpMethod.Patch,release,null,400);
            await Request(lab,HttpMethod.Patch,$"/api/ktv/dvkt/nhan/{ctId}",null,"Nhận lại CT sau trả hàng chờ",200);
            await trace.Call("P06-C4","Hủy chỉ định đã thu",current.Id,doctorClient,HttpMethod.Delete,$"/api/bacsi/dvkt/{ctId}",null,400);
        }
        var ctInput=new {idChiDinhDVKT=ctId,ketQuaText="Bộ ảnh mô phỏng gồm các lát cắt ngang qua lồng ngực. Hai trường phổi và trung thất được hiển thị trên chuỗi ảnh thực hành.",
            ketLuanCt="Hình ảnh minh họa vùng lồng ngực, không có giá trị chẩn đoán.",danDoCt="Mang theo phiếu và bộ ảnh mô phỏng khi quay lại phòng khám.",
            lanChup=1,bacSiDocId=users["doctor2_e2e"]};
        await Request(lab,HttpMethod.Post,"/api/ktv/dvkt/ketqua",ctInput,"Lưu mô tả, kết luận, lời dặn, dị ứng chưa rõ",200);
        if(v74) await trace.Call("P06-N5","Hủy nhận sau khi đã nhập kết quả",current.Id,lab,HttpMethod.Patch,$"/api/ktv/dvkt/huy-nhan/{ctId}",null,400);
        await Request(lab,HttpMethod.Patch,$"/api/ktv/dvkt/hoanthanh/{ctId}",null,"Hoàn tất kỹ thuật CT",200);
        await Request(lab,HttpMethod.Patch,$"/api/ktv/dvkt/duyet/{ctId}",null,"Khóa nội dung CT",200);
        var send=$"/api/ktv/dvkt/send/{ctId}";
        var ctPath=$"/api/pdf/dvkt/{ctId}";
        await Request(lab,HttpMethod.Patch,send,null,"Chưa xác nhận không gửi",409);
        await Request(doctorClient,HttpMethod.Put,$"/api/LanKham/{current.Id}",conclusion,"BR05 chặn CT chỉ mới duyệt kỹ thuật",400);
        await Pdf(lab,ctPath,"CT-nhap",false);
        var queue=await doctor2.GetFromJsonAsync<JsonArray>("/api/ct-review");
        var reviewed=queue!.Single()!;
        var confirm=$"/api/ct-review/{ctId}";
        var review=new{nhapLuc=reviewed["nhapLuc"]!.GetValue<DateTime>()};
        await Request(doctorClient,HttpMethod.Patch,confirm,review,"Bác sĩ chưa được phân công không xác nhận",403);
        await Request(doctor2,HttpMethod.Patch,confirm,new{nhapLuc=DateTime.Now.AddMinutes(-3)},"Không xác nhận bản đã thay đổi",409);
        await Request(doctor2,HttpMethod.Patch,confirm,review,"Chuyên khoa xác nhận CT",200);
        await Request(doctorClient,HttpMethod.Put,$"/api/LanKham/{current.Id}",conclusion,"BR05 · CT xác nhận chưa gửi",400);
        if(v74)
        {
            var unlock=$"/api/ktv/dvkt/huy-duyet/{ctId}";
            await trace.Call("P06-D1","Sai vai trò hủy duyệt",current.Id,cashier,HttpMethod.Patch,unlock,null,403);
            await trace.Call("P06-D2","Sai kỹ thuật viên hủy duyệt",current.Id,lab2,HttpMethod.Patch,unlock,null,403);
            await trace.Call("P06-D3","Hủy duyệt CT đã được xác nhận",current.Id,lab,HttpMethod.Patch,unlock,null,200,
                ()=>db.DvktKetQuas.AnyAsync(q=>q.IdChiDinhDvkt==ctId && q.TrangThai=="completed" && q.XacNhanLuc==null));
            await trace.Call("P06-D4","Lặp hủy duyệt",current.Id,lab,HttpMethod.Patch,unlock,null,400);
            await trace.Call("P06-D5","Gửi ngay khi chưa duyệt lại",current.Id,lab,HttpMethod.Patch,send,null,400);
            await trace.Call("P06-D6","Kết luận khi đã hủy duyệt",current.Id,doctorClient,HttpMethod.Put,$"/api/LanKham/{current.Id}",conclusion,400);
            await Request(lab,HttpMethod.Patch,$"/api/ktv/dvkt/duyet/{ctId}",null,"Duyệt lại kết quả CT",200);
            await trace.Call("P06-D7","Duyệt lại nhưng chưa xác nhận mới",current.Id,lab,HttpMethod.Patch,send,null,409);
            await trace.Call("P06-D8","Kết luận trước khi bác sĩ xác nhận lại",current.Id,doctorClient,HttpMethod.Put,$"/api/LanKham/{current.Id}",conclusion,400);
            var refreshed=(await doctor2.GetFromJsonAsync<JsonArray>("/api/ct-review"))!.Single()!;
            await Request(doctor2,HttpMethod.Patch,confirm,new{nhapLuc=refreshed["nhapLuc"]!.GetValue<DateTime>()},"Xác nhận CT mới sau hủy duyệt",200);
        }
    await Request(lab,HttpMethod.Patch,send,null,"Gửi CT sau xác nhận",200);
        if(v74) await trace.Call("P06-D9","Hủy duyệt sau khi đã gửi",current.Id,lab,HttpMethod.Patch,$"/api/ktv/dvkt/huy-duyet/{ctId}",null,400);
        await Request(lab2,HttpMethod.Get,ctPath,null,"Không xem CT người khác",403);
        var rx=new DonThuocCreateDto{IdLanKham=current.Id,IdBenhNhan=person.Id,IdBacSi=users["doctor_e2e"],SoNgayUong=3,
            LoiDan="Mang theo đơn khi tái khám. Thuốc minh họa chỉ dùng trong bài thực hành.",
            ChiTiet=[new(){IdThuoc=medicine.Id,SoLuong=6,SoNgayUong=3,Sang=2,DuongDung="Đường uống",DonVi="viên",LoaiTen="INN"}]};
        await Request(doctorClient,HttpMethod.Post,"/api/DonThuoc",rx,"Kê đơn cấu trúc 2 viên buổi sáng trong 3 ngày",200);
        var rxId=await db.DonThuocs.Where(x=>x.IdLanKham==current.Id).Select(x=>x.Id).SingleAsync();
        var rxPath=$"/api/pdf/donthuoc/{rxId}";
        await Request(doctorClient,HttpMethod.Get,rxPath,null,"Không phát hành đơn trước kết luận",422);
        var appt=new GiayHenKhamLaiDto{HinhThucDieuTri="Hẹn khám",LyDoHen="Đối chiếu kết quả chụp và theo dõi sau lần khám đầu.",
            NgayHen=DateTime.Today.AddDays(5).AddHours(8).AddMinutes(30),PhongHen="Phòng khám nội · Khu A",DaKy=true,
            BenhKemTheo="Dữ liệu chẩn đoán mô phỏng",LoiDan="Mang theo phiếu hẹn, đơn thuốc và kết quả chụp."};
        var end=new LanKhamUpdateDto{IdBenh=disease.Id,ChanDoanCuoi="Z00 · Dữ liệu chẩn đoán mô phỏng",KetQuaKham="Đã đối chiếu kết quả chụp trong ca thực hành.",
            HuongXuTri="Hẹn khám",GiayHenKhamLai=appt};
        await Request(doctorClient,HttpMethod.Put,$"/api/LanKham/{current.Id}",end,"Kết luận và lưu lịch hẹn",200);
        // Same patient and day with a different diagnosis and vital signs.
        var another=new LanKham{IdBenhNhan=person.Id,IdHoSo=record.Id,IdBacSi=users["doctor2_e2e"],IdPhong=otherRoom.Id,
            ThoiGianBatDau=DateTime.Now,TrangThai="DA_KHAM",ChanDoanCuoi="KHAC-LUOT-TEST",ThoiGianKetThuc=DateTime.Now};
        db.Add(another);await db.SaveChangesAsync();
        db.SinhHieus.Add(new(){IdLanKham=another.Id,ThoiGianDo=DateTime.Now,NhietDo=39.9});await db.SaveChangesAsync();
        Check((await FormRules.Vital(db,current))?.NhietDo==36.7,"Hai lượt cùng ngày không trộn sinh hiệu");
        var follow=$"/api/LanKham/{current.Id}/giay-hen-kham-lai/pdf";
        var visitSummary=$"/api/LanKham/{current.Id}/tom-tat-kham/pdf";
        await Request(doctor2,HttpMethod.Get,visitSummary,null,"Không in tóm tắt ngoài phạm vi",403);
        await Request(doctor2,HttpMethod.Get,rxPath,null,"Không in đơn người kê khác",403);
        var before=(await db.LanKhams.CountAsync(),await db.HoaDons.CountAsync(),await db.HoaDons.SumAsync(x=>x.TongTien),await db.GiayHenKhamLais.CountAsync());
        await Pdf(doctorClient,ctPath,"PL4.1-CT");
        await Pdf(doctorClient,rxPath,"PL4.2-Don-thuoc");
        await Pdf(doctorClient,visitSummary,"PL4.3-Tom-tat");
        await Pdf(cashier,receipt,"PL4.4-Phieu-thu");
        await Pdf(doctorClient,follow,"PL4.5-Hen-kham");
        await Pdf(doctorClient,$"/api/pdf/donthuoc/tong-hop/{current.Id}","Don-in-lai",false);
        await Pdf(doctorClient,follow,"Hen-in-lai",false);
        await Pdf(doctorClient,visitSummary,"Tom-tat-in-lai",false);
        await Pdf(lab,ctPath+"?download=true","CT-in-lai",false);
        var personQuery=db.BenhNhans.Where(x=>x.Id==person.Id);
        await personQuery.ExecuteUpdateAsync(up=>up.SetProperty(x=>x.NgaySinh,birth.AddDays(1)));
        await Request(doctorClient,HttpMethod.Get,rxPath,null,"71 tháng thiếu cân nặng và người đưa trẻ",422);
        await personQuery.ExecuteUpdateAsync(up=>up.SetProperty(x=>x.NgaySinh,birth));
        await Pdf(doctorClient,rxPath,"Tre-72",false);
        await personQuery.ExecuteUpdateAsync(up=>up.SetProperty(x=>x.NgaySinh,birth.AddDays(1)));
        await db.DonThuocs.Where(x=>x.Id==rxId).ExecuteUpdateAsync(up=>up.SetProperty(x=>x.CanNangKe,18.0).SetProperty(x=>x.NguoiDuaTre,"Người đưa trẻ mô phỏng"));
        await Pdf(doctorClient,rxPath,"Tre-71",false);
        await personQuery.ExecuteUpdateAsync(up=>up.SetProperty(x=>x.NgaySinh,person.NgaySinh).SetProperty(x=>x.GioiTinh,"N?"));
        await Pdf(doctorClient,follow,"Hen-khong-ro",false);
        await personQuery.ExecuteUpdateAsync(up=>up.SetProperty(x=>x.GioiTinh,"Nữ"));
        await Task.WhenAll(Pdf(cashier,receipt,"Thu-1",false),Pdf(cashier,$"/api/HoaDon/phieu-thu/ma/{bill.MaHd}?pdf=true","Thu-2",false));
        Check(before==(await db.LanKhams.CountAsync(),await db.HoaDons.CountAsync(),await db.HoaDons.SumAsync(x=>x.TongTien),await db.GiayHenKhamLais.CountAsync()),"In lại không ghi giao dịch, lượt hay lịch hẹn");
        await db.HoaDons.Where(x=>x.Id==bill.Id).ExecuteUpdateAsync(up=>up.SetProperty(x=>x.TrangThai,"DA_HUY"));
        await Request(cashier,HttpMethod.Get,receipt,null,"Không in giao dịch đã hủy",409);
        await db.Dvkts.Where(x=>x.Id==scanner.Id).ExecuteUpdateAsync(up=>up.SetProperty(x=>x.MaDvkt,"UNCLASSIFIED"));
        await Request(doctorClient,HttpMethod.Get,ctPath,null,"In lại không dùng PDF cũ khi mất phân loại",422);
        for(var i=2;i<=68;i++){
            var m=new DvktChiTieu{IdDvkt=labService.Id,TenChiTieu=$"Chỉ tiêu kiểm thử phân trang {i}",ThuTu=i,HoatDong=true};
            db.DvktKetQuaChiTiets.Add(new(){IdKetQua=resultId,IdChiTieuNavigation=m,GiaTri=i.ToString()});
        }
        await db.SaveChangesAsync();
        await Pdf(lab,pdfPath,"XN-dai",false);
    // The two prices are fixture inputs. All observed values come from HTTP or SQL.
    async Task VerifyPriceHistory()
    {
        const decimal originalPrice = 150000m, revisedPrice = 180000m;
        var demo = new BenhNhan { HoTen="Người bệnh mô phỏng giá", MaBn="E2E-PRICE", GioiTinh="Nữ",
            NgaySinh=new(1996,5,1), DiaChiDuong="Đường mẫu", DiaChiXa="Xã mô phỏng", DiaChiTinh="Tỉnh mẫu", SoDienThoai="0000000001" };
        db.Add(demo);
        await db.SaveChangesAsync();

        ReceptionCreateRecordRequest Intake(string? reason) => new()
        {
            IdBenhNhan=demo.Id, IdNguoiTao=users["reception_e2e"], IdempotencyKey=Guid.NewGuid().ToString("N"),
            ChuyenSangDangKyDichVu=true, SinhHieu=new() { NhietDo=37, NhipTim=75 },
            ThongTinTiepDon=new() { IdKhuTiepDon=area.Id, IdQuayTiepDon=counter.Id, NguonTiepNhan="Trực tiếp",
                LoaiKham="Khám mới", LyDoKham="Tình huống đối chiếu giá", MucUuTien="Thường",
                DoiTuongThanhToan="Tự phí", LyDoTaoThemLuotTrongNgay=reason }
        };
        async Task SetPrice(decimal value)
        {
            var path = $"/api/DanhMucDichVu/dich-vu-gia/{selfPayPrice.Id}";
            var price = new { idDichVu=service.Id, idPhong=room.Id, donGia=value, ngayApDung=billingClock.GetLocalNow().Date,
                doiTuongApDung="Tự phí", hoatDong=true };
            var before = await db.DichVuGia.Where(g=>g.Id==selfPayPrice.Id).Select(g=>g.DonGia).SingleAsync();
            await Request(doctorClient,HttpMethod.Put,path,price,"F03 · bác sĩ không đổi giá khám",403);
            Check(await db.DichVuGia.AnyAsync(g=>g.Id==selfPayPrice.Id && g.DonGia==before),"F03 · từ chối giữ nguyên giá");
            await Request(admin,HttpMethod.Put,path,price,"PRICE · quản trị cập nhật danh mục",200);
            Check(await db.DichVuGia.AnyAsync(g=>g.Id==selfPayPrice.Id && g.DonGia==before)
                && await db.DichVuGia.AnyAsync(g=>g.Id!=selfPayPrice.Id && g.IdDichVu==service.Id && g.DonGia==value),
                "CS08 · giữ nguyên đơn giá cũ và tạo giá mới");
            Check(await pricing.GetCurrentPriceAsync(service.Id,room.Id,"Tự phí")==value,"PRICE · tra giá có hiệu lực");
        }
        async Task<long> Admit(string? reason)
        {
            var result = await Request(reception,HttpMethod.Post,receptionSavePath,Intake(reason),"BR01 · tiếp đón hợp lệ",200);
            var id = result["encounter"]!["id"]!.GetValue<long>();
            if (reason!=null)
                Check(await db.HoSoBenhAns.AnyAsync(h=>h.Id==id && h.GhiChu!.Contains("additionalVisitReason")),
                    "BR01 · lưu lý do lượt bổ sung");
            await Request(reception,HttpMethod.Post,$"/api/tiepdon/v2/encounters/{id}/exam-room",new { idPhong=room.Id },
                "BR02 · chuyển đúng phòng",200);
            var visitId = await db.LanKhams.Where(x=>x.IdHoSo==id && x.IdPhong==room.Id).Select(x=>x.Id).SingleAsync();
            await Request(doctorClient,HttpMethod.Patch,$"/api/LanKham/{visitId}/start",null,"BR03 · khám trước khi lập hóa đơn",200);
            return visitId;
        }
        async Task<HoaDon> Pay(long visitId, decimal price)
        {
            await Request(doctorClient,HttpMethod.Post,$"/api/LanKham/{visitId}/dich-vu-kham",chooseService,
                "PRICE · xác nhận dịch vụ của lượt",200);
            var invoice = await db.HoaDons.AsNoTracking().SingleAsync(x=>x.IdLanKham==visitId && x.LoaiHoaDon=="KHAM");
            Check(invoice.TrangThai=="CHO_THANH_TOAN" && invoice.TongTien==price, "PRICE · đúng giá lúc chọn dịch vụ");
            await Request(cashier,HttpMethod.Put,$"/api/HoaDon/xac-nhan-thanh-toan/{invoice.Id}",users["cashier_e2e"],
                "PRICE · thu ngân thanh toán",200);
            await Request(doctorClient,HttpMethod.Put,$"/api/LanKham/{visitId}",conclusion,"PRICE · kết luận đúng lượt",200);
            return invoice;
        }
        async Task<(decimal unit,decimal total)> Receipt(HoaDon invoice, decimal price, string file)
        {
            var line = await db.ChiTietHoaDons.AsNoTracking().SingleAsync(x=>x.IdHoaDon==invoice.Id);
            var paid = await db.HoaDons.AsNoTracking().SingleAsync(x=>x.Id==invoice.Id);
            var path = $"/api/HoaDon/phieu-thu/{invoice.Id}";
            var json = await Request(cashier,HttpMethod.Get,path,null,"PRICE · đọc "+file,200);
            var row = json["chiTiet"]!.AsArray().Single()!;
            Check(line.SoLuong==1 && line.DonGia==price && line.ThanhTien==price && paid.TongTien==price &&
                paid.TrangThai=="DA_THANH_TOAN" && paid.NgayThanhToan!=null &&
                row["donGia"]!.GetValue<decimal>()==line.DonGia && row["thanhTien"]!.GetValue<decimal>()==line.ThanhTien &&
                json["tongTien"]!.GetValue<decimal>()==paid.TongTien && json["maHd"]!.GetValue<string>()==invoice.MaHd,
                "PRICE · SQL và API khớp đơn giá, thành tiền, tổng thu "+file);
            await Pdf(cashier,path+"?pdf=true",file,false);
            return (line.DonGia!.Value,paid.TongTien!.Value);
        }
        async Task<decimal> Report()
        {
            var result = await Request(admin,HttpMethod.Get,$"{doctorReportPath}?{reportPeriod}",null,"PRICE · đọc báo cáo đúng kỳ",200);
            return result["totals"]!["revenue"]!.GetValue<decimal>();
        }
        var baseline = await Report();
        await SetPrice(originalPrice);
        var first = await Admit(null);
        await Request(reception,HttpMethod.Post,receptionSavePath,Intake("Không được tạo khi còn mở"),
            "BR01 · có lý do vẫn chặn khi đang khám",409);
        var legacyOrder = new ChiDinhDvkt { IdLanKham=first, IdDvkt=labService.Id, SoLuong=1, TrangThai="paid", CreatedAt=DateTime.Now };
        db.Add(legacyOrder);
        await db.SaveChangesAsync();
        foreach (var status in new[] {"paid","da_thanh_toan","completed","sent"})
        {
            legacyOrder.TrangThai=status;
            await db.SaveChangesAsync();
            await Request(doctorClient,HttpMethod.Put,$"/api/LanKham/{first}",conclusion,
                "BR05 · chưa có kết quả đã gửi, trạng thái "+status,400);
        }
        legacyOrder.TrangThai="canceled";
        await db.SaveChangesAsync();
        var previous = await Pay(first,originalPrice);
        var original = await Receipt(previous,originalPrice,"Gia-01-ban-dau");
        var originalRevenue = await Report();
        var denied = await Request(reception,HttpMethod.Post,receptionSavePath,Intake("   "),
            "BR01 · lượt bổ sung cùng ngày thiếu lý do",409);
        Check(denied["state"]!.GetValue<string>()=="NEED_ADDITIONAL_VISIT_REASON", "BR01 · đúng điều kiện yêu cầu lý do");
        if (policies)
        {
            const string policyUrl="/api/chinh-sach/CS01";
            object Toggle(bool enabled, int version) => new { dangApDung=enabled, phienBan=version,
                ngayHieuLuc=DateOnly.FromDateTime(DateTime.Today), lyDo="Kiểm thử tiếp đón cùng ngày" };
            await Request(admin,HttpMethod.Put,policyUrl,Toggle(false,3),"CS01 · tắt ngay",200);
            var blocked=await Request(reception,HttpMethod.Post,receptionSavePath,Intake("Có lý do"),"CS01 · khi tắt vẫn chặn dù có lý do",409);
            Check(blocked["state"]!.GetValue<string>()=="ADDITIONAL_VISIT_DISABLED"
                && await db.HoSoBenhAns.CountAsync(x=>x.IdBenhNhan==demo.Id)==1,"CS01 · từ chối không tạo thêm hồ sơ");
            await Request(admin,HttpMethod.Put,policyUrl,Toggle(true,4),"CS01 · bật lại",200);
        }
        if (v74) billingClock.Days = 1;
        await SetPrice(revisedPrice);
        var replayed = await Receipt(previous,originalPrice,"Gia-02-in-lai");
        var unchangedRevenue = await Report();
        Check(originalRevenue-baseline==originalPrice && originalRevenue==unchangedRevenue && original==replayed,
            "PRICE · sửa danh mục và in lại không hồi tố chứng từ hoặc báo cáo");
        var second = await Admit("Lượt bổ sung để kiểm tra giá mới");
        await Request(doctorClient,HttpMethod.Patch,$"/api/LanKham/{first}/reopen",new {lyDo="Có hồ sơ khác đang mở"},
            "BR01 · mở lại không tạo hai hồ sơ hoạt động",409);
        var next = await Pay(second,revisedPrice);
        var updated = await Receipt(next,revisedPrice,"Gia-03-giao-dich-moi");
        var finalRevenue = await Report();
        Check(next.Id!=previous.Id && finalRevenue-unchangedRevenue==revisedPrice &&
            await db.HoaDons.CountAsync(x=>x.IdBenhNhan==demo.Id && x.TrangThai=="DA_THANH_TOAN")==2 &&
            await db.LanKhams.CountAsync(x=>x.IdBenhNhan==demo.Id && x.TrangThai=="DA_KHAM")==2,
            "PRICE · hai lượt độc lập, báo cáo tăng đúng số thu mới");
        var paidDates = await db.HoaDons.Where(x=>x.Id==previous.Id || x.Id==next.Id)
            .OrderBy(x=>x.Id).Select(x=>x.NgayThanhToan!.Value.Date).ToArrayAsync();
        if (v74) Check(paidDates[1]==paidDates[0].AddDays(1), "PRICE · đồng hồ kiểm thử qua ngày, hai ngày thu cách nhau một ngày");
        billingClock.Days=0;
        await File.WriteAllTextAsync(Path.Combine(output,"price-proof.json"),JsonSerializer.Serialize(new {
            initial=new { code=previous.MaHd, original.unit, original.total, revenue=originalRevenue-baseline },
            reprint=new { code=previous.MaHd, replayed.unit, replayed.total, revenue=unchangedRevenue-baseline },
            current=new { code=next.MaHd, updated.unit, updated.total, revenue=finalRevenue-baseline },
            source="synthetic", period=reportPeriod, paidDates
        },new JsonSerializerOptions {WriteIndented=true}));
        await Request(cashier,HttpMethod.Post,"/api/HoaDon/fix-dvkt-invoices",null,"PRICE · chặn suy giá từ danh mục hiện tại",410);
        var third = await Admit("Kiểm thử không khám");
        await Request(doctorClient,HttpMethod.Post,$"/api/bacsi/dvkt/chidinh",
            new CreateChiDinhDVKTDto { IdLanKham=third, IdDVKT=labService.Id, SoLuong=1, IdBacSi=users["doctor_e2e"] },
            "BR05 · tạo chỉ định chờ, chưa thu",200);
        await Request(doctorClient,HttpMethod.Put,$"/api/LanKham/{third}",noExam,
            "BR05 · Không khám có lý do khi chưa thu và chưa nhận",200);
        Check(await db.ChiDinhDvkts.AnyAsync(x=>x.IdLanKham==third && x.TrangThai=="canceled"),
            "BR05 · Không khám hủy chỉ định chờ");
        await Request(doctorClient,HttpMethod.Patch,$"/api/LanKham/{third}/reopen",new {lyDo="Người bệnh quay lại"},
            "BR05 · mở lại lượt đã kết thúc có lý do",200);
        var changed = await db.ChiTietHoaDons.Where(x=>x.IdHoaDon==next.Id).ExecuteUpdateAsync(b=>b.SetProperty(x=>x.DonGia,(decimal?)null));
        Check(changed==1,"PRICE · mô phỏng một chứng từ thiếu giá gốc trong SQL thử");
        await Request(cashier,HttpMethod.Get,$"/api/HoaDon/phieu-thu/{next.Id}?pdf=true",null,"PRICE · thiếu giá gốc không suy đoán",422);
    }
    if (v74)
    {
        var scenarios = new V74Cancellation(db,trace,output,Check,reception,doctorClient,cashier,admin,
            users["reception_e2e"],users["doctor_e2e"],users["cashier_e2e"],area.Id,otherArea.Id,counter.Id,room.Id,service.Id,labService.Id,medicine.Id);
        await scenarios.Run(noExam,$"{doctorReportPath}?{reportPeriod}");
        Check(trace.Failed.Count==0,"V74 · chuyển trạng thái và HTTP " + string.Join(", ",trace.Failed));
    }
    await VerifyPriceHistory();
    }

    if (args.Contains("--analytics"))
    {
        var start = new ProcessStartInfo("dotnet") { WorkingDirectory = root, UseShellExecute = false };
        foreach (var argument in new[] { "run", "--project", "Tests/VisitAnalytics.Checks", "-c", "Release",
                    "-p:NuGetAudit=false", "--", "--database", "--isolated" })
            start.ArgumentList.Add(argument);
        start.Environment["CLINIC_ISOLATED_DB"] = name;
        using var analyticsProcess = Process.Start(start) ?? throw new InvalidOperationException("Cannot start analytics checks.");
        await analyticsProcess.WaitForExitAsync();
        Check(analyticsProcess.ExitCode == 0, "BR07 · hồi quy thống kê trên chính CSDL thử nghiệm");
    }

    if (args.Contains("--release-evidence"))
    {
        const string evidencePath = "docs/thesis/final-release";
        var report = new StringBuilder("# Dữ liệu mẫu từ SQL Server thử nghiệm\n\n" +
            "Nguồn là cơ sở dữ liệu dùng riêng của ClinicWorkflow.Checks, dựng từ schema và dữ liệu mô phỏng. " +
            "Mỗi bảng có tối đa ba dòng. Cột mã và trạng thái được chọn theo danh sách cho phép, cùng khóa số `id` khi có. " +
            "Các bảng trống hoặc có dưới ba dòng được ghi rõ.\n\n" +
            "| Bảng | Số dòng | Mẫu an toàn |\n| --- | ---: | --- |\n");
        using var sampleConnection = new SqlConnection(options.ConnectionString);
        await sampleConnection.OpenAsync();
        using var catalog = new SqlCommand("""
            SELECT t.name, c.name FROM sys.tables t JOIN sys.columns c ON c.object_id = t.object_id
            WHERE SCHEMA_NAME(t.schema_id) = 'dbo' AND t.is_ms_shipped = 0 ORDER BY t.name, c.column_id;
            """, sampleConnection);
        var sampleCatalog = new Dictionary<string, List<string>>();
        await using (var columns = await catalog.ExecuteReaderAsync())
        {
            while (await columns.ReadAsync())
            {
                var table = columns.GetString(0);
                if (!sampleCatalog.TryGetValue(table, out var list)) sampleCatalog[table] = list = [];
                list.Add(columns.GetString(1));
            }
        }
        var allow = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "id", "trang_thai", "loai_hoa_don", "ma_hd", "ma_hs", "ma_bn", "ma_dvkt", "ma_chuc_nang",
            "ma_phong", "ma_quyen", "ma_khu", "ma_quay", "tong_tien", "so_luong", "so_luong_ton", "hoat_dong"
        };
        string Quoted(string identifier) => "[" + identifier.Replace("]", "]]") + "]";
        foreach (var (table, columns) in sampleCatalog)
        {
            using var count = new SqlCommand($"SELECT COUNT_BIG(*) FROM dbo.{Quoted(table)}", sampleConnection);
            var entries = (long)(await count.ExecuteScalarAsync())!;
            var safe = columns.Where(allow.Contains).ToArray();
            var samples = new List<string>();
            if (entries == 0) samples.Add("Bảng trống");
            else if (safe.Length > 0)
            {
                var projection = string.Join(", ", safe.Select(Quoted));
                using var sample = new SqlCommand($"SELECT TOP (3) {projection} FROM dbo.{Quoted(table)} ORDER BY {projection}", sampleConnection);
                await using var values = await sample.ExecuteReaderAsync();
                while (await values.ReadAsync())
                    samples.Add(string.Join(", ", safe.Select((column, i) => $"`{column}={values.GetValue(i)}`")));
            }
            else samples.AddRange(Enumerable.Range(1, (int)Math.Min(entries, 3)).Select(i => $"Dòng {i} · ẩn nội dung"));
            if (entries is > 0 and < 3) samples.Add("Dưới ba dòng");
            report.AppendLine($"| `{table}` | {entries} | {string.Join("<br>", samples)} |");
        }
        await File.WriteAllTextAsync(Path.Combine(root, evidencePath, "DU_LIEU_MAU_CSDL.md"), report.ToString());
        Check(sampleCatalog.Count > 0, $"Đã xuất mẫu mô phỏng an toàn cho {sampleCatalog.Count} bảng SQL");
    }
}
catch (Exception ex)
{
    Console.WriteLine(ex.Message.StartsWith("FAIL: ", StringComparison.Ordinal)
        ? ex.Message : $"{ex.GetType().Name}: {ex.StackTrace?.Split('\n').FirstOrDefault(l => l.Contains("Program.cs"))}");
    Environment.ExitCode = 1;
}
finally
{
    if (app != null) { await app.StopAsync(); await app.DisposeAsync(); }
    Directory.SetCurrentDirectory(originalDirectory);
    SqlConnection.ClearAllPools();
    if (created)
    {
        if (!Regex.IsMatch(name, "^DACN_E2E_[a-f0-9]{12}$")) throw new Exception("Unsafe cleanup target.");
        using var connection = new SqlConnection(master.ConnectionString); await connection.OpenAsync();
        await VerifyTarget(connection, "master");
        using var command = new SqlCommand($"ALTER DATABASE [{name}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [{name}];", connection);
        await command.ExecuteNonQueryAsync();
        Console.WriteLine("Removed only the isolated E2E database.");
    }
    Directory.CreateDirectory(output);
    var outputName = args.Contains("--browser") ? "KiemThuQuyTrinhTrinhDuyet.json" : "KiemThuQuyTrinh.json";
    await File.WriteAllTextAsync(Path.Combine(output, outputName), JsonSerializer.Serialize(new
    { startedAt = started, completedAt = DateTimeOffset.UtcNow, dataKind = "synthetic", isolatedDatabase = true, passed, success = Environment.ExitCode == 0, checks }, new JsonSerializerOptions { WriteIndented = true }));
}
Console.WriteLine($"Workflow: {passed} checks passed.");
