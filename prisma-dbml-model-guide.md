# Thiết lập Prisma, PostgreSQL và Model từ DBML

Dùng tài liệu này để hướng dẫn agent triển khai database cho project Express + TypeScript dùng npm. Luồng ứng dụng giống PlusAI Backend: **Router → Controller → Service → Model → Prisma Client → PostgreSQL**. Model ở đây là lớp đọc và ghi dữ liệu. Các khai báo `model` trong Prisma schema mô tả bảng và sinh kiểu dữ liệu cho Prisma Client.

Dùng file `.dbml` của project đích làm đầu vào. Các bảng `courses` và `lessons` bên dưới chỉ minh họa cách ánh xạ. Chọn PostgreSQL nếu DBML và yêu cầu project dùng PostgreSQL hoặc chưa chỉ định hệ quản trị. Nếu DBML chỉ định hệ khác, dùng provider, adapter và kiểu dữ liệu tương ứng với hệ đó.

## 1. Cài đặt bằng npm

Chạy từ thư mục gốc project đích. Ví dụ dùng Node.js 22.12+ và ghim Prisma 7.8.0 để CLI, client và adapter cùng phiên bản. Cấu hình mẫu dùng CommonJS như [hướng dẫn setup Express](./express-typescript-setup.md).

```bash
npm install @prisma/client@7.8.0 @prisma/adapter-pg@7.8.0 pg@8 dotenv
npm install -D prisma@7.8.0 @types/pg@8 cross-env
```

Tạo `prisma/schema.prisma` và `prisma.config.ts` theo các bước tiếp theo. Giữ `package-lock.json` trong Git.

## 2. Đọc DBML và chuyển sang Prisma schema

Trước khi tạo migration, lập bảng đối chiếu DBML → Prisma cho các bảng, cột và ràng buộc. Đọc toàn bộ file DBML, gồm các `Ref` khai báo riêng, `Enum`, `indexes` và cấu hình được dùng lại.

| DBML / PostgreSQL | Prisma |
| --- | --- |
| Tên bảng hoặc cột khác quy ước TypeScript | Dùng `@@map("table_name")` và `@map("column_name")` để giữ tên vật lý. |
| `[pk]`, `[increment]` | Dùng `@id`, `@default(autoincrement())` theo khai báo. Khóa chính ghép dùng `@@id([...])`. |
| `[not null]`, hoặc cột cho phép null | Dùng kiểu bắt buộc hoặc hậu tố `?` tương ứng. Field quan hệ phải khớp tính nullable của khóa ngoại. |
| `bigint`, `uuid`, `varchar(n)`, `numeric(p,s)` | Lần lượt dùng `BigInt`, `String @db.Uuid`, `String @db.VarChar(n)`, `Decimal @db.Decimal(p,s)`. Đối chiếu cả precision của timestamp và sự khác biệt giữa `timestamp` với `timestamptz`. |
| `[unique]`, index hoặc unique ghép | Dùng `@unique`, `@@index([...])` và `@@unique([...])`. Giữ thứ tự cột. Dùng `map:` nếu cần giữ tên constraint hoặc index. |
| `Ref` | Dùng scalar FK và relation field có `@relation(fields: [...], references: [...])`. Thêm quan hệ ngược. Giữ hành vi `onDelete`, `onUpdate` theo thiết kế. |
| Quan hệ 1–1 và N–N | Quan hệ 1–1 cần FK duy nhất hoặc FK cũng là PK. Dùng model bảng nối tường minh nếu DBML đã mô tả bảng nối hoặc quan hệ có thêm cột. |
| Enum và giá trị mặc định | Ánh xạ giá trị, tên và default theo DBML. Phân biệt default chạy trong database với default do Prisma xử lý. |

Liệt kê các chi tiết cần kiểm tra bằng SQL, ví dụ trigger, extension, biểu thức mặc định đặc thù, hoặc constraint mà schema Prisma của phiên bản đang dùng không biểu diễn đầy đủ. Nếu cần giữ chúng, thêm SQL vào migration sau khi xem xét. Với thông tin mơ hồ có thể làm thay đổi dữ liệu hoặc cardinality, ghi rõ điểm cần xác nhận trước khi áp dụng migration.

Ví dụ DBML:

```dbml
Table courses {
  id integer [pk, increment]
  name varchar(120) [not null]
  created_at timestamptz [not null, default: `now()`]
}

Table lessons {
  id integer [pk, increment]
  course_id integer [not null]
  title varchar(120) [not null]

  indexes {
    (course_id, title) [unique]
  }
}

Ref: lessons.course_id > courses.id [delete: restrict, update: cascade]
```

Ví dụ `prisma/schema.prisma` tương ứng:

```prisma
generator client {
  provider     = "prisma-client"
  output       = "../src/infra/prisma-client"
  moduleFormat = "cjs"
}

datasource db {
  provider = "postgresql"
}

model Course {
  id        Int      @id @default(autoincrement())
  name      String   @db.VarChar(120)
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz(6)
  lessons   Lesson[]

  @@map("courses")
}

model Lesson {
  id       Int    @id @default(autoincrement())
  courseId Int    @map("course_id")
  title    String @db.VarChar(120)
  course   Course @relation(fields: [courseId], references: [id], onDelete: Restrict, onUpdate: Cascade)

  @@unique([courseId, title])
  @@map("lessons")
}
```

Ở bước triển khai thật, thay hai model minh họa bằng các model đối chiếu từ DBML. Ví dụ trên dùng precision mặc định của PostgreSQL cho `timestamptz` là 6. Nếu starter dùng ESM thay cho CommonJS, cấu hình generator và import theo module format hiện có. Tài liệu tham khảo: [DBML syntax](https://dbml.dbdiagram.io/docs/), [Prisma Schema API v7](https://www.prisma.io/docs/orm/v7/reference/prisma-schema-reference).

## 3. Cấu hình môi trường cho Prisma CLI và Express

Giữ cơ chế nạp env từ starter: `src/config/env.ts` chọn `.env.development` khi `NODE_ENV=development`, `.env.test` khi `NODE_ENV=test` và `.env` cho các trường hợp còn lại. Nếu project dùng loader khác, trỏ cả CLI và app về loader đó.

Thêm biến mẫu vào `.env.example`. Điền URL local thật vào `.env.development`. Dùng database test riêng trong `.env.test` khi cần kiểm thử. Deployment truyền biến môi trường từ hệ thống triển khai. Địa chỉ dưới đây chỉ là mẫu.

```dotenv
DATABASE_URL=postgresql://app_user:replace_me@localhost:5432/app_dev?schema=public
```

Tạo `prisma.config.ts` ở root. Đọc `process.env.DATABASE_URL` trực tiếp để có thể generate client trong bước build không có thông tin kết nối database. Các lệnh thực sự truy cập database vẫn cần URL hợp lệ.

```ts
import './src/config/env';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env.DATABASE_URL },
});
```

Thêm `src/infra/prisma-client/` vào `.gitignore` nếu client được sinh trong build. Giữ schema và migration SQL trong Git. Tiếp tục dùng `.env.example` để chia sẻ tên biến.

## 4. Tạo migration và sinh client

Với database PostgreSQL dev mới, tạo database local trước. Tài khoản dev dùng với `migrate dev` cần quyền tạo shadow database hoặc phải cấu hình shadow database riêng. Xác nhận URL đang trỏ tới database dev trước khi chạy lệnh migration.

Gộp các script sau vào `package.json`.

```json
{
  "scripts": {
    "db:validate": "prisma validate",
    "db:generate": "prisma generate",
    "db:migrate:plan": "cross-env NODE_ENV=development prisma migrate dev --create-only",
    "db:migrate:dev": "cross-env NODE_ENV=development prisma migrate dev",
    "db:migrate:status": "cross-env NODE_ENV=development prisma migrate status",
    "db:migrate:deploy": "prisma migrate deploy"
  }
}
```

```bash
npx prisma format
npm run db:validate
npm run db:migrate:plan -- --name init
```

Đọc `prisma/migrations/*/migration.sql` vừa sinh và đối chiếu kiểu dữ liệu, PK, FK, unique, index, default và hành vi xóa/cập nhật với DBML. Sau khi xác nhận:

```bash
npm run db:migrate:dev
npm run db:migrate:status
npm run db:generate
```

Thêm `npm run db:generate` vào các hook `predev`, `pretypecheck`, `prebuild` trước các bước cần client. Giữ lệnh sinh Swagger đang có trong các hook đó. Prisma 7 cần gọi `generate` riêng.

Nếu project đã có PostgreSQL với bảng hoặc dữ liệu, đối chiếu schema thật với DBML trước. Có thể dùng `npx prisma db pull --print` với URL của môi trường đã được cấp quyền để xem kết quả introspection mà không ghi đè schema. Thiết lập baseline theo lịch sử database trước khi quản lý bằng Prisma Migrate. Với staging và production, áp dụng các migration đã review từ pipeline bằng `npm run db:migrate:deploy` với `DATABASE_URL` do môi trường triển khai truyền vào. Tài liệu tham khảo: [Prisma CLI v7](https://www.prisma.io/docs/orm/v7/reference/prisma-cli-reference), [Baselining](https://www.prisma.io/docs/orm/prisma-migrate/workflows/baselining).

## 5. Khởi tạo Prisma Client dùng chung

Tạo `src/config/prisma.ts`. Import loader trước khi đọc URL và dùng chung một Prisma Client cho tiến trình Express.

```ts
import './env';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../infra/prisma-client/client';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL is required');
}

export const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});
```

Các model import client này. Script chạy một lần có thể gọi `await prisma.$disconnect()` trong `finally`. Trong Express, kết nối được tái sử dụng qua các request. Tài liệu tham khảo: [Prisma 7 database drivers](https://www.prisma.io/docs/orm/v7/core-concepts/supported-databases/database-drivers).

## 6. Thay Model mock bằng Model truy vấn PostgreSQL

Ví dụ với [hướng dẫn API mock](./express-layered-architecture-guide.md). Đoạn dưới đây khớp với hai bảng ví dụ. Với project thật, chọn fields và kiểu ID theo schema đã chuyển từ DBML. Model chỉ truy vấn dữ liệu. Service quyết định khi nào tài nguyên thiếu là lỗi 404, còn controller gửi response HTTP.

```ts
import { prisma } from '../config/prisma';
import type { CreateCourseDto } from '../lib/types/course.type';

const courseSelect = { id: true, name: true } as const;

export class CourseModel {
  findAll() {
    return prisma.course.findMany({
      select: courseSelect,
      orderBy: { id: 'asc' },
    });
  }

  async findById(id: number) {
    const course = await prisma.course.findUnique({
      where: { id },
      select: courseSelect,
    });
    return course ?? undefined;
  }

  create(input: CreateCourseDto) {
    return prisma.course.create({
      data: { name: input.name },
      select: courseSelect,
    });
  }
}
```

Nếu DBML dùng `bigint`, dùng `BigInt` từ model đến service và ánh xạ sang chuỗi khi đưa vào JSON. Với `Decimal`, dùng chuỗi nếu API cần giữ chính xác giá trị. Với thao tác ghi nhiều bảng cần cùng thành công, điều phối transaction ở service và truyền transaction client xuống model. Khi ánh xạ lỗi ràng buộc sang mã HTTP, chỉ ánh xạ lỗi đã hiểu và có hợp đồng với client.

## 7. Kiểm tra và bàn giao

- Chạy `npm run db:validate`, `npm run db:generate`, `npm run typecheck` và `npm run build`.
- Trên database dev của project đích, kiểm tra migration đã được áp dụng bằng `npm run db:migrate:status`.
- Chạy API bằng `npm run dev`. Tạo một bản ghi qua endpoint POST, đọc lại bằng GET và kiểm tra bản ghi vẫn tồn tại sau khi khởi động lại API. Nếu chưa có endpoint, kiểm tra bằng script tạo Prisma Client, gọi một truy vấn đọc hoặc ghi qua model và đóng kết nối trong `finally`.
- Kiểm tra quan hệ, unique, nullability và hành vi xóa theo DBML trên dữ liệu mẫu. Kiểm tra response JSON nếu có `BigInt` hoặc `Decimal`.
- Bàn giao danh sách bảng đã ánh xạ, sai khác cần xác nhận, migration đã tạo, lệnh chạy và các kết quả đã kiểm tra.

Tham chiếu trong PlusAI Backend: [schema Prisma](apps/api/prisma/schema.prisma), [Prisma config](apps/api/prisma.config.ts), [khởi tạo client](apps/api/src/config/prisma.ts) và [CourseModel](apps/api/src/models/course.model.ts).
