USE [DACN];
SET QUOTED_IDENTIFIER ON;
SET XACT_ABORT ON;
SET NOCOUNT ON;
SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;
BEGIN TRANSACTION;
DECLARE @now datetime=GETDATE(), @room int, @area int, @counter int, @ct int,
        @price decimal(18,2), @tech bigint, @techName nvarchar(255);
SELECT TOP (1) @room=p.id,@area=p.id_khu_tiep_don,@counter=q.id
FROM dbo.bac_si_phong b JOIN dbo.phong_kham p ON p.id=b.id_phong
JOIN dbo.quay_tiep_don q ON q.id_khu_tiep_don=p.id_khu_tiep_don AND q.hoat_dong=1
WHERE b.id_bac_si=5 AND p.hoat_dong=1 ORDER BY p.id,q.id;
SELECT TOP (1) @ct=d.id,@price=g.don_gia FROM dbo.dvkt d
JOIN dbo.dvkt_gia g ON g.id_dvkt=d.id
WHERE d.ma_dvkt='CDHA-CT-SO' AND d.hoat_dong=1 AND g.tu_ngay<=@now
AND (g.den_ngay IS NULL OR g.den_ngay>=CAST(@now AS date)) ORDER BY g.tu_ngay DESC,g.id DESC;
-- Kỹ thuật viên của ca B là doctor1, đúng tài khoản của nút đăng nhập nhanh "Kỹ thuật viên".
SELECT TOP (1) @tech=n.id,@techName=n.ho_ten FROM dbo.nguoi_dung n
JOIN dbo.nguoi_dung_vai_tro r ON r.id_nguoi_dung=n.id JOIN dbo.vai_tro v ON v.id=r.id_vai_tro
WHERE n.hoat_dong=1 AND v.ten='KY_THUAT_VIEN' AND n.id=5;
IF @room IS NULL OR @price IS NULL OR @tech IS NULL
    THROW 51001,'Missing room, CT price or technician',1;

-- Để các mốc tăng dần và cùng ngày ngay cả khi chạy sát nửa đêm.
DECLARE @midnight datetime=CONVERT(date,@now), @start datetime=DATEADD(minute,-4,@now);
IF @start<@midnight SET @start=@midnight;
DECLARE @reason nvarchar(100)=N'Đau đầu kéo dài, kèm buồn nôn';
DECLARE @cases TABLE(
    code varchar(30) PRIMARY KEY, state varchar(20), patient bigint, record bigint,
    phone char(10) UNIQUE, identityNo char(12) UNIQUE, street nvarchar(100)
);
INSERT @cases(code,state,phone,identityNo,street) VALUES
('DEMO-SHOW-A','CHO_KHAM',   '0900000001','079090000001',N'12 Đường Lê Lợi'),
('DEMO-SHOW-B','DANG_KHAM',  '0900000002','079090000002',N'24 Đường Lê Lợi'),
('DEMO-SHOW-C','DA_TIEP_DON','0900000003','079090000003',N'36 Đường Lê Lợi');

IF EXISTS (SELECT 1 FROM dbo.benh_nhan b JOIN @cases s
    ON b.cccd=s.identityNo OR b.so_dien_thoai=s.phone WHERE b.ma_bn<>s.code)
    THROW 51008,'Demo identity or phone already assigned to another patient',1;

INSERT dbo.benh_nhan(ma_bn,ho_ten,ngay_sinh,gioi_tinh,created_at)
SELECT code,N'Bệnh nhân trình diễn '+RIGHT(code,1),'19900101',N'Nam',@now FROM @cases
WHERE NOT EXISTS(SELECT 1 FROM dbo.benh_nhan WHERE ma_bn=code);
UPDATE s SET patient=b.id FROM @cases s JOIN dbo.benh_nhan b ON b.ma_bn=s.code;
-- 1: ca B vào thẳng màn hình bác sĩ (CT đã xác nhận và gửi, nội dung khám điền sẵn), demo chỉ cần một vai.
-- 0: ca B dừng ở bước chờ bác sĩ đọc CT xác nhận, dùng khi muốn trình diễn đủ các vai.
DECLARE @bReady bit=1;
DECLARE @bDisease bigint=(SELECT TOP(1) id FROM dbo.benh WHERE ten=N'Đau nửa đầu' ORDER BY id);
IF @bReady=1 AND @bDisease IS NULL THROW 51012,'Missing sample disease',1;
DECLARE @penicillin bigint=(SELECT id FROM dbo.thuoc WHERE ten=N'Penicillin' AND hoat_dong=1);
IF @penicillin IS NULL THROW 51007,'Missing active Penicillin',1;
DECLARE @allergy nvarchar(100)=N'Nổi mề đay khi dùng Penicillin';
UPDATE d SET ghi_chu=@allergy
FROM dbo.benh_nhan_di_ung_thuoc d JOIN @cases s ON s.patient=d.id_benh_nhan
WHERE s.code IN ('DEMO-SHOW-A','DEMO-SHOW-B') AND d.id_thuoc=@penicillin
AND ISNULL(d.ghi_chu,N'')<>@allergy;
DECLARE @changedAllergies int=@@ROWCOUNT;
INSERT dbo.benh_nhan_di_ung_thuoc(id_benh_nhan,id_thuoc,ghi_chu)
SELECT patient,@penicillin,@allergy FROM @cases s
WHERE code IN ('DEMO-SHOW-A','DEMO-SHOW-B') AND NOT EXISTS
    (SELECT 1 FROM dbo.benh_nhan_di_ung_thuoc WHERE id_benh_nhan=s.patient AND id_thuoc=@penicillin);
SELECT @changedAllergies AS allergies_updated,@@ROWCOUNT AS allergies_inserted;

-- ward.json: 7948, province.json: 12. Quận 1 là trường địa chỉ cũ của form.
UPDATE b SET created_at=@start,updated_at=@now,ngay_sinh='19900101',
    so_dien_thoai=s.phone,cccd=s.identityNo,dia_chi_duong=s.street,
    dia_chi_xa=N'Phường Bến Thành',dia_chi_huyen=N'Quận 1',dia_chi_tinh=N'Hồ Chí Minh'
FROM dbo.benh_nhan b JOIN @cases s ON s.patient=b.id;

INSERT dbo.ho_so_benh_an(ma_hs,id_benh_nhan,ngay_tao,trang_thai,id_nguoi_tao)
SELECT code,patient,@now,state,8 FROM @cases WHERE NOT EXISTS(SELECT 1 FROM dbo.ho_so_benh_an WHERE ma_hs=code);
UPDATE s SET record=h.id FROM @cases s JOIN dbo.ho_so_benh_an h ON h.ma_hs=s.code AND h.id_benh_nhan=s.patient;
IF EXISTS(SELECT 1 FROM @cases WHERE record IS NULL) THROW 51002,'Record code collision',1;
-- TiepDonV2Controller.DeserializeEncounterMeta đọc cả hồ sơ chưa có lượt khám.
UPDATE h SET ngay_tao=@start,trang_thai=s.state,id_khu_tiep_don=@area,id_quay_tiep_don=@counter,
    id_nguoi_tao=8,UpdatedAt=@now,ghi_chu=N'[RECEPTION_META]'+(
        SELECT k.id AS [receptionArea.idKhu],k.ma_khu AS [receptionArea.maKhu],
            k.ten_khu AS [receptionArea.tenKhu],q.id AS [receptionArea.idQuay],
            q.ma_quay AS [receptionArea.maQuay],q.ten_quay AS [receptionArea.tenQuay],
            N'Trực tiếp' AS sourceType,N'Khám mới' AS visitType,@reason AS reasonForVisit,
            N'Thường' AS priority,N'Tự phí' AS paymentObject,
            CASE WHEN s.code IN ('DEMO-SHOW-A','DEMO-SHOW-B') THEN @allergy END AS [quickScreening.diUngThuoc],
            JSON_QUERY(N'[]') AS [quickScreening.trieuChungNguyHiem]
        FROM dbo.khu_tiep_don k JOIN dbo.quay_tiep_don q ON q.id_khu_tiep_don=k.id
        WHERE k.id=@area AND q.id=@counter FOR JSON PATH, WITHOUT_ARRAY_WRAPPER)
FROM dbo.ho_so_benh_an h JOIN @cases s ON s.record=h.id;

INSERT dbo.lan_kham(id_ho_so,id_benh_nhan,trang_thai)
SELECT record,patient,state FROM @cases WHERE state<>'DA_TIEP_DON'
AND NOT EXISTS(SELECT 1 FROM dbo.lan_kham WHERE id_ho_so=record);
UPDATE l SET id_phong=@room,id_bac_si=CASE WHEN state='DANG_KHAM' THEN 5 END,
    id_tiep_don=8,trang_thai=state,created_at=@start,updated_at=@now,ly_do=@reason,
    thoi_gian_bat_dau=CASE WHEN state='DANG_KHAM' THEN @now END,thoi_gian_ket_thuc=NULL,
    id_benh=NULL,chan_doan_cuoi=NULL,ket_qua_kham=NULL,huong_xu_tri=NULL
FROM dbo.lan_kham l JOIN @cases s ON s.record=l.id_ho_so AND s.patient=l.id_benh_nhan
WHERE state<>'DA_TIEP_DON';
IF @@ROWCOUNT<>2 THROW 51003,'Expected exactly two demo visits',1;

-- Dọn dữ liệu phát sinh từ lần tập trước để A và B trở về đúng điểm bắt đầu. Chỉ đụng hai lượt khám mẫu.
DECLARE @old TABLE(visit bigint PRIMARY KEY);
INSERT @old SELECT l.id FROM dbo.lan_kham l JOIN @cases s ON s.record=l.id_ho_so AND s.patient=l.id_benh_nhan
WHERE s.code IN ('DEMO-SHOW-A','DEMO-SHOW-B');
IF EXISTS(SELECT 1 FROM dbo.hoa_don h JOIN @old o ON o.visit=h.id_lan_kham
    JOIN dbo.doan_kham d ON d.id_hoa_don_tong=h.id) THROW 51011,'Demo invoice belongs to a corporate booking',1;
DELETE t FROM dbo.dvkt_ket_qua_chi_tiet t JOIN dbo.dvkt_ket_qua q ON q.id=t.id_ket_qua
    JOIN dbo.chi_dinh_dvkt c ON c.id=q.id_chi_dinh_dvkt JOIN @old o ON o.visit=c.id_lan_kham;
DELETE q FROM dbo.dvkt_ket_qua q JOIN dbo.chi_dinh_dvkt c ON c.id=q.id_chi_dinh_dvkt JOIN @old o ON o.visit=c.id_lan_kham;
DELETE g FROM dbo.dvkt_thuc_hien_log g JOIN dbo.chi_dinh_dvkt c ON c.id=g.id_chi_dinh_dvkt JOIN @old o ON o.visit=c.id_lan_kham;
DELETE c FROM dbo.chi_dinh_dvkt c JOIN @old o ON o.visit=c.id_lan_kham;
DELETE t FROM dbo.chi_tiet_don_thuoc t JOIN dbo.don_thuoc d ON d.id=t.id_don_thuoc JOIN @old o ON o.visit=d.id_lan_kham;
DELETE d FROM dbo.don_thuoc d JOIN @old o ON o.visit=d.id_lan_kham;
DELETE t FROM dbo.chi_tiet_hoa_don t JOIN dbo.hoa_don h ON h.id=t.id_hoa_don JOIN @old o ON o.visit=h.id_lan_kham;
DELETE h FROM dbo.hoa_don h JOIN @old o ON o.visit=h.id_lan_kham;
DELETE d FROM dbo.lan_kham_dich_vu d JOIN @old o ON o.visit=d.id_lan_kham;
DELETE d FROM dbo.lan_kham_benh_kem_theo d JOIN @old o ON o.visit=d.id_lan_kham;
DELETE g FROM dbo.giay_ket_luan_kham g JOIN @old o ON o.visit=g.id_lan_kham;
DELETE g FROM dbo.giay_hen_kham_lai g JOIN @old o ON o.visit=g.id_lan_kham;
UPDATE l SET chan_doan_so_bo=NULL,benh_kem_theo=NULL,ghi_chu=NULL FROM dbo.lan_kham l JOIN @old o ON o.visit=l.id;
UPDATE h SET chan_doan=NULL FROM dbo.ho_so_benh_an h JOIN @cases s ON s.record=h.id;

DECLARE @demoVisits TABLE(record bigint PRIMARY KEY, visit bigint UNIQUE, vital bigint);
INSERT @demoVisits(record,visit,vital)
SELECT s.record,l.id,sh.Id
FROM @cases s JOIN dbo.lan_kham l ON l.id_ho_so=s.record AND l.id_benh_nhan=s.patient
OUTER APPLY (SELECT TOP (1) v.Id FROM dbo.SinhHieu v WHERE v.IdLanKham=l.id ORDER BY v.Id) sh
WHERE s.code IN ('DEMO-SHOW-A','DEMO-SHOW-B');

-- Dùng lại lần đo đầu tiên khi seed lại, không thêm bản đo trùng.
DECLARE @measured datetime=DATEADD(minute,2,@start);
DECLARE @newVitals TABLE(visit bigint PRIMARY KEY,vital bigint);
INSERT dbo.SinhHieu(IdLanKham,NhietDo,HuyetApTamThu,HuyetApTamTruong,NhipTim,NhipTho,SpO2,CanNang,ChieuCao,ThoiGianDo)
OUTPUT inserted.IdLanKham,inserted.Id INTO @newVitals
SELECT visit,36.8,120,80,75,18,98,65,170,@measured FROM @demoVisits WHERE vital IS NULL;
UPDATE v SET NhietDo=36.8,HuyetApTamThu=120,HuyetApTamTruong=80,NhipTim=75,
    NhipTho=18,SpO2=98,CanNang=65,ChieuCao=170,ThoiGianDo=@measured
FROM dbo.SinhHieu v JOIN @demoVisits d ON d.vital=v.Id;
UPDATE d SET vital=n.vital FROM @demoVisits d JOIN @newVitals n ON n.visit=d.visit;
UPDATE l SET IdSinhHieu=d.vital FROM dbo.lan_kham l JOIN @demoVisits d ON d.visit=l.id
WHERE d.vital IS NOT NULL;
IF @@ROWCOUNT<>2 THROW 51009,'Expected initial vital signs for A and B',1;

DELETE t FROM dbo.tiepdon_trangthai_logs t JOIN @cases s ON s.record=t.id_ho_so;
-- C chỉ có một mốc tạo hồ sơ. A/B theo hai bước của SaveEncounter.
INSERT dbo.tiepdon_trangthai_logs(id_ho_so,from_trang_thai,to_trang_thai,action,note,id_nguoi_dung,created_at,metadata)
SELECT s.record,NULL,CASE WHEN s.code='DEMO-SHOW-C' THEN 'DA_TIEP_DON' ELSE 'MOI_TAO' END,
    'ENCOUNTER_CREATED',N'Tạo hồ sơ lượt khám mới từ tiếp đón.',8,@start,NULL FROM @cases s
UNION ALL
SELECT record,'MOI_TAO','DA_TIEP_DON','RECEPTION_COMPLETED',N'Hoàn tất nhập thông tin tiếp đón.',
    8,DATEADD(minute,1,@start),NULL FROM @demoVisits
UNION ALL
SELECT d.record,'DA_TIEP_DON','DA_TIEP_DON','VITALS_CAPTURED',N'Nhập sinh hiệu ban đầu tại quầy tiếp đón.',
    8,@measured,(SELECT v.NhietDo,v.NhipTim,v.SpO2,v.HuyetApTamThu,v.HuyetApTamTruong
        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER)
FROM @demoVisits d JOIN dbo.SinhHieu v ON v.Id=d.vital
UNION ALL
SELECT d.record,'DA_TIEP_DON','CHO_KHAM','QUEUE_ROOM_ASSIGNED',N'Chuyển đến '+p.ten_phong+N'.',
    8,DATEADD(minute,3,@start),(SELECT d.visit AS idLanKham,p.id AS idPhong,p.ten_phong AS tenPhong
        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER)
FROM @demoVisits d JOIN dbo.phong_kham p ON p.id=@room
UNION ALL
SELECT record,'CHO_KHAM','DANG_KHAM','DOCTOR_START_EXAM',N'Bác sĩ bắt đầu khám.',
    5,DATEADD(minute,4,@start),NULL FROM @cases WHERE code='DEMO-SHOW-B';
IF @@ROWCOUNT<>10 THROW 51010,'Unexpected demo timeline',1;

DECLARE @patient bigint,@visit bigint,@bill bigint,@orderId bigint;
SELECT @patient=patient,@visit=l.id FROM @cases s JOIN dbo.lan_kham l ON l.id_ho_so=s.record WHERE code='DEMO-SHOW-B';
IF NOT EXISTS(SELECT 1 FROM dbo.chi_dinh_dvkt WHERE id_lan_kham=@visit AND id_dvkt=@ct)
    INSERT dbo.chi_dinh_dvkt(id_lan_kham,id_dvkt) VALUES(@visit,@ct);
UPDATE dbo.chi_dinh_dvkt SET @orderId=id,so_luong=1,trang_thai='done',created_at=@now,
    bac_si_chi_dinh_id=5,chan_doan_chi_dinh=N'Đau đầu kéo dài, loại trừ tổn thương nội sọ',ghi_chu=N'Chụp CT sọ não không tiêm thuốc cản quang',
    id_nguoi_thuc_hien=@tech,nhan_luc=@now,hoan_thanh_luc=@now,
    bac_si_da_doc_ket_qua=0,bac_si_doc_ket_qua_luc=NULL,id_bac_si_doc_ket_qua=NULL
WHERE id_lan_kham=@visit AND id_dvkt=@ct;
IF @@ROWCOUNT<>1 THROW 51004,'Ambiguous CT order',1;

IF NOT EXISTS(SELECT 1 FROM dbo.hoa_don WHERE ma_hd='DEMO-SHOW-B')
    INSERT dbo.hoa_don(ma_hd,id_benh_nhan,id_lan_kham) VALUES('DEMO-SHOW-B',@patient,@visit);
UPDATE dbo.hoa_don SET @bill=id,id_thu_ngan=10005,loai_hoa_don='DVKT',hinh_thuc_tt='TIEN_MAT',
    tong_tien_truoc=@price,tong_tien=@price,giam_gia=0,thue_vat=0,trang_thai='DA_THANH_TOAN',
    ngay_tao=@now,ngay_thanh_toan=@now
WHERE ma_hd='DEMO-SHOW-B' AND id_benh_nhan=@patient AND id_lan_kham=@visit;
IF @bill IS NULL THROW 51005,'Invoice code collision',1;
IF NOT EXISTS(SELECT 1 FROM dbo.chi_tiet_hoa_don WHERE id_hoa_don=@bill AND loai_tham_chieu='DVKT' AND id_tham_chieu=@ct)
    INSERT dbo.chi_tiet_hoa_don(id_hoa_don,loai_tham_chieu,id_tham_chieu) VALUES(@bill,'DVKT',@ct);
UPDATE dbo.chi_tiet_hoa_don SET mo_ta=N'CT sọ não',so_luong=1,don_gia=@price,thanh_tien=@price,thue_vat=0
WHERE id_hoa_don=@bill AND loai_tham_chieu='DVKT' AND id_tham_chieu=@ct;

IF NOT EXISTS(SELECT 1 FROM dbo.dvkt_ket_qua WHERE id_chi_dinh_dvkt=@orderId)
    INSERT dbo.dvkt_ket_qua(id_chi_dinh_dvkt) VALUES(@orderId);
UPDATE dbo.dvkt_ket_qua SET mau_ket_qua='CT',trang_thai='approved',bac_si_doc_id=6,xac_nhan_luc=NULL,
    nguoi_thuc_hien=@techName,nguoi_nhap_id=@tech,nhap_luc=@now,thoi_gian_thuc_hien=@now,lan_chup=1,
    ket_qua_text=N'Mẫu trình diễn: nhu mô não không thấy vùng tăng hay giảm tỷ trọng bất thường. Đường giữa không di lệch.',ket_luan_ct=N'Không thấy hình ảnh xuất huyết hay khối choán chỗ nội sọ.',
    di_ung_ct=N'Penicillin (nổi mề đay)',dan_do_ct=N'Mang kết quả về phòng khám.'
WHERE id_chi_dinh_dvkt=@orderId;
IF @@ROWCOUNT<>1 THROW 51006,'Ambiguous CT result',1;
IF @bReady=1
BEGIN
    UPDATE dbo.dvkt_ket_qua SET trang_thai='sent',xac_nhan_luc=@now,
        file_url=N'/api/pdf/dvkt/'+CAST(@orderId AS nvarchar(20)) WHERE id_chi_dinh_dvkt=@orderId;
    UPDATE dbo.chi_dinh_dvkt SET trang_thai='sent' WHERE id=@orderId;
    UPDATE dbo.lan_kham SET chan_doan_so_bo=N'Đau đầu chưa rõ nguyên nhân',id_benh=@bDisease,
        chan_doan_cuoi=N'Đau nửa đầu',huong_xu_tri=N'Cho về',
        ket_qua_kham=N'Đau đầu từng cơn, kèm buồn nôn. Tỉnh, tiếp xúc tốt. Không dấu thần kinh khu trú. Cổ mềm.' WHERE id=@visit;
END;
COMMIT;
SELECT code,patient,record,h.trang_thai,l.id AS visit,l.id_phong FROM @cases s
JOIN dbo.ho_so_benh_an h ON h.id=s.record LEFT JOIN dbo.lan_kham l ON l.id_ho_so=s.record ORDER BY code;
SELECT @now AS seeded,@orderId AS ct_order,@tech AS ktv,@bill AS invoice,@price AS paid;
