using Clinic.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Services;

internal sealed class DoctorReportService(DACNDbContext db)
{
    internal static readonly string[] DoctorRoles = ["BAC_SI", "BAC_SI_LIEN_KHOA", "TRUONG_KHOA"];

    private static readonly HashSet<string> CancelledLabStatuses = new(StringComparer.OrdinalIgnoreCase)
    {
        "canceled", "cancelled", "DA_HUY", "HUY"
    };

    private static readonly HashSet<string> CompletedLabStatuses = new(StringComparer.OrdinalIgnoreCase)
    {
        "DA_THUC_HIEN", "DA_DUYET", "DA_GUI", "COMPLETED", "APPROVED", "SENT"
    };

    private async Task<List<DoctorReportVisit>> LoadVisitsAsync(DateTime from, DateTime to, long? doctorId,
        bool includeDemo, CancellationToken cancellationToken)
    {
        var end = to.AddDays(1);
        var doctorIds = (await db.NguoiDungVaiTros.AsNoTracking()
            .Where(r => r.IdNguoiDung.HasValue && DoctorRoles.Contains(r.IdVaiTroNavigation!.Ten))
            .Select(r => r.IdNguoiDung!.Value).ToListAsync(cancellationToken)).ToHashSet();
        if (doctorIds.Count == 0 || (doctorId.HasValue && !doctorIds.Contains(doctorId.Value))) return [];

        var query = db.LanKhams.AsNoTracking()
            .Where(v => v.TrangThai == "DA_KHAM" && v.ThoiGianKetThuc >= from && v.ThoiGianKetThuc < end &&
                v.IdBacSi.HasValue && v.IdBenhNhan.HasValue);

        if (doctorId.HasValue)
            query = query.Where(v => v.IdBacSi == doctorId.Value);

        // Read the date range without sorting or joining wide text columns in SQL.
        var completed = (await query
            .Select(v => new
            {
                v.Id,
                DoctorId = v.IdBacSi!.Value,
                PatientId = v.IdBenhNhan!.Value,
                RecordId = v.IdHoSo,
                RoomId = v.IdPhong,
                StartedAt = v.ThoiGianBatDau,
                CompletedAt = v.ThoiGianKetThuc!.Value,
                Diagnosis = !string.IsNullOrWhiteSpace(v.ChanDoanCuoi) ? v.ChanDoanCuoi : v.KetQuaKham,
                v.HuongXuTri
            })
            .ToListAsync(cancellationToken))
            .Where(v => doctorIds.Contains(v.DoctorId) && !IsNoExam(v.HuongXuTri))
            .ToList();
        if (completed.Count == 0) return [];

        var receptionIds = await db.NguoiDungVaiTros.AsNoTracking()
            .Where(r => r.IdNguoiDung.HasValue && (r.IdVaiTroNavigation!.Ten == "TIEP_DON" ||
                r.IdVaiTroNavigation.Ten.StartsWith("TIEP_DON_PRESET")))
            .Select(r => r.IdNguoiDung!.Value).Distinct().ToListAsync(cancellationToken);
        var receptionStaff = receptionIds.ToHashSet();

        var recordIds = completed.Where(v => v.RecordId.HasValue).Select(v => v.RecordId!.Value).Distinct().ToArray();
        var records = await db.HoSoBenhAns.AsNoTracking()
            .Where(record => recordIds.Contains(record.Id))
            .Select(record => new { record.Id, record.MaHs })
            .ToDictionaryAsync(record => record.Id, record => record.MaHs, cancellationToken);
        var eligible = completed.Select(v =>
                (Visit: v, RecordCode: v.RecordId.HasValue ? records.GetValueOrDefault(v.RecordId.Value) : null))
            .Where(row => !IsDemoVisit(row.RecordCode) || (includeDemo && !receptionStaff.Contains(row.Visit.DoctorId)))
            .OrderByDescending(row => row.Visit.CompletedAt)
            .ThenByDescending(row => row.Visit.Id)
            .ToList();
        if (eligible.Count == 0) return [];

        var selectedDoctorIds = eligible.Select(row => row.Visit.DoctorId).Distinct().ToArray();
        var doctors = await db.NguoiDungs.AsNoTracking()
            .Where(doctor => selectedDoctorIds.Contains(doctor.Id))
            .Select(doctor => new { doctor.Id, doctor.HoTen, doctor.MaNv })
            .ToDictionaryAsync(doctor => doctor.Id, cancellationToken);
        var patientIds = eligible.Select(row => row.Visit.PatientId).Distinct().ToArray();
        var patients = await db.BenhNhans.AsNoTracking()
            .Where(patient => patientIds.Contains(patient.Id))
            .Select(patient => new { patient.Id, patient.HoTen, patient.MaBn })
            .ToDictionaryAsync(patient => patient.Id, cancellationToken);
        var rooms = await db.PhongKhams.AsNoTracking()
            .Select(room => new { room.Id, room.TenPhong, room.KhoaPhong })
            .ToDictionaryAsync(room => room.Id, cancellationToken);
        var departments = await LoadRoomDepartmentsAsync(cancellationToken);
        var ids = eligible.Select(row => row.Visit.Id).ToArray();

        // Aggregate each related table once for the eligible cohort.
        var labCounts = await db.ChiDinhDvkts.AsNoTracking()
            .Where(item => ids.Contains(item.IdLanKham) && item.TrangThai != "canceled" && item.TrangThai != "DA_HUY" && item.TrangThai != "HUY")
            .GroupBy(item => item.IdLanKham)
            .Select(group => new { VisitId = group.Key, Count = group.Count() })
            .ToDictionaryAsync(item => item.VisitId, item => item.Count, cancellationToken);
        var prescriptionVisitIds = await db.DonThuocs.AsNoTracking()
            .Where(order => order.IdLanKham.HasValue && ids.Contains(order.IdLanKham.Value) && order.ChiTietDonThuocs.Any())
            .Select(order => order.IdLanKham!.Value)
            .Distinct().ToListAsync(cancellationToken);
        var visitsWithPrescriptions = prescriptionVisitIds.ToHashSet();
        var revenue = await db.HoaDons.AsNoTracking()
            .Where(invoice => invoice.IdLanKham.HasValue && ids.Contains(invoice.IdLanKham.Value) && invoice.TrangThai != "DA_HUY" && invoice.TrangThai != "HUY")
            .GroupBy(invoice => invoice.IdLanKham!.Value)
            .Select(group => new { VisitId = group.Key, Total = group.Sum(invoice => invoice.TongTien ?? 0m) })
            .ToDictionaryAsync(item => item.VisitId, item => item.Total, cancellationToken);

        return eligible.Select(row =>
        {
            var (v, recordCode) = row;
            var doctor = doctors.GetValueOrDefault(v.DoctorId);
            var patient = patients.GetValueOrDefault(v.PatientId);
            var room = v.RoomId.HasValue ? rooms.GetValueOrDefault(v.RoomId.Value) : null;
            var labCount = labCounts.GetValueOrDefault(v.Id);
            return new DoctorReportVisit(
                v.Id,
                v.DoctorId,
                doctor?.MaNv,
                string.IsNullOrWhiteSpace(doctor?.HoTen) ? $"Bác sĩ #{v.DoctorId}" : doctor.HoTen.Trim(),
                v.PatientId,
                patient?.MaBn ?? "",
                patient?.HoTen?.Trim() ?? "",
                recordCode,
                room?.TenPhong,
                ResolveDepartment(v.RoomId, room?.KhoaPhong, departments),
                v.StartedAt,
                v.CompletedAt,
                NormalizeText(v.Diagnosis),
                NormalizeDisposition(v.HuongXuTri),
                labCount,
                labCount > 0,
                visitsWithPrescriptions.Contains(v.Id),
                revenue.GetValueOrDefault(v.Id),
                IsDemoVisit(recordCode));
        }).ToList();
    }

    private static IEnumerable<DoctorReportVisit> FilterVisits(IEnumerable<DoctorReportVisit> visits, string? department, long? doctorId)
    {
        var selectedDepartment = department?.Trim();
        return visits.Where(v =>
            (string.IsNullOrEmpty(selectedDepartment) || string.Equals(v.Department, selectedDepartment, StringComparison.OrdinalIgnoreCase)) &&
            (!doctorId.HasValue || v.DoctorId == doctorId.Value));
    }

    internal static IOrderedEnumerable<DoctorReportVisit> OrderExaminations(IEnumerable<DoctorReportVisit> visits) =>
        visits.OrderBy(v => v.Department, StringComparer.CurrentCultureIgnoreCase)
            .ThenBy(v => v.DoctorName, StringComparer.CurrentCultureIgnoreCase)
            .ThenBy(v => v.DoctorId)
            .ThenByDescending(v => v.CompletedAt)
            .ThenByDescending(v => v.Id);

    public async Task<(int Total, List<DoctorReportVisit> Items)> BuildExaminationsAsync(DateTime from, DateTime to,
        long? scopeDoctor, string? department, long? doctorId, bool includeDemo, string? keyword,
        int page, int pageSize, CancellationToken cancellationToken)
    {
        var visits = await LoadVisitsAsync(from, to, scopeDoctor ?? doctorId, includeDemo, cancellationToken);
        var selected = FilterVisits(visits, department, doctorId);
        if (!string.IsNullOrWhiteSpace(keyword))
        {
            var term = keyword.Trim();
            bool Matches(string? value) => value?.Contains(term, StringComparison.OrdinalIgnoreCase) == true;
            selected = selected.Where(v => Matches(v.Department) || Matches(v.DoctorName) || Matches(v.DoctorCode) ||
                Matches(v.PatientName) || Matches(v.PatientCode) || Matches(v.RecordCode) || Matches(v.Room) ||
                Matches(v.Diagnosis) || Matches(v.Disposition) || Matches(v.Id.ToString()));
        }

        var matches = selected.ToList();
        var offset = (long)(page - 1) * pageSize;
        if (offset >= matches.Count) return (matches.Count, []);
        return (matches.Count, OrderExaminations(matches).Skip((int)offset).Take(pageSize).ToList());
    }

    public async Task<DoctorReport> BuildAsync(DateTime from, DateTime to, long? scopeDoctor,
        string? department, long? doctorId, bool includeDemo, CancellationToken cancellationToken)
    {
        var scopedRows = await LoadVisitsAsync(from, to, scopeDoctor, includeDemo, cancellationToken);
        var selected = FilterVisits(scopedRows, department, doctorId).ToList();

        var totals = Count(selected);
        var totalCompleted = totals.Completed;

        var byDepartment = selected
            .GroupBy(v => v.Department, StringComparer.OrdinalIgnoreCase)
            .Select(g =>
            {
                var counts = Count(g);
                var docCount = g.Select(v => v.DoctorId).Distinct().Count();
                var roomCount = g.Select(v => v.Room).Where(r => !string.IsNullOrWhiteSpace(r)).Distinct(StringComparer.OrdinalIgnoreCase).Count();
                var share = totalCompleted > 0 ? Math.Round(counts.Completed * 100.0 / totalCompleted, 1) : 0.0;
                var avg = docCount > 0 ? Math.Round((double)counts.Completed / docCount, 1) : 0.0;
                return new DoctorDepartmentRow(g.Key, Math.Max(1, roomCount), docCount, counts, share, avg);
            })
            .OrderByDescending(r => r.Counts.Completed)
            .ThenBy(r => r.Department)
            .ToList();

        var deptTotals = byDepartment.ToDictionary(d => d.Department, d => d.Counts.Completed, StringComparer.OrdinalIgnoreCase);

        var byDoctor = selected
            .GroupBy(v => new { v.Department, v.DoctorId, v.DoctorCode, v.DoctorName })
            .Select(g =>
            {
                var counts = Count(g);
                var primaryRoom = g.Where(v => !string.IsNullOrWhiteSpace(v.Room))
                    .GroupBy(v => v.Room!)
                    .OrderByDescending(rg => rg.Count())
                    .Select(rg => rg.Key)
                    .FirstOrDefault() ?? "Chưa gắn phòng";
                var deptTotal = deptTotals.TryGetValue(g.Key.Department, out var dt) ? dt : 0;
                var shareInDept = deptTotal > 0 ? Math.Round(counts.Completed * 100.0 / deptTotal, 1) : 0.0;
                var labRate = counts.Completed > 0 ? Math.Round(counts.Lab * 100.0 / counts.Completed, 1) : 0.0;
                var rxRate = counts.Completed > 0 ? Math.Round(counts.Prescriptions * 100.0 / counts.Completed, 1) : 0.0;
                return new DoctorDepartmentDoctorRow(
                    g.Key.Department, g.Key.DoctorId, g.Key.DoctorCode, g.Key.DoctorName,
                    primaryRoom, counts, shareInDept, labRate, rxRate);
            })
            .OrderBy(r => r.Department)
            .ThenByDescending(r => r.Counts.Completed)
            .ThenBy(r => r.DoctorName)
            .ToList();

        var byMonth = selected
            .GroupBy(v => new { v.CompletedAt.Year, v.CompletedAt.Month, v.Department, v.DoctorId, v.DoctorCode, v.DoctorName })
            .Select(g => new DoctorMonthRow(
                new DateTime(g.Key.Year, g.Key.Month, 1),
                g.Key.Department, g.Key.DoctorCode, g.Key.DoctorName, Count(g)))
            .OrderByDescending(r => r.Month)
            .ThenBy(r => r.Department)
            .ThenByDescending(r => r.Counts.Completed)
            .ToList();

        var byDisposition = selected
            .GroupBy(v => v.Disposition, StringComparer.OrdinalIgnoreCase)
            .Select(g =>
            {
                var cnt = g.Count();
                var share = totalCompleted > 0 ? Math.Round(cnt * 100.0 / totalCompleted, 1) : 0.0;
                return new DoctorDispositionRow(g.Key, cnt, share, g.Count(v => v.HasLab), g.Count(v => v.HasPrescription));
            })
            .OrderByDescending(r => r.VisitCount)
            .ThenBy(r => r.Disposition)
            .ToList();

        var byService = await BuildServiceBreakdownAsync(selected, cancellationToken);

        var doctorOptions = scopedRows
            .GroupBy(v => v.DoctorId)
            .Select(g => new DoctorReportOption(g.Key, g.First().DoctorName, g.First().DoctorCode))
            .OrderBy(r => r.Name)
            .ThenBy(r => r.Id)
            .ToList();

        var departmentOptions = scopedRows
            .Select(v => v.Department)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Order()
            .ToList();

        var roomTotal = selected
            .Select(v => v.Room)
            .Where(r => !string.IsNullOrWhiteSpace(r))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Count();

        return new DoctorReport(
            from,
            to,
            includeDemo,
            totals,
            byDepartment.Count,
            selected.Select(v => v.DoctorId).Distinct().Count(),
            roomTotal,
            byDepartment,
            byDoctor,
            byMonth,
            byDisposition,
            byService,
            selected,
            departmentOptions,
            doctorOptions,
            string.IsNullOrWhiteSpace(department) ? null : department.Trim(),
            doctorId);
    }

    private async Task<List<DoctorServiceRow>> BuildServiceBreakdownAsync(
        List<DoctorReportVisit> selectedVisits, CancellationToken cancellationToken)
    {
        if (selectedVisits.Count == 0) return [];

        var visitDeptMap = selectedVisits.ToDictionary(v => v.Id, v => v.Department);
        var visitIds = visitDeptMap.Keys.ToArray();

        var prices = await db.DvktGia.AsNoTracking()
            .GroupBy(g => g.IdDvkt)
            .Select(g => new { IdDvkt = g.Key, Price = g.OrderByDescending(x => x.Id).Select(x => (decimal?)x.DonGia).FirstOrDefault() ?? 0m })
            .ToDictionaryAsync(x => x.IdDvkt, x => x.Price, cancellationToken);

        var orders = await db.ChiDinhDvkts.AsNoTracking()
            .Where(c => visitIds.Contains(c.IdLanKham))
            .Select(c => new
            {
                c.IdLanKham,
                c.IdDvkt,
                Code = c.IdDvktNavigation.MaDvkt ?? "",
                Name = c.IdDvktNavigation.TenDvkt ?? "",
                c.SoLuong,
                c.TrangThai
            })
            .ToListAsync(cancellationToken);

        return orders.Where(order => !CancelledLabStatuses.Contains(order.TrangThai ?? ""))
            .GroupBy(o => new
            {
                Department = visitDeptMap[o.IdLanKham],
                DvktId = o.IdDvkt,
                o.Code,
                o.Name
            })
            .Select(g =>
            {
                var totalQty = g.Sum(x => Math.Max(1, x.SoLuong));
                var completedQty = g.Where(x => CompletedLabStatuses.Contains(x.TrangThai ?? "")).Sum(x => Math.Max(1, x.SoLuong));
                var unitPrice = prices.TryGetValue(g.Key.DvktId, out var p) ? p : 0m;
                var rate = totalQty > 0 ? Math.Round(completedQty * 100.0 / totalQty, 1) : 0.0;
                return new DoctorServiceRow(g.Key.Department, g.Key.Code, g.Key.Name, totalQty, completedQty, rate, totalQty * unitPrice);
            })
            .OrderBy(r => r.Department)
            .ThenByDescending(r => r.OrderCount)
            .ThenBy(r => r.ServiceName)
            .ToList();
    }

    private async Task<Dictionary<int, string>> LoadRoomDepartmentsAsync(CancellationToken cancellationToken)
    {
        var hasCatalog = await db.Database.SqlQueryRaw<int>("""
            SELECT CASE WHEN COL_LENGTH('dbo.phong_kham', 'id_khoa') IS NOT NULL
                AND OBJECT_ID('dbo.khoa', 'U') IS NOT NULL THEN 1 ELSE 0 END AS [Value]
            """).SingleAsync(cancellationToken);
        if (hasCatalog == 0) return new Dictionary<int, string>();

        var rooms = await db.Database.SqlQueryRaw<RoomDepartment>("""
            SELECT p.id AS RoomId, k.ten_khoa AS Name
            FROM dbo.phong_kham p JOIN dbo.khoa k ON k.id = p.id_khoa
            """).ToListAsync(cancellationToken);
        return rooms.ToDictionary(r => r.RoomId, r => r.Name);
    }

    private static string ResolveDepartment(int? roomId, string? roomDepartment, Dictionary<int, string> departments)
    {
        if (roomId.HasValue && departments.TryGetValue(roomId.Value, out var name) && !string.IsNullOrWhiteSpace(name))
            return name.Trim();
        if (string.IsNullOrWhiteSpace(roomDepartment)) return "Chưa xác định khoa";
        var legacyName = roomDepartment.Trim();
        return legacyName.StartsWith("Khoa ", StringComparison.OrdinalIgnoreCase) ? legacyName : $"Khoa {legacyName}";
    }

    private static string? NormalizeText(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        return value.Trim();
    }

    private static string NormalizeDisposition(string? disposition)
    {
        var raw = (disposition ?? "").Trim();
        if (string.IsNullOrWhiteSpace(raw)) return "Hoàn tất khám";
        var upper = raw.ToUpperInvariant();
        if (upper.StartsWith("CHO V")) return "Kê đơn về nhà";
        if (upper.StartsWith("H?N KH") || upper.Contains("TÁI KHÁM") || upper.Contains("TAI KHAM")) return "Hẹn tái khám";
        if (upper.Contains("CHUYỂN VIỆN") || upper.Contains("CHUYEN VIEN")) return "Chuyển viện";
        if (upper.Contains("THEO DÕI") || upper.Contains("THEO DOI")) return "Theo dõi ngoại trú";
        if (upper.Contains("MO PHONG") || upper.Contains("MÔ PHỎNG")) return "Khám ngoại trú (mô phỏng)";
        return raw;
    }

    private static bool IsNoExam(string? disposition) => (disposition ?? "").Trim().ToUpperInvariant()
        .Replace('_', ' ') is "KHÔNG KHÁM" or "KHONG KHAM" or "BỎ VỀ" or "BO VE";

    private static bool IsDemoVisit(string? recordCode) =>
        recordCode?.StartsWith("HS-DEMO-HIST-", StringComparison.OrdinalIgnoreCase) == true;

    private static DoctorReportCounts Count(IEnumerable<DoctorReportVisit> visits)
    {
        var patients = new HashSet<long>();
        int completed = 0, lab = 0, labOrders = 0, prescriptions = 0, demo = 0;
        decimal revenue = 0m;
        foreach (var visit in visits)
        {
            completed++;
            patients.Add(visit.PatientId);
            if (visit.HasLab) lab++;
            labOrders += visit.LabOrderCount;
            if (visit.HasPrescription) prescriptions++;
            revenue += visit.Revenue;
            if (visit.IsDemo) demo++;
        }
        return new DoctorReportCounts(completed, patients.Count, lab, labOrders, prescriptions, revenue, demo);
    }

    internal sealed record RoomDepartment(int RoomId, string Name);
}

internal sealed record DoctorReportCounts(int Completed, int Patients, int Lab, int LabOrders, int Prescriptions, decimal Revenue, int Demo);
internal sealed record DoctorDepartmentRow(string Department, int RoomCount, int DoctorCount, DoctorReportCounts Counts, double SharePercent, double AvgPerDoctor);
internal sealed record DoctorDepartmentDoctorRow(string Department, long DoctorId, string? DoctorCode, string DoctorName, string PrimaryRoom, DoctorReportCounts Counts, double ShareInDepartment, double LabRate, double PrescriptionRate);
internal sealed record DoctorMonthRow(DateTime Month, string Department, string? DoctorCode, string DoctorName, DoctorReportCounts Counts);
internal sealed record DoctorDispositionRow(string Disposition, int VisitCount, double SharePercent, int LabVisits, int PrescriptionVisits);
internal sealed record DoctorServiceRow(string Department, string ServiceCode, string ServiceName, int OrderCount, int CompletedOrderCount, double CompletionRate, decimal Revenue);
internal sealed record DoctorReportOption(long Id, string Name, string? Code);
internal sealed record DoctorReportVisit(long Id, long DoctorId, string? DoctorCode, string DoctorName, long PatientId, string PatientCode,
    string PatientName, string? RecordCode, string? Room, string Department, DateTime? StartedAt, DateTime CompletedAt, string? Diagnosis, string Disposition,
    int LabOrderCount, bool HasLab, bool HasPrescription, decimal Revenue, bool IsDemo);
internal sealed record DoctorReport(DateTime From, DateTime To, bool IncludeDemo, DoctorReportCounts Totals, int DepartmentCount, int DoctorCount,
    int RoomCount, List<DoctorDepartmentRow> ByDepartment, List<DoctorDepartmentDoctorRow> ByDoctor, List<DoctorMonthRow> ByMonth,
    List<DoctorDispositionRow> ByDisposition, List<DoctorServiceRow> ByService, List<DoctorReportVisit> Visits,
    List<string> DepartmentOptions, List<DoctorReportOption> DoctorOptions, string? SelectedDepartment, long? SelectedDoctorId);
