# API đặt lịch: nội dung thảo luận

Trạng thái: **Đã chốt** (đã thống nhất), **Đề xuất** (quan điểm của AI, chờ bạn quyết). API đặt lịch cơ bản, API bắt đầu và hoàn thành công việc đã được hiện thực. Các mục mở rộng còn lại nằm ở mục 6.

Các quyết định ở mục 4 và 4b đã chốt. Kế hoạch triển khai ở mục 5.

Quy tắc nghiệp vụ gốc nằm trong `BOOKING-WORKFLOW-VI.md`.

## 1. Luồng xử lý (theo quy tắc đã chốt)

1. Kiểm tra request và quyền khách hàng.
2. Lấy thời lượng dịch vụ, tính giờ kết thúc.
3. Kiểm tra giờ làm việc: 07:30–17:00, thứ Hai đến thứ Bảy, giờ `Asia/Ho_Chi_Minh`.
4. Tìm khoang trống và kỹ thuật viên đủ chuyên môn còn rảnh.
5. Chọn ngẫu nhiên, xác suất đều, một khoang và một kỹ thuật viên trong số đang rảnh (đã chốt, thay quy tắc ít phút nhất).
6. Lưu lịch. Bước 4–6 chạy trong khoá theo đại lý, nên không cần thử lại (mục 5d).
7. Vẫn không được thì báo giờ không khả dụng. Gợi ý giờ là tính năng phát triển trong tương lai (mục 6).

Bước 4 chỉ để chọn tài nguyên. Việc chống đặt trùng do hai ràng buộc exclusion trong database đảm nhiệm, vì hai request đồng thời có thể cùng thấy một khoang đang trống.

## 2. Request (đã chốt)

`POST /api/appointments`, header `Authorization: Bearer <access_token>` của khách hàng.

```json
{
  "dealership_id": 1,
  "service_type_id": 2,
  "vehicle_license_plate": "51A-123.45",
  "scheduled_date": "2026-12-21",
  "scheduled_start_time": "09:00"
}
```

| Trường | Kiểu | Quy tắc |
|---|---|---|
| `dealership_id` | Số nguyên dương | Từ `GET /api/dealerships` |
| `service_type_id` | Số nguyên dương | Từ `GET /api/service-types` |
| `vehicle_license_plate` | Chuỗi | Biển số Việt Nam, server chuẩn hoá |
| `scheduled_date` | `YYYY-MM-DD` | Ngày phải tồn tại |
| `scheduled_start_time` | `HH:mm` (24 giờ) | Không có giây |

- Ngày và giờ luôn là giờ xưởng `Asia/Ho_Chi_Minh` (+07:00). Không có trường offset. Swagger và README phải ghi rõ.
- Khách hàng lấy từ token. Server tính giờ kết thúc, chọn khoang và kỹ thuật viên. Trường thừa được bỏ qua.

## 3. Response (mục 3.1 đã chốt)

### 3.1. Thành công: `201`

```json
{
  "success": true,
  "data": {
    "id": 1,
    "dealership": { "id": 1, "name": "Ben Thanh Service Center" },
    "service_type": { "id": 2, "name": "Oil Change", "duration_minutes": 3 },
    "vehicle_license_plate": "51A-123.45",
    "service_bay": { "id": 1, "code": "BAY-BT-01" },
    "technician": { "id": 1, "full_name": "Technician One" },
    "scheduled_start_at": "2026-12-21T09:00:00+07:00",
    "scheduled_end_at": "2026-12-21T09:03:00+07:00"
  }
}
```

Biển số trong response: cắt hai đầu, gộp nhiều khoảng trắng thành một, viết hoa, giữ `-` và `.`. Database lưu dạng bỏ hết khoảng trắng, `-`, `.`. Vì không lưu dạng hiển thị, API xem lại lịch (nếu làm sau) sẽ cần thêm cột.

### 3.2. Lỗi

| HTTP | Mã | Khi nào |
|---|---|---|
| 400 | Lỗi validation hiện có | Sai định dạng, giờ trong quá khứ |
| 401 / 403 | Lỗi auth hiện có | Chưa đăng nhập, không phải khách hàng |
| 404 | `DEALERSHIP_NOT_FOUND`, `SERVICE_TYPE_NOT_FOUND` | `id` không tồn tại |
| 422 | `SERVICE_NOT_OFFERED` | Đại lý không có khoang, hoặc không có kỹ thuật viên làm được dịch vụ |
| 422 | `OUTSIDE_WORKING_HOURS` | Ngoài giờ làm việc, kèm khoảng giờ bắt đầu hợp lệ (câu 1) |
| 409 | `SLOT_UNAVAILABLE` | Hết khoang hoặc kỹ thuật viên. Bản đầu chỉ báo hết chỗ (đã chốt) |
| 409 | `VEHICLE_ALREADY_BOOKED` | Xe đã có lịch chồng giờ (câu 2) |

`SERVICE_NOT_OFFERED` sẽ không kèm giờ gợi ý kể cả khi có tính năng này, vì không giờ nào đặt được.

## 4. Các điểm cần chốt

### Câu 1. Yêu cầu ngoài giờ làm việc được phản hồi thế nào? (đã chốt)

Trả `422 OUTSIDE_WORKING_HOURS`, kèm khoảng giờ bắt đầu hợp lệ của dịch vụ đã chọn: từ giờ mở cửa đến giờ bắt đầu muộn nhất để còn hoàn thành trước giờ đóng cửa.

Ví dụ với Brake Inspection (4 phút):

```json
{
  "success": false,
  "error": {
    "code": "OUTSIDE_WORKING_HOURS",
    "message": "Bookings are accepted Monday to Saturday. For this service, start between 07:30 and 16:56.",
    "details": {
      "working_days": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
      "earliest_start_time": "07:30",
      "latest_start_time": "16:56"
    }
  }
}
```

Response luôn ghi rõ các ngày trong tuần, nên yêu cầu vào Chủ nhật dùng cùng response này.

Giờ trong quá khứ trả `400`, không gợi ý (đã chốt).

### Câu 2. Một xe có được có hai lịch chồng giờ không? (đã chốt)

Không. Trả `409 VEHICLE_ALREADY_BOOKED`.

- Tính trên mọi đại lý, bỏ qua lịch đã huỷ.
- Lịch nối tiếp vẫn được nhận.
- Chặn ở database bằng một migration thêm ràng buộc exclusion theo biển số.

### Câu 3. Biển số xe được chuẩn hoá và kiểm tra thế nào? (đã chốt)

1. Viết hoa, bỏ khoảng trắng, dấu `-` và `.`.
2. Kiểm tra theo dạng Việt Nam `^\d{2}[A-Z][A-Z0-9]?\d{4,5}$`: 2 chữ số, 1 chữ cái (có thể thêm 1 chữ cái hoặc chữ số), rồi 4–5 chữ số.
3. Lưu dạng đã chuẩn hoá. Response trả dạng hiển thị (mục 3.1).

Sai dạng thì trả `400`, message kèm ví dụ `51A-123.45`.

Giới hạn: biển đặc biệt (ví dụ biển ngoại giao, sê-ri có chữ `Đ`) chưa được hỗ trợ.

### Câu 4. Người dùng lấy `dealership_id` và `service_type_id` ở đâu? (đã chốt)

Thêm `GET /api/dealerships` và `GET /api/service-types`, công khai. Xem `CATALOG-API-VI.md`.

## 4b. Đợt 2: chi tiết cần chốt trước khi viết code

### Câu 1. Chọn kỹ thuật viên nào? (đã chốt)

Chọn ngẫu nhiên, xác suất đều, trong số đủ chuyên môn và đang rảnh.

- Thay quy tắc cũ: ít phút được xếp nhất, rồi lâu chưa được phân công.
- Lý do chính: khi nhiều request đến cùng lúc, quy tắc cố định khiến tất cả chọn cùng một người và dễ trùng. Ngoài ra không cần truy vấn thống kê.
- Đánh đổi: khối lượng việc không được chia đều có chủ đích.
- Ràng buộc trong database và một lần thử lại vẫn giữ.

### Câu 2. Chọn khoang nào? (đã chốt)

Chọn ngẫu nhiên, xác suất đều, trong số khoang đang trống. Không đếm khoang nào ít phục vụ.

### Câu 3. Giờ bắt đầu có giây thì sao? (đã chốt)

Chỉ nhận phút chẵn: `scheduled_start_time` có dạng `HH:mm`, lưu thành `09:04:00`. Gửi kèm giây thì trả `400`.

### Câu 4. Đặt trước được tối đa bao xa? (đã chốt)

90 ngày (90 × 24 giờ) tính từ lúc gửi request, áp dụng cho mọi dịch vụ, xa hơn thì trả `400`. Đặt thành hằng số để dễ đổi.

- Lý do: đủ cho lời hẹn kiểu "3 tháng sau quay lại", và tránh giữ tài nguyên quá xa. Đây là giả định, chưa dựa trên số liệu.
- Giới hạn đã biết: "3 tháng lịch" có thể dài đến 92 ngày.
- Mở rộng: giới hạn riêng theo từng dịch vụ.

### Câu 5. Có cần đặt trước tối thiểu bao lâu không? (đã chốt)

Không. Giờ bắt đầu chỉ cần sau thời điểm gửi request. Khoảng đệm tối thiểu là hướng mở rộng.

### Câu 6. Một khách đặt hai xe cùng giờ? Có kiểm tra chủ xe không? (đã chốt)

- Một khách được đặt nhiều xe cùng giờ. Với ứng dụng đặt lịch, khách mang nhiều xe đến là tốt cho kinh doanh.
- Không kiểm tra chủ xe: ứng dụng đặt lịch, không quản lý xe.
- Giới hạn đã biết: người khác có thể đặt bằng biển số của bạn, khiến bạn nhận `409 VEHICLE_ALREADY_BOOKED`. Mở rộng: bảng xe gắn với khách hàng.

### Câu 7. Có rate limit cho đặt lịch không? (đã chốt)

10 request / 15 phút cho mỗi khách hàng (không theo IP), chỉ tính request đúng định dạng, kể cả request bị `409` hoặc `422`. Chỉ áp dụng cho đặt lịch, không áp dụng cho huỷ, bắt đầu, hoàn thành. Đã làm.

- Con số là giả định.
- Giới hạn đã biết: chỉ chặn spam, không chặn giữ chỗ ảo. Mở rộng: giới hạn số lịch đang chờ của mỗi khách, xác thực OTP, đặt cọc.

### Câu 8. Ghi log gì? (đã chốt, đã làm)

Mọi request dưới `/api` ghi một dòng JSON ra stdout, không lưu vào database: `timestamp`, `level`, `event`, `request_id` (trả về cả trong header `X-Request-Id`), `method`, `route`, `status`, `duration_ms`, và khi có thì `error_code`, `user_id`, `appointment_id`, `params`, `body`.

- Log ra stdout vì không phụ thuộc database, vẫn ghi được khi database lỗi. Nơi chạy ứng dụng lo việc gom và lưu log.
- `params`, `body` chỉ ghi ở route bật `logOptions({ include_input: true })` (hiện là các route lịch hẹn) và chỉ khi đã qua validate.
- Che biển số, số điện thoại, mật khẩu trên một bản sao của input. Không ghi họ tên, token.
- Chưa thêm thư viện, dùng `console.log` chuỗi JSON.
- So với bản chốt trước: bỏ `outcome` (đã có `level`, `status`) và `retried` (không còn vòng thử lại), thay `customer_id` bằng `user_id` để dùng được cho mọi vai trò.
- Metrics và tracing (OpenTelemetry) chỉ mô tả trong tài liệu thiết kế.

### Idempotency (chưa làm, lưu để làm sau)

Tình huống: lịch đã lưu nhưng client không nhận được phản hồi rồi gửi lại.

- Hiện tại: không tạo lịch trùng (ràng buộc một xe không trùng giờ), nhưng client nhận `409 VEHICLE_ALREADY_BOOKED` dù lần đầu đã thành công.
- Đề xuất khi làm: coi là request lặp khi cùng khách, biển số, dịch vụ, đại lý, giờ bắt đầu và lịch chưa huỷ, trả `200` kèm lịch cũ. Kiểm tra ngay sau bước định dạng. Hai request giống hệt đến cùng lúc thì request bị database chặn tìm lại và trả cùng lịch.
- Mở rộng hơn: header `Idempotency-Key` với bảng lưu response.

### Khối 4.6: xe đã có lịch chồng giờ chưa? (đã chốt)

- 4.6 chỉ xét **một xe** (theo biển số đã chuẩn hoá), ở mọi đại lý, mọi khách. Khoang và kỹ thuật viên xét ở 4.7.
- Lịch chưa huỷ chiếm chỗ từ `scheduled_start_at` đến giờ sớm hơn giữa `scheduled_end_at` và `completed_at`, khoảng `[)`: lịch nối tiếp được nhận.
- `completed_at` được dùng để tính thời điểm nhả tài nguyên. API ghi `started_at` và `completed_at` ở mục 7.
- Ca trước quá giờ mà chưa xong vẫn cho đặt lịch sau **cho cùng xe**. Khoang và kỹ thuật viên theo khối 4.7.
- Trùng thì trả `409 VEHICLE_ALREADY_BOOKED`, không tiết lộ lịch của ai.
- Kiểm tra ở service để báo lỗi sớm; ràng buộc database mới chặn được request đồng thời.

Ví dụ với lịch cũ 09:00–09:45:

| Đặt mới | Tình huống | Kết quả |
|---|---|---|
| 09:30 | Chưa hoàn thành | Chặn |
| 09:30 | Hoàn thành lúc 09:29 | Nhận |
| 09:52 | 09:50 vẫn chưa xong | Nhận |

### Khối 4.7: khoang, kỹ thuật viên nào đang rảnh? (đã chốt)

A là lịch mới, B là các lịch chưa huỷ, chưa hoàn thành của khoang hoặc kỹ thuật viên đang xét. "Đang làm" là có `started_at` và chưa có `completed_at`.

| Lịch trong B | Khoang, kỹ thuật viên bị giữ đến |
|---|---|
| Chưa bắt đầu | `scheduled_end_at` |
| Đang làm, chưa quá giờ dự kiến | giờ dự kiến xong |
| Đang làm, quá giờ dự kiến, còn trong mức cho phép | giờ dự kiến xong + mức cho phép |
| Đang làm, quá cả mức cho phép | bây giờ + mức cho phép |

- Giờ dự kiến xong: giờ muộn hơn giữa `scheduled_end_at` và `started_at` + thời lượng đã đặt, để ca bắt đầu trễ không bị coi là xong đúng giờ. Đây là giả định.
- Mức cho phép: thời lượng đã đặt của lịch B × 1/3 nếu dưới 30 phút, × 1/2 nếu từ 30 phút, làm tròn lên phút. Đây là giả định.
- Lịch đã hoàn thành giữ đến giờ sớm hơn giữa `scheduled_end_at` và `completed_at`.
- `409 SLOT_UNAVAILABLE` nói rõ thiếu gì: `No service bay is available at that time`, `No technician is available at that time`, thiếu cả hai thì `No service bay or technician is available at that time`.
- A bị chồng khi A bắt đầu trước mốc giữ và kết thúc sau giờ bắt đầu của B. Khoảng `[)`.
- Chỉ áp dụng cho khoang và kỹ thuật viên. Xe đang trễ vẫn đặt tiếp được (khối 4.6).
- Logic ở mục 4.7 đọc `started_at` và `completed_at`. Hai API ở mục 7 ghi hai cột này.
- Chỉ nằm ở service vì phụ thuộc giờ hiện tại; ràng buộc database không đổi.

Ví dụ B là lịch 08:00–09:00, chưa xong (được trễ 30 phút):

| Bây giờ | Giữ đến | A đặt 09:15 | A đặt 10:00 |
|---|---|---|---|
| 08:40 | 09:00 | Được | Được |
| 09:10 | 09:30 | Không | Được |
| 09:50 | 10:20 | Đã qua giờ | Không |

Kế hoạch hiện thực ở mục 5c.

### Thứ tự kiểm tra (đã chốt)

Định dạng → giờ quá khứ → `id` tồn tại → đại lý có cung cấp dịch vụ → giờ làm việc → xe trùng lịch → tài nguyên trống.

## 5. Kế hoạch triển khai (đi theo luồng request)

Nhánh `feature/booking`. Thứ tự: route → middleware → controller → service, cần truy vấn nào thì viết model đó rồi quay lại service. Sau mỗi bước chạy kiểm tra, báo cáo và **chờ duyệt**.

### Cách làm chung
- Người dùng và AI cùng hiện thực. Phần người dùng tự viết thì AI hướng dẫn (mục tiêu, file, gợi ý, cách kiểm tra), không đưa sẵn lời giải trừ khi được hỏi, sau đó review và chạy test.
- Gợi ý phần người dùng tự viết: Zod schema và một khối trong service. **Chưa chốt.**
- Comment trong code viết bằng tiếng Anh.
- Unit test viết cùng từng bước.

### Bước 1. Route và controller rỗng
- `POST /api/appointments`: `requireAuth` → `requireRole('customer')` → controller. Đăng ký trong `src/routes/index.ts`.
- Service rỗng trả `501` tạm thời.
- Chạy thử: `401`, `403`, `501`.

### Bước 2. Zod schema và `validateDto`
- `src/lib/types/appointment.type.ts`, dạng `{ body }`, kiểm tra theo mục 2. Ngày không tồn tại thì `400`.
- Thêm vào `src/lib/utils/workshop-time.ts` hàm ghép `scheduled_date` và `scheduled_start_time` theo giờ xưởng thành `Date`.
- Biển số cho ra dạng hiển thị (cắt hai đầu, gộp khoảng trắng, viết hoa) và dạng lưu (bỏ khoảng trắng, `-`, `.`), kiểm tra regex trên dạng lưu.
- Chạy thử: các lỗi `400`.

### Bước 3. Controller gọi service
- Lấy `user_id` từ `res.locals.auth`, truyền cùng body đã chuẩn hoá. Trả `201` qua `successResponse`.

### Bước 4. Service, từng khối một
Mỗi khối có comment nói làm gì và vì sao. Model viết trong `src/models/appointment.model.ts` khi khối cần đến.

| Khối | Xử lý | Lỗi |
|---|---|---|
| 4.1 | Lấy khách hàng từ `user_id` | `403` |
| 4.2 | Giờ quá khứ hoặc quá 90 ngày | `400` |
| 4.3 | Đại lý, dịch vụ tồn tại | `404` |
| 4.4 | Đại lý có khoang và người đủ chuyên môn | `422 SERVICE_NOT_OFFERED` |
| 4.5 | Tính giờ kết thúc, giờ làm việc (hàm trả giờ mở cửa và giờ bắt đầu muộn nhất cho `details`) | `422 OUTSIDE_WORKING_HOURS` |
| 4.6 | Xe trùng lịch | `409 VEHICLE_ALREADY_BOOKED` |
| 4.7 | Tìm khoang và kỹ thuật viên rảnh (khoảng `[)`, bỏ lịch đã huỷ) | `409 SLOT_UNAVAILABLE` |
| 4.8 | Chọn ngẫu nhiên đều bằng `crypto.randomInt`, hàm chọn thay được trong test | |

Database mất kết nối thì `503`.

### Bước 5. Lưu lịch và thử lại
- Migration ràng buộc trùng giờ đã chuyển lên khối 4.6 (mục 5b).
- Thử trên database test xem Prisma báo lỗi exclusion qua adapter `pg` ra sao (**chưa kiểm chứng**) trước khi viết logic thử lại.
- Trùng khoang, kỹ thuật viên hoặc deadlock: tìm lại, chọn lại, thử đúng một lần. Trùng xe: không thử lại.
- Response theo mục 3.1.
- Chạy thử: `201` và `409` bằng cURL.

### Bước 6. Hoàn thiện
- Integration test: đặt thành công, lịch nối tiếp, từng mã lỗi, lịch đã huỷ không chặn, request đồng thời tranh cùng khoang, cùng kỹ thuật viên, cùng xe.
- Rate limit 10 request / 15 phút theo khách hàng, sau `validateDto`. `createRateLimiter` cần thêm cách chọn khoá.
- Swagger (ghi rõ giờ `Asia/Ho_Chi_Minh` và mọi mã lỗi), `README.md`, bản thiết kế hệ thống.

## 5b. Quá trình hiện thực khối 4.6 (từ migration đến endpoint)

Làm lần lượt, dừng để review sau mỗi phần.

### Phần 1. Migration
- [x] Một migration mới, không sửa migration cũ.
- [x] Xoá và tạo lại `appointments_service_bay_no_overlap`, `appointments_technician_no_overlap` theo cách tính mới.
- [x] Thêm `appointments_vehicle_no_overlap`.
- [x] Migration kiểm tra lịch đang có và dừng kèm số cặp vi phạm.
- [x] Ghi chú vào bản thiết kế hệ thống, DBML, ERD, `schema.prisma`.
- [x] Chạy trên database test.
- [x] Database dev: người dùng chạy `migrate deploy`.
- [x] Chèn thử lịch chồng nhau cho cả ba ràng buộc, và một lịch sau khi lịch cũ hoàn thành sớm.

```sql
tstzrange(
  "scheduled_start_at",
  GREATEST("scheduled_start_at", LEAST("scheduled_end_at", "completed_at")),
  '[)'
) WITH &&
```

`LEAST` bỏ qua giá trị trống. `GREATEST` tránh khoảng ngược khi `completed_at` sớm hơn giờ bắt đầu.

### Phần 2. Model
- [x] `hasVehicleConflict(...)` trong `src/models/appointment.model.ts`.

```ts
where: {
  vehicle_license_plate,
  canceled_at: null,
  scheduled_start_at: { lt: scheduled_end_at },
  scheduled_end_at: { gt: scheduled_start_at },
  OR: [{ completed_at: null }, { completed_at: { gt: scheduled_start_at } }],
}
```

### Phần 3. Service và endpoint
- [x] Gọi sau kiểm tra giờ làm việc; trùng thì `409 VEHICLE_ALREADY_BOOKED`, message `This vehicle already has an appointment at that time`. Có comment.
- [x] Thêm mã `409` vào Swagger.

### Phần 4. Kiểm thử
- [x] Integration test: chồng giờ, nối tiếp, biển số gõ kiểu khác, đại lý khác, hoàn thành sớm, đã huỷ.
- [x] Typecheck, build, `npm test`, unit, integration.

### Nhật ký
| Phần | Trạng thái | Kết quả kiểm chứng |
|---|---|---|
| 1. Migration | Xong trên database test | `20261220120000_release_completed_and_block_vehicle_overlap`. Trùng khoang, kỹ thuật viên, xe đều bị chặn; nối tiếp và sau khi hoàn thành sớm được nhận; `completed_at` trước giờ bắt đầu không lỗi. Kiểm tra dữ liệu báo đúng 1 cặp trùng xe khi cố ý tạo. Integration 26/26 |
| 2. Model | Xong | `hasVehicleConflict` trong `appointment.model.ts` |
| 3. Service và endpoint | Xong | `409 VEHICLE_ALREADY_BOOKED`, có trong Swagger |
| 4. Kiểm thử | Xong | Integration 30/30: chồng giờ, biển số gõ kiểu khác, đại lý khác, nối tiếp, xe khác, hoàn thành sớm, đã huỷ. Unit 108/108, `npm test` 7/7 |

Request đồng thời do ràng buộc database chặn; đổi lỗi đó thành `409` làm ở bước 5 cùng với lưu lịch.

## 5c. Quá trình hiện thực khối 4.7 (từ quy tắc đến endpoint)

Quy tắc ở mục 4b, "Khối 4.7". Làm lần lượt, dừng để review sau mỗi phần. Không cần migration.

Kết quả của khối: hai danh sách khoang và kỹ thuật viên đang rảnh, để khối 4.8 chọn ngẫu nhiên.

Cách làm (đã chốt): database chỉ lấy lịch có thể trùng, ứng dụng áp quy tắc. Sau khi viết xong, kiểm tra truy vấn bằng `EXPLAIN ANALYZE`.

**Thứ tự làm (đã đổi):** phần 2 trước; hàm ở phần 1 viết khi service cần đến (đầu phần 3).

### Phần 1. Hàm tính mốc giữ: `src/lib/utils/occupancy.ts`
- [x] `getHeldUntil(appointment, now)`: nhận `scheduled_start_at`, `scheduled_end_at`, `started_at`, `completed_at`.
  - Đã hoàn thành: giờ sớm hơn giữa `scheduled_end_at` và `completed_at`.
  - Chưa bắt đầu, hoặc đang làm chưa quá giờ: `scheduled_end_at`.
  - Đang làm, quá giờ: `scheduled_end_at` + mức cho phép; nếu mốc đó đã qua thì `now` + mức cho phép.
- [x] `overlaps(appointment, start, end, now)`: trùng khi `start < mốc giữ`, `end > scheduled_start_at` và `mốc giữ > scheduled_start_at` (khớp `GREATEST` trong ràng buộc database).
- [x] Unit test: bốn dòng trong bảng quy tắc, hoàn thành sớm, hoàn thành trước giờ bắt đầu, lịch nối tiếp, mốc 29 và 30 phút, làm tròn lên phút.

### Phần 2. Model: `src/models/appointment.model.ts`
- [x] `findBays(dealership_id, start, end)` và `findQualifiedTechnicians(dealership_id, service_type_id, start, end)`, mỗi tài nguyên kèm các lịch có thể liên quan.
- [x] Lịch có thể liên quan: chưa huỷ, `scheduled_start_at < end`, và (`scheduled_end_at > start` **hoặc** đang làm chưa hoàn thành). Vế sau để không bỏ sót ca đã quá giờ.

### Phần 3. Service
- [x] Lọc bỏ khoang, kỹ thuật viên có lịch trùng (dùng hàm phần 1). Có comment.
- [x] Danh sách rỗng: `409 SLOT_UNAVAILABLE`, message theo quy tắc (thiếu khoang, thiếu thợ, cả hai).
- [x] Thêm mã này vào Swagger. Còn tài nguyên thì vẫn trả `501` đến khi xong bước 5.

### Phần 4. Kiểm thử
- [x] Integration test trên database thật: hết khoang, hết thợ, cả hai, nối tiếp, hoàn thành sớm, đã huỷ, đang trễ (gán `started_at` trực tiếp), còn một khoang trống thì đi tiếp.
- [x] Typecheck, build, `npm test`, unit, integration.

### Nhật ký
| Phần | Trạng thái | Kết quả kiểm chứng |
|---|---|---|
| 1. Hàm mốc giữ | Xong | `getHeldUntil`, `overlaps`, có unit test |
| 2. Model | Xong | `findBays`, `findQualifiedTechnicians` |
| 3. Service | Xong | `409 SLOT_UNAVAILABLE`, message theo tài nguyên thiếu |
| 4. Kiểm thử | Xong | Integration 38/38, unit 120/120, `npm test` 7/7. Chưa chạy `EXPLAIN ANALYZE`: dữ liệu hiện quá nhỏ để kết luận |

Giới hạn đã biết:
- Kỹ thuật viên quên bấm hoàn thành thì khoang và người đó luôn bị giữ cho các lịch sát giờ, đến khi được bấm. Đã chốt **không** đặt mốc tự hết hạn: việc quên bấm được cho là hiếm, vì kỹ thuật viên cần bấm để công việc được tính (giả định). Admin đóng được ca bị bỏ quên (mục 7).
- Hai request có thể cùng thấy một khoang trống. Ràng buộc database chặn, và việc chọn lại làm ở bước 5.

**Khối 4.8 (xong):** `pickRandom` trong `src/lib/utils/random.ts`, dùng `crypto.randomInt`, chọn một khoang và một kỹ thuật viên trong danh sách rảnh.

## 5d. Khoá theo đại lý, rồi bước 5 lưu lịch

### Quyết định (đã chốt)
- Đoạn từ kiểm tra lịch đến lưu (4.6, 4.7, 4.8, lưu) chạy trong một transaction, đầu transaction lấy khoá ghi `pg_advisory_xact_lock(dealership_id)`. Các kiểm tra 4.1–4.5 ở ngoài khoá.
- Khoá trước khi đọc, nên hai request cùng đại lý không giành nhau. **Bỏ "thử lại một lần".**
- Ba ràng buộc database giữ nguyên: chặn một xe đặt cùng lúc ở hai đại lý, và mọi lần ghi không qua service.
- Hàm model chạy trong khoá nhận `tx` **bắt buộc, ở vị trí đầu**.
- Chưa làm (tối ưu sau): khoá đọc, kiểm tra trước ngoài khoá.

### Phần A. Chỉnh phần đã làm (4.6–4.8), chưa lưu gì
Dừng để review sau mỗi phần.
- [x] A1. `lockDealership(tx, dealership_id)` trong `appointment.model.ts`. Đã thử trên database test: cùng đại lý phải đợi, đại lý khác không.
- [x] A2. `hasVehicleConflict`, `findBays`, `findQualifiedTechnicians` nhận `tx` ở đầu.
- [x] A3. Service: bọc 4.6–4.8 trong transaction, lấy khoá trước. Vẫn trả `501`. Lỗi hết thời gian chờ transaction của Prisma (mặc định chờ kết nối 2 giây, chạy 5 giây) phải thành `503`, không phải `500`; kiểm tra mã lỗi thật.
- [x] A4. Kiểm thử: các test cũ vẫn đạt; thêm test giữ khoá từ ngoài và xác nhận request phải đợi.

### Phần B. Bước 5: lưu lịch
- [x] B1. `createAppointmentUnderLock(tx, data)` (tên cho biết người gọi phải đang giữ khoá), kiểm lại cặp `(technician_id, service_type_id)` trong cùng transaction.
- [x] B2. Trả `201` theo mục 3.1, bỏ `501`, sửa test đang chờ `501`.
- [x] B3. Đổi lỗi ràng buộc của database thành `409` (xe: `VEHICLE_ALREADY_BOOKED`). Thử lỗi thật qua adapter `pg` trước khi viết, **chưa kiểm chứng**.
- [x] B4. Test đồng thời: nhiều request hơn số tài nguyên, số thành công đúng bằng số tài nguyên; cùng một xe ở hai đại lý chỉ một lịch. Thử cURL trên dữ liệu dev.

Kết quả B4: integration 46/46, bộ đồng thời chạy lặp nhiều lần đều đạt. Log PostgreSQL ghi nhận deadlock thật ở ca một xe hai đại lý, và request thua nhận đúng `409`.

## 6. Mở rộng sau khi bản cơ bản hoàn thành (đã chốt)

- `409 SLOT_UNAVAILABLE`: gợi ý giờ gần nhất còn trống (`details.suggested_start_at`). Tính năng phát triển trong tương lai, không làm trong bài nộp. Quy tắc đã chốt trong `BOOKING-WORKFLOW-VI.md`.
- `422 OUTSIDE_WORKING_HOURS`: gợi ý giờ gần nhất còn trống. Cũng là tính năng trong tương lai.
- Log mỗi lần đặt lịch (mục 4b, câu 8). Đã làm.
- Idempotency cho request đặt lịch (mục 4b).
- Cảnh báo lịch kế tiếp có nguy cơ trễ.
- Rate limit đặt lịch (mục 4b, câu 7), ngay khi luồng đặt chạy được.

## 7. API bắt đầu và hoàn thành công việc

`PATCH /api/appointments/:appointment_id/start` dùng token của kỹ thuật viên được phân công, không cần body. Server ghi thời điểm thực tế vào `started_at` và trả `200` với `data.id` và `data.started_at` theo giờ Việt Nam. Gửi lại trong khi công việc đang diễn ra trả cùng thời điểm đã ghi.

Đã chốt: khách đến trễ vẫn được bắt đầu khi còn trước `scheduled_end_at`, kể cả khi ca này sẽ đè lên lịch sau; lịch sau chấp nhận bị trễ và server ghi log cảnh báo. Kỹ thuật viên quyết định có làm ca đến trễ hay không: nếu sẽ lấn nhiều sang lịch sau thì không nên bấm bắt đầu. Giới hạn đã biết: lịch sau bị chờ đến quá `scheduled_end_at` của chính nó thì không bắt đầu được. Đúng hoặc sau `scheduled_end_at` thì không được bắt đầu. Đã chốt: không cho bắt đầu trước giờ hẹn, khách đến sớm chờ đến giờ. Khoang, kỹ thuật viên hoặc xe đang ở ca khác chỉ bắt đầu được ca này khi ca kia đã hoàn thành. Transaction dùng cùng khoá đại lý với luồng đặt lịch; khi bắt đầu còn khoá thêm theo biển số, vì một xe có thể có lịch ở hai đại lý.

| HTTP | Mã | Khi nào |
|---|---|---|
| 400 | `VALIDATION_DTO_FAILED` | ID lịch hẹn sai định dạng hoặc ngoài phạm vi |
| 401 / 403 | `UNAUTHORIZED` / `FORBIDDEN` | Thiếu quyền truy cập |
| 404 | `APPOINTMENT_NOT_FOUND` | Lịch không tồn tại hoặc không được giao cho kỹ thuật viên này |
| 409 | `APPOINTMENT_TOO_EARLY` | Chưa tới giờ bắt đầu theo lịch |
| 409 | `APPOINTMENT_START_EXPIRED` | Đã đến hoặc qua `scheduled_end_at` |
| 409 | `APPOINTMENT_NOT_STARTABLE` | Lịch đã huỷ, đã hoàn thành hoặc trạng thái đã đổi khi cập nhật |
| 409 | `APPOINTMENT_RESOURCES_BUSY` | Khoang, kỹ thuật viên hoặc xe còn ca đang làm |
| 503 | `DATABASE_UNAVAILABLE` | Không thể truy cập database hoặc transaction hết thời gian |

`PATCH /api/appointments/:appointment_id/complete` cũng dùng token của kỹ thuật viên được phân công, không cần body. Server ghi `completed_at` và trả `200` với `data.id` và `data.completed_at`. Gửi lại trả cùng thời điểm đã ghi. Lịch chưa bắt đầu hoặc đã huỷ trả `409 APPOINTMENT_NOT_COMPLETABLE`; các mã 400, 401, 403, 404, 503 như API bắt đầu.

Đã chốt: chống bấm nhầm hoàn thành là việc của giao diện, bằng một bước xác nhận trước khi gọi API. Backend không có hoàn tác (giới hạn đã biết); phạm vi bài này không hiện thực giao diện.

Đã chốt: ca làm xong mà chưa bấm bắt đầu thì không hoàn thành được, và sau `scheduled_end_at` cũng không bắt đầu bù được (giới hạn đã biết). Không cho hoàn thành thẳng một ca chưa bắt đầu, vì `started_at` sẽ trống hoặc phải điền số giả.

Đã chốt: admin đóng được ca đã bắt đầu mà bị bỏ quên, qua `PATCH /api/admin/appointments/:appointment_id/complete`. Quy tắc và mã lỗi như API hoàn thành, riêng 404 chỉ khi lịch không tồn tại. Admin không thuộc đại lý nào nên đóng được ca ở mọi đại lý. Database chưa có cột ghi người đóng, nên server ghi log.

## 8. API khách huỷ lịch

`PATCH /api/appointments/:appointment_id/cancel` dùng token của khách sở hữu lịch, không cần body. Đã chốt, lấy lịch 09:00–10:00 làm ví dụ:

| Trường hợp | Kết quả |
|---|---|
| Huỷ trước 09:00, chưa bắt đầu | `200`, nhả khoang, kỹ thuật viên, xe |
| Huỷ từ 09:00 đến trước 10:00, chưa bắt đầu | `200`, nhả phần thời gian còn lại |
| Từ 10:00 trở đi | `409 APPOINTMENT_NOT_CANCELABLE` |
| Đã bắt đầu hoặc đã hoàn thành | `409 APPOINTMENT_NOT_CANCELABLE` |
| Đã huỷ, gọi lại | `200`, trả giờ huỷ cũ |
| Lịch của người khác hoặc không tồn tại | `404 APPOINTMENT_NOT_FOUND` |

Các mã 400, 401, 403, 503 như API bắt đầu. Huỷ dùng cùng khoá đại lý với bắt đầu nên hai thao tác đồng thời chỉ một bên thành công. Không hoàn tác được. Chưa có (ngoài phạm vi hiện tại): hạn báo trước, phạt, admin huỷ hộ.
