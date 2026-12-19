using Clinic.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Services;

internal static class DoctorRoomAssignments
{
    public static Task<long?> FindDefaultAsync(DACNDbContext db, int roomId) => db.BacSiPhongs.AsNoTracking()
        .Where(x => x.IdPhong == roomId && x.IdBacSiNavigation.HoatDong != false &&
            db.NguoiDungVaiTros.Any(r => r.IdNguoiDung == x.IdBacSi && r.IdVaiTroNavigation!.Ten == "BAC_SI"))
        .OrderBy(x => x.IdBacSi)
        .Select(x => (long?)x.IdBacSi)
        .FirstOrDefaultAsync();
}
