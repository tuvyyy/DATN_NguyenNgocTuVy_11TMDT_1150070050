# Báo cáo chuẩn bị trình diễn ngày 21/12/2026

## Cập nhật ca kê đơn trên nhánh `codex/demo-cases`

Ngày 21/12/2026, nhánh tạo từ `main` tại `cca7a5d`. Các lần ghi dữ liệu trình diễn chỉ dùng `lpc:.\SQLEXPRESS/DACN`. Không sửa Frontend. Giữ nguyên tên thuốc, hạn dùng, trạng thái hoạt động và tồn kho.

### Bản sao lưu

Thư mục `C:\Program Files\Microsoft SQL Server\MSSQL16.SQLEXPRESS\MSSQL\Backup`. Trước mỗi lần chạy, SQL Server đã thực hiện `BACKUP DATABASE [DACN] WITH COPY_ONLY, CHECKSUM` và xác nhận `The backup set on file 1 is valid.` qua `RESTORE VERIFYONLY WITH CHECKSUM`.

| Trước thao tác | Tệp |
| --- | --- |
| Chuẩn hóa lần 1 | `DACN_20261221_113505_091.bak` |
| Seed lần 1 | `DACN_20261221_113505_690.bak` |
| Chuẩn hóa lần 2 | `DACN_20261221_113518_498.bak` |
| Seed lần 2 | `DACN_20261221_113519_115.bak` |

### Số dòng tác động

| Bảng | Xóa lần 1 | Cập nhật lần 1 | Thêm lần 1 | Lần 2 |
| --- | ---: | ---: | ---: | --- |
| thuoc | 0 | 35 | 0 | 0 |
| thuoc_lieu_chuan | 9 | 10 | 25 | 0 |
| tuong_tac_thuoc | 17 | 4 | 1 | 0 |
| chong_chi_dinh_benh_thuoc | 16 | 4 | 14 | 0 |
| benh_nhan_di_ung_thuoc | 0 | 0 | 2 | 0 |
| benh_nhan | 0 | 3 | 0 | Cập nhật 3 |
| ho_so_benh_an | 0 | 3 | 0 | Cập nhật 3 |
| lan_kham | 0 | 2 | 0 | Cập nhật 2 |
| chi_dinh_dvkt | 0 | 1 | 0 | Cập nhật 1 |
| hoa_don | 0 | 1 | 0 | Cập nhật 1 |
| chi_tiet_hoa_don | 0 | 1 | 0 | Cập nhật 1 |
| dvkt_ket_qua | 0 | 1 | 0 | Cập nhật 1 |

Số cập nhật seed tính cả dòng được gán lại giá trị cũ. Seed giữ ID A/B/C, đặt lại ngày và trạng thái, xóa chẩn đoán chính đã chọn trên hai lượt demo để không mang lỗi chống chỉ định sang lần tập sau. A và B mỗi người có đúng một dòng Penicillin với ghi chú “Nổi mề đay khi dùng Penicillin”.

Đã đối chiếu 33/33 thuốc hoạt động có hoạt chất và hàm lượng, 35/35 thuốc có một dòng ngưỡng. Còn 5 cặp tương tác. B003, B004 và B005 mỗi mã có ba ID. Đã áp dụng cùng quy tắc cho mọi ID tương ứng, tổng cộng 18 dòng chống chỉ định.

### Kiểm thử

- Build `Tests/ClinicWorkflow.Checks` cùng backend bằng cấu hình `DemoCases` đạt 0 lỗi. Giữ nguyên tiến trình API có sẵn trên cổng 7007. Health trả DACN. Cần khởi động lại bằng `Database/Start-Api-DACN.ps1` để tiến trình này nạp mã mới.
- Bộ mặc định `ClinicWorkflow.Checks --local-results` đạt **306/306**, gồm HTTP POST `/api/DonThuoc/check` cho tám tình huống, bệnh không tồn tại, bệnh đã lưu và GET `/api/thuoc` có ngày hết hạn. Không còn database DACN_E2E_* sau kiểm thử. Không xóa database có sẵn.
- **HTTP trực tiếp trên DACN chưa chạy** vì không có token bác sĩ. Đã chạy `ValidateFull` chỉ đọc trên DACN với DEMO-SHOW-B. Bảng ghi kết quả HTTP trên database kiểm thử cô lập và số lỗi, cảnh báo thực tế của validator trên DACN. Cột isSafe lấy từ phản hồi HTTP cô lập.

| Ca | Thuốc kiểm tra trên DACN | HTTP cô lập | isSafe | errors DACN | warnings DACN |
| --- | --- | --- | --- | ---: | ---: |
| Hợp lệ | Cetirizine 10mg + Vitamin C 500mg | Đạt | true | 0 | 0 |
| Trùng hoạt chất | Vitamin C 100mg + Vitamin C 500mg | Đạt | false | 1 | 0 |
| Tương tác mức 3 | Ciprofloxacin + Azithromycin | Đạt | false | 1 | 0 |
| Tương tác mức 2 | Ciprofloxacin + Calcium D3 | Đạt | true | 0 | 1 |
| Vượt liều | Ibuprofen 400mg, 4 viên | Đạt | true | 0 | 1 |
| Dị ứng | Penicillin | Đạt | false | 1 | 0 |
| Chống chỉ định | B003, Ibuprofen ID 10 và 36 thử riêng với từng ID bệnh 4, 9, 14 | Đạt | false | 1 | 0 |
| Hết hạn | Amoxicillin 500mg ID 2, hạn 30/06/2026 | Đạt | false | 1 | 0 |

Cetirizine và Tramadol không còn báo trùng hoạt chất. Để lặp lại sau khi seed, chạy lệnh sau. Nếu phiên đã có biến môi trường `CLINIC_DEMO_DOCTOR_TOKEN`, chương trình kiểm tra thêm HTTP trên localhost:7007 và so sánh với validator. Không ghi token vào mã nguồn hoặc báo cáo.

```powershell
dotnet build Tests/ClinicWorkflow.Checks -c DemoCases -p:NuGetAudit=false
dotnet Tests/ClinicWorkflow.Checks/bin/DemoCases/net8.0/ClinicWorkflow.Checks.dll --dacn-prescriptions
```

### Giả định của dữ liệu mẫu

Các ngưỡng chỉ phục vụ demo, chưa được thẩm định để kê đơn thực tế. Danh mục không có thông tin lô để xác định quy cách của Paracetamol, Paracetamol-Codein, B1-B6-B12, Calcium D3 và Vitamin D3. Script ghi rõ quy cách giả lập trong ghi chú liều, giả định Penicillin V đường uống và insulin người. Insulin đổi đơn vị từ viên sang IU. Ngưỡng 0 tắt kiểm tra theo số viên với insulin và morphin tiêm đã ngừng hoạt động.

- Quy tắc mức 3 dựa trên cảnh báo QT của [ciprofloxacin](https://www.dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=c08b37c3-5f01-47ed-9508-02813bbd008b) và [azithromycin](https://www.accessdata.fda.gov/drugsatfda_docs/label/2026/050733s052lbl.pdf). Cảnh báo canxi phân biệt ciprofloxacin trước ít nhất 2 giờ hoặc sau ít nhất 6 giờ theo nhãn ciprofloxacin.
- Đối chiếu ngưỡng mẫu với [ibuprofen](https://www.nhs.uk/medicines/ibuprofen-for-adults/), [azithromycin](https://www.nhs.uk/medicines/azithromycin/how-and-when-to-take-azithromycin/), [gliclazide](https://www.medicines.org.uk/emc/product/1150/smpc) và quy cách [Calcium D3](https://www.medicines.org.uk/emc/medicine/448/spc).
- Quy tắc chặn toàn bộ B005 và B004 theo yêu cầu demo đơn giản hóa điều kiện trên nhãn [metformin](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=ed6e6f87-ddd7-4c9d-a263-47154d3a9478) và [codeine](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=62a8b12a-e078-daa1-e063-6294a90a3a28). Mô hình hiện chưa phân biệt mức suy thận hoặc mức độ hen và điều kiện theo dõi.

## Đợt chuẩn bị ban đầu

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

## Hợp nhất phòng khám ngày 21/12/2026

Đã sao lưu DACN vào `DACN_20261221_114839_272.bak` trong thư mục backup của SQL Server và kiểm tra thành công bằng RESTORE VERIFYONLY trước khi chạy `SqlScripts/2026-12-21_hop_nhat_phong_kham.sql`.

- Ngừng 11 mã trùng trong 10 nhóm cùng khu. Danh sách phân quyền còn 18 phòng hoạt động, 18 tên riêng. Giữ PK02 cho Ngoại thần kinh và PK014 cho Dinh dưỡng.
- Đã có đủ phân công tương ứng ở phòng giữ lại. Xóa 13 liên kết phân công dư. Không sửa lịch hẹn, lượt khám hoặc nhật ký. Giữ 2.688 lượt đã khám ở PK001 và PK003. Không có lượt đang mở tại phòng ngừng dùng.
- Chuyển liên kết phòng cho 13 dịch vụ và 13 dòng giá theo chuyên khoa, giữ nguyên đơn giá. Cả 18 phòng còn hoạt động đều có dịch vụ kèm giá. DV15 Ngoại Tiết Niệu vẫn liên kết với PK15 đã ngừng dùng vì chưa có phòng Ngoại Tiết Niệu tương ứng.

## Cập nhật phạm vi bác sĩ và hàng chờ ngày 21/12/2026

Dùng `SqlScripts/2026-12-21_gop_phong_trung.sql` thay cho script hợp nhất trước đó. Điểm thay đổi là giữ PK003 thay vì PK03. Trước khi chạy, PK003 có 24 lượt đã khám, PK03 có 3 lượt chờ. Chín nhóm khác đã được hợp nhất đúng mã đích ở lần trước.

Đã sao lưu DACN bằng COPY_ONLY, CHECKSUM và chạy RESTORE VERIFYONLY thành công trước từng thao tác trong thư mục backup của SQL Server.

| Thao tác | Tệp sao lưu |
| --- | --- |
| Gộp phòng | `DACN_20261221_115438_951.bak` |
| Kiểm tra chạy lại | `DACN_20261221_115443_474.bak` |
| Seed A/B/C | `DACN_20261221_115443_762.bak` |

Số dòng chuyển trong lần chạy đầu của script mới

| Chuyên khoa | Giữ | Tắt | Lượt chuyển | Bác sĩ gán lại |
| --- | --- | --- | ---: | ---: |
| Da Liễu | PK07 | PK006 | 0 | 0 |
| Dinh Dưỡng | PK014 | PK15 | 0 | 0 |
| Hô Hấp | PK11 | PK008 | 0 | 0 |
| Ngoại thần kinh | PK02 | PK001 | 0 | 0 |
| Nhi | PK13 | PK011 | 0 | 0 |
| Răng Hàm Mặt | PK04 | PK005 | 0 | 0 |
| Sản Phụ khoa | PK05 | PK06, PK010 | 0 | 0 |
| Tai Mũi Họng | PK003 | PK03 | 3 | 1 |
| Tiêu Hóa | PK12 | PK009 | 0 | 0 |
| Tim Mạch | PK10 | PK007 | 0 | 0 |

- `phong_kham` bật 1, tắt 1. `lan_kham` chuyển 3. `bac_si_phong` thêm 1, bỏ 1. `dat_lich` chuyển 0. `dich_vu` và `dich_vu_gia` mỗi bảng chuyển 2 liên kết, không đổi tiền. Cả 10 phòng đích đều có giá hiện hành. Lần chạy lại tác động 0 dòng ở tất cả bảng.
- Không xóa phòng hay đổi lịch sử. PK001 giữ 2.664 lượt đã khám, PK003 giữ 24 lượt đã khám và nhận 3 lượt chờ. Giữ nguyên `kham_benh_audit_logs`. `dvkt_phong` tham chiếu phòng thực hiện. Không có `nguoi_dung.id_phong`. Không có API tạo/sửa phòng khám trong backend hiện tại để bổ sung HTTP 409.
- Truy vấn nhóm theo `id_khu_tiep_don, LOWER(ten_phong)` với `hoat_dong=1` và `HAVING COUNT(*) > 1` trả **0 nhóm**. Không còn phân công tại 11 mã tắt.
- Sau seed, DEMO-SHOW-A/B ở PK02. Lượt 84298, hồ sơ HS-20261221-000001 vẫn CHO_KHAM tại PK014. Doctor1 có cả hai phòng. SQL đối chiếu tại thời điểm kiểm tra ghi nhận PK014 có 2 lượt chờ, PK02 có 1.
- Màn bác sĩ kiểm tra lại phạm vi khi bấm Làm mới hoặc quay lại tab, gộp sự kiện trong 350 ms. Nếu phòng còn hợp lệ thì giữ lựa chọn. Khi phòng bị thu hồi, chuyển sang phòng hợp lệ đầu tiên và đóng hồ sơ cũ. Số chờ lấy từ API cho-kham hiện có.

### Kết quả kiểm thử sau gộp

- Jest CRA đạt 105/105 trong 17 bộ. ESLint BacSi.jsx đạt với `--max-warnings 0`. CRA production build thành công với cảnh báo.
- Mô phỏng React bằng jsdom với API giả lập đạt các tình huống phòng mặc định cũ, số chờ, đổi phòng thủ công, làm mới, gộp focus và visibilitychange, thu hồi phòng kèm toast, mất toàn bộ phòng và cấp lại. Chưa kiểm tra bằng phiên đăng nhập thật của doctor1.
- `ClinicWorkflow.Checks --local-results` đạt 306/306. Không còn DACN_E2E_* sau kiểm thử. `--dacn-prescriptions` đạt 14/14 lần đối chiếu validator trên DACN, gồm cả hai hàm lượng Ibuprofen cho ba ID bệnh B003. Không có token để đối chiếu thêm HTTP trên DACN.
