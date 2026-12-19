using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Clinic.Api.Models;

namespace Clinic.Api.Services;

internal static class MedicineCategory
{
    public static string GetMedicineCategory(Thuoc? medicine) =>
        ForDisplay(medicine?.LoaiThuoc, medicine?.IdNhomNavigation?.Ten);

    public static string ForDisplay(string? type, string? group)
    {
        var raw = (type ?? group ?? string.Empty).Trim();
        var letters = raw.Normalize(NormalizationForm.FormD)
            .Where(c => CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark);
        var normalized = Regex.Replace(new string(letters.ToArray()).ToUpperInvariant(), @"[^A-Z0-9]+", " ").Trim();
        if (normalized.Contains("NGHIEN")) return "Gây nghiện";
        if (normalized.Contains("HUONG THAN") || normalized.Contains("TAM THAN")) return "Hướng thần";
        if (normalized.Contains("NGOAI")) return "Mua ngoài";
        if (raw.Length == 0 || normalized.Contains("TU PHI") || normalized.Contains("DICH VU")
            || PricingService.IsInsurancePrice(raw)) return "Tự phí";
        return raw;
    }
}
