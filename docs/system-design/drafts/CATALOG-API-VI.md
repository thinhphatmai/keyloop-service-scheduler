# Giao việc: API danh sách đại lý và dịch vụ

File này dành cho agent hiện thực. Chỉ làm đúng phạm vi ở đây.

## 1. Bối cảnh

Dự án là backend đặt lịch bảo dưỡng xe (Scenario A), dùng TypeScript, Express 5, Prisma, PostgreSQL, ESM. Đọc `CLAUDE.md` và `AGENTS.md` trước.

API đặt lịch (làm sau, **không thuộc việc này**) cần `dealership_id` và `service_type_id`. Hiện chưa có cách nào lấy hai `id` này qua API.

## 2. Mục tiêu

Thêm hai API chỉ đọc:

- `GET /api/dealerships`
- `GET /api/service-types`

Truy cập: **công khai**, không cần token, vì không có dữ liệu cá nhân. Đây là đề xuất, hãy xác nhận với người dùng trước khi viết route.

## 3. Response

Theo response contract chung (`successResponse`), sắp xếp theo `id` tăng dần. Chưa cần phân trang hay lọc. Danh sách rỗng trả `200` với `data: []`.

`GET /api/dealerships`

```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "name": "Ben Thanh Service Center",
      "address": "12 Sample Street, District 1",
      "zone": { "id": 1, "name": "District 1" }
    }
  ]
}
```

`GET /api/service-types`

```json
{
  "success": true,
  "data": [{ "id": 1, "name": "Quick Inspection", "duration_minutes": 2 }]
}
```

Database không kết nối được thì trả `503`, theo cách `src/services/auth.service.ts` đang làm (`isDatabaseUnavailable`).

Không trả về khoang, kỹ thuật viên hay dữ liệu người dùng.

## 4. Cấu trúc code

Luồng: `routes → controllers → services → models → Prisma`.

- `src/models/`: truy vấn, chỉ `select` các trường ở mục 3. Lấy client bằng `getPrismaClient()`.
- `src/services/`: đổi lỗi database thành `AppError`.
- `src/controllers/`: gọi service rồi `successResponse`. Express 5 tự chuyển lỗi async, không cần try/catch.
- `src/routes/`: route kèm chú thích Swagger (xem `src/routes/auth/auth.route.ts`), đăng ký trong `src/routes/index.ts`.

Quy ước: field dạng `snake_case`, import tương đối có đuôi `.js`, message và dữ liệu mẫu bằng tiếng Anh. Không cần đổi schema hay migration.

## 5. Các bước

1. Tạo nhánh `feature/catalog-api` từ `master`.
2. Viết model, service, controller, route và Swagger.
3. Unit test trong `test/units/catalog/` (Vitest, không dùng database).
4. Integration test trong `test/integration/catalog/`. Tự tạo và dọn dữ liệu, tên có hậu tố ngẫu nhiên vì tên zone và dịch vụ là duy nhất. Các file test chạy song song, nên không giả định database chỉ có dữ liệu của mình. Theo cách `test/integration/register/register.fixture.ts` chặn mọi database khác `keyloop_test`.
5. Thêm ví dụ cURL và trạng thái vào `README.md`.

## 6. Kiểm tra trước khi báo xong

```sh
npm run typecheck
npm run build
npm test
npm run test:unit
docker compose -p keyloop-test --env-file .env.test up -d --wait postgres
NODE_ENV=test npx prisma migrate deploy
npm run test:integration
```

`npm run format:check` để kiểm tra định dạng.

## 7. Giới hạn

- Không làm API đặt lịch, không sửa phần auth.
- Không đọc hay commit file `.env*` (trừ `.env.example`), không commit `prisma/seed.ts`.
- Chỉ commit hoặc push khi người dùng yêu cầu. Không thêm dòng `Co-Authored-By`.
- Báo cáo ngắn những gì đã làm và kết quả test.
