# Báo cáo chuẩn bị trình diễn ngày 21/12/2026

Nhánh `codex/demo-backend`. Không push hoặc merge. Chỉ thao tác dữ liệu trình diễn trên DACN. Kiểm thử tự động tạo và dọn database tạm theo cơ chế có sẵn.

## File

- `Backend/Clinic.Api/Properties/launchSettings.json` bỏ profile demo-tinh-gon. `appsettings.json` đã đúng nên giữ nguyên.
- `Backend/Clinic.Api/appsettings.Development.json` cấu hình doctor2 (6). DACN xác nhận tài khoản hoạt động, BAC_SI, KHAM_BENH_FULL, quyền sửa bật.
- `Backend/Clinic.Api/Program.cs` ghi cảnh báo khi khởi động. `Backend/Clinic.Api/Controllers/OperationsController.cs` trả tên database.
- `Backend/Clinic.Api/Controllers/ThucHienDVKTController.cs` dùng chung truy vấn đã thu tiền cho Paid và GetPending. Chọn một phòng hoạt động theo ID và một giá mới nhất. Giữ các chặn HTTP 402.
- `Database/Start-Api-DACN.ps1`, `Database/Update-DACN.ps1`, `Database/SqlScripts/2026-12-21_seed_demo_show.sql` khởi động, sao lưu, cập nhật và đặt lại dữ liệu.
- `Tests/ClinicWorkflow.Checks/Program.cs` thêm hai kiểm tra và tùy chọn lưu kết quả trong thư mục build. `Tests/Check-DACN.ps1` kiểm tra trực tiếp bằng mật khẩu nhập ẩn.
- `README.md` cập nhật quy trình, chuẩn bị và giới hạn. `Database/Bao-cao-DACN.md` là báo cáo này.

## Sao lưu và cập nhật

Lần đầu sao lưu hợp lệ tại cùng thư mục với tên DACN_20261221_085048_775.bak. SQL Server trả Msg 1934 do QUOTED_IDENTIFIER khi ALTER TABLE. Script dừng. Đã thêm -I cho sqlcmd và chạy lại. Output lần thành công

```text
C:\Program Files\Microsoft SQL Server\MSSQL16.SQLEXPRESS\MSSQL\Backup\DACN_20261221_085056_929.bak
Processed 4704 pages for database 'DACN', file 'DACN' on file 1.
Processed 1 pages for database 'DACN', file 'DACN_log' on file 1.
BACKUP DATABASE successfully processed 4705 pages in 0.106 seconds (346.711 MB/sec).
The backup set on file 1 is valid.
OK 2026-12-19_bieu_mau.sql

(8 rows affected)
OK 2026-12-19_chinh_sach.sql
name columns_added
---- -------------
chi_dinh_dvkt bac_si_chi_dinh_id, chan_doan_chi_dinh
chi_tiet_don_thuoc duong_dung, ham_luong_ke, hoat_chat_ke, loai_ten, ten_thuoc_ke
don_thuoc can_nang_ke, lien_he_ke, ma_bao_hiem, ma_don_in, nguoi_dua_tre
dvkt_ket_qua bac_si_doc_id, dan_do_ct, di_ung_ct, ket_luan_ct, lan_chup, mau_ket_qua, nguoi_nhap_id, nhap_luc, xac_nhan_luc
chinh_sach
----------
8
chinh_sach_lich_su
------------------
0
```

## Seed và kiểm tra

Hai lần chạy giữ nguyên ID. Lần đầu lúc 08:53:05.663. Output lần hai

```text
Changed database context to 'DACN'.
code patient record trang_thai visit id_phong
---- ------- ------ ---------- ----- --------
DEMO-SHOW-A 51353 84292 CHO_KHAM 84296 2
DEMO-SHOW-B 51354 84293 DANG_KHAM 84297 2
DEMO-SHOW-C 51355 84294 DA_TIEP_DON NULL NULL
seeded ct_order ktv invoice paid
------ -------- --- ------- ----
2026-12-21 08:53:19.033 20195 50012 63469 180000.00
```

SQL xác nhận A thuộc PK02 của doctor1. B có bác sĩ khám 5, chỉ định done, hóa đơn DA_THANH_TOAN, CT approved, người nhập 50012, người đọc 6 và xac_nhan_luc NULL. C có hồ sơ mở trong ngày tại khu 2, quầy 1.

```text
warn: Clinic.Api[0]
      Đang dùng database: lpc:.\SQLEXPRESS/DACN
GET https://localhost:7007/api/operations/health
{"status":"online","database":"DACN","serverTime":"2026-12-21T08:55:01.8877642+07:00","realtime":true,"locale":"vi-VN","timeZone":"Asia/Ho_Chi_Minh"}
```

- `dotnet build Backend/Clinic.Api -p:NuGetAudit=false` thành công, 0 lỗi. Lần biên dịch đầy đủ có cảnh báo compiler.
- `dotnet run --project Tests/ClinicWorkflow.Checks -p:NuGetAudit=false -- --local-results` đạt 295/295. Hai migration chạy hai lần trong môi trường cô lập. Không có kỳ vọng cũ yêu cầu hiển thị chỉ định chưa thu. Hai kiểm tra mới xác nhận 0 dòng trước thu và 1 dòng sau thu. Đã sửa lỗi dịch LINQ phát hiện ở lần thử đầu. Sau kiểm thử, số database DACN_E2E_* bằng 0.
- Chưa có mật khẩu để đăng nhập thật. Chưa xác nhận qua HTTP cho A, B và C. Đã kiểm tra cú pháp, health và truy vấn lấy ID của `Tests/Check-DACN.ps1`. Chạy script này sau seed và khởi động API để kiểm tra doctor1, doctor2, recep1.
- ReceptionBootstrap cảnh báo về BR01. Truy vấn kiểm tra phát hiện một nhóm trùng hồ sơ hoạt động theo bệnh nhân và ngày. Chỉ mục UX_ho_so_benh_an_bn_day_active chưa tồn tại. Đã giữ nguyên dữ liệu cũ. Controller vẫn có kiểm tra hồ sơ đang mở.

## 33 database khác trên instance, giữ nguyên

```text
master
tempdb
model
msdb
DSS_AirQuality
QuanLyDatVeMayBay
Movie_Recommendation
HappyTripDB
DatVe_SuKien
KanbanDb
WebsiteServiceEcommerceDb
NgocAnhPhuThinhIceDb
QuanLyKhoCafeDb
HotelManagementDev
HotelManagementTest
DBTrungTam
DBDuAnDemo
LAB1_MaHoaCoDien
LAB2_MaHoaHienDai
LAB3_MaHoaKhoaCongKhai
BookGuardAuditSecure
LAB4_DHSocket
DACN_COPY_TINHGON_20261204
DACN_V13_TEST
DACN_DATN_DEMO_20261208
DACN_DATN_DEMO_20261208_163000
DACN_DATN_DEMO_20261208_163500
LAB5_HamBam
DACN_DATN_DEMO_20261209_011351
DACN_DATN_DEMO_20261210_103000
DACN_DATN_DEMO_20261210_191500
DACN_DATN_DEMO_20261210_193000
DACN_V75_DEMO_CT01
```
