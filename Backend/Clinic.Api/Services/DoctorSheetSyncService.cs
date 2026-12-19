using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Clinic.Api.Data;

namespace Clinic.Api.Services;

// No report DTOs, free text, facility or subject identifiers in this contract.
internal static class DoctorSheetSyncService
{
    internal record Snapshot(string From,string To,int Completed,int Patients,decimal Revenue);
    internal record Result(bool Ok,string Message,bool Duplicate=false,Snapshot? Summary=null);
    private static readonly HashSet<string> MockKeys=new();
    private static readonly HttpClient Client=new(new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false})
        {Timeout=TimeSpan.FromSeconds(12)};
    internal static Snapshot Project(DoctorReport report)=>new(report.From.ToString("yyyy-MM-dd"),report.To.ToString("yyyy-MM-dd"),
        report.Totals.Completed,report.Totals.Patients,report.Totals.Revenue);
    internal static string Mode(IConfiguration cfg)=>cfg["Sheets:Mode"] switch {
        "Mock"=>"Mock",
        "External" when cfg["Sheets:Secret"]?.Length>=32 && Regex.IsMatch(cfg["Sheets:DeploymentId"]??"", @"\A[A-Za-z0-9_-]{30,180}\z")=>"External",
        _=>"Off"
    };
    internal static bool Automatic(IConfiguration cfg)=>Mode(cfg)!="Off" && cfg["Sheets:AutoSync"]=="true";
    public static async Task<Result> SyncReportAsync(IConfiguration cfg, DoctorReport report,CancellationToken ct)
    {
        var mode=Mode(cfg);
        if(mode=="Off")return new(false,"Đồng bộ đang tắt. Cần cấu hình an toàn trên máy chủ.");
        var summary=Project(report);
        var body=JsonSerializer.Serialize(summary,new JsonSerializerOptions(JsonSerializerDefaults.Web));
        if(mode=="Mock"){
            lock(MockKeys){
                var duplicate=!MockKeys.Add(body);
                return new(true,duplicate?"Mô phỏng · Đã có bản tổng hợp này, không ghi lặp.":"Mô phỏng · Đã ghi tổng hợp cục bộ.",duplicate,summary);
            }
        }
        try{
            var ts=DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            var mac=HMACSHA256.HashData(Encoding.UTF8.GetBytes(cfg["Sheets:Secret"]!),Encoding.UTF8.GetBytes($"{ts}.{body}"));
            var uri=$"https://script.google.com/macros/s/{cfg["Sheets:DeploymentId"]}/exec";
            using var response=await Client.PostAsJsonAsync(uri,new {ts,body,mac=Convert.ToBase64String(mac)},ct);
            var next=response.Headers.Location;
            using var redirected=response.StatusCode is HttpStatusCode.Found or HttpStatusCode.SeeOther &&
                next is {IsAbsoluteUri:true,Scheme:"https",Host:"script.googleusercontent.com",IsDefaultPort:true,UserInfo:""}
                ? await Client.GetAsync(next,ct):null;
            var final=redirected??response;
            if(final.IsSuccessStatusCode){
                var reply=await final.Content.ReadFromJsonAsync<JsonElement>(ct);
                if(reply.GetProperty("ok").GetBoolean()){
                    var duplicate=reply.GetProperty("duplicate").GetBoolean();
                    return new(true,duplicate?"Bản tổng hợp đã tồn tại.":"Đã ghi bản tổng hợp.",duplicate,summary);
                }
            }
        }catch(Exception){ /* Do not log URLs, payloads, tokens or raw remote errors. */ }
        return new(false,"Không xác nhận được đồng bộ. Kiểm tra cấu hình và quyền ghi.");
    }

    public static void TriggerAutoSyncInBackground(IServiceScopeFactory scopeFactory,string triggerSource,DoctorReport? prebuiltReport=null)
    {
        _=Task.Run(async ()=>{
            try{
                using var scope=scopeFactory.CreateScope();
                var cfg=scope.ServiceProvider.GetRequiredService<IConfiguration>();
                if(!Automatic(cfg))return;
                var today=DateTime.UtcNow.AddHours(7).Date;
                var report=prebuiltReport??await new DoctorReportService(scope.ServiceProvider.GetRequiredService<DACNDbContext>())
                    .BuildAsync(new DateTime(today.Year,1,1),today,null,null,null,false,CancellationToken.None);
                await SyncReportAsync(cfg,report,CancellationToken.None);
            }catch(Exception){ /* Optional background work is isolated from billing and visit completion. */ }
        });
    }
}
