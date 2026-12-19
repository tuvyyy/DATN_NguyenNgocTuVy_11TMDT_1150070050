using Clinic.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Services;

internal static class EncounterWriteLock
{
    // Creation shares the HS number range. Reopening uses the same lock because
    // it can take over the active slot that the creation path checks.
    internal static async Task<bool> TryAcquireAsync(DACNDbContext db, CancellationToken cancellationToken)
    {
        var results = await db.Database.SqlQueryRaw<int>("""
            DECLARE @result int;
            EXEC @result = sys.sp_getapplock
                @Resource = N'TiepDonV2:CreateEncounter:HS', @LockMode = 'Exclusive',
                @LockOwner = 'Transaction', @LockTimeout = 10000;
            SELECT @result AS [Value];
            """).ToListAsync(cancellationToken);
        var result = results.Single();
        if (result == -1) return false;
        if (result < 0)
        {
            cancellationToken.ThrowIfCancellationRequested();
            throw new InvalidOperationException($"Could not acquire the encounter write lock (SQL result {result}).");
        }
        return true;
    }
}
