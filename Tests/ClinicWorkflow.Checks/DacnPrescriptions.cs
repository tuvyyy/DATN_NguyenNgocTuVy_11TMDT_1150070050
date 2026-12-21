using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Clinic.Api.Data;
using Clinic.Api.Dtos;
using Clinic.Api.Services;
using Microsoft.EntityFrameworkCore;

// Explicit, read-only verification of the seeded DACN cases. Never enter the E2E setup/cleanup path.
internal static class DacnPrescriptions
{
    public static async Task Run()
    {
        var options = new DbContextOptionsBuilder<DACNDbContext>()
            .UseSqlServer(@"Server=lpc:.\SQLEXPRESS;Database=DACN;Integrated Security=True;TrustServerCertificate=True")
            .UseQueryTrackingBehavior(QueryTrackingBehavior.NoTracking).Options;
        await using var db = new DACNDbContext(options);
        var validator = new DonThuocValidatorService(db);
        var visit = await db.LanKhams.SingleAsync(v => v.IdHoSoNavigation!.MaHs == "DEMO-SHOW-B"
            && v.IdBenhNhanNavigation!.MaBn == "DEMO-SHOW-B");
        var ulcers = await db.Benhs.Where(b => b.Ma == "B003").Select(b => b.Id).ToListAsync();
        if (ulcers.Count == 0) throw new InvalidOperationException("Missing B003");
        using var api = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false })
            { BaseAddress = new Uri("https://localhost:7007/api/") };
        var token = Environment.GetEnvironmentVariable("CLINIC_DEMO_DOCTOR_TOKEN");
        if (!string.IsNullOrWhiteSpace(token))
        {
            var health = await api.GetFromJsonAsync<JsonObject>("operations/health");
            if (health?["database"]?.ToString() != "DACN") throw new InvalidOperationException("Expected DACN");
            api.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        }
        Console.WriteLine(api.DefaultRequestHeaders.Authorization == null ? "DACN validator only" : "DACN validator + HTTP");

        async Task Verify(string name, long[] ids, string? error = null, string? warning = null,
            long? diagnosis = null)
        {
            var dto = new DonThuocCreateDto
            {
                IdLanKham = visit.Id, IdBenhNhan = visit.IdBenhNhan!.Value, IdBacSi = visit.IdBacSi!.Value,
                IdBenh = diagnosis, SoNgayUong = 1,
                ChiTiet = ids.Select(id =>
                {
                    var morning = id is 28 or 33 ? 0 : 1;
                    var noon = id == 33 || name == "dose" ? 1 : 0;
                    var afternoon = id == 35 || name == "dose" ? 1 : 0;
                    var night = id is 2 or 10 or 14 or 28 ? 1 : 0;
                    return new DonThuocChiTietCreateDto
                    {
                        IdThuoc = id, Sang = morning, Trua = noon, Chieu = afternoon, Toi = night,
                        SoLuong = morning + noon + afternoon + night
                    };
                }).ToList()
            };
            var (warnings, errors) = await validator.ValidateFull(dto);
            static bool Matches(List<string> actual, string? expected) => expected == null
                ? actual.Count == 0 : actual.Count == 1 && actual[0].Contains(expected);
            if (!Matches(errors, error) || !Matches(warnings, warning))
                throw new InvalidOperationException("Unexpected validator result: " + name);
            if (api.DefaultRequestHeaders.Authorization != null)
            {
                using var response = await api.PostAsJsonAsync("DonThuoc/check", dto);
                response.EnsureSuccessStatusCode();
                var result = await response.Content.ReadFromJsonAsync<JsonObject>();
                if (result!["isSafe"]!.GetValue<bool>() != (errors.Count == 0) ||
                    !result["errors"]!.AsArray().Select(x => x!.ToString()).SequenceEqual(errors) ||
                    !result["warnings"]!.AsArray().Select(x => x!.ToString()).SequenceEqual(warnings))
                    throw new InvalidOperationException("Unexpected HTTP result: " + name);
            }
            Console.WriteLine($"PASS {name} errors={errors.Count} warnings={warnings.Count}");
        }

        await Verify("valid", [28,31]);
        await Verify("duplicate", [3,31], error: "Trùng hoạt chất");
        await Verify("interaction-3", [14,15], error: "QT");
        await Verify("interaction-2", [14,33], warning: "giảm hấp thu");
        await Verify("dose", [10], warning: "Quá liều");
        await Verify("allergy", [35], error: "Dị ứng");
        foreach (var id in ulcers)
        {
            await Verify($"B003/{id}", [10], error: "Chống chỉ định", diagnosis: id);
            await Verify($"B003/{id}/200mg", [36], error: "Chống chỉ định", diagnosis: id);
        }
        await Verify("expired", [2], error: "hết hạn");
        await Verify("cetirizine-tramadol", [28,26]);
    }
}
