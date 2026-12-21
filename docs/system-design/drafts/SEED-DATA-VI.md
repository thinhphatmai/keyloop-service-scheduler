# Dữ liệu mẫu và múi giờ (ghi chú thảo luận)

Trạng thái dùng trong file:

- **Đã chốt:** đã thống nhất.
- **Đề xuất:** quan điểm của AI, chờ xác nhận.
- **Để sau:** chưa thảo luận.

Đã viết `prisma/seed.ts` cho cả 4 đợt, chưa chạy vào database. Tên đại lý đã chốt: Ben Thanh (A), Da Kao (B), Tan Dinh (C) Service Center.

## 1. Ba bộ dữ liệu (đã chốt)

| Bộ | Database | Thời lượng dịch vụ | Thời điểm làm |
|---|---|---|---|
| Dev | `keyloop_dev` | 20, 30, 40 phút | Làm trước |
| Test | `keyloop_test` | Mỗi test tự đặt | Khi viết test đặt lịch |
| Demo | Để sau | Để sau | Để sau |

Khi bàn về demo cần quyết demo dùng chung `keyloop_dev` hay một database riêng. Nếu dùng chung thì phải xoá dữ liệu dev trước khi nạp.

## 2. Bộ dữ liệu dev

### 2.1. Quy mô (đã chốt)

- 1 zone: District 1 (tên zone là địa danh có nghĩa).
- 3 đại lý.
- Thời lượng dịch vụ: 20, 30 và 40 phút.
- Dữ liệu (tên zone, đại lý, dịch vụ, user) viết bằng tiếng Anh vì demo cho người nước ngoài.
- User gồm khách hàng, kỹ thuật viên và 1 admin của toàn bộ chuỗi.

### 2.2. Chi tiết (đề xuất)

| Dịch vụ | Thời lượng |
|---|---|
| Quick Inspection | 20 phút |
| Oil Change | 30 phút |
| Brake Inspection | 40 phút |

| Đại lý | Khoang | Kỹ thuật viên | Dùng để thử |
|---|---|---|---|
| A | 2 | 3 | Luồng chính |
| B | 1 | 1 | Dễ kín lịch (gợi ý giờ khác: tính năng trong tương lai) |
| C | 1 | 0 | Không có kỹ thuật viên phù hợp |

- Đã chốt: 2 khách hàng, 4 kỹ thuật viên và 1 admin toàn chuỗi (tổng 7 user). Bảng `admins` không gắn với đại lý nên admin không thuộc riêng đại lý nào.
- Chuyên môn của từng kỹ thuật viên nên khác nhau. Phân công cụ thể: để sau, trước khi nạp `technician_service_types`.
- Mật khẩu (đã chốt): gõ vào `prisma/seed.ts` trước khi chạy, chạy xong thì xoá. Không lưu trong `.env`.
- Không nạp sẵn lịch hẹn. Tạo qua API nhanh hơn, còn lịch nạp sẵn sẽ sớm thành lịch quá khứ.

Ví dụ thử trùng lịch: lịch Oil Change 09:00 kết thúc lúc 09:30, đặt 09:15 bị trùng, đặt 09:30 được chấp nhận. README cần ghi rõ đây là thời lượng minh họa.

## 3. Cách viết seed (đề xuất)

- File `prisma/seed.ts` (gitignored, đã chốt), chạy bằng `NODE_ENV=development npx tsx prisma/seed.ts`.
- Chỉ chạy trên `keyloop_dev`, từ chối database khác.
- Chạy lại nhiều lần không sinh dữ liệu trùng.
- Mật khẩu được băm bằng cùng hàm với phần đăng ký.
- Không truyền `id`. Script in ra các `id` để dùng trong request.

### 3.1. Vì sao không truyền `id`

Các cột `id` là `GENERATED ALWAYS AS IDENTITY`, nên PostgreSQL từ chối `id` tự truyền. Nếu cố vượt qua bằng `OVERRIDING SYSTEM VALUE`, bộ đếm không tăng theo và các lần tạo sau có thể báo `duplicate key`. Khi đó chỉnh lại bằng:

```sql
SELECT setval(pg_get_serial_sequence('zones', 'id'), (SELECT max(id) FROM zones));
```

`id` có thể không liên tục, nên cURL và test không ghi cứng `id`.

### 3.2. Nhận diện bản ghi khi chạy lại

| Bảng | Nhận diện theo |
|---|---|
| `users` | Số điện thoại |
| `zones` | Tên |
| `service_types` | Tên |
| `service_bays` | Đại lý + mã khoang |
| `dealerships` | Tên + zone (database không ép duy nhất, script tự tìm trước khi tạo) |
| `customers`, `admins`, `technicians` | `user_id` |
| `technician_service_types` | Kỹ thuật viên + dịch vụ |

### 3.3. Thứ tự nạp (theo khoá ngoại)

| Đợt | Bảng |
|---|---|
| 1 | `zones`, `service_types`, `users` |
| 2 | `dealerships`, `customers`, `admins` |
| 3 | `service_bays`, `technicians` |
| 4 | `technician_service_types` |

Làm từng đợt và dừng để review. Sau đợt 1, chạy seed hai lần để kiểm tra không sinh trùng.

## 4. Dữ liệu test (đề xuất)

Mỗi test tự tạo dữ liệu và tự dọn, không dùng chung bộ cố định, vì Vitest chạy các file song song. Tên zone và tên dịch vụ là duy nhất toàn database nên cần hậu tố ngẫu nhiên. Ngày đặt lịch được tính ra một ngày làm việc trong tương lai, không ghi cứng.

Các tình huống cần dữ liệu riêng: lịch nối tiếp, hai request đồng thời tranh một khoang hoặc một kỹ thuật viên, chọn ngẫu nhiên trong số tài nguyên rảnh, sát giờ đóng cửa, lịch đã huỷ giải phóng tài nguyên.

## 5. Múi giờ

### 5.1. Đã chốt

Giờ xưởng theo `+07:00`, `Asia/Ho_Chi_Minh`.

### 5.2. Cách cấu hình cho toàn bộ API (đã chốt)

| Lớp | Cách làm |
|---|---|
| Database | Giữ cột `timestamptz`, lưu đúng thời điểm, không phụ thuộc múi giờ máy chủ |
| Cấu hình | `WORKSHOP_TIME_ZONE=Asia/Ho_Chi_Minh` trong `src/config/env.ts`, có giá trị mặc định |
| Request | ISO 8601 bắt buộc có offset, ví dụ `2026-12-21T09:00:00+07:00` |
| Nghiệp vụ | Một file tiện ích duy nhất kiểm tra giờ mở cửa và Chủ nhật |
| Response | Trả theo `+07:00` qua cùng tiện ích đó |

Không nên dựa vào biến `TZ` của tiến trình Node: quên đặt trên server hay CI thì tính sai mà không báo lỗi, và JSON vẫn trả giờ UTC.

Cấu hình chung giả định mọi đại lý cùng múi giờ. Nếu sau này mở ở nước khác, chuyển múi giờ thành một cột của `dealerships`.

## 6. Khoang và kỹ thuật viên dev (đã chốt)

Mã khoang theo dạng `BAY-{mã đại lý}-{số}`: `BAY-BT-01`, `BAY-BT-02`, `BAY-DK-01`, `BAY-TD-01`.

Level quyết định số dịch vụ khi soạn seed: `junior` 1, `mid` 2, `senior` 3. Đây là quy ước của dữ liệu mẫu, hệ thống không ép. Các cặp dịch vụ được ghi cố định để chạy lại cho cùng kết quả.

| Kỹ thuật viên | Đại lý | Level | Làm được |
|---|---|---|---|
| Technician One | Ben Thanh | `senior` | Quick Inspection, Oil Change, Brake Inspection |
| Technician Two | Ben Thanh | `mid` | Oil Change, Brake Inspection |
| Technician Three | Ben Thanh | `junior` | Quick Inspection |
| Technician Four | Da Kao | `mid` | Quick Inspection, Oil Change |
