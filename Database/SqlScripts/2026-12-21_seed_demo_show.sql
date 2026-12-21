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
WHERE d.ma_dvkt='CDHA-CT-NGUC' AND d.hoat_dong=1 AND g.tu_ngay<=@now
AND (g.den_ngay IS NULL OR g.den_ngay>=CAST(@now AS date)) ORDER BY g.tu_ngay DESC,g.id DESC;
SELECT TOP (1) @tech=n.id,@techName=n.ho_ten FROM dbo.nguoi_dung n
JOIN dbo.nguoi_dung_vai_tro r ON r.id_nguoi_dung=n.id JOIN dbo.vai_tro v ON v.id=r.id_vai_tro
WHERE n.hoat_dong=1 AND v.ten='KY_THUAT_VIEN' AND n.id NOT IN (5,6) ORDER BY n.id;
IF @room IS NULL OR @price IS NULL OR @tech IS NULL
    THROW 51001,'Missing room, CT price or technician',1;

DECLARE @cases TABLE(code varchar(30) PRIMARY KEY, state varchar(20), patient bigint, record bigint);
INSERT @cases(code,state) VALUES ('DEMO-SHOW-A','CHO_KHAM'),('DEMO-SHOW-B','DANG_KHAM'),('DEMO-SHOW-C','DA_TIEP_DON');
INSERT dbo.benh_nhan(ma_bn,ho_ten,ngay_sinh,gioi_tinh,created_at)
SELECT code,N'Bệnh nhân trình diễn '+RIGHT(code,1),'19900101',N'Nam',@now FROM @cases
WHERE NOT EXISTS(SELECT 1 FROM dbo.benh_nhan WHERE ma_bn=code);
UPDATE s SET patient=b.id FROM @cases s JOIN dbo.benh_nhan b ON b.ma_bn=s.code;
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

UPDATE b SET created_at=@now FROM dbo.benh_nhan b JOIN @cases s ON s.patient=b.id;

INSERT dbo.ho_so_benh_an(ma_hs,id_benh_nhan,ngay_tao,trang_thai,id_nguoi_tao)
SELECT code,patient,@now,state,8 FROM @cases WHERE NOT EXISTS(SELECT 1 FROM dbo.ho_so_benh_an WHERE ma_hs=code);
UPDATE s SET record=h.id FROM @cases s JOIN dbo.ho_so_benh_an h ON h.ma_hs=s.code AND h.id_benh_nhan=s.patient;
IF EXISTS(SELECT 1 FROM @cases WHERE record IS NULL) THROW 51002,'Record code collision',1;
UPDATE h SET ngay_tao=@now,trang_thai=s.state,id_khu_tiep_don=@area,id_quay_tiep_don=@counter,UpdatedAt=@now
FROM dbo.ho_so_benh_an h JOIN @cases s ON s.record=h.id;

INSERT dbo.lan_kham(id_ho_so,id_benh_nhan,trang_thai)
SELECT record,patient,state FROM @cases WHERE state<>'DA_TIEP_DON'
AND NOT EXISTS(SELECT 1 FROM dbo.lan_kham WHERE id_ho_so=record);
UPDATE l SET id_phong=@room,id_bac_si=CASE WHEN state='DANG_KHAM' THEN 5 END,
    id_tiep_don=8,trang_thai=state,created_at=@now,updated_at=@now,ly_do=N'Khám hô hấp',
    thoi_gian_bat_dau=CASE WHEN state='DANG_KHAM' THEN @now END,thoi_gian_ket_thuc=NULL,
    id_benh=NULL,chan_doan_cuoi=NULL,ket_qua_kham=NULL,huong_xu_tri=NULL
FROM dbo.lan_kham l JOIN @cases s ON s.record=l.id_ho_so AND s.patient=l.id_benh_nhan
WHERE state<>'DA_TIEP_DON';
IF @@ROWCOUNT<>2 THROW 51003,'Expected exactly two demo visits',1;

DECLARE @patient bigint,@visit bigint,@bill bigint,@orderId bigint;
SELECT @patient=patient,@visit=l.id FROM @cases s JOIN dbo.lan_kham l ON l.id_ho_so=s.record WHERE code='DEMO-SHOW-B';
IF NOT EXISTS(SELECT 1 FROM dbo.chi_dinh_dvkt WHERE id_lan_kham=@visit AND id_dvkt=@ct)
    INSERT dbo.chi_dinh_dvkt(id_lan_kham,id_dvkt) VALUES(@visit,@ct);
UPDATE dbo.chi_dinh_dvkt SET @orderId=id,so_luong=1,trang_thai='done',created_at=@now,
    bac_si_chi_dinh_id=5,chan_doan_chi_dinh=N'Ho kéo dài',ghi_chu=N'Khảo sát nhu mô phổi',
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
UPDATE dbo.chi_tiet_hoa_don SET mo_ta=N'CT ngực',so_luong=1,don_gia=@price,thanh_tien=@price,thue_vat=0
WHERE id_hoa_don=@bill AND loai_tham_chieu='DVKT' AND id_tham_chieu=@ct;

IF NOT EXISTS(SELECT 1 FROM dbo.dvkt_ket_qua WHERE id_chi_dinh_dvkt=@orderId)
    INSERT dbo.dvkt_ket_qua(id_chi_dinh_dvkt) VALUES(@orderId);
UPDATE dbo.dvkt_ket_qua SET mau_ket_qua='CT',trang_thai='approved',bac_si_doc_id=6,xac_nhan_luc=NULL,
    nguoi_thuc_hien=@techName,nguoi_nhap_id=@tech,nhap_luc=@now,thoi_gian_thuc_hien=@now,lan_chup=1,
    ket_qua_text=N'Mẫu trình diễn: hai phổi thông khí đều.',ket_luan_ct=N'Chưa thấy tổn thương khu trú.',
    di_ung_ct=N'Chưa ghi nhận',dan_do_ct=N'Mang kết quả về phòng khám.'
WHERE id_chi_dinh_dvkt=@orderId;
IF @@ROWCOUNT<>1 THROW 51006,'Ambiguous CT result',1;
COMMIT;
SELECT code,patient,record,h.trang_thai,l.id AS visit,l.id_phong FROM @cases s
JOIN dbo.ho_so_benh_an h ON h.id=s.record LEFT JOIN dbo.lan_kham l ON l.id_ho_so=s.record ORDER BY code;
SELECT @now AS seeded,@orderId AS ct_order,@tech AS ktv,@bill AS invoice,@price AS paid;
