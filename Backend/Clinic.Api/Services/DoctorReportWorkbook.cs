using ClosedXML.Excel;

namespace Clinic.Api.Services;

internal static class DoctorReportWorkbook
{
    // Executive Clinical Palette
    private static readonly XLColor HeroNavy = XLColor.FromHtml("#0F2942");
    private static readonly XLColor HeroEyebrow = XLColor.FromHtml("#5EEAD4");
    private static readonly XLColor AccentTeal = XLColor.FromHtml("#14B8A6");
    private static readonly XLColor MedicalBlue = XLColor.FromHtml("#15558B");
    private static readonly XLColor ClinicalTeal = XLColor.FromHtml("#0F766E");
    private static readonly XLColor RoyalIndigo = XLColor.FromHtml("#3730A3");
    private static readonly XLColor SlateBlue = XLColor.FromHtml("#334155");
    private static readonly XLColor MedicalEmerald = XLColor.FromHtml("#047857");
    private static readonly XLColor CobaltBlue = XLColor.FromHtml("#1D4ED8");

    private static readonly XLColor Ink = XLColor.FromHtml("#0F172A");
    private static readonly XLColor Muted = XLColor.FromHtml("#475569");
    private static readonly XLColor MetaBg = XLColor.FromHtml("#F1F5F9");
    private static readonly XLColor ZebraFill = XLColor.FromHtml("#F8FAFC");
    private static readonly XLColor TotalFill = XLColor.FromHtml("#E0F2FE");
    private static readonly XLColor TotalBorder = XLColor.FromHtml("#0284C7");
    private static readonly XLColor SectionFill = XLColor.FromHtml("#EFF6FF");
    private static readonly XLColor CardBg = XLColor.FromHtml("#FFFFFF");
    private static readonly XLColor CardSubBg = XLColor.FromHtml("#F8FAFC");
    private static readonly XLColor CardBorder = XLColor.FromHtml("#CBD5E1");
    private static readonly XLColor RowDivider = XLColor.FromHtml("#E2E8F0");
    private static readonly XLColor GroupFill = XLColor.FromHtml("#E0F2FE");

    // Semantic Status Badge Palette
    private static readonly XLColor BadgeEmeraldBg = XLColor.FromHtml("#ECFDF5");
    private static readonly XLColor BadgeEmeraldInk = XLColor.FromHtml("#047857");
    private static readonly XLColor BadgeSkyBg = XLColor.FromHtml("#EFF6FF");
    private static readonly XLColor BadgeSkyInk = XLColor.FromHtml("#1D4ED8");
    private static readonly XLColor BadgeAmberBg = XLColor.FromHtml("#FFFBEB");
    private static readonly XLColor BadgeAmberInk = XLColor.FromHtml("#B45309");
    private static readonly XLColor BadgeRoseBg = XLColor.FromHtml("#FFF1F2");
    private static readonly XLColor BadgeRoseInk = XLColor.FromHtml("#BE123C");
    private static readonly XLColor BadgeSlateBg = XLColor.FromHtml("#F1F5F9");
    private static readonly XLColor BadgeSlateInk = XLColor.FromHtml("#64748B");

    public static byte[] Export(DoctorReport report)
    {
        using var workbook = new XLWorkbook();
        workbook.Properties.Title = "Báo cáo quản trị hoạt động bác sĩ theo khoa - TIUV Clinic";
        workbook.Properties.Author = "TIUV Clinic Management";

        var vnNow = DateTime.UtcNow.AddHours(7);
        var periodText = $"Kỳ thống kê: {report.From:dd/MM/yyyy} – {report.To:dd/MM/yyyy}";
        var scopeDept = string.IsNullOrWhiteSpace(report.SelectedDepartment) ? "Tất cả khoa" : report.SelectedDepartment;
        var scopeDoc = report.SelectedDoctorId.HasValue
            ? report.DoctorOptions.FirstOrDefault(d => d.Id == report.SelectedDoctorId.Value)?.Name ?? $"Bác sĩ #{report.SelectedDoctorId}"
            : "Tất cả bác sĩ";
        var filterText = $"Phạm vi: {scopeDept}  ·  {scopeDoc}  ·  Xuất lúc: {vnNow:dd/MM/yyyy HH:mm}";

        BuildOverviewSheet(workbook, report, periodText, filterText, vnNow);
        BuildDepartmentSheet(workbook, report, periodText, filterText, vnNow);
        BuildDoctorSheet(workbook, report, periodText, filterText, vnNow);
        BuildOperationsSheet(workbook, report, periodText, filterText, vnNow);
        BuildMonthlySheet(workbook, report, periodText, filterText, vnNow);
        BuildDetailSheet(workbook, report, periodText, filterText);
        BuildExaminationSheet(workbook, report, periodText, filterText);

        // Protect user-entered text. Keep numeric cells and explicitly authored totals intact.
        foreach(var sheet in workbook.Worksheets)
        foreach(var cell in sheet.CellsUsed()){
            if(cell.HasFormula || cell.DataType!=XLDataType.Text)continue;
            var value=cell.GetString().TrimStart();
            if(value.Length>0 && "=+-@".Contains(value[0]))cell.Style.IncludeQuotePrefix=true;
        }
        using var output = new MemoryStream();
        workbook.SaveAs(output);
        return output.ToArray();
    }

    // =========================================================================
    // SHEET 1: TỔNG QUAN ĐIỀU HÀNH (EXECUTIVE DASHBOARD)
    // =========================================================================
    private static void BuildOverviewSheet(XLWorkbook wb, DoctorReport report, string periodText, string filterText, DateTime vnNow)
    {
        var ws = InitSheet(wb, "Tổng quan", HeroNavy, [7, 26, 13, 16, 13, 21, 14, 21]);
        WriteBanner(ws, "BÁO CÁO ĐIỀU HÀNH HOẠT ĐỘNG BÁC SĨ THEO KHOA", periodText, filterText, 8);

        var totalCompleted = report.Totals.Completed;
        var labRate = totalCompleted > 0 ? Math.Round(report.Totals.Lab * 100.0 / totalCompleted, 1) : 0.0;
        var rxRate = totalCompleted > 0 ? Math.Round(report.Totals.Prescriptions * 100.0 / totalCompleted, 1) : 0.0;
        var avgPerDoc = report.DoctorCount > 0 ? Math.Round((double)totalCompleted / report.DoctorCount, 1) : 0.0;

        // 4 Executive KPI Cards (Rows 7..9)
        WriteKpiCard(ws, 7, 1, 2, "LƯỢT KHÁM HOÀN THÀNH", report.Totals.Completed, "#,##0",
            $"TB {avgPerDoc:0.0} lượt / bác sĩ", MedicalBlue);
        WriteKpiCard(ws, 7, 3, 4, "BỆNH NHÂN TRONG KỲ", report.Totals.Patients, "#,##0",
            $"{report.DepartmentCount} khoa · {report.RoomCount} phòng · {report.DoctorCount} BS", ClinicalTeal);
        WriteKpiCard(ws, 7, 5, 6, "CLS & ĐƠN THUỐC", $"{report.Totals.Lab:#,##0} CLS / {report.Totals.Prescriptions:#,##0} đơn", "@",
            $"CLS {labRate:0.0}% · Đơn {rxRate:0.0}% ({report.Totals.LabOrders:#,##0} CĐ)", RoyalIndigo, heroSize: 14);
        WriteKpiCard(ws, 7, 7, 8, "TỔNG DOANH THU PHÁT SINH", report.Totals.Revenue, "#,##0 \"₫\"",
            "Khám bệnh, DVKT & đơn thuốc", MedicalEmerald, heroSize: 16);

        ws.Row(10).Height = 10;

        // Section I: Department Performance with Visual Bar
        var row = WriteSectionTitle(ws, 11, "I. TỔNG HỢP HOẠT ĐỘNG THEO CHUYÊN KHOA", 8, MedicalBlue);
        WriteTableHeaders(ws, row, [
            "STT", "Chuyên khoa", "Bác sĩ", "Lượt hoàn thành", "Tỷ trọng", "Biểu đồ tỷ trọng", "Bệnh nhân", "Doanh thu (VNĐ)"
        ], MedicalBlue);
        var deptStart = row + 1;
        row = deptStart;
        var stt = 1;
        foreach (var d in report.ByDepartment)
        {
            ws.Row(row).Height = 25;
            ws.Cell(row, 1).Value = stt++;
            ws.Cell(row, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 1).Style.Font.FontColor = Muted;
            ws.Cell(row, 2).Value = d.Department;
            ws.Cell(row, 2).Style.Font.Bold = true;
            ws.Cell(row, 2).Style.Font.FontColor = HeroNavy;
            SetInt(ws.Cell(row, 3), d.DoctorCount);
            SetInt(ws.Cell(row, 4), d.Counts.Completed, bold: true, color: MedicalBlue);
            SetPercent(ws.Cell(row, 5), d.SharePercent);
            ws.Cell(row, 6).Value = BuildVisualBar(d.SharePercent);
            ws.Cell(row, 6).Style.Font.FontColor = ClinicalTeal;
            ws.Cell(row, 6).Style.Font.FontSize = 9.5;
            ws.Cell(row, 6).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Left;
            ws.Cell(row, 6).Style.Alignment.Indent = 1;
            SetInt(ws.Cell(row, 7), d.Counts.Patients);
            SetMoney(ws.Cell(row, 8), d.Counts.Revenue);
            StyleDataRow(ws, row, 8, (row - deptStart) % 2 == 1);
            row++;
        }
        if (report.ByDepartment.Count > 0)
        {
            ws.Row(row).Height = 27;
            ws.Range(row, 1, row, 2).Merge().Value = "TỔNG CỘNG TOÀN PHÒNG KHÁM";
            ws.Cell(row, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 3).Value = report.DoctorCount;
            ws.Cell(row, 3).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 3).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 4).FormulaA1 = $"SUM(D{deptStart}:D{row - 1})";
            ws.Cell(row, 4).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 4).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 5).Value = 1.0;
            ws.Cell(row, 5).Style.NumberFormat.Format = "0.0%";
            ws.Cell(row, 5).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 6).Value = $"{report.DepartmentCount} chuyên khoa hoạt động";
            ws.Cell(row, 6).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 6).Style.Font.FontSize = 9;
            ws.Cell(row, 7).Value = report.Totals.Patients;
            ws.Cell(row, 7).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 7).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 8).FormulaA1 = $"SUM(H{deptStart}:H{row - 1})";
            ws.Cell(row, 8).Style.NumberFormat.Format = "#,##0 \"₫\"";
            ws.Cell(row, 8).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            StyleTotalRow(ws, row, 8);
            row++;
        }
        else
        {
            WriteEmptyNotice(ws, row, 8);
            row++;
        }

        // Section II: Disposition Breakdown with Semantic Pills & Visual Bar
        row += 1;
        row = WriteSectionTitle(ws, row, "II. PHÂN BỔ NGHIỆP VỤ THEO HƯỚNG XỬ TRÍ", 8, RoyalIndigo);
        WriteTableHeaders(ws, row, [
            "STT", "Hướng xử trí", "Số lượt", "Tỷ trọng", "Biểu đồ tỷ trọng", "Lượt có CLS", "Lượt có đơn", "Tỷ lệ đơn"
        ], RoyalIndigo);
        var dispStart = row + 1;
        row = dispStart;
        stt = 1;
        foreach (var item in report.ByDisposition)
        {
            ws.Row(row).Height = 25;
            var itemRxRate = item.VisitCount > 0 ? Math.Round(item.PrescriptionVisits * 100.0 / item.VisitCount, 1) : 0.0;
            ws.Cell(row, 1).Value = stt++;
            ws.Cell(row, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 1).Style.Font.FontColor = Muted;
            ws.Cell(row, 2).Value = item.Disposition;
            SetInt(ws.Cell(row, 3), item.VisitCount, bold: true, color: HeroNavy);
            SetPercent(ws.Cell(row, 4), item.SharePercent);
            ws.Cell(row, 5).Value = BuildVisualBar(item.SharePercent);
            ws.Cell(row, 5).Style.Font.FontColor = RoyalIndigo;
            ws.Cell(row, 5).Style.Font.FontSize = 9.5;
            ws.Cell(row, 5).Style.Alignment.Indent = 1;
            SetInt(ws.Cell(row, 6), item.LabVisits);
            SetInt(ws.Cell(row, 7), item.PrescriptionVisits);
            SetPercent(ws.Cell(row, 8), itemRxRate);
            StyleDataRow(ws, row, 8, (row - dispStart) % 2 == 1);
            ApplyDispositionPill(ws.Cell(row, 2), item.Disposition);
            row++;
        }
        if (report.ByDisposition.Count > 0)
        {
            ws.Row(row).Height = 27;
            ws.Range(row, 1, row, 2).Merge().Value = "TỔNG CỘNG";
            ws.Cell(row, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 3).FormulaA1 = $"SUM(C{dispStart}:C{row - 1})";
            ws.Cell(row, 3).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 3).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 4).Value = 1.0;
            ws.Cell(row, 4).Style.NumberFormat.Format = "0.0%";
            ws.Cell(row, 4).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 5).Value = "";
            ws.Cell(row, 6).FormulaA1 = $"SUM(F{dispStart}:F{row - 1})";
            ws.Cell(row, 6).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 6).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 7).FormulaA1 = $"SUM(G{dispStart}:G{row - 1})";
            ws.Cell(row, 7).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 7).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 8).FormulaA1 = $"IF(C{row}>0,G{row}/C{row},0)";
            ws.Cell(row, 8).Style.NumberFormat.Format = "0.0%";
            ws.Cell(row, 8).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            StyleTotalRow(ws, row, 8);
            row++;
        }

        // Section III: Top Doctors Leaderboard
        var topDoctors = report.ByDoctor.OrderByDescending(d => d.Counts.Completed).ThenByDescending(d => d.Counts.Revenue).Take(6).ToList();
        if (topDoctors.Count > 0)
        {
            row += 1;
            row = WriteSectionTitle(ws, row, "III. BẢNG XẾP HẠNG HIỆU SUẤT BÁC SĨ TIÊU BIỂU", 8, ClinicalTeal);
            WriteTableHeaders(ws, row, [
                "Hạng", "Họ tên bác sĩ", "Chuyên khoa", "Lượt hoàn thành", "Bệnh nhân", "Lượt có CLS", "Tỷ lệ đơn", "Doanh thu (VNĐ)"
            ], ClinicalTeal);
            var docStart = row + 1;
            row = docStart;
            for (var i = 0; i < topDoctors.Count; i++)
            {
                var d = topDoctors[i];
                ws.Row(row).Height = 25;
                var rankLabel = i switch { 0 => "🥇 #1", 1 => "🥈 #2", 2 => "🥉 #3", _ => $"#{i + 1}" };
                ws.Cell(row, 1).Value = rankLabel;
                ws.Cell(row, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
                ws.Cell(row, 1).Style.Font.Bold = i < 3;
                ws.Cell(row, 1).Style.Font.FontColor = i == 0 ? BadgeAmberInk : HeroNavy;
                ws.Cell(row, 2).Value = d.DoctorName;
                ws.Cell(row, 2).Style.Font.Bold = true;
                ws.Cell(row, 2).Style.Font.FontColor = HeroNavy;
                ws.Cell(row, 3).Value = d.Department;
                ws.Cell(row, 3).Style.Font.FontColor = Muted;
                SetInt(ws.Cell(row, 4), d.Counts.Completed, bold: true, color: MedicalBlue);
                SetInt(ws.Cell(row, 5), d.Counts.Patients);
                SetInt(ws.Cell(row, 6), d.Counts.Lab);
                SetPercent(ws.Cell(row, 7), d.PrescriptionRate);
                SetMoney(ws.Cell(row, 8), d.Counts.Revenue);
                StyleDataRow(ws, row, 8, (row - docStart) % 2 == 1);
                row++;
            }
        }

        WriteSignatureBlock(ws, row + 2, 8, vnNow);
        FinalizePrint(ws, 8, row + 7, freezeRow: 0, pagesTall: 1);
    }

    // =========================================================================
    // SHEET 2: THỐNG KÊ THEO KHOA
    // =========================================================================
    private static void BuildDepartmentSheet(XLWorkbook wb, DoctorReport report, string periodText, string filterText, DateTime vnNow)
    {
        var ws = InitSheet(wb, "Theo khoa", MedicalBlue, [7, 32, 11, 11, 16, 13, 13, 13, 13, 13, 15, 13, 21]);
        WriteBanner(ws, "THỐNG KÊ BỆNH NHÂN HOÀN THÀNH THEO KHOA", periodText, filterText, 13);

        const int headerRow = 7;
        WriteTableHeaders(ws, headerRow, [
            "STT", "Khoa", "Số phòng", "Số bác sĩ", "Lượt hoàn thành", "Tỷ trọng (%)",
            "Bệnh nhân", "TB lượt / BS", "Lượt có CLS", "Tỷ lệ CLS (%)",
            "Lượt có đơn thuốc", "Tỷ lệ đơn (%)", "Doanh thu (VNĐ)"
        ], MedicalBlue);

        var row = headerRow + 1;
        var stt = 1;
        foreach (var d in report.ByDepartment)
        {
            ws.Row(row).Height = 25;
            var labRate = d.Counts.Completed > 0 ? Math.Round(d.Counts.Lab * 100.0 / d.Counts.Completed, 1) : 0.0;
            var rxRate = d.Counts.Completed > 0 ? Math.Round(d.Counts.Prescriptions * 100.0 / d.Counts.Completed, 1) : 0.0;

            ws.Cell(row, 1).Value = stt++;
            ws.Cell(row, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 1).Style.Font.FontColor = Muted;
            ws.Cell(row, 2).Value = d.Department;
            ws.Cell(row, 2).Style.Font.Bold = true;
            ws.Cell(row, 2).Style.Font.FontColor = HeroNavy;
            SetInt(ws.Cell(row, 3), d.RoomCount);
            SetInt(ws.Cell(row, 4), d.DoctorCount);
            SetInt(ws.Cell(row, 5), d.Counts.Completed, bold: true, color: MedicalBlue);
            SetPercent(ws.Cell(row, 6), d.SharePercent);
            SetInt(ws.Cell(row, 7), d.Counts.Patients);
            SetDecimal(ws.Cell(row, 8), d.AvgPerDoctor);
            SetInt(ws.Cell(row, 9), d.Counts.Lab);
            SetPercent(ws.Cell(row, 10), labRate);
            SetInt(ws.Cell(row, 11), d.Counts.Prescriptions);
            SetPercent(ws.Cell(row, 12), rxRate);
            SetMoney(ws.Cell(row, 13), d.Counts.Revenue);

            StyleDataRow(ws, row, 13, (row - headerRow) % 2 == 0);
            row++;
        }

        if (report.ByDepartment.Count > 0)
        {
            var lastData = row - 1;
            ws.Row(row).Height = 27;
            ws.Range(row, 1, row, 2).Merge().Value = "TỔNG CỘNG";
            ws.Cell(row, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 3).Value = report.RoomCount;
            ws.Cell(row, 3).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 3).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 4).Value = report.DoctorCount;
            ws.Cell(row, 4).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 4).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 5).FormulaA1 = $"SUM(E{headerRow + 1}:E{lastData})";
            ws.Cell(row, 5).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 5).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 6).Value = 1.0;
            ws.Cell(row, 6).Style.NumberFormat.Format = "0.0%";
            ws.Cell(row, 6).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 7).Value = report.Totals.Patients;
            ws.Cell(row, 7).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 7).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 8).FormulaA1 = $"IF(D{row}>0,E{row}/D{row},0)";
            ws.Cell(row, 8).Style.NumberFormat.Format = "0.0";
            ws.Cell(row, 8).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 9).FormulaA1 = $"SUM(I{headerRow + 1}:I{lastData})";
            ws.Cell(row, 9).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 9).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 10).FormulaA1 = $"IF(E{row}>0,I{row}/E{row},0)";
            ws.Cell(row, 10).Style.NumberFormat.Format = "0.0%";
            ws.Cell(row, 10).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 11).FormulaA1 = $"SUM(K{headerRow + 1}:K{lastData})";
            ws.Cell(row, 11).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 11).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 12).FormulaA1 = $"IF(E{row}>0,K{row}/E{row},0)";
            ws.Cell(row, 12).Style.NumberFormat.Format = "0.0%";
            ws.Cell(row, 12).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 13).FormulaA1 = $"SUM(M{headerRow + 1}:M{lastData})";
            ws.Cell(row, 13).Style.NumberFormat.Format = "#,##0 \"₫\"";
            ws.Cell(row, 13).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            StyleTotalRow(ws, row, 13);
            ws.Range(headerRow, 1, lastData, 13).SetAutoFilter();
            row++;
        }
        else
        {
            WriteEmptyNotice(ws, row, 13);
            row++;
        }

        ws.Range(row + 1, 1, row + 1, 13).Merge().Value =
            "Ghi chú: Số bệnh nhân ở dòng Tổng cộng là số bệnh nhân khác nhau trên toàn phạm vi lọc (một bệnh nhân có thể khám ở nhiều khoa).";
        ws.Cell(row + 1, 1).Style.Font.Italic = true;
        ws.Cell(row + 1, 1).Style.Font.FontSize = 9;
        ws.Cell(row + 1, 1).Style.Font.FontColor = Muted;
        WriteSignatureBlock(ws, row + 3, 13, vnNow);
        FinalizePrint(ws, 13, row + 8, freezeRow: headerRow);
    }

    // =========================================================================
    // SHEET 3: CHI TIẾT THEO BÁC SĨ
    // =========================================================================
    private static void BuildDoctorSheet(XLWorkbook wb, DoctorReport report, string periodText, string filterText, DateTime vnNow)
    {
        var ws = InitSheet(wb, "Theo bác sĩ", ClinicalTeal, [7, 26, 15, 28, 28, 16, 14, 12, 12, 12, 14, 13, 21]);
        WriteBanner(ws, "THỐNG KÊ HIỆU SUẤT HOÀN THÀNH THEO TỪNG BÁC SĨ", periodText, filterText, 13);

        const int headerRow = 7;
        WriteTableHeaders(ws, headerRow, [
            "STT", "Khoa", "Mã bác sĩ", "Họ tên bác sĩ", "Phòng khám chính",
            "Lượt hoàn thành", "Tỷ trọng khoa", "Bệnh nhân", "Lượt có CLS",
            "Số CĐ CLS", "Lượt đơn thuốc", "Tỷ lệ đơn (%)", "Doanh thu (VNĐ)"
        ], ClinicalTeal);

        var row = headerRow + 1;
        var stt = 1;
        foreach (var d in report.ByDoctor)
        {
            ws.Row(row).Height = 25;
            ws.Cell(row, 1).Value = stt++;
            ws.Cell(row, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 1).Style.Font.FontColor = Muted;
            ws.Cell(row, 2).Value = d.Department;
            ws.Cell(row, 3).Value = d.DoctorCode ?? "";
            ws.Cell(row, 3).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 3).Style.Font.FontColor = Muted;
            ws.Cell(row, 4).Value = d.DoctorName;
            ws.Cell(row, 4).Style.Font.Bold = true;
            ws.Cell(row, 4).Style.Font.FontColor = HeroNavy;
            ws.Cell(row, 5).Value = d.PrimaryRoom;
            ws.Cell(row, 5).Style.Font.FontColor = Muted;
            SetInt(ws.Cell(row, 6), d.Counts.Completed, bold: true, color: MedicalBlue);
            SetPercent(ws.Cell(row, 7), d.ShareInDepartment);
            SetInt(ws.Cell(row, 8), d.Counts.Patients);
            SetInt(ws.Cell(row, 9), d.Counts.Lab);
            SetInt(ws.Cell(row, 10), d.Counts.LabOrders);
            SetInt(ws.Cell(row, 11), d.Counts.Prescriptions);
            SetPercent(ws.Cell(row, 12), d.PrescriptionRate);
            SetMoney(ws.Cell(row, 13), d.Counts.Revenue);

            StyleDataRow(ws, row, 13, (row - headerRow) % 2 == 0);
            row++;
        }

        if (report.ByDoctor.Count > 0)
        {
            var lastData = row - 1;
            ws.Row(row).Height = 27;
            ws.Range(row, 1, row, 5).Merge().Value = "TỔNG CỘNG";
            ws.Cell(row, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 6).FormulaA1 = $"SUM(F{headerRow + 1}:F{lastData})";
            ws.Cell(row, 6).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 6).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 7).Value = "";
            ws.Cell(row, 8).Value = report.Totals.Patients;
            ws.Cell(row, 8).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 8).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 9).FormulaA1 = $"SUM(I{headerRow + 1}:I{lastData})";
            ws.Cell(row, 9).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 9).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 10).FormulaA1 = $"SUM(J{headerRow + 1}:J{lastData})";
            ws.Cell(row, 10).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 10).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 11).FormulaA1 = $"SUM(K{headerRow + 1}:K{lastData})";
            ws.Cell(row, 11).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 11).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 12).FormulaA1 = $"IF(F{row}>0,K{row}/F{row},0)";
            ws.Cell(row, 12).Style.NumberFormat.Format = "0.0%";
            ws.Cell(row, 12).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 13).FormulaA1 = $"SUM(M{headerRow + 1}:M{lastData})";
            ws.Cell(row, 13).Style.NumberFormat.Format = "#,##0 \"₫\"";
            ws.Cell(row, 13).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            StyleTotalRow(ws, row, 13);
            ws.Range(headerRow, 1, lastData, 13).SetAutoFilter();
            row++;
        }
        else
        {
            WriteEmptyNotice(ws, row, 13);
            row++;
        }

        WriteSignatureBlock(ws, row + 2, 13, vnNow);
        FinalizePrint(ws, 13, row + 7, freezeRow: headerRow);
    }

    // =========================================================================
    // SHEET 4: NGHIỆP VỤ & CẬN LÂM SÀNG (CLS)
    // =========================================================================
    private static void BuildOperationsSheet(XLWorkbook wb, DoctorReport report, string periodText, string filterText, DateTime vnNow)
    {
        var ws = InitSheet(wb, "Nghiệp vụ & CLS", RoyalIndigo, [7, 24, 18, 36, 15, 15, 15, 21]);
        WriteBanner(ws, "PHÂN TÍCH NGHIỆP VỤ KHÁM, HƯỚNG XỬ TRÍ & CHỈ ĐỊNH CLS", periodText, filterText, 8);

        // Part A: Disposition
        var row = WriteSectionTitle(ws, 7, "A. PHÂN BỔ LƯỢT KHÁM THEO HƯỚNG XỬ TRÍ", 8, RoyalIndigo);
        WriteTableHeaders(ws, row, ["STT", "Hướng xử trí", "Số lượt khám", "Tỷ trọng (%)", "Lượt có CLS", "Lượt có đơn thuốc"], RoyalIndigo,
            mergedSpans: [(1, 1), (2, 4), (5, 5), (6, 6), (7, 7), (8, 8)]);
        var dispStart = row + 1;
        row = dispStart;
        var stt = 1;
        foreach (var d in report.ByDisposition)
        {
            ws.Row(row).Height = 25;
            ws.Cell(row, 1).Value = stt++;
            ws.Cell(row, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 1).Style.Font.FontColor = Muted;
            var dispRange = ws.Range(row, 2, row, 4).Merge();
            dispRange.Value = d.Disposition;
            SetInt(ws.Cell(row, 5), d.VisitCount, bold: true, color: HeroNavy);
            SetPercent(ws.Cell(row, 6), d.SharePercent);
            SetInt(ws.Cell(row, 7), d.LabVisits);
            SetInt(ws.Cell(row, 8), d.PrescriptionVisits);
            StyleDataRow(ws, row, 8, (row - dispStart) % 2 == 1);
            ApplyDispositionPill(dispRange, d.Disposition);
            row++;
        }
        if (report.ByDisposition.Count > 0)
        {
            ws.Row(row).Height = 27;
            ws.Range(row, 1, row, 4).Merge().Value = "TỔNG CỘNG";
            ws.Cell(row, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 5).FormulaA1 = $"SUM(E{dispStart}:E{row - 1})";
            ws.Cell(row, 5).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 5).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 6).Value = 1.0;
            ws.Cell(row, 6).Style.NumberFormat.Format = "0.0%";
            ws.Cell(row, 6).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 7).FormulaA1 = $"SUM(G{dispStart}:G{row - 1})";
            ws.Cell(row, 7).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 7).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 8).FormulaA1 = $"SUM(H{dispStart}:H{row - 1})";
            ws.Cell(row, 8).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 8).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            StyleTotalRow(ws, row, 8);
            row++;
        }

        // Part B: CLS Services
        row += 2;
        row = WriteSectionTitle(ws, row, "B. THỐNG KÊ CHỈ ĐỊNH DỊCH VỤ CẬN LÂM SÀNG (DVKT) THEO KHOA", 8, MedicalBlue);
        WriteTableHeaders(ws, row, ["STT", "Khoa", "Mã DVKT", "Tên dịch vụ kỹ thuật", "Tổng chỉ định", "Đã hoàn thành", "Tỷ lệ HT (%)", "Doanh thu CLS"], MedicalBlue);
        var svcStart = row + 1;
        row = svcStart;
        stt = 1;
        foreach (var s in report.ByService)
        {
            ws.Row(row).Height = 25;
            ws.Cell(row, 1).Value = stt++;
            ws.Cell(row, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 1).Style.Font.FontColor = Muted;
            ws.Cell(row, 2).Value = s.Department;
            ws.Cell(row, 3).Value = s.ServiceCode;
            ws.Cell(row, 3).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 3).Style.Font.FontColor = Muted;
            ws.Cell(row, 4).Value = s.ServiceName;
            ws.Cell(row, 4).Style.Font.Bold = true;
            ws.Cell(row, 4).Style.Font.FontColor = HeroNavy;
            SetInt(ws.Cell(row, 5), s.OrderCount, bold: true, color: MedicalBlue);
            SetInt(ws.Cell(row, 6), s.CompletedOrderCount, color: MedicalEmerald);
            SetPercent(ws.Cell(row, 7), s.CompletionRate);
            SetMoney(ws.Cell(row, 8), s.Revenue);
            StyleDataRow(ws, row, 8, (row - svcStart) % 2 == 1);
            ws.Cell(row, 7).Style.Font.Bold = true;
            ws.Cell(row, 7).Style.Font.FontColor = s.CompletionRate >= 99.9 ? BadgeEmeraldInk : BadgeAmberInk;
            row++;
        }
        if (report.ByService.Count > 0)
        {
            ws.Row(row).Height = 27;
            ws.Range(row, 1, row, 4).Merge().Value = "TỔNG CỘNG CHỈ ĐỊNH CLS";
            ws.Cell(row, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 5).FormulaA1 = $"SUM(E{svcStart}:E{row - 1})";
            ws.Cell(row, 5).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 5).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 6).FormulaA1 = $"SUM(F{svcStart}:F{row - 1})";
            ws.Cell(row, 6).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 6).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 7).FormulaA1 = $"IF(E{row}>0,F{row}/E{row},0)";
            ws.Cell(row, 7).Style.NumberFormat.Format = "0.0%";
            ws.Cell(row, 7).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 8).FormulaA1 = $"SUM(H{svcStart}:H{row - 1})";
            ws.Cell(row, 8).Style.NumberFormat.Format = "#,##0 \"₫\"";
            ws.Cell(row, 8).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            StyleTotalRow(ws, row, 8);
            row++;
        }
        else
        {
            WriteEmptyNotice(ws, row, 8);
            row++;
        }

        WriteSignatureBlock(ws, row + 2, 8, vnNow);
        FinalizePrint(ws, 8, row + 7, freezeRow: 0);
    }

    // =========================================================================
    // SHEET 5: THEO THÁNG
    // =========================================================================
    private static void BuildMonthlySheet(XLWorkbook wb, DoctorReport report, string periodText, string filterText, DateTime vnNow)
    {
        var ws = InitSheet(wb, "Theo tháng", SlateBlue, [7, 13, 28, 15, 28, 17, 13, 14, 13, 15, 21]);
        WriteBanner(ws, "DIỄN BIẾN LƯỢT KHÁM HOÀN THÀNH THEO THÁNG", periodText, filterText, 11);

        const int headerRow = 7;
        WriteTableHeaders(ws, headerRow, [
            "STT", "Tháng", "Khoa", "Mã bác sĩ", "Họ tên bác sĩ",
            "Lượt hoàn thành", "Bệnh nhân", "Lượt có CLS", "Số CĐ CLS", "Lượt đơn thuốc", "Doanh thu (VNĐ)"
        ], SlateBlue);

        var row = headerRow + 1;
        var stt = 1;
        foreach (var m in report.ByMonth)
        {
            ws.Row(row).Height = 24;
            ws.Cell(row, 1).Value = stt++;
            ws.Cell(row, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 1).Style.Font.FontColor = Muted;
            ws.Cell(row, 2).Value = m.Month;
            ws.Cell(row, 2).Style.NumberFormat.Format = "mm/yyyy";
            ws.Cell(row, 2).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 2).Style.Font.Bold = true;
            ws.Cell(row, 2).Style.Font.FontColor = MedicalBlue;
            ws.Cell(row, 3).Value = m.Department;
            ws.Cell(row, 4).Value = m.DoctorCode ?? "";
            ws.Cell(row, 4).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 4).Style.Font.FontColor = Muted;
            ws.Cell(row, 5).Value = m.DoctorName;
            ws.Cell(row, 5).Style.Font.Bold = true;
            ws.Cell(row, 5).Style.Font.FontColor = HeroNavy;
            SetInt(ws.Cell(row, 6), m.Counts.Completed, bold: true, color: MedicalBlue);
            SetInt(ws.Cell(row, 7), m.Counts.Patients);
            SetInt(ws.Cell(row, 8), m.Counts.Lab);
            SetInt(ws.Cell(row, 9), m.Counts.LabOrders);
            SetInt(ws.Cell(row, 10), m.Counts.Prescriptions);
            SetMoney(ws.Cell(row, 11), m.Counts.Revenue);

            StyleDataRow(ws, row, 11, (row - headerRow) % 2 == 0);
            row++;
        }

        if (report.ByMonth.Count > 0)
        {
            var lastData = row - 1;
            ws.Row(row).Height = 27;
            ws.Range(row, 1, row, 5).Merge().Value = "TỔNG CỘNG";
            ws.Cell(row, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 6).FormulaA1 = $"SUM(F{headerRow + 1}:F{lastData})";
            ws.Cell(row, 6).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 6).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 7).Value = report.Totals.Patients;
            ws.Cell(row, 7).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 7).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 8).FormulaA1 = $"SUM(H{headerRow + 1}:H{lastData})";
            ws.Cell(row, 8).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 8).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 9).FormulaA1 = $"SUM(I{headerRow + 1}:I{lastData})";
            ws.Cell(row, 9).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 9).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 10).FormulaA1 = $"SUM(J{headerRow + 1}:J{lastData})";
            ws.Cell(row, 10).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 10).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 11).FormulaA1 = $"SUM(K{headerRow + 1}:K{lastData})";
            ws.Cell(row, 11).Style.NumberFormat.Format = "#,##0 \"₫\"";
            ws.Cell(row, 11).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            StyleTotalRow(ws, row, 11);
            ws.Range(headerRow, 1, lastData, 11).SetAutoFilter();
            row++;
        }
        else
        {
            WriteEmptyNotice(ws, row, 11);
            row++;
        }

        WriteSignatureBlock(ws, row + 2, 11, vnNow);
        FinalizePrint(ws, 11, row + 7, freezeRow: headerRow);
    }

    // =========================================================================
    // SHEET 6: CHI TIẾT LƯỢT KHÁM
    // =========================================================================
    private static void BuildDetailSheet(XLWorkbook wb, DoctorReport report, string periodText, string filterText)
    {
        var ws = InitSheet(wb, "Chi tiết lượt khám", MedicalEmerald,
            [7, 10, 19, 18, 16, 25, 24, 24, 14, 26, 36, 22, 12, 13, 19]);
        WriteBanner(ws, "NHẬT KÝ CHI TIẾT CÁC LƯỢT KHÁM HOÀN THÀNH", periodText, filterText, 15);

        const int headerRow = 7;
        WriteTableHeaders(ws, headerRow, [
            "STT", "Mã lượt", "Hoàn thành lúc", "Mã hồ sơ", "Mã bệnh nhân", "Họ tên bệnh nhân",
            "Khoa", "Phòng khám", "Mã BS", "Bác sĩ khám", "Chẩn đoán cuối", "Hướng xử trí",
            "Số CĐ CLS", "Đơn thuốc", "Doanh thu (VNĐ)"
        ], MedicalEmerald);

        var row = headerRow + 1;
        var stt = 1;
        foreach (var v in report.Visits)
        {
            ws.Row(row).Height = v.Diagnosis?.Length > 36 || v.Disposition.Length > 22 ||
                v.DoctorName.Length > 26 || v.PatientName.Length > 25 ? 34 : 24;
            ws.Cell(row, 1).Value = stt++;
            ws.Cell(row, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 1).Style.Font.FontColor = Muted;
            ws.Cell(row, 2).Value = v.Id.ToString();
            ws.Cell(row, 2).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 2).Style.Font.FontColor = Muted;
            ws.Cell(row, 3).Value = v.CompletedAt;
            ws.Cell(row, 3).Style.NumberFormat.Format = "dd/mm/yyyy hh:mm";
            ws.Cell(row, 3).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 4).Value = v.RecordCode ?? "";
            ws.Cell(row, 4).Style.Font.FontColor = MedicalBlue;
            ws.Cell(row, 5).Value = v.PatientCode;
            ws.Cell(row, 5).Style.Font.FontColor = Muted;
            ws.Cell(row, 6).Value = v.PatientName;
            ws.Cell(row, 6).Style.Font.Bold = true;
            ws.Cell(row, 6).Style.Font.FontColor = HeroNavy;
            ws.Cell(row, 7).Value = v.Department;
            ws.Cell(row, 8).Value = v.Room ?? "";
            ws.Cell(row, 8).Style.Font.FontColor = Muted;
            ws.Cell(row, 9).Value = v.DoctorCode ?? "";
            ws.Cell(row, 9).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 9).Style.Font.FontColor = Muted;
            ws.Cell(row, 10).Value = v.DoctorName;
            ws.Cell(row, 10).Style.Font.Bold = true;
            ws.Cell(row, 11).Value = v.Diagnosis ?? "";
            ws.Cell(row, 12).Value = v.Disposition;
            SetInt(ws.Cell(row, 13), v.LabOrderCount);
            ws.Cell(row, 14).Value = v.HasPrescription ? "Có" : "Không";
            SetMoney(ws.Cell(row, 15), v.Revenue);

            ws.Range(row, 6, row, 12).Style.Alignment.WrapText = true;
            StyleDataRow(ws, row, 15, (row - headerRow) % 2 == 0);
            ApplyDispositionPill(ws.Cell(row, 12), v.Disposition);
            ApplyYesNoPill(ws.Cell(row, 14), v.HasPrescription);
            row++;
        }

        if (report.Visits.Count > 0)
        {
            var lastData = row - 1;
            ws.Row(row).Height = 27;
            ws.Range(row, 1, row, 12).Merge().Value = $"TỔNG CỘNG ({report.Visits.Count:#,##0} lượt khám hoàn thành)";
            ws.Cell(row, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 13).FormulaA1 = $"SUM(M{headerRow + 1}:M{lastData})";
            ws.Cell(row, 13).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 13).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 14).Value = $"{report.Totals.Prescriptions:#,##0} đơn";
            ws.Cell(row, 14).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 15).FormulaA1 = $"SUM(O{headerRow + 1}:O{lastData})";
            ws.Cell(row, 15).Style.NumberFormat.Format = "#,##0 \"₫\"";
            ws.Cell(row, 15).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            StyleTotalRow(ws, row, 15);
            ws.Range(headerRow, 1, lastData, 15).SetAutoFilter();
            row++;
        }
        else
        {
            WriteEmptyNotice(ws, row, 15);
            row++;
        }

        FinalizePrint(ws, 15, row + 1, freezeRow: headerRow);
    }

    // =========================================================================
    // SHEET 7: BÁO CÁO KHÁM BỆNH (NHÓM THEO KHOA & BÁC SĨ)
    // =========================================================================
    private static void BuildExaminationSheet(XLWorkbook wb, DoctorReport report, string periodText, string filterText)
    {
        const int headerRow = 7;
        const int columnCount = 16;
        var ws = InitSheet(wb, "BÁO CÁO KHÁM BỆNH", CobaltBlue,
            [24, 26, 14, 26, 16, 19, 13, 25, 19, 19, 40, 23, 14, 13, 19, 15]);
        WriteBanner(ws, "BÁO CÁO KHÁM BỆNH CHI TIẾT THEO KHOA & BÁC SĨ", periodText, filterText, columnCount);

        var caption = ws.Range(6, 1, 6, columnCount).Merge();
        caption.Value = $"Tổng hợp: {report.Visits.Count:#,##0} lượt khám hoàn thành  ·  {report.DepartmentCount:#,##0} chuyên khoa  ·  {report.DoctorCount:#,##0} bác sĩ  ·  Sắp xếp theo Khoa → Bác sĩ";
        caption.Style.Fill.BackgroundColor = SectionFill;
        caption.Style.Font.Bold = true;
        caption.Style.Font.FontSize = 9.5;
        caption.Style.Font.FontColor = HeroNavy;
        caption.Style.Alignment.Indent = 1;
        ws.Row(6).Height = 24;

        WriteTableHeaders(ws, headerRow, [
            "Khoa", "Bác sĩ", "Mã bác sĩ", "Bệnh nhân", "Mã bệnh nhân", "Mã hồ sơ", "Mã lượt khám",
            "Phòng khám", "Bắt đầu lúc", "Hoàn thành lúc", "Chẩn đoán cuối", "Hướng xử trí",
            "Số chỉ định CLS", "Đơn thuốc", "Doanh thu (VNĐ)", "Dữ liệu mô phỏng"
        ], CobaltBlue);
        ws.Row(headerRow).Height = 32;

        var row = headerRow + 1;
        string? previousDepartment = null;
        long? previousDoctorId = null;
        foreach (var visit in DoctorReportService.OrderExaminations(report.Visits))
        {
            var newDepartment = !string.Equals(previousDepartment, visit.Department, StringComparison.OrdinalIgnoreCase);
            var newDoctor = newDepartment || previousDoctorId != visit.DoctorId;
            ws.Cell(row, 1).Value = visit.Department;
            ws.Cell(row, 2).Value = visit.DoctorName;
            ws.Cell(row, 3).Value = visit.DoctorCode ?? "";
            ws.Cell(row, 3).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 3).Style.Font.FontColor = Muted;
            ws.Cell(row, 4).Value = visit.PatientName;
            ws.Cell(row, 4).Style.Font.Bold = true;
            ws.Cell(row, 4).Style.Font.FontColor = HeroNavy;
            ws.Cell(row, 5).Value = visit.PatientCode;
            ws.Cell(row, 5).Style.Font.FontColor = Muted;
            ws.Cell(row, 6).Value = visit.RecordCode ?? "";
            ws.Cell(row, 6).Style.Font.FontColor = MedicalBlue;
            ws.Cell(row, 7).Value = visit.Id.ToString();
            ws.Cell(row, 7).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 7).Style.Font.FontColor = Muted;
            ws.Cell(row, 8).Value = visit.Room ?? "";
            ws.Cell(row, 8).Style.Font.FontColor = Muted;
            if (visit.StartedAt.HasValue) ws.Cell(row, 9).Value = visit.StartedAt.Value;
            ws.Cell(row, 10).Value = visit.CompletedAt;
            ws.Cell(row, 11).Value = visit.Diagnosis ?? "";
            ws.Cell(row, 12).Value = visit.Disposition;
            SetInt(ws.Cell(row, 13), visit.LabOrderCount);
            ws.Cell(row, 14).Value = visit.HasPrescription ? "Có" : "Không";
            SetMoney(ws.Cell(row, 15), visit.Revenue);
            ws.Cell(row, 16).Value = visit.IsDemo ? "Có" : "Không";

            var timeRange = ws.Range(row, 9, row, 10);
            timeRange.Style.NumberFormat.Format = "dd/mm/yyyy hh:mm";
            timeRange.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;

            var group = ws.Range(row, 1, row, 2);
            group.Style.Font.Bold = true;
            group.Style.Font.FontColor = HeroNavy;

            var cells = ws.Range(row, 1, row, columnCount);
            cells.Style.Alignment.WrapText = true;
            var diagnosisLines = (int)Math.Ceiling((visit.Diagnosis?.Length ?? 0) / 38.0);
            ws.Row(row).Height = Math.Clamp(16 * diagnosisLines + 8,
                visit.PatientName.Length > 26 || visit.Department.Length > 24 || visit.Room?.Length > 25 || visit.Disposition.Length > 23 ? 36 : 24,
                409);

            StyleDataRow(ws, row, columnCount, (row - headerRow) % 2 == 0);
            ApplyDispositionPill(ws.Cell(row, 12), visit.Disposition);
            ApplyYesNoPill(ws.Cell(row, 14), visit.HasPrescription);
            ws.Cell(row, 16).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 16).Style.Font.FontColor = visit.IsDemo ? BadgeAmberInk : BadgeSlateInk;

            if (newDoctor)
            {
                cells.Style.Border.TopBorder = newDepartment ? XLBorderStyleValues.Medium : XLBorderStyleValues.Thin;
                cells.Style.Border.TopBorderColor = newDepartment ? AccentTeal : CardBorder;
                group.Style.Fill.BackgroundColor = GroupFill;
            }

            previousDepartment = visit.Department;
            previousDoctorId = visit.DoctorId;
            row++;
        }

        if (report.Visits.Count > 0)
        {
            var lastData = row - 1;
            ws.Range(headerRow, 1, lastData, columnCount).SetAutoFilter();

            ws.Row(row).Height = 27;
            ws.Range(row, 1, row, 12).Merge().Value = $"TỔNG CỘNG ({report.Visits.Count:#,##0} lượt khám hoàn thành)";
            ws.Cell(row, 1).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 13).FormulaA1 = $"SUM(M{headerRow + 1}:M{lastData})";
            ws.Cell(row, 13).Style.NumberFormat.Format = "#,##0";
            ws.Cell(row, 13).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 14).Value = $"{report.Totals.Prescriptions:#,##0} đơn";
            ws.Cell(row, 14).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
            ws.Cell(row, 15).FormulaA1 = $"SUM(O{headerRow + 1}:O{lastData})";
            ws.Cell(row, 15).Style.NumberFormat.Format = "#,##0 \"₫\"";
            ws.Cell(row, 15).Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
            ws.Cell(row, 16).Value = "";
            StyleTotalRow(ws, row, columnCount);
            row++;
        }
        else
        {
            WriteEmptyNotice(ws, row, columnCount);
            row++;
        }

        FinalizePrint(ws, columnCount, row, freezeRow: headerRow);
        ws.SheetView.Freeze(headerRow, 2);
    }

    // =========================================================================
    // SHARED EXECUTIVE STYLING HELPERS
    // =========================================================================
    private static IXLWorksheet InitSheet(XLWorkbook wb, string name, XLColor tabColor, double[] widths)
    {
        var ws = wb.Worksheets.Add(name);
        ws.ShowGridLines = false;
        ws.TabColor = tabColor;
        ws.Style.Font.FontName = "Arial";
        ws.Style.Font.FontSize = 10;
        ws.Style.Font.FontColor = Ink;
        ws.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        for (var i = 0; i < widths.Length; i++)
            ws.Column(i + 1).Width = widths[i];
        return ws;
    }

    private static void WriteBanner(IXLWorksheet ws, string title, string periodText, string filterText, int colCount)
    {
        var hero = ws.Range(1, 1, 2, colCount);
        hero.Style.Fill.BackgroundColor = HeroNavy;

        ws.Range(1, 1, 1, colCount).Merge().Value = "TIUV CLINIC  ·  HỆ THỐNG QUẢN TRỊ LÂM SÀNG";
        ws.Cell(1, 1).Style.Alignment.Indent = 1;
        ws.Cell(1, 1).Style.Font.Bold = true;
        ws.Cell(1, 1).Style.Font.FontSize = 9;
        ws.Cell(1, 1).Style.Font.FontColor = HeroEyebrow;
        ws.Row(1).Height = 22;

        ws.Range(2, 1, 2, colCount).Merge().Value = title;
        ws.Cell(2, 1).Style.Alignment.Indent = 1;
        ws.Cell(2, 1).Style.Font.Bold = true;
        ws.Cell(2, 1).Style.Font.FontSize = 15;
        ws.Cell(2, 1).Style.Font.FontColor = XLColor.White;
        ws.Row(2).Height = 32;

        var meta = ws.Range(3, 1, 4, colCount);
        meta.Style.Fill.BackgroundColor = MetaBg;

        ws.Range(3, 1, 3, colCount).Merge().Value = periodText;
        ws.Cell(3, 1).Style.Alignment.Indent = 1;
        ws.Cell(3, 1).Style.Font.Bold = true;
        ws.Cell(3, 1).Style.Font.FontSize = 10;
        ws.Cell(3, 1).Style.Font.FontColor = HeroNavy;
        ws.Row(3).Height = 21;

        ws.Range(4, 1, 4, colCount).Merge().Value = filterText;
        ws.Cell(4, 1).Style.Alignment.Indent = 1;
        ws.Cell(4, 1).Style.Font.Italic = true;
        ws.Cell(4, 1).Style.Font.FontSize = 9;
        ws.Cell(4, 1).Style.Font.FontColor = Muted;
        ws.Row(4).Height = 19;

        var accentLine = ws.Range(5, 1, 5, colCount);
        accentLine.Style.Border.TopBorder = XLBorderStyleValues.Medium;
        accentLine.Style.Border.TopBorderColor = AccentTeal;
        ws.Row(5).Height = 7;
        ws.Row(6).Height = 8;
    }

    private static void WriteKpiCard(
        IXLWorksheet ws, int topRow, int colStart, int colEnd,
        string label, object value, string format, string subtext, XLColor accentColor, double heroSize = 18)
    {
        ws.Row(topRow).Height = 20;
        ws.Row(topRow + 1).Height = 32;
        ws.Row(topRow + 2).Height = 20;

        var card = ws.Range(topRow, colStart, topRow + 2, colEnd);
        card.Style.Fill.BackgroundColor = CardBg;
        card.Style.Border.OutsideBorder = XLBorderStyleValues.Thin;
        card.Style.Border.OutsideBorderColor = CardBorder;
        card.Style.Border.TopBorder = XLBorderStyleValues.Thick;
        card.Style.Border.TopBorderColor = accentColor;

        var lbl = ws.Range(topRow, colStart, topRow, colEnd).Merge();
        lbl.Value = label;
        lbl.Style.Alignment.Indent = 1;
        lbl.Style.Font.Bold = true;
        lbl.Style.Font.FontSize = 8.5;
        lbl.Style.Font.FontColor = Muted;

        var val = ws.Range(topRow + 1, colStart, topRow + 1, colEnd).Merge();
        SetCellValue(ws.Cell(topRow + 1, colStart), value, format);
        val.Style.Alignment.Indent = 1;
        val.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Left;
        val.Style.Font.Bold = true;
        val.Style.Font.FontSize = heroSize;
        val.Style.Font.FontColor = accentColor;

        var sub = ws.Range(topRow + 2, colStart, topRow + 2, colEnd).Merge();
        sub.Value = subtext;
        sub.Style.Fill.BackgroundColor = CardSubBg;
        sub.Style.Alignment.Indent = 1;
        sub.Style.Font.FontSize = 8.5;
        sub.Style.Font.FontColor = Muted;
    }

    private static int WriteSectionTitle(IXLWorksheet ws, int row, string text, int colCount, XLColor accentColor)
    {
        var range = ws.Range(row, 1, row, colCount).Merge();
        range.Value = text;
        range.Style.Fill.BackgroundColor = SectionFill;
        range.Style.Font.Bold = true;
        range.Style.Font.FontSize = 10;
        range.Style.Font.FontColor = HeroNavy;
        range.Style.Alignment.Indent = 1;
        range.Style.Border.LeftBorder = XLBorderStyleValues.Thick;
        range.Style.Border.LeftBorderColor = accentColor;
        ws.Row(row).Height = 26;
        return row + 1;
    }

    private static void WriteTableHeaders(IXLWorksheet ws, int row, string[] labels, XLColor fillColor, (int Start, int End)[]? mergedSpans = null)
    {
        ws.Row(row).Height = 31;
        var totalCols = mergedSpans is { Length: > 0 } ? mergedSpans[^1].End : labels.Length;
        for (var i = 0; i < labels.Length; i++)
        {
            if (mergedSpans is { Length: > 0 })
            {
                var (start, end) = mergedSpans[i];
                var r = start == end ? ws.Range(row, start, row, end) : ws.Range(row, start, row, end).Merge();
                r.Value = labels[i];
            }
            else
            {
                ws.Cell(row, i + 1).Value = labels[i];
            }
        }
        var headerRange = ws.Range(row, 1, row, totalCols);
        headerRange.Style.Fill.BackgroundColor = fillColor;
        headerRange.Style.Font.Bold = true;
        headerRange.Style.Font.FontSize = 9.5;
        headerRange.Style.Font.FontColor = XLColor.White;
        headerRange.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        headerRange.Style.Alignment.Vertical = XLAlignmentVerticalValues.Center;
        headerRange.Style.Alignment.WrapText = true;
        headerRange.Style.Border.BottomBorder = XLBorderStyleValues.Medium;
        headerRange.Style.Border.BottomBorderColor = AccentTeal;
    }

    private static void StyleDataRow(IXLWorksheet ws, int row, int colCount, bool isZebra)
    {
        var range = ws.Range(row, 1, row, colCount);
        range.Style.Fill.BackgroundColor = isZebra ? ZebraFill : CardBg;
        range.Style.Border.BottomBorder = XLBorderStyleValues.Thin;
        range.Style.Border.BottomBorderColor = RowDivider;
        range.Style.Border.LeftBorder = XLBorderStyleValues.None;
        range.Style.Border.RightBorder = XLBorderStyleValues.None;
        ws.Cell(row, 1).Style.Border.LeftBorder = XLBorderStyleValues.Thin;
        ws.Cell(row, 1).Style.Border.LeftBorderColor = RowDivider;
        ws.Cell(row, colCount).Style.Border.RightBorder = XLBorderStyleValues.Thin;
        ws.Cell(row, colCount).Style.Border.RightBorderColor = RowDivider;
    }

    private static void StyleTotalRow(IXLWorksheet ws, int row, int colCount)
    {
        var range = ws.Range(row, 1, row, colCount);
        range.Style.Fill.BackgroundColor = TotalFill;
        range.Style.Font.Bold = true;
        range.Style.Font.FontColor = HeroNavy;
        range.Style.Border.TopBorder = XLBorderStyleValues.Medium;
        range.Style.Border.TopBorderColor = TotalBorder;
        range.Style.Border.BottomBorder = XLBorderStyleValues.Thin;
        range.Style.Border.BottomBorderColor = HeroNavy;
    }

    private static void ApplyDispositionPill(IXLCell cell, string? label) =>
        ApplyDispositionPill(cell.AsRange(), label);

    private static void ApplyDispositionPill(IXLRange range, string? label)
    {
        var s = (label ?? "").ToLowerInvariant();
        var (bg, fg) = s.Contains("kê đơn") ? (BadgeEmeraldBg, BadgeEmeraldInk)
            : s.Contains("tái khám") ? (BadgeSkyBg, BadgeSkyInk)
            : s.Contains("chuyển viện") ? (BadgeRoseBg, BadgeRoseInk)
            : s.Contains("theo dõi") ? (BadgeAmberBg, BadgeAmberInk)
            : (BadgeSlateBg, BadgeSlateInk);
        range.Style.Fill.BackgroundColor = bg;
        range.Style.Font.Bold = true;
        range.Style.Font.FontColor = fg;
        range.Style.Alignment.Indent = 1;
    }

    private static void ApplyYesNoPill(IXLCell cell, bool yes)
    {
        cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        cell.Style.Fill.BackgroundColor = yes ? BadgeEmeraldBg : BadgeSlateBg;
        cell.Style.Font.Bold = yes;
        cell.Style.Font.FontColor = yes ? BadgeEmeraldInk : BadgeSlateInk;
    }

    private static string BuildVisualBar(double percent0To100)
    {
        var filled = Math.Clamp((int)Math.Round(percent0To100 / 10.0), 0, 10);
        if (percent0To100 > 0 && filled == 0) filled = 1;
        return new string('█', filled) + new string('░', 10 - filled);
    }

    private static void WriteEmptyNotice(IXLWorksheet ws, int row, int colCount)
    {
        var r = ws.Range(row, 1, row, colCount).Merge();
        r.Value = "Không có lượt khám hoàn thành nào trong kỳ đã chọn.";
        r.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
        r.Style.Font.Italic = true;
        r.Style.Font.FontColor = Muted;
        r.Style.Fill.BackgroundColor = ZebraFill;
        r.Style.Border.OutsideBorder = XLBorderStyleValues.Thin;
        r.Style.Border.OutsideBorderColor = RowDivider;
        ws.Row(row).Height = 28;
    }

    private static void WriteSignatureBlock(IXLWorksheet ws, int startRow, int colCount, DateTime vnNow)
    {
        var leftEnd = Math.Max(2, colCount / 2);
        var rightStart = Math.Min(colCount, leftEnd + 1);

        var dateRange = ws.Range(startRow, rightStart, startRow, colCount).Merge();
        dateRange.Value = $"TP. Hồ Chí Minh, ngày {vnNow:dd} tháng {vnNow:MM} năm {vnNow:yyyy}";
        dateRange.Style.Font.Italic = true;
        dateRange.Style.Font.FontSize = 9.5;
        dateRange.Style.Font.FontColor = Muted;
        dateRange.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;

        var leftTitle = ws.Range(startRow + 1, 1, startRow + 1, leftEnd).Merge();
        leftTitle.Value = "NGƯỜI LẬP BIỂU";
        leftTitle.Style.Font.Bold = true;
        leftTitle.Style.Font.FontColor = HeroNavy;
        leftTitle.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;

        var rightTitle = ws.Range(startRow + 1, rightStart, startRow + 1, colCount).Merge();
        rightTitle.Value = "GIÁM ĐỐC / TRƯỞNG PHÒNG KHÁM";
        rightTitle.Style.Font.Bold = true;
        rightTitle.Style.Font.FontColor = HeroNavy;
        rightTitle.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;

        var leftNote = ws.Range(startRow + 2, 1, startRow + 2, leftEnd).Merge();
        leftNote.Value = "(Ký, ghi rõ họ tên)";
        leftNote.Style.Font.Italic = true;
        leftNote.Style.Font.FontSize = 9;
        leftNote.Style.Font.FontColor = Muted;
        leftNote.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;

        var rightNote = ws.Range(startRow + 2, rightStart, startRow + 2, colCount).Merge();
        rightNote.Value = "(Ký, đóng dấu và ghi rõ họ tên)";
        rightNote.Style.Font.Italic = true;
        rightNote.Style.Font.FontSize = 9;
        rightNote.Style.Font.FontColor = Muted;
        rightNote.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
    }

    private static void FinalizePrint(IXLWorksheet ws, int colCount, int lastRow, int freezeRow, int pagesTall = 0)
    {
        if (freezeRow > 0)
        {
            ws.SheetView.FreezeRows(freezeRow);
            ws.PageSetup.SetRowsToRepeatAtTop(freezeRow, freezeRow);
        }
        ws.PageSetup.PageOrientation = XLPageOrientation.Landscape;
        ws.PageSetup.PaperSize = colCount >= 13 ? XLPaperSize.A3Paper : XLPaperSize.A4Paper;
        ws.PageSetup.Margins.Left = 0.35;
        ws.PageSetup.Margins.Right = 0.35;
        ws.PageSetup.Margins.Top = 0.4;
        ws.PageSetup.Margins.Bottom = 0.4;
        ws.PageSetup.FitToPages(1, pagesTall);
        ws.Column(colCount + 1).Width = 4;
        ws.PageSetup.PrintAreas.Add(1, 1, Math.Max(8, lastRow), colCount + 1);
    }

    private static void SetInt(IXLCell cell, int value, bool bold = false, XLColor? color = null)
    {
        cell.Value = value;
        cell.Style.NumberFormat.Format = "#,##0";
        cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
        if (bold) cell.Style.Font.Bold = true;
        if (color != null) cell.Style.Font.FontColor = color;
    }

    private static void SetDecimal(IXLCell cell, double value)
    {
        cell.Value = value;
        cell.Style.NumberFormat.Format = "0.0";
        cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
    }

    private static void SetPercent(IXLCell cell, double percent0To100)
    {
        cell.Value = percent0To100 / 100.0;
        cell.Style.NumberFormat.Format = "0.0%";
        cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
    }

    private static void SetMoney(IXLCell cell, decimal value)
    {
        cell.Value = value;
        cell.Style.NumberFormat.Format = "#,##0 \"₫\"";
        cell.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Right;
        cell.Style.Font.Bold = true;
        cell.Style.Font.FontColor = MedicalEmerald;
    }

    private static void SetCellValue(IXLCell cell, object value, string format)
    {
        switch (value)
        {
            case int i: cell.Value = i; break;
            case decimal d: cell.Value = d; break;
            case double dbl: cell.Value = dbl; break;
            default: cell.Value = value?.ToString() ?? ""; break;
        }
        if (format != "@") cell.Style.NumberFormat.Format = format;
    }
}
