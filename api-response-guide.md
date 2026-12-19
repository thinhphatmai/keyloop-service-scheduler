# Chuẩn hóa JSON response cho Express API

Dùng tài liệu này để triển khai hợp đồng response tương tự `apps/api` của PlusAI Backend trong project Express 5 + TypeScript. Áp dụng cho các endpoint JSON của ứng dụng. Với endpoint tải file hoặc webhook có hợp đồng riêng với bên tích hợp, giữ định dạng response theo hợp đồng đó.

## 1. Hợp đồng response

Response thành công có `success: true`, `data` và `message` tùy chọn. Ví dụ HTTP 200 cho `GET /health`.

```json
{
  "success": true,
  "data": {
    "status": "ok",
    "timestamp": "2026-12-19T00:00:00.000Z"
  },
  "message": "API is running"
}
```

Response lỗi có `success: false` và đối tượng `error`. Client có thể dựa vào `error.code` để xử lý theo từng trường hợp. `error.message` là nội dung để hiển thị hoặc chẩn đoán. `error.details` có thể chứa thông tin bổ sung phù hợp cho client.

```json
{
  "success": false,
  "error": {
    "code": "COURSE_NOT_FOUND",
    "message": "Course not found"
  }
}
```

Dùng status HTTP phù hợp với kết quả. Ví dụ 200 khi đọc hoặc cập nhật thành công, 201 khi tạo mới, 400 khi dữ liệu đầu vào không hợp lệ, 404 khi tài nguyên không tồn tại và 500 khi gặp lỗi ngoài dự kiến. Khi tác vụ thành công và không có dữ liệu trả về, có thể dùng `data: null` với HTTP 200. HTTP 204 có body rỗng.

## 2. Tạo kiểu dữ liệu và helper dùng chung

Tạo `src/lib/types/api-response.type.ts`.

```ts
export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
  message?: string;
  meta?: PaginationMeta;
}

export interface ApiError<TDetails = unknown> {
  success: false;
  error: {
    code: string;
    message: string;
    details?: TDetails;
  };
}

export type ApiResponse<TData, TDetails = unknown> =
  | ApiSuccess<TData>
  | ApiError<TDetails>;
```

Tạo `src/lib/utils/response.ts`. Giữ thứ tự tham số giống các helper trong PlusAI.

```ts
import type { Response } from 'express';
import type {
  ApiError,
  ApiSuccess,
  PaginationMeta,
} from '../types/api-response.type';

export function successResponse<T>(
  res: Response,
  data: T,
  message?: string,
  statusCode = 200,
  meta?: PaginationMeta,
) {
  const payload: ApiSuccess<T> = { success: true, data, message, meta };
  return res.status(statusCode).json(payload);
}

export function failResponse<TDetails>(
  res: Response,
  errorCode: string,
  errorMessage: string,
  statusCode = 400,
  details?: TDetails,
) {
  const payload: ApiError<TDetails> = {
    success: false,
    error: { code: errorCode, message: errorMessage, details },
  };

  return res.status(statusCode).json(payload);
}
```

Các trường tùy chọn có giá trị `undefined` được lược bỏ khi Express serialize JSON. Dùng `null` khi hợp đồng cần có trường `data` với giá trị rỗng rõ ràng.

## 3. Xử lý lỗi tập trung

Tạo `src/lib/types/app-error.type.ts`.

```ts
export class AppError extends Error {
  constructor(
    public readonly errorCode: string,
    public readonly statusCode: number,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}
```

Trong service, ném lỗi nghiệp vụ với mã ổn định. Ví dụ `throw new AppError('COURSE_NOT_FOUND', 404, 'Course not found')`. Controller dùng `successResponse` cho kết quả thành công và chuyển lỗi qua `next(error)` nếu có `try/catch`. Express 5 cũng chuyển lỗi từ Promise bị reject trong async handler đến error middleware.

Tạo `src/middlewares/error.middleware.ts` và đăng ký với `app.use(errorHandler)` sau các route. Khai báo đủ bốn tham số.

```ts
import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../lib/types/app-error.type';
import { failResponse } from '../lib/utils/response';

export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  next: NextFunction,
) {
  if (res.headersSent) {
    return next(error);
  }

  if (error instanceof AppError) {
    return failResponse(
      res, error.errorCode, error.message, error.statusCode, error.details,
    );
  }

  const parserError = error as { type?: string } | null;
  if (parserError?.type === 'entity.too.large') {
    return failResponse(res, 'PAYLOAD_TOO_LARGE', 'Request body is too large', 413);
  }

  if (parserError?.type === 'entity.parse.failed') {
    return failResponse(res, 'VALIDATION_ERROR', 'Invalid JSON body', 400);
  }

  console.error(error);
  const exposeDebug = process.env.NODE_ENV === 'development' &&
    error instanceof Error;

  return failResponse(
    res,
    'INTERNAL_SERVER_ERROR',
    exposeDebug ? error.message : 'Internal server error',
    500,
    exposeDebug ? error.stack : undefined,
  );
}
```

Nếu project dùng Zod như PlusAI, chuyển lỗi schema thành `AppError('VALIDATION_DTO_FAILED', 400, message, details)`. Repo dùng mảng thông báo từ `error.issues` làm `details` và nối chúng thành `message`. Với thông tin gửi cho client, chỉ đưa vào những chi tiết có thể công khai.

Ví dụ middleware trên dùng thông báo cố định cho lỗi JSON parser và chỉ trả chi tiết lỗi bất ngờ khi `NODE_ENV=development`. Trong repo hiện tại, middleware dùng thông báo từ parser và hiện chi tiết lỗi bất ngờ ở các môi trường ngoài production.

## 4. Response phân trang

Repo có hai cách biểu diễn. Khi sửa endpoint có sẵn, giữ shape mà frontend đang dùng. Khi tạo contract mới, chọn một cách và mô tả rõ trong OpenAPI.

**Metadata ở cấp ngoài**, như danh sách yêu cầu chi trả KOL.

```ts
return successResponse(res, items, 'Items retrieved', 200, { total, page, limit });
```

Kết quả có `data` là mảng và `meta` chứa `total`, `page`, `limit`.

**Metadata trong `data`**, như danh sách gói membership.

```ts
return successResponse(res, {
  data: items,
  total,
  page,
  limit,
  totalPages: Math.ceil(total / limit),
}, 'Items retrieved');
```

`total` là tổng số bản ghi theo bộ lọc. Kiểm tra `page` và `limit` là số nguyên dương trước khi phân trang.

## 5. Cập nhật OpenAPI và kiểm tra

- Nếu làm tiếp từ [hướng dẫn thiết lập API](./express-typescript-setup.md), cập nhật `GET /health` để dùng `successResponse`. Sửa chú thích `#swagger.responses[200]` theo body mới và sinh lại spec bằng `npm run swagger`.
- Mô tả response thành công, lỗi và metadata phân trang trong OpenAPI theo đúng endpoint. Đưa schema dùng chung vào `components.schemas` khi nhiều endpoint cùng tham chiếu.
- Kiểm tra `GET /health` trả 200 với `success: true` và `data.status` bằng `ok`. Nếu có endpoint tạo tài nguyên, kiểm tra status 201.
- Kiểm tra lỗi nghiệp vụ trả đúng status và `error.code`, request JSON sai trả 400, lỗi bất ngờ trả 500 và không lộ stack ở production.
- Nếu có endpoint phân trang, kiểm tra cả danh sách có dữ liệu và danh sách rỗng. Đối chiếu vị trí các trường phân trang với OpenAPI.
- Chạy typecheck, build và kiểm tra response thực tế trước khi bàn giao.

## File tham chiếu trong PlusAI Backend

- [Kiểu response](apps/api/src/lib/types/api-response.type.ts) và [helper response](apps/api/src/lib/utils/response.ts)
- [AppError](apps/api/src/lib/types/app-error.type.ts), [error middleware](apps/api/src/middlewares/error.middleware.ts) và [validation middleware](apps/api/src/middlewares/validate.middleware.ts)
- [Health endpoint](apps/api/src/app.ts), [phân trang membership](apps/api/src/controllers/membership.controller.ts) và [phân trang yêu cầu chi trả KOL](apps/api/src/controllers/kol-payout.controller.ts)
