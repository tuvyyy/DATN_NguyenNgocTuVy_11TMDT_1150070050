using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Primitives;

namespace Clinic.Api.Services;

public sealed class ClinicalResultFiles(IFileProvider webRoot) : IFileProvider
{
    public static string PathFor(IWebHostEnvironment environment, long orderId) =>
        Path.Combine(environment.ContentRootPath, "App_Data", "clinical-results", $"{orderId}.pdf");

    private static bool IsProtected(string path)
    {
        var segments = path.Split(new[] { '/', '\\' }, StringSplitOptions.RemoveEmptyEntries);
        return segments.Any(segment => string.Equals(segment.TrimEnd(' ', '.'), "pdf-ketqua", StringComparison.OrdinalIgnoreCase));
    }

    public IFileInfo GetFileInfo(string subpath) =>
        IsProtected(subpath) ? new NotFoundFileInfo(subpath) : webRoot.GetFileInfo(subpath);

    public IDirectoryContents GetDirectoryContents(string subpath) =>
        IsProtected(subpath) ? NotFoundDirectoryContents.Singleton : webRoot.GetDirectoryContents(subpath);

    public IChangeToken Watch(string filter) =>
        IsProtected(filter) ? NullChangeToken.Singleton : webRoot.Watch(filter);
}
