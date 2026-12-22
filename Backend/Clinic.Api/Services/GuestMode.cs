namespace Clinic.Api.Services;

/// <summary>
/// "GuestMode": true is the copy opened to visitors through a public link: its own database, web and API on one
/// address, and no way to change accounts, permissions, catalogues or to start an online payment. Its admin can only look.
/// </summary>
public static class GuestMode
{
    private static readonly PathString[] ReadOnly =
    [
        "/api/auth", "/api/users", "/api/nguoidung", "/api/vaitro", "/api/chucnang", "/api/quyen", "/api/vaitroquyen",
        "/api/admin", "/api/danhmucdichvu", "/api/danhmucthuoc", "/api/chinh-sach", "/api/corporate-booking",
        "/api/bao-cao"
    ];

    private static bool Enabled(WebApplication app) => app.Configuration.GetValue<bool>("GuestMode");

    internal static bool Blocks(string method, PathString path)
    {
        if (path.StartsWithSegments("/api/vnpay")) return true;
        if (HttpMethods.IsGet(method) || HttpMethods.IsHead(method) || HttpMethods.IsOptions(method)) return false;
        if (path.StartsWithSegments("/api/auth/login", out var rest) && !rest.HasValue) return false;
        // Marking a notification as read (PATCH) stays open; writing one would reach every visitor.
        if (path.StartsWithSegments("/api/operations/notifications") && !HttpMethods.IsPatch(method)) return true;
        return ReadOnly.Any(prefix => path.StartsWithSegments(prefix));
    }

    public static void UseGuestMode(this WebApplication app)
    {
        if (!Enabled(app)) return;
        app.Use(async (context, next) =>
        {
            context.Response.Headers["X-Robots-Tag"] = "noindex, nofollow";
            if (!Blocks(context.Request.Method, context.Request.Path))
            {
                await next();
                return;
            }
            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            await context.Response.WriteAsJsonAsync(new { message = "Bản trải nghiệm không mở chức năng này." });
        });
    }

    /// <summary>Every address that is not an API route or a file opens the web app.</summary>
    public static void MapGuestSite(this WebApplication app)
    {
        if (!Enabled(app)) return;
        app.Map("/api/{**rest}", () => Results.NotFound()).AllowAnonymous();
        app.MapFallbackToFile("index.html").AllowAnonymous();
    }
}
