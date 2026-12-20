# API đặt lịch: nội dung thảo luận

Trạng thái: **Đã chốt** (đã thống nhất), **Đề xuất** (quan điểm của AI, chờ bạn quyết). Chưa có phần nào được hiện thực.

Các quyết định ở mục 4 và 4b đã chốt. Kế hoạch triển khai ở mục 5.

Quy tắc nghiệp vụ gốc nằm trong `BOOKING-WORKFLOW-VI.md`.

## 1. Luồng xử lý (theo quy tắc đã chốt)

1. Kiểm tra request và quyền khách hàng.
2. Lấy thời lượng dịch vụ, tính giờ kết thúc.
3. Kiểm tra giờ làm việc: 07:30–17:00, thứ Hai đến thứ Bảy, giờ `Asia/Ho_Chi_Minh`.
4. Tìm khoang trống và kỹ thuật viên đủ chuyên môn còn rảnh.
5. Chọn ngẫu nhiên, xác suất đều, một khoang và một kỹ thuật viên trong số đang rảnh (đã chốt, thay quy tắc ít phút nhất).
6. Lưu lịch. Nếu tài nguyên vừa bị người khác giành thì thử lại một lần.
7. Vẫn không được thì báo giờ không khả dụng. Giờ gợi ý làm sau (mục 6).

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

`SERVICE_NOT_OFFERED` không kèm giờ gợi ý, vì không giờ nào đặt được.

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

10 request / 15 phút cho mỗi khách hàng (không theo IP), chỉ tính request đúng định dạng. Làm sau khi luồng đặt lịch chạy được.

- Con số là giả định.
- Giới hạn đã biết: chỉ chặn spam, không chặn giữ chỗ ảo. Mở rộng: giới hạn số lịch đang chờ của mỗi khách, xác thực OTP, đặt cọc.

### Câu 8. Ghi log gì khi đặt lịch? (đã chốt nội dung, làm sau)

Mỗi request đặt lịch ghi một dòng JSON: `event`, `request_id` (trả về cả trong header `X-Request-Id`), `outcome`, `error_code`, `dealership_id`, `service_type_id`, `customer_id`, `retried`, `duration_ms`.

- Không ghi biển số, số điện thoại, họ tên, token.
- Chưa thêm thư viện, dùng `console.log` chuỗi JSON.
- Metrics và tracing (OpenTelemetry) chỉ mô tả trong tài liệu thiết kế.
- Đề bài yêu cầu observability, nên cần làm trước khi nộp.

### Idempotency (chưa làm, lưu để làm sau)

Tình huống: lịch đã lưu nhưng client không nhận được phản hồi rồi gửi lại.

- Hiện tại: không tạo lịch trùng (ràng buộc một xe không trùng giờ), nhưng client nhận `409 VEHICLE_ALREADY_BOOKED` dù lần đầu đã thành công.
- Đề xuất khi làm: coi là request lặp khi cùng khách, biển số, dịch vụ, đại lý, giờ bắt đầu và lịch chưa huỷ, trả `200` kèm lịch cũ. Kiểm tra ngay sau bước định dạng. Hai request giống hệt đến cùng lúc thì request bị database chặn tìm lại và trả cùng lịch.
- Mở rộng hơn: header `Idempotency-Key` với bảng lưu response.

### Khối 4.6: xe đã có lịch chồng giờ chưa? (đã chốt)

- 4.6 chỉ xét **một xe** (theo biển số đã chuẩn hoá), ở mọi đại lý, mọi khách. Khoang và kỹ thuật viên xét ở 4.7.
- Lịch chưa huỷ chiếm chỗ từ `scheduled_start_at` đến giờ sớm hơn giữa `scheduled_end_at` và `completed_at`, khoảng `[)`: lịch nối tiếp được nhận.
- `completed_at` được hỗ trợ ngay. `started_at` và API để kỹ thuật viên bấm bắt đầu, hoàn thành **làm sau**.
- Ca trước quá giờ mà chưa xong vẫn cho đặt lịch sau. Giới hạn đã biết: lịch sau có thể bị trễ.
- Trùng thì trả `409 VEHICLE_ALREADY_BOOKED`, không tiết lộ lịch của ai.
- Kiểm tra ở service để báo lỗi sớm; ràng buộc database mới chặn được request đồng thời.

Ví dụ với lịch cũ 09:00–09:45:

| Đặt mới | Tình huống | Kết quả |
|---|---|---|
| 09:30 | Chưa hoàn thành | Chặn |
| 09:30 | Hoàn thành lúc 09:29 | Nhận |
| 09:52 | 09:50 vẫn chưa xong | Nhận |

### Chờ thảo luận ở 4.7: khoang, kỹ thuật viên đang làm quá giờ

**Chưa chốt.** Ghi lại để lấy làm ví dụ khi thảo luận.

**Vấn đề.** Hệ thống không tự biết ca cũ đã xong chưa. Theo cách tính hiện tại, sau `scheduled_end_at` thì khoang và kỹ thuật viên được coi là rảnh, dù ngoài đời có thể còn bận. Khi chọn ngẫu nhiên, khách khác có thể được xếp đúng vào khoang xe cũ đang nằm.

**Đề xuất nhận biết đang trễ** (đủ cả ba): có `started_at`, chưa có `completed_at`, đã quá `scheduled_end_at`.

- Không được dùng quy tắc "quá giờ mà chưa có `completed_at`" không kèm `started_at`: chưa có API nào ghi `completed_at`, nên mọi lịch đã qua giờ sẽ giữ khoang và kỹ thuật viên mãi.
- Khi chưa có API ghi `started_at`, quy tắc ba điều kiện không lịch nào thoả, nên không chặn nhầm.

**Câu hỏi: khoang đang trễ bị loại cho lịch bắt đầu trong bao lâu?** Ví dụ bây giờ 09:20, khoang 1 đáng lẽ xong lúc 09:00:

| Khách đặt lúc | Xếp vào khoang 1? |
|---|---|
| 09:22 | Không, xe cũ còn ở đó |
| 09:45 | Rủi ro |
| 15:30 | Được |
| Ngày mai | Được |

**Đề xuất:** 1 giờ tính từ hiện tại (phương án khác: 30 phút). Lịch bắt đầu trước 10:20 không xếp vào khoang hay kỹ thuật viên đang trễ, từ 10:20 thì bình thường. Còn khoang, người khác rảnh thì khách vẫn đặt được. Con số là giả định, chưa có số liệu.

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

## 6. Mở rộng sau khi bản cơ bản hoàn thành (đã chốt)

- `409 SLOT_UNAVAILABLE`: gợi ý giờ gần nhất còn trống (`details.suggested_start_at`). Đây là quy tắc đã chốt trong `BOOKING-WORKFLOW-VI.md`, chỉ lùi thời điểm làm, không bỏ.
- `422 OUTSIDE_WORKING_HOURS`: gợi ý giờ gần nhất còn trống.
- Log mỗi lần đặt lịch (mục 4b, câu 8).
- Idempotency cho request đặt lịch (mục 4b).
- API để kỹ thuật viên bắt đầu và hoàn thành lịch; cảnh báo lịch kế tiếp có nguy cơ trễ.
- Rate limit đặt lịch (mục 4b, câu 7), ngay khi luồng đặt chạy được.
