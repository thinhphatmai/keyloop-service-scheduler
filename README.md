# Unified Service Scheduler

Backend implementation project for Scenario A of the Keyloop coding challenge. The scheduler lets a customer request a service for a vehicle at a dealership and receive a confirmed appointment when a service bay and a qualified technician are both available for the full service duration.

## Booking rules

- Customers book their own appointments. Each service type has a standard duration.
- All dealerships use the same workshop hours, Monday to Saturday from 07:30 to 17:00 in Vietnam time. An appointment must fit entirely within those hours.
- The system assigns a service bay and a technician from the selected dealership. The technician must be qualified for the requested service.
- Two confirmed appointments may share a bay or technician when their time windows do not overlap. One appointment may start exactly when the previous one ends.
- A vehicle cannot have overlapping appointments, at any dealership. An appointment completed early releases its bay, technician and vehicle from the completion time.
- Customers can cancel their own appointments before the scheduled end if service has not started. The canceled appointment stays in history and releases the bay, technician, and vehicle.

## Architecture

A mock client will call an Express REST API. A TypeScript service running on Node.js will validate requests, allocate resources, and persist confirmed appointments in PostgreSQL. Database constraints will protect against overlapping bookings when requests arrive concurrently.

- [Entity relationship diagram](docs/system-design/drafts/erd.mmd)
- [Database schema in DBML](docs/system-design/drafts/schema.dbml)

## Local development

The starter was verified with Node.js 24 and npm 11. From the repository root, install the locked dependencies and start the API.

```sh
npm ci
npm run dev
```

The starter defaults to port 3000 and can run without a database. In a second terminal, check the API.

```sh
curl -fsS http://localhost:3000/health
```

The health check returns HTTP 200 with `data.status` set to `ok` and a UTC timestamp in `data.timestamp`. The interactive Swagger UI is available at [http://localhost:3000/api-docs/](http://localhost:3000/api-docs/) outside production.

### Environment files

Use [`.env.example`](.env.example) as a template. Each command loads one environment file. Values already set in the process environment take precedence.

| Command | Environment file | Local port example |
| --- | --- | --- |
| `npm run dev` | `.env.development` | `PORT=3000` |
| `npm test`, `npm run test:unit`, `npm run test:integration` | `.env.test` | `PORT=3001` |
| `npm start` | `.env` by default | `PORT=3000` |

### Authentication secret

Login needs `JWT_SECRET`, at least 32 characters, to sign access tokens. Set a separate random value in `.env.development` and `.env.test`, which the template leaves empty. This command generates one:

```sh
openssl rand -hex 32
```

Without a valid secret the API still starts, but login and protected routes return HTTP 503.

### Local PostgreSQL

Prisma CLI uses the same environment loader as Express. `npm run db:validate` checks the schema without a database connection. For local PostgreSQL 17, use [`.env.example`](.env.example) to set `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_PORT`, and `POSTGRES_DB` in each environment file. Prisma derives the local connection URL from those same values. Set `DATABASE_URL` in the deployment environment when running outside development and test.

The [Prisma schema](prisma/schema.prisma) maps the tables in the DBML diagram. Run `npm run db:generate` to generate the client. The dev, typecheck, and build commands also run generation automatically.

| Environment | File | Database | Host port |
| --- | --- | --- | --- |
| Development | `.env.development` | `keyloop_dev` | `5432` |
| Test | `.env.test` | `keyloop_test` | `5433` |

Start the development database:

```sh
docker compose -p keyloop-dev --env-file .env.development up -d --wait postgres
```

Check the connection inside the container. The query should return `keyloop_dev`.

```sh
docker compose -p keyloop-dev --env-file .env.development exec -T postgres \
  sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT current_database();"'
```

Start the test database when needed:

```sh
docker compose -p keyloop-test --env-file .env.test up -d --wait postgres
```

The two Compose projects use separate containers and data volumes. Each database is created when its volume is first initialized. The commands above start PostgreSQL. Applying Prisma migrations is a separate step. Reuse the same project name and environment file with `docker compose stop postgres` to stop a container.

Apply the migrations to each database before using it:

```sh
NODE_ENV=development npx prisma migrate deploy
NODE_ENV=test npx prisma migrate deploy
```

### Sample data

Set `SEED_PASSWORD` (8–16 characters) in `.env.development`, apply the migrations, then run:

```sh
npm run db:seed
```

The seed only runs against the local `keyloop_dev` database. It can be run again; each run resets the sample accounts to the current `SEED_PASSWORD`. All names, addresses and phone numbers are fictional.

| Phone number | Account |
| --- | --- |
| `0900000001` | Admin |
| `0900000011`, `0900000012` | Customers |
| `0900000021` – `0900000024` | Technicians |

It creates three dealerships. Ben Thanh Service Center has two bays and three technicians, Da Kao Service Center has one bay and one technician, and Tan Dinh Service Center has a bay but no technician, so booking there returns `SERVICE_NOT_OFFERED`. The services Quick Inspection, Oil Change and Brake Inspection take 20, 30 and 40 minutes. These durations are examples.

### API responses

JSON endpoints return `{ success: true, data }` on success, with optional `message` and pagination `meta`. Errors return `{ success: false, error: { code, message } }` with an appropriate HTTP status and optional `details`. The health check reports its status and UTC timestamp under `data`.

### Request logs

Every request under `/api` writes one JSON line to stdout after the response is sent. `/health` and `/api-docs` are not logged. Redirect or collect stdout to keep the lines.

```json
{"timestamp":"2026-12-21T09:15:02+07:00","level":"warn","event":"http_request","request_id":"3f9c2a1e-8b1d-4c55-9f0a-2d6c1b7e4a10","method":"POST","route":"/api/appointments","status":409,"duration_ms":38,"error_code":"SLOT_UNAVAILABLE","user_id":12,"body":{"dealership_id":1,"service_type_id":2,"vehicle_license_plate":"***","vehicle_license_plate_display":"***","scheduled_start_at":"2026-12-22T09:00:00+07:00"}}
```

- `level` is `info` below status 400, `warn` for 4xx and `error` for 5xx.
- The response carries the same ID in the `X-Request-Id` header. The server generates it and ignores any value sent by the client.
- `route` has no query string, and numeric IDs are replaced with `:id`.
- `error_code` and `user_id` appear when the request failed or was authenticated. A successful booking also records `appointment_id`.
- `params` and `body` are recorded only on appointment routes, and only after they pass validation. Passwords, phone numbers and license plates are masked.

### Customer registration

After applying the migrations, send `POST /api/auth/register` with a JSON body containing `full_name` (1–64 characters after trimming), `phone_number` (8–14 digits as a string), `password` (8–16 characters for the demo), and `confirm_password` (must match the password exactly). A successful request creates a user and customer profile in one transaction and returns HTTP 201 with `user_id`, `customer_id`, `full_name`, and `phone_number` under `data`. A duplicate phone number returns HTTP 409.

### Login

Send `POST /api/auth/login` with `phone_number` and `password`. Success returns HTTP 200 with `access_token`, `token_type` (`Bearer`), `expires_in` (3600 seconds), and `user` (`user_id`, `full_name`, `phone_number`, `roles`) under `data`. A wrong password and an unknown phone number both return HTTP 401 `INVALID_CREDENTIALS`.

After 5 failed attempts within 15 minutes for the same IP address and phone number, the API returns HTTP 429 `TOO_MANY_ATTEMPTS` with a `Retry-After` header. The counter is held in memory, so it resets on restart and is not shared between instances. Behind a reverse proxy, Express `trust proxy` must be configured first so that the client IP is correct.

Access tokens are HS256 JWTs carrying the user ID and roles. There is no refresh or revocation: a token, including its roles, stays valid until it expires.

### Protected routes

Send the token in an `Authorization: Bearer <token>` header. `GET /api/auth/me` returns the `user_id` and `roles` from the token. A missing, invalid, or expired token returns HTTP 401. In Swagger UI, use **Authorize** to set the token.

### Registration limit and reverse proxies

`POST /api/auth/register` accepts 10 well-formed requests per 15 minutes per client IP, then returns HTTP 429 `TOO_MANY_REQUESTS` with a `Retry-After` header. The number is an assumption, and users behind one shared network share the limit.

`TRUST_PROXY_HOPS` (default `0`) is the number of reverse proxies in front of the API. Behind one proxy set it to `1`, otherwise every client is counted as the proxy. Keep `0` when clients connect directly, otherwise they can forge `X-Forwarded-For` and bypass the limits.

### Dealerships and service types

Use the public catalog endpoints to look up dealership and service type IDs. `GET /api/dealerships` returns `id`, `name`, `address`, and `zone` (`id`, `name`). `GET /api/service-types` returns `id`, `name`, and `duration_minutes`. Both return HTTP 200 with a `data` array sorted by `id` in ascending order, including an empty array when the catalog has no entries. If PostgreSQL is unavailable, both return HTTP 503 `DATABASE_UNAVAILABLE`.

The two endpoints share a limit of 45 requests per minute per client IP. A booking screen needs two requests, so this allows about 22 screen loads a minute from one shared network; it is an assumption to revisit with real traffic data. Above the limit they return HTTP 429 `TOO_MANY_REQUESTS` with a `Retry-After` header. The counter is kept in memory, so it resets on restart and is not shared between instances.

### Booking limit

`POST /api/appointments` accepts 10 well-formed requests per 15 minutes per customer, including ones refused as unavailable, then returns HTTP 429 `TOO_MANY_REQUESTS` with a `Retry-After` header. The number is an assumption. It slows down spam but does not stop someone from holding slots over time or across several accounts. The counter is held in memory, so it resets on restart and is not shared between instances.

### Cancel an appointment

Send `PATCH /api/appointments/:appointment_id/cancel` with the customer's bearer token and no request body. It works on the customer's own appointment while the job has not started and the scheduled end has not been reached, even after the scheduled start. The bay, technician and vehicle are released at once, and repeating the request returns the recorded `canceled_at`. Otherwise it returns HTTP 409, or HTTP 404 for an appointment that is not theirs.

### Start and complete an appointment

Send `PATCH /api/appointments/:appointment_id/start` with the assigned technician's bearer token and no request body. The server records its current time in `started_at` and returns HTTP 200 with `id` and `started_at` under `data`. The response shows the time in `Asia/Ho_Chi_Minh`. Repeating the request while the job is in progress returns the original start time.

A job can start from its scheduled start until just before its scheduled end. A late start is accepted even if it delays a later booking; the server logs a warning naming the affected appointments. The technician decides whether to take a late job: they should not start one that would run far into the next booking. Known limitation: a later booking that is kept waiting past its own scheduled end can no longer be started. Starting returns HTTP 409 if the appointment is too early, past its scheduled end, canceled, or completed, or if the assigned bay, technician or vehicle is still on another unfinished job.

Send `PATCH /api/appointments/:appointment_id/complete` the same way to record `completed_at`, which releases the bay, technician and vehicle. Repeating it returns the recorded time. An appointment that has not started or was canceled returns HTTP 409. Both endpoints return HTTP 404 for an unknown or unassigned appointment.

If a technician leaves a started job open, an admin can close it with `PATCH /api/admin/appointments/:appointment_id/complete`. The server logs which admin user closed it.

### Try it with cURL

```sh
curl -sS http://localhost:3000/api/dealerships
curl -sS http://localhost:3000/api/service-types

curl -sS -X POST http://localhost:3000/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"full_name":"Demo Customer","phone_number":"0900000001","password":"demo pass","confirm_password":"demo pass"}'

curl -sS -X POST http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"phone_number":"0900000001","password":"demo pass"}'

# Paste data.access_token from the login response.
TOKEN='<access_token>'
curl -sS http://localhost:3000/api/auth/me -H "Authorization: Bearer $TOKEN"
```

Book an appointment with that token. Take `dealership_id` and `service_type_id` from the two catalog responses, and set a date within the next 90 days that is not a Sunday.

```sh
curl -sS -X POST http://localhost:3000/api/appointments \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"dealership_id":1,"service_type_id":1,"vehicle_license_plate":"51A-123.45","scheduled_date":"<YYYY-MM-DD>","scheduled_start_time":"09:00"}'
```

Success returns HTTP 201 with the assigned service bay and technician. Sending the same request again returns HTTP 409 `VEHICLE_ALREADY_BOOKED`.

### Code formatting

Run `npm run format` to format TypeScript source, tests, and the project configuration covered by Prettier. Run `npm run format:check` to check formatting without editing files.

### Tests and build

Run these commands from the repository root. Stop the dev server before starting the compiled API on the same port.

```sh
npm run typecheck
npm test
npm run test:unit
npm run test:integration
npm run build
npm start
```

`npm test` covers environment loading and the response contract. `npm run test:unit` runs the Vitest unit tests without a database. `npm run test:integration` needs the test database running and migrated, and `JWT_SECRET` in `.env.test`.

On macOS and Linux, run `NODE_ENV=production npm start` to start the compiled API with Swagger UI disabled. The health endpoint remains available.

Swagger Autogen reads route annotations and writes `src/generated/swagger.json`. The dev, test, typecheck, and build commands generate it automatically. Run `npm run swagger` to regenerate it after editing route annotations.

## Project status

The API includes health, customer registration, login, `GET /api/auth/me`, public dealership and service type catalogs, appointment booking and cancellation, and endpoints for assigned technicians to start and complete a job. Integration tests cover booking, concurrent requests, and the start and completion transitions.

The AI Collaboration Narrative is planned.

### Future development

Suggested booking times are not implemented. When a requested time cannot be booked, a later version would suggest the earliest available start after it at the same dealership, if one exists. A suggestion would not reserve resources.
