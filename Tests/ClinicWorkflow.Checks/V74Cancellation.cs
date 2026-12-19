using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Clinic.Api.Data;
using Clinic.Api.Dtos;
using Clinic.Api.Models;
using Microsoft.EntityFrameworkCore;

internal sealed class V74Cancellation(
    DACNDbContext db, V74Trace trace, string output, Action<bool,string> check,
    HttpClient reception, HttpClient doctor, HttpClient cashier, HttpClient admin,
    long receptionId, long doctorId, long cashierId, int area, int otherArea, int counter, int room, long service, int lab, long drug)
{
    const string Save = "/api/tiepdon/v2/encounters/save";
    const string Reason = "Người bệnh mô phỏng xin dừng";
    static readonly HttpMethod Patch=HttpMethod.Patch;
    static readonly HttpMethod Put=HttpMethod.Put;
    int sequence;

    async Task<long> NewPatient()
    {
        sequence++;
        var patient = new BenhNhan { HoTen="Ca hủy mô phỏng", MaBn=$"V74-{sequence}", GioiTinh="Nam",
            NgaySinh=new(1997,6,1), DiaChiDuong="Thực hành",DiaChiXa="Xã mẫu",DiaChiTinh="Tỉnh mẫu",
            SoDienThoai=$"0000074{sequence:D3}" };
        db.Add(patient);
        await db.SaveChangesAsync();
        return patient.Id;
    }

    ReceptionCreateRecordRequest Intake(long patient) => new()
    {
        IdBenhNhan=patient, IdNguoiTao=receptionId, IdempotencyKey=Guid.NewGuid().ToString("N"),
        ChuyenSangDangKyDichVu=true, SinhHieu=new(){NhietDo=37,NhipTim=74},
        ThongTinTiepDon=new(){IdKhuTiepDon=area,IdQuayTiepDon=counter,NguonTiepNhan="Trực tiếp",LoaiKham="Khám mới",
            LyDoKham="Kiểm tra hủy",MucUuTien="Thường",DoiTuongThanhToan="Tự phí"}
    };

    async Task<(long patient,long record,long visit)> Admit(bool start)
    {
        var patient=await NewPatient();
        using var response=await reception.PostAsJsonAsync(Save,Intake(patient));
        check(response.IsSuccessStatusCode,"V74 · lưu tiếp đón");
        var record=await db.HoSoBenhAns.Where(x=>x.IdBenhNhan==patient).Select(x=>x.Id).SingleAsync();
        using var queue=await reception.PostAsJsonAsync($"/api/tiepdon/v2/encounters/{record}/exam-room",new{idPhong=room});
        check(queue.IsSuccessStatusCode,"V74 · chọn phòng");
        var visit=await db.LanKhams.Where(x=>x.IdHoSo==record && x.IdPhong==room).Select(x=>x.Id).SingleAsync();
        if(start)
        {
            using var begin=await doctor.PatchAsync($"/api/LanKham/{visit}/start",null);
            check(begin.IsSuccessStatusCode,"V74 · nhận lượt trước khi chọn dịch vụ");
        }
        return (patient,record,visit);
    }

    async Task<long> Order(long visit)
    {
        using var reply=await doctor.PostAsJsonAsync("/api/bacsi/dvkt/chidinh",
            new CreateChiDinhDVKTDto{IdLanKham=visit,IdBacSi=doctorId,IdDVKT=lab,SoLuong=1});
        check(reply.IsSuccessStatusCode,"V74 · tạo chỉ định chưa thu");
        return await db.ChiDinhDvkts.Where(x=>x.IdLanKham==visit).Select(x=>x.Id).SingleAsync();
    }

    public async Task VerifyBrowser(string root, string password)
    {
        var sample = await Admit(true);
        var path = $"/api/LanKham/{sample.visit}";
        using var add = await doctor.PostAsJsonAsync(path+"/dich-vu-kham",new { idDichVus = new[]{service} });
        check(add.IsSuccessStatusCode,"UI · tạo phí khám");
        using var finish = await doctor.PutAsJsonAsync(path,new LanKhamUpdateDto
        {
            HuongXuTri="Không khám", KetQuaKham="Người bệnh xin về",
            KetThucKham=new(){ HuongDieuTri="Không khám", LyDoKhongKham="Người bệnh mô phỏng xin về" }
        });
        check(finish.IsSuccessStatusCode,"UI · kết luận Không khám");
        var bill = await db.HoaDons.AsNoTracking().SingleAsync(x=>x.IdLanKham==sample.visit);
        var start = new System.Diagnostics.ProcessStartInfo("node") { WorkingDirectory=root, UseShellExecute=false };
        start.ArgumentList.Add("Tests/ClinicWorkflow.Checks/V74Browser.mjs");
        start.Environment["CLINIC_BROWSER_EVIDENCE_DIR"]=output;
        start.Environment["CLINIC_BROWSER_TEST_PASSWORD"]=password;
        start.Environment["CLINIC_BROWSER_API_ORIGIN"]=cashier.BaseAddress!.GetLeftPart(UriPartial.Authority);
        start.Environment["CLINIC_CODE"]=bill.MaHd;
        using var process=System.Diagnostics.Process.Start(start) ?? throw new Exception("Chrome unavailable.");
        await process.WaitForExitAsync();
        check(process.ExitCode==0,"UI · Chrome từ chối lý do rỗng, hủy đúng một lần và khóa thu");
        check(await db.HoaDons.AnyAsync(x=>x.Id==bill.Id && x.TrangThai=="HUY" && x.NgayThanhToan==null)
            && await db.KhamBenhAuditLogs.CountAsync(x=>x.IdDoiTuong==bill.Id && x.IdNguoiThucHien==cashierId &&
                x.HanhDong=="CANCEL_EXAM_FEE" && x.LyDo=="Đã đối chiếu với phòng khám, không thu phí khám mô phỏng.")==1,
            "UI · đối chiếu SQL sau thao tác thật trên trình duyệt");
    }

    public async Task Run(LanKhamUpdateDto noExam, string reportUrl)
    {
        var patient=await NewPatient();
        var first=Intake(patient);
        var second=Intake(patient);
        var pair=await Task.WhenAll(reception.PostAsJsonAsync(Save,first),reception.PostAsJsonAsync(Save,second));
        var statuses=pair.Select(x=>(int)x.StatusCode).Order().ToArray();
        var winning=pair[0].IsSuccessStatusCode?first:second;
        foreach(var reply in pair)reply.Dispose();
        using var replay=await reception.PostAsJsonAsync(Save,winning);
        var chart=await db.HoSoBenhAns.AsNoTracking().SingleAsync(x=>x.IdBenhNhan==patient);
        var visit=await db.LanKhams.Where(x=>x.IdHoSo==chart.Id).Select(x=>x.Id).SingleAsync();
        var replayJson=await replay.Content.ReadFromJsonAsync<JsonObject>();
        var sameRecord=replayJson?["encounter"]?["id"]?.GetValue<long>()==chart.Id;
        await File.WriteAllTextAsync(Path.Combine(output,"concurrency.json"),
            JsonSerializer.Serialize(new{statuses,replay=(int)replay.StatusCode,sameRecord,records=await db.HoSoBenhAns.CountAsync(h=>h.IdBenhNhan==patient)}));
        check(statuses.SequenceEqual(new[]{200,409}) && replay.IsSuccessStatusCode && sameRecord,"P11 · hai khóa khác nhau đồng thời chỉ tạo một hồ sơ, gửi lặp đúng khóa trả hồ sơ cũ");

        var cancel=$"/api/tiepdon/v2/encounters/{chart.Id}/cancel";
        var valid=new { maLyDoHuy="NHAP_NHAM_THONG_TIN", lyDoHuy=Reason };
        await trace.Call("P06-H1","Hủy hồ sơ sai vai trò",visit,cashier,Patch,cancel,valid,403);
        await trace.Call("P06-H2","Hủy hồ sơ thiếu lý do",visit,reception,Patch,cancel,new{},400);
        var fixture=db.HoSoBenhAns.Where(x=>x.Id==chart.Id);
        await fixture.ExecuteUpdateAsync(u=>u.SetProperty(x=>x.IdKhuTiepDon,otherArea));
        await trace.Call("P06-H6","Hủy hồ sơ ngoài khu được giao",visit,reception,Patch,cancel,valid,403);
        await fixture.ExecuteUpdateAsync(u=>u.SetProperty(x=>x.IdKhuTiepDon,area));
        await trace.Call("P06-H3","Hủy hồ sơ chờ tiếp đón",visit,reception,Patch,cancel,valid,200,
            ()=>db.LanKhams.AnyAsync(x=>x.Id==visit && x.TrangThai=="DA_HUY" && (x.IdHoSoNavigation!.TrangThai=="DA_HUY" || x.IdHoSoNavigation.TrangThai=="HUY")));
        await trace.Call("P06-H4","Lặp hủy hồ sơ",visit,reception,Patch,cancel,valid,400);

        await trace.Call("P06-H7","Quản trị viên lặp hủy hồ sơ",visit,admin,Patch,cancel,valid,400);
        var roomCase=await Admit(false);
        var v=roomCase.visit;
        var path=$"/api/LanKham/{v}/cancel";
        await trace.Call("P06-L1","Hủy lượt sai vai trò",v,cashier,Patch,path,Reason,403);
        await trace.Call("P06-L2","Hủy lượt lý do ngắn",v,doctor,Patch,path,"x",400);
        await trace.Call("P06-L3","Hủy lượt đang chờ bác sĩ",v,doctor,Patch,path,Reason,200,
            ()=>db.LanKhams.AnyAsync(x=>x.Id==v && x.TrangThai=="DA_HUY"));
        await trace.Call("P06-L4","Lặp hủy lượt đã hủy",v,doctor,Patch,path,Reason,409);
        await trace.Call("P06-M1","Mở lại lượt đã hủy",v,doctor,Patch,$"/api/LanKham/{v}/reopen",new {lyDo=Reason},400);

        var orderCase=await Admit(true);
        v=orderCase.visit;
        await trace.Call("P06-L5","Hủy trực tiếp khi đang khám",v,doctor,Patch,$"/api/LanKham/{v}/cancel",Reason,409);
        await trace.Call("P06-H5","Hủy hồ sơ khi đang khám",v,reception,Patch,$"/api/tiepdon/v2/encounters/{orderCase.record}/cancel",valid,400);
        var orderId=await Order(v);
        path=$"/api/bacsi/dvkt/{orderId}";
        await trace.Call("P06-C1","Hủy chỉ định sai vai trò",v,cashier,HttpMethod.Delete,path,null,403);
        await trace.Call("P06-C2","Hủy chỉ định cuối chưa thu",v,doctor,HttpMethod.Delete,path,null,200,
            async ()=>await db.ChiDinhDvkts.AnyAsync(x=>x.Id==orderId && x.TrangThai=="canceled") &&
                !await db.HoaDons.AnyAsync(x=>x.IdLanKham==v && x.LoaiHoaDon=="DVKT" && x.TrangThai!="HUY" && x.TrangThai!="DA_HUY"));
        await trace.Call("P06-C3","Lặp hủy chỉ định",v,doctor,HttpMethod.Delete,path,null,400);

        var pending=await Admit(true);
        v=pending.visit;
        var exam=$"/api/LanKham/{v}";
        using var choose=await doctor.PostAsJsonAsync(exam+"/dich-vu-kham",new {idDichVus=new[]{service}});
        check(choose.IsSuccessStatusCode,"P10 · bác sĩ tạo hóa đơn khám chờ");
        var bill=await db.HoaDons.AsNoTracking().SingleAsync(x=>x.IdLanKham==v && x.LoaiHoaDon=="KHAM");
        await Order(v);
        static string VoidUrl(long billId)=> $"/api/HoaDon/{billId}/huy-phi-kham";
        var voidUrl=VoidUrl(bill.Id);
        var reason=new {lyDo="Thu ngân đã đối chiếu, không thu phí khám mô phỏng"};
        await trace.Call("P10-E","Chặn hủy phí khi đang khám",v,cashier,Patch,voidUrl,reason,409);
        var rx=new DonThuocCreateDto{IdLanKham=v,IdBenhNhan=pending.patient,IdBacSi=doctorId,SoNgayUong=1,
            ChiTiet=[new(){IdThuoc=drug,SoLuong=1,Sang=1,SoNgayUong=1,DonVi="viên",DuongDung="Đường uống",LoaiTen="INN"}]};
        using var prescribed=await doctor.PostAsJsonAsync("/api/DonThuoc",rx);
        check(prescribed.IsSuccessStatusCode,"P10 · đơn thuốc của cùng lượt");
        var rxId=await db.DonThuocs.Where(x=>x.IdLanKham==v).Select(x=>x.Id).SingleAsync();
        using var medicine=await cashier.PostAsJsonAsync("/api/HoaDon/tao-hoa-don-thuoc",new{idDonThuoc=rxId});
        check(medicine.IsSuccessStatusCode,"P10 · lập hóa đơn thuốc chưa thu");
        using var qr=await cashier.PostAsync("/api/Vnpay/CreatePaymentUrl?maHd="+bill.MaHd,null);
        check(qr.IsSuccessStatusCode,"P06 · khởi tạo giao dịch cục bộ, không truy cập đường dẫn thanh toán");
        await trace.Call("P06-K1","Không khám sai vai trò",v,cashier,Put,exam,noExam,403);
        await trace.Call("P06-K2","Không khám khi VNPay còn chờ",v,doctor,Put,exam,noExam,409);
        await trace.Call("P06-K3","Lặp khi VNPay còn chờ",v,doctor,Put,exam,noExam,409);
        await trace.Call("P10-F","Không hủy phí khám khi còn giao dịch",v,cashier,Patch,voidUrl,reason,409);
        var qrCancel="/api/Vnpay/CancelPending/"+bill.MaHd;
        await trace.Call("P10-A","Hủy riêng giao dịch VNPay mô phỏng",v,cashier,Patch,qrCancel,null,200,
            ()=>db.HoaDons.AnyAsync(x=>x.Id==bill.Id && x.TrangThai=="CHO_THANH_TOAN" && x.NgayThanhToan==null));
        async Task<decimal> Revenue() => (await admin.GetFromJsonAsync<JsonObject>(reportUrl))!["totals"]!["revenue"]!.GetValue<decimal>();
        var before=await Revenue();
        await trace.Call("P10-B","Không khám có lý do, ba khoản chưa thu",v,doctor,Put,exam,noExam,200,
            ()=>db.LanKhams.AnyAsync(x=>x.Id==v && x.TrangThai=="DA_KHAM" && x.HuongXuTri=="Không khám"));
        await trace.Call("P10-C","Thu ngân thử hủy VNPay trên hóa đơn chờ thường",v,cashier,Patch,qrCancel,null,409);
        await trace.Call("P10-D","Không phát hành phiếu thu khi chưa nộp tiền",v,cashier,HttpMethod.Get,$"/api/HoaDon/phieu-thu/{bill.Id}?pdf=true",null,409);
        await trace.Call("P10-G","Lặp kết luận Không khám",v,doctor,Put,exam,noExam,400);
        var after=await Revenue();
        var invoices=await db.HoaDons.AsNoTracking().Where(x=>x.IdLanKham==v).OrderBy(x=>x.Id).ToListAsync();
        var rows=new List<object>();
        foreach(var invoice in invoices)
        {
            var wait=await cashier.GetFromJsonAsync<JsonObject>("/api/HoaDon/cho-thanh-toan?page=1&search="+invoice.MaHd);
            var detail=await cashier.GetFromJsonAsync<JsonObject>($"/api/HoaDon/{invoice.Id}");
            var queued=wait!["items"]!.AsArray().Any(i=>i?["maHd"]?.GetValue<string>()==invoice.MaHd);
            var canCancel=detail!["canHuyPhiKham"]!.GetValue<bool>();
            check(canCancel==(invoice.LoaiHoaDon=="KHAM") && queued==(invoice.LoaiHoaDon!="DVKT")
                && detail["canThanhToan"]!.GetValue<bool>()==queued,"P10 · quyền thu, hàng chờ và hủy đúng loại "+invoice.LoaiHoaDon);
            rows.Add(new {kind=invoice.LoaiHoaDon,state=invoice.TrangThai,total=invoice.TongTien,paid=invoice.NgayThanhToan!=null,
                queued,canCancel,canPay=detail!["canThanhToan"]?.GetValue<bool>()});
        }
        await File.WriteAllTextAsync(Path.Combine(output,"no-exam.json"),
            JsonSerializer.Serialize(new {rows,revenueChange=after-before},new JsonSerializerOptions{WriteIndented=true}));
        check(invoices.Count==3 && invoices.All(x=>x.NgayThanhToan==null) &&
            invoices.Any(x=>x.LoaiHoaDon=="DVKT" && x.TrangThai=="HUY") && after==before,"P10 · tách ba khoản, không phát sinh đã thu hoặc tăng báo cáo bác sĩ");
        var rxBill=invoices.Single(x=>x.LoaiHoaDon=="THUOC");
        var labBill=invoices.Single(x=>x.LoaiHoaDon=="DVKT");
        await trace.Call("P10-H","Bác sĩ không được hủy phí khám",v,doctor,Patch,voidUrl,reason,403);
        await trace.Call("P10-I","Chặn lý do rỗng",v,cashier,Patch,voidUrl,new {lyDo="  "},400);
        await trace.Call("P10-J","Chặn lý do vượt độ dài cột SQL",v,cashier,Patch,voidUrl,new {lyDo=new string('x',501)},400);
        await trace.Call("P10-K","Không hủy thuốc bằng thao tác hủy phí khám",v,cashier,Patch,VoidUrl(rxBill.Id),reason,409);
        await trace.Call("P10-L","Không hủy DVKT bằng thao tác hủy phí khám",v,cashier,Patch,VoidUrl(labBill.Id),reason,409);
        await trace.Call("P10-M","Thu ngân hủy riêng phí khám có lý do",v,cashier,Patch,voidUrl,reason,200,
            ()=>db.HoaDons.AnyAsync(x=>x.Id==bill.Id && x.TrangThai=="HUY" && x.NgayThanhToan==null &&
                x.TongTien==bill.TongTien && x.ChiTietHoaDons.Count==1));
        await trace.Call("P10-N","Lặp hủy phiếu",v,cashier,Patch,voidUrl,reason,409);
        await trace.Call("P10-O","Không thu lại hóa đơn đã hủy",v,cashier,Put,$"/api/HoaDon/xac-nhan-thanh-toan/{bill.Id}",cashierId,409);
        await trace.Call("P10-P","Không in phiếu đã hủy",v,cashier,HttpMethod.Get,$"/api/HoaDon/phieu-thu/{bill.Id}?pdf=true",null,409);
        var audit=await db.KhamBenhAuditLogs.AsNoTracking().SingleAsync(x=>x.IdLanKham==v && x.HanhDong=="CANCEL_EXAM_FEE");
        var queue=await cashier.GetFromJsonAsync<JsonObject>("/api/HoaDon/cho-thanh-toan?page=1&search="+bill.MaHd);
        var cancelled=await cashier.GetFromJsonAsync<JsonObject>("/api/HoaDon/ma/"+bill.MaHd);
        var inQueue=queue!["items"]!.AsArray().Any(i=>i?["maHd"]?.GetValue<string>()==bill.MaHd);
        var delta=await Revenue()-before;
        var auditOk=audit.IdNguoiThucHien==cashierId && audit.IdDoiTuong==bill.Id && audit.LyDo==reason.lyDo
            && audit.DuLieuTruoc!.Contains("CHO_THANH_TOAN") && audit.DuLieuSau!.Contains("HUY") && audit.CreatedAt!=default;
        await File.WriteAllTextAsync(Path.Combine(output,"manual-cancel.json"),JsonSerializer.Serialize(new
            { auditOk, audit.CreatedAt, audit.HanhDong, inQueue, revenueChange=delta, cancelled=cancelled!["trangThai"],
              canPay=cancelled["canThanhToan"], canCancel=cancelled["canHuyPhiKham"] },new JsonSerializerOptions{WriteIndented=true}));
        check(auditOk && !inQueue && delta==0 && cancelled["canThanhToan"]!.GetValue<bool>()==false &&
            cancelled["canHuyPhiKham"]!.GetValue<bool>()==false &&
            await db.HoaDons.AnyAsync(x=>x.Id==rxBill.Id && x.TrangThai==rxBill.TrangThai && x.NgayThanhToan==null),
            "P10 · đúng một nhật ký có lý do, người, thời gian, trước/sau. Hết chờ thu khám, giữ thuốc, doanh thu không đổi");
        var rp=exam+"/reopen";
        await trace.Call("P06-M2","Mở lại thiếu lý do",v,doctor,Patch,rp,new {lyDo="  "},400);
        await trace.Call("P06-M3","Mở lại sai vai trò",v,cashier,Patch,rp,new {lyDo=Reason},403);
        await trace.Call("P06-M4","Mở lại có lý do",v,doctor,Patch,rp,new {lyDo=Reason},200,
            ()=>db.LanKhams.AnyAsync(x=>x.Id==v && x.TrangThai=="DANG_KHAM"));
        await trace.Call("P06-M5","Lặp mở lại",v,doctor,Patch,rp,new {lyDo=Reason},409);
        using var again=await doctor.PostAsJsonAsync(exam+"/dich-vu-kham",new {idDichVus=new[]{service}});
        check(again.IsSuccessStatusCode,"P10 · mở lại và chọn dịch vụ mới khi phiếu cũ đã hủy");
        var fresh=await db.HoaDons.AsNoTracking().SingleAsync(x=>x.IdLanKham==v && x.LoaiHoaDon=="KHAM" && x.Id!=bill.Id);
        check(fresh.MaHd!=bill.MaHd && fresh.TrangThai=="CHO_THANH_TOAN" &&
              await db.HoaDons.AnyAsync(x=>x.Id==bill.Id && x.TrangThai=="HUY"),"P10 · mã mới độc lập, không hồi sinh phiếu cũ");
        var cashCase=await Admit(true);
        var id=cashCase.visit;
        using var select=await doctor.PostAsJsonAsync($"/api/LanKham/{id}/dich-vu-kham",new {idDichVus=new[]{service}});
        check(select.IsSuccessStatusCode,"P10 · tạo ca độc lập chỉ có phí khám");
        var cashBill=await db.HoaDons.AsNoTracking().SingleAsync(x=>x.IdLanKham==id);
        await trace.Call("P10-Q","Không khám chỉ có phí khám",id,doctor,Put,$"/api/LanKham/{id}",noExam,200,
            ()=>db.HoaDons.AnyAsync(x=>x.Id==cashBill.Id && x.TrangThai=="CHO_THANH_TOAN" && x.NgayThanhToan==null));
        var cashBefore=await Revenue();
        await trace.Call("P10-R","Thu ngân nhận tiền mô phỏng ở ca độc lập",id,cashier,Put,$"/api/HoaDon/xac-nhan-thanh-toan/{cashBill.Id}",cashierId,200,
            ()=>db.HoaDons.AnyAsync(x=>x.Id==cashBill.Id && x.TrangThai=="DA_THANH_TOAN" && x.NgayThanhToan!=null));
        await trace.Call("P10-S","Chặn hủy sau thu",id,cashier,Patch,VoidUrl(cashBill.Id),reason,409);
        await trace.Call("P10-T","In biên nhận sau thu",id,cashier,HttpMethod.Get,$"/api/HoaDon/phieu-thu/{cashBill.Id}",null,200);
        var cashDelta=await Revenue()-cashBefore;
        check(cashDelta==0 && cashBill.TongTien>0, "P10 · đã thu ở quầy, báo cáo bác sĩ vẫn loại lượt Không khám");
        await File.WriteAllTextAsync(Path.Combine(output,"manual-pay.json"),JsonSerializer.Serialize(new
            {cashBill.TongTien, doctorRevenueChange=cashDelta}));
    }
}
