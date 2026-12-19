# Thiết lập Express, TypeScript và Swagger bằng npm

Dùng hướng dẫn này để thiết lập một project mới với `GET /health` và Swagger UI tại `/api-docs`. Luồng tài liệu giống `apps/api` của PlusAI Backend. `swagger-autogen` đọc Express routes và chú thích `#swagger.*` để sinh spec OpenAPI 3.0.0. `swagger-ui-express` hiển thị spec đã sinh.

## 1. Cài package

Dùng Node.js 22 trở lên. Chạy trong thư mục project đích. Nếu đã có `package.json`, bỏ qua `npm init -y` và bổ sung vào cấu hình hiện có.

```bash
npm init -y
npm install express@5 dotenv swagger-ui-express@5
npm install -D typescript@5.9 ts-node ts-node-dev cross-env swagger-autogen@2.23.7 \
  @types/node@22 @types/express@5 @types/swagger-ui-express@4
```

Giữ `package-lock.json` trong Git. Ví dụ dưới đây dùng CommonJS như API hiện tại.

## 2. Cấu hình TypeScript và npm scripts

Tạo `tsconfig.json`.

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "Node16",
    "rootDir": "src",
    "outDir": "dist",
    "strict": true,
    "esModuleInterop": true,
    "resolveJsonModule": true,
    "skipLibCheck": true
  },
  "include": ["src/**/*.ts"]
}
```

Gộp các trường sau vào `package.json`. Các script `predev`, `prebuild` và `pretypecheck` sinh tài liệu trước khi TypeScript đọc file JSON.

```json
{
  "type": "commonjs",
  "scripts": {
    "swagger": "ts-node src/config/swagger.ts",
    "predev": "npm run swagger",
    "dev": "cross-env NODE_ENV=development ts-node-dev --respawn src/server.ts",
    "pretypecheck": "npm run swagger",
    "typecheck": "tsc --noEmit",
    "prebuild": "npm run swagger",
    "build": "tsc",
    "start": "node dist/server.js"
  }
}
```

## 3. Cấu hình biến môi trường

Tạo `.env.example` với `PORT=4000`. Sao chép sang `.env.development` nếu chưa có file local. Thêm `node_modules/`, `dist/`, `src/generated/` và `.env*` vào `.gitignore`, với dòng `!.env.example` sau `.env*`.

Tạo `src/config/env.ts`. Dev đọc `.env.development`, test đọc `.env.test`, còn các trường hợp khác đọc `.env`. Biến đã có trong process được ưu tiên.

```ts
import dotenv from 'dotenv';

const nodeEnv = process.env.NODE_ENV;
const envFile =
  nodeEnv === 'development' ? '.env.development' :
  nodeEnv === 'test' ? '.env.test' : '.env';

dotenv.config({ path: envFile });

const port = Number(process.env.PORT ?? 4000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535');
}

export const config = {
  port,
  nodeEnv: process.env.NODE_ENV,
};
```

## 4. Tạo endpoint và chú thích Swagger

Tạo `src/routes/health.route.ts`. Đặt chú thích `#swagger.*` trong khai báo route. Khi thêm endpoint, mô tả request và response ngay tại route tương ứng. Các schema tái sử dụng có thể đặt trong `components.schemas` của file cấu hình Swagger.

```ts
import { Router } from 'express';

const router = Router();

router.get(
  '/health',
  /*
    #swagger.tags = ['Health']
    #swagger.summary = 'Check API health'
    #swagger.responses[200] = {
      description: 'API is running',
      content: {
        'application/json': {
          schema: {
            type: 'object',
            required: ['status'],
            properties: {
              status: { type: 'string', enum: ['ok'] }
            }
          }
        }
      }
    }
  */
  (_req, res) => {
    res.json({ status: 'ok' });
  },
);

export default router;
```

## 5. Sinh spec và mở Swagger UI

Tạo `src/config/swagger.ts`. Bắt đầu quét từ `src/app.ts` để generator lần theo các router được gắn vào Express. Mỗi lần sinh tài liệu sẽ ghi lại `src/generated/swagger.json`.

```ts
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import swaggerAutogen from 'swagger-autogen';

async function generateSwagger() {
  mkdirSync(join(__dirname, '../generated'), { recursive: true });

  const result = await swaggerAutogen({
    openapi: '3.0.0',
    autoHeaders: false,
  })('../generated/swagger.json', ['../app.ts'], {
    info: { title: 'Backend API', version: '1.0.0' },
    servers: [{ url: '/' }],
  });

  if (!result || !result.success) {
    throw new Error('Swagger generation failed');
  }
}

generateSwagger().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
```

Tạo `src/app.ts`. Giống repo PlusAI, chỉ mở Swagger UI khi `NODE_ENV` khác `production`.

```ts
import express from 'express';
import swaggerUi from 'swagger-ui-express';
import { config } from './config/env';
import swaggerDocument from './generated/swagger.json';
import healthRouter from './routes/health.route';

const app = express();

app.use(express.json());
app.use(healthRouter);

if (config.nodeEnv !== 'production') {
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));
}

export default app;
```

Tạo `src/server.ts`.

```ts
import app from './app';
import { config } from './config/env';

app.listen(config.port, () => {
  console.log(`API listening on port ${config.port}`);
});
```

## 6. Kiểm tra và bàn giao

1. Chạy `npm run swagger`. Xác nhận `src/generated/swagger.json` có `openapi: "3.0.0"`, `paths["/health"].get` và response 200 mô tả trường `status`.
2. Chạy `npm run typecheck` và `npm run build`. Xác nhận bản build có `dist/server.js` và `dist/generated/swagger.json`.
3. Chạy `npm run dev`. Dùng `curl -i http://localhost:4000/health` để xác nhận HTTP 200 với `{"status":"ok"}`. Mở `http://localhost:4000/api-docs/` và thử `GET /health` từ Swagger UI. Đổi cổng theo cấu hình local nếu cần.
4. Dừng dev server và chạy `npm start`. Kiểm tra lại `/health` trên bản build. Khi chạy với `NODE_ENV=production`, xác nhận `/health` vẫn trả 200 và `/api-docs/` trả 404.
5. Sau khi sửa chú thích route, chạy `npm run swagger` để cập nhật spec. Báo lại các file đã tạo, lệnh chạy và kết quả kiểm tra thực tế.

Endpoint mẫu chạy độc lập với cơ sở dữ liệu. PostgreSQL và Prisma có thể bổ sung khi có endpoint cần lưu dữ liệu.
