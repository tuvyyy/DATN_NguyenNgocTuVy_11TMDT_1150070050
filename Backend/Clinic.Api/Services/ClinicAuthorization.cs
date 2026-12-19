using System.Security.Claims;
using Clinic.Api.Data;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Services;

public static class ClinicAuthorization
{
    public static long ActorId(this ClaimsPrincipal user) =>
        long.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier) ?? user.FindFirstValue("sub"), out var id) ? id : 0;

    public static bool IsAdministrator(this ClaimsPrincipal user) =>
        user.IsInRole("ADMIN") || user.IsInRole("QUAN_TRI");

    public static void AddClinicAuthorization(this IServiceCollection services)
    {
        services.AddAuthorization(options => options.FallbackPolicy = new AuthorizationPolicyBuilder()
            .RequireAuthenticatedUser().Build());
        // Refresh role claims for each new request, including connections to the operations hub.
        services.PostConfigure<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme, options =>
        {
            options.Events ??= new JwtBearerEvents();
            var previous = options.Events.OnTokenValidated;
            options.Events.OnTokenValidated = async context =>
            {
                await previous(context);
                if (context.Result != null) return;
                var id = context.Principal?.ActorId() ?? 0;
                var db = context.HttpContext.RequestServices.GetRequiredService<DACNDbContext>();
                var account = await db.NguoiDungs.AsNoTracking()
                    .Where(u => u.Id == id && u.HoatDong != false)
                    .Select(u => new { Roles = u.NguoiDungVaiTros.Select(r => r.IdVaiTroNavigation!.Ten).ToList() })
                    .SingleOrDefaultAsync(context.HttpContext.RequestAborted);
                if (account == null || context.Principal?.Identity is not ClaimsIdentity identity)
                {
                    context.Fail("Phiên đăng nhập không còn hiệu lực.");
                    return;
                }
                foreach (var claim in identity.FindAll(identity.RoleClaimType).ToArray()) identity.RemoveClaim(claim);
                foreach (var role in account.Roles.Where(r => !string.IsNullOrWhiteSpace(r)).Distinct())
                    identity.AddClaim(new Claim(identity.RoleClaimType, role!));
            };
        });
    }
}
