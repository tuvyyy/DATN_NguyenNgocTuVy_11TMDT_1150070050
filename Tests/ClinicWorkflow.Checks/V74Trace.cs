using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Clinic.Api.Data;
using Microsoft.EntityFrameworkCore;

internal sealed class V74Trace(DACNDbContext db, string output)
{
    public readonly List<string> Failed = new();
    private readonly JsonSerializerOptions settings = new() { WriteIndented = true };
    public async Task<object> Snapshot(long visit)
    {
        var v = await db.LanKhams.AsNoTracking().Where(x=>x.Id==visit)
            .Select(x=>new { visit=x.TrangThai, chart=x.IdHoSoNavigation!.TrangThai, ended=x.ThoiGianKetThuc!=null }).SingleAsync();
        var orders = await db.ChiDinhDvkts.AsNoTracking().Where(x=>x.IdLanKham==visit).OrderBy(x=>x.Id)
            .Select(x=>new {state=x.TrangThai,assigned=x.IdNguoiThucHien!=null,received=x.NhanLuc!=null}).ToListAsync();
        var results = await db.DvktKetQuas.AsNoTracking().Where(q=>q.IdChiDinhDvktNavigation.IdLanKham==visit).OrderBy(q=>q.Id)
            .Select(x=>new {state=x.TrangThai,confirmed=x.XacNhanLuc!=null,version=x.NhapLuc}).ToListAsync();
        var bills = await db.HoaDons.AsNoTracking().Where(h=>h.IdLanKham==visit).OrderBy(h=>h.Id)
            .Select(h=>new {kind=h.LoaiHoaDon,state=h.TrangThai,total=h.TongTien,paid=h.NgayThanhToan!=null,
                lines=h.ChiTietHoaDons.Count()}).ToListAsync();
        return new { v.visit,v.chart,v.ended,orders,results,bills };
    }
    public async Task Call(string code,string label,long visit,HttpClient client,HttpMethod method,
        string path,object? body,int expected, Func<Task<bool>>? validate=null)
    {
        var before=await Snapshot(visit);
        using var request=new HttpRequestMessage(method,path);
        if(body!=null)request.Content=JsonContent.Create(body);
        using var response=await client.SendAsync(request);
        var actual=(int)response.StatusCode;
        var after=await Snapshot(visit);
        var same=JsonSerializer.Serialize(before)==JsonSerializer.Serialize(after);
        var raw=await response.Content.ReadAsStringAsync();
        string? message=null;
        if (response.Content.Headers.ContentType?.MediaType=="text/plain" && raw.Length<220) message=raw;
        else if (raw.StartsWith("{"))
        {
            var obj=JsonNode.Parse(raw);
            message=obj?["message"]?.ToString() ?? obj?["state"]?.ToString() ?? obj?["title"]?.ToString();
        }
        if (string.IsNullOrWhiteSpace(message)) message=response.ReasonPhrase;
        if (message?.Contains("http",StringComparison.OrdinalIgnoreCase)==true || message?.Length>250) message=response.ReasonPhrase;
        bool ok=expected==actual && (expected<400 || same) && (validate==null || await validate());
        if(!ok)Failed.Add(code);
        var evidence=new {code,label,method=method.Method,route=path.Split('?')[0],expected,actual,message,before,after,same,ok};
        await File.WriteAllTextAsync(Path.Combine(output,code+".json"),JsonSerializer.Serialize(evidence,settings));
        Console.WriteLine($"V74 {code} HTTP {actual} expected {expected} ok={ok}");
    }
}
