-- Nhom doi tuong cua quan nhan (si quan, quan nhan chuyen nghiep, cong nhan - vien chuc quoc phong, ha si quan - binh si).
-- Dung de chon quy tac phep nam va ngay di duong (Buoc 9). La danh muc sua duoc o man hinh Danh muc (them, doi ten, tach nhom).
-- Cot cho phep de trong: ho so chua khai thi quy tac can "doi tuong" se bao thieu du lieu chu khong doan.
ALTER TABLE quan_nhan ADD COLUMN nhom_doi_tuong_id INTEGER REFERENCES danh_muc (id);
CREATE INDEX ix_quan_nhan_nhom_doi_tuong_id ON quan_nhan (nhom_doi_tuong_id);

-- Ma "hsq_bs" duoc phan mem dung de biet nhom tinh cong tac theo THANG (khong co so nao khac). Khong xoa, khong doi ma.
INSERT INTO danh_muc (loai, ma, ten, thu_tu) VALUES
  ('nhom_doi_tuong', 'si_quan', 'Sĩ quan', 1),
  ('nhom_doi_tuong', 'qncn',    'Quân nhân chuyên nghiệp', 2),
  ('nhom_doi_tuong', 'cnvcqp',  'Công nhân, viên chức quốc phòng', 3),
  ('nhom_doi_tuong', 'hsq_bs',  'Hạ sĩ quan, binh sĩ', 4);
