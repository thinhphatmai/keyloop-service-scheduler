# Luồng đăng nhập (kế hoạch, chưa hiện thực)

Đã chọn: JWT access token, thư viện `jose`, có middleware xác thực và giới hạn số lần thử.

## 1. Đường đi của request

```
POST /api/auth/login
  → validateDto(LoginSchema)   kiểm tra định dạng dữ liệu
  → controller                 lấy body và IP, gọi service
  → service                    toàn bộ quyết định nghiệp vụ
  → model                      tìm user theo số điện thoại
  → controller                 trả JSON theo response contract
```

## 2. Tầng service: `loginUser({ phone_number, password }, client_ip)`

```mermaid
flowchart TD
    A["Khóa đếm = số điện thoại + IP"] --> B{"Đã đủ 5 lượt trong 15 phút?"}
    B -->|Đủ| R["429 TOO_MANY_ATTEMPTS + Retry-After"]
    B -->|Chưa| C["Ghi nhận trước một lượt thử"]
    C --> D["Tìm user theo số điện thoại"]
    D -->|Database không kết nối được| X["Hoàn lại lượt thử, trả 503"]
    D --> E{"Có user?"}
    E -->|Có| F["verifyPassword với hash của user"]
    E -->|Không| G["verifyPassword với hash giả"]
    F --> H{"Đúng mật khẩu?"}
    H -->|Sai| I["401 INVALID_CREDENTIALS"]
    G --> I
    H -->|Đúng| J["Xóa bộ đếm của khóa"]
    J --> K["Ký JWT"]
    K --> L["Trả token và thông tin công khai"]
```

### Lý do của từng bước

| Bước | Lý do |
|---|---|
| Kiểm tra giới hạn trước tiên | Request bị chặn không tốn truy vấn database hay công băm scrypt. |
| Ghi lượt thử **trước** khi kiểm tra mật khẩu | Nếu chỉ ghi sau khi sai, nhiều request gửi song song đều lọt qua bước kiểm tra. |
| Dùng hash giả khi không có user | Thời gian phản hồi gần như nhau, nên khó dò số nào đã đăng ký qua đăng nhập. |
| Một lỗi 401 chung | Không tiết lộ sai số điện thoại hay sai mật khẩu. |
| Hoàn lại lượt khi lỗi hệ thống | Database gặp sự cố thì khách không bị khóa oan. |

Lưu ý: API đăng ký hiện trả `409` khi số đã tồn tại, nên vẫn có thể dò tài khoản qua đường đó.

## 3. Token

- Thuật toán HS256, khóa bí mật `JWT_SECRET` (tối thiểu 32 ký tự).
- Payload: `sub` (`user_id`), `roles`, `iat`, `exp`. Không chứa số điện thoại hay họ tên.
- `roles` là mảng gồm `customer`, `admin`, `technician`, suy ra lúc đăng nhập từ các bảng hồ sơ tương ứng.
- Role có thể cũ cho đến khi token hết hạn. Thao tác nhạy cảm cần kiểm tra lại trong database. Role không thay cho việc kiểm tra quyền sở hữu lịch hẹn.
- Middleware `requireRole` để làm sau.
- Hết hạn sau 1 giờ. Không có refresh token và không thu hồi sớm được.

## 4. Route được bảo vệ: `requireAuth`

1. Đọc header `Authorization: Bearer <token>`.
2. Verify bằng `jose`, chỉ chấp nhận HS256.
3. Gắn `user_id` và `roles` vào `res.locals`.
4. Thiếu token, sai chữ ký hoặc hết hạn đều trả `401 UNAUTHORIZED`.

`GET /api/auth/me` dùng middleware này. API đặt lịch sau này sẽ dùng `user_id` để tìm hồ sơ khách hàng, không nhận `customer_id` từ client.

## 5. Phản hồi

| Trường hợp | HTTP | Mã lỗi |
|---|---|---|
| Thành công | 200 | — |
| Dữ liệu sai định dạng | 400 | `VALIDATION_DTO_FAILED` |
| Sai thông tin đăng nhập | 401 | `INVALID_CREDENTIALS` |
| Quá số lần thử | 429 | `TOO_MANY_ATTEMPTS` |
| Database không sẵn sàng | 503 | `DATABASE_UNAVAILABLE` |
| Chưa cấu hình `JWT_SECRET` | 503 | `AUTH_UNAVAILABLE` |

## 6. Giới hạn của bộ đếm

Bộ đếm nằm trong bộ nhớ: mất khi restart, không chia sẻ giữa nhiều instance và không chặn được tấn công từ nhiều IP. Nếu chạy sau reverse proxy, cần cấu hình `trust proxy` để lấy đúng IP của khách.
