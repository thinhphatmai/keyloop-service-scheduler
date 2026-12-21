# Unified Service Scheduler

**Keyloop Coding Challenge · Scenario A**

A customer requests service for a vehicle at a dealership. The API checks that a service bay and a qualified technician are both available for the full service duration, then saves the appointment with the customer, vehicle, bay, and technician. If either resource is unavailable, the API returns `409 SLOT_UNAVAILABLE`.

A TypeScript backend built with Node.js, Express, Prisma, and PostgreSQL. Try the API with cURL or Swagger UI, or see the [System Design Document](docs/system-design/SYSTEM-DESIGN.md) for the architecture, data flows, and booking rules.

[🚀 Run locally](#run-locally) · [🚗 Try the booking flow](#try-the-booking-flow) · [📘 API reference](#api-reference) · [🧪 Build and test](#build-and-test) · [🤝 AI Collaboration Narrative](#ai-collaboration-narrative)

## Run locally

Use Node.js 24, npm 11, and Docker with the Compose plugin. Run the commands from the repository root.

### 1. Install and configure

```sh
npm ci
cp -n .env.example .env.development
```

Set the following values in `.env.development`. Keep `POSTGRES_USER` and set a local `POSTGRES_PASSWORD`. Docker Compose and Prisma use the same PostgreSQL settings. Values already set in the shell take precedence over the environment file when the API and Prisma load it.

| Variable             | Local development value                                                             |
| -------------------- | ----------------------------------------------------------------------------------- |
| `PORT`               | `3000`                                                                              |
| `POSTGRES_PORT`      | `5432`                                                                              |
| `POSTGRES_DB`        | `keyloop_dev` (required by the seed script)                                         |
| `JWT_SECRET`         | A random value of at least 32 characters. Generate one with `openssl rand -hex 32`. |
| `SEED_PASSWORD`      | A password of 8–16 characters for the sample accounts                               |
| `WORKSHOP_TIME_ZONE` | `Asia/Ho_Chi_Minh` by default                                                       |

### 2. Start PostgreSQL, migrate, and seed

```sh
docker compose -p keyloop-dev --env-file .env.development up -d --wait postgres
NODE_ENV=development npx prisma migrate deploy
npm run db:seed
```

The seed creates fictional dealerships, service types, and accounts. Running it again updates the sample accounts to use the current `SEED_PASSWORD`.

| Role       | Sample phone numbers              |
| ---------- | --------------------------------- |
| Customer   | `0900000011`, `0900000012`        |
| Technician | `0900000021` through `0900000024` |
| Admin      | `0900000001`                      |

### 3. Start the API

```sh
npm run dev
```

From a second terminal, run `curl -fsS http://localhost:3000/health`. Expect HTTP 200 with `data.status` set to `ok`. The booking walkthrough below also exercises PostgreSQL. Open [Swagger UI](http://localhost:3000/api-docs/) for the interactive API contract. If you changed `PORT`, use that port in the URLs below.

## Try the booking flow

This walkthrough uses `curl` and `jq`. Use the seeded customer and choose a future Monday–Saturday within the next 90 days, in workshop local time. **Da Kao Service Center** has one bay and one technician qualified for **Quick Inspection**, so two different vehicles competing for the same time demonstrate the capacity check.

```sh
API=http://localhost:3000

DEALERSHIP_ID=$(curl -fsS "$API/api/dealerships" |
  jq -er '.data[] | select(.name == "Da Kao Service Center") | .id')
SERVICE_TYPE_ID=$(curl -fsS "$API/api/service-types" |
  jq -er '.data[] | select(.name == "Quick Inspection") | .id')

printf 'Enter the configured SEED_PASSWORD: '
read -rs DEMO_PASSWORD
printf '\n'
TOKEN=$(jq -nc --arg password "$DEMO_PASSWORD" \
  '{phone_number: "0900000011", password: $password}' |
  curl -fsS "$API/api/auth/login" -H 'Content-Type: application/json' --data-binary @- |
  jq -er '.data.access_token')
unset DEMO_PASSWORD

printf 'Enter a future workshop date (YYYY-MM-DD): '
read -r BOOKING_DATE
```

Book the first vehicle. Expect HTTP 201 with the appointment ID, assigned bay and technician, and scheduled start and end times.

```sh
book() {
  jq -nc --argjson dealership "$DEALERSHIP_ID" --argjson service "$SERVICE_TYPE_ID" \
    --arg plate "$1" --arg date "$BOOKING_DATE" \
    '{dealership_id: $dealership, service_type_id: $service, vehicle_license_plate: $plate,
      scheduled_date: $date, scheduled_start_time: "09:00"}' |
    curl -sS "$API/api/appointments" -H "Authorization: Bearer $TOKEN" \
      -H 'Content-Type: application/json' --data-binary @- -w '\nHTTP %{http_code}\n'
}

book '51A-123.45'
```

With the first appointment still active, book a different vehicle at the same time. Expect HTTP 409 with `error.code` set to `SLOT_UNAVAILABLE`. Repeating the first request with the same plate instead returns `VEHICLE_ALREADY_BOOKED`.

```sh
book '51A-678.90'
```

To release the slot, copy the first response's `data.id` into the cancel request. Expect HTTP 200 with `data.canceled_at`. Run the second booking again to see the available slot return HTTP 201.

```sh
printf 'Enter the first appointment ID: '
read -r APPOINTMENT_ID
curl -fsS -X PATCH "$API/api/appointments/$APPOINTMENT_ID/cancel" \
  -H "Authorization: Bearer $TOKEN" -w '\n'
book '51A-678.90'
```

To repeat the walkthrough at the same date and time, cancel the last appointment using its ID.

## API reference

| Method and route                                         | Caller              | Behavior                                                                            |
| -------------------------------------------------------- | ------------------- | ----------------------------------------------------------------------------------- |
| `POST /api/appointments`                                 | Customer            | Book a vehicle at a dealership for the selected service and time.                   |
| `PATCH /api/appointments/:appointment_id/cancel`         | Appointment owner   | Cancel an unstarted appointment before its scheduled end and release its resources. |
| `PATCH /api/appointments/:appointment_id/start`          | Assigned technician | Start service within the scheduled window if the assigned resources are free.       |
| `PATCH /api/appointments/:appointment_id/complete`       | Assigned technician | Complete a started job and release the bay, technician, and vehicle.                |
| `PATCH /api/admin/appointments/:appointment_id/complete` | Admin               | Close a started job left open by a technician.                                      |
| `GET /api/dealerships`, `GET /api/service-types`         | Public              | List dealerships and service types, including service durations.                    |
| `POST /api/auth/register`, `POST /api/auth/login`        | Public              | Register a customer or sign in to obtain a bearer token.                            |
| `GET /api/auth/me`                                       | Signed-in user      | Return the user ID and roles carried by the token.                                  |

Send `Authorization: Bearer <token>` on protected routes. Tokens expire after one hour. The appointment `PATCH` routes take no request body. JSON responses use `{ success: true, data }` on success and `{ success: false, error: { code, message } }` on failure. Use **Authorize** in Swagger UI to set a bearer token and inspect request fields and response codes.

Workshop hours are Monday–Saturday, 07:30–17:00. The server calculates the end time from the service duration. A dealership-level transaction lock and PostgreSQL overlap constraints prevent conflicting assignments. The vehicle overlap rule applies across dealerships. The API reports conflicts for the requested slot. Alternative time suggestions are outside the implemented scope.

API request logs are written as JSON to stdout. Use the response's `X-Request-Id` to find its log entry. Rate-limit counters are in memory per API process. `TRUST_PROXY_HOPS` defaults to `0` for direct connections. Set it to match the proxy chain if deploying behind a reverse proxy.

## Build and test

To run the compiled API against the development database, stop the watch server first if it is using port 3000.

```sh
npm run build
NODE_ENV=development npm start
```

The build generates the Prisma client and OpenAPI document before compiling to `dist/`. For deployment, `NODE_ENV=production npm start` reads `DATABASE_URL` and `JWT_SECRET` from the deployment environment or `.env`. Swagger UI is disabled in production.

### Checks without PostgreSQL

```sh
npm test
npm run test:unit
npm run typecheck
npm run format:check
```

`npm test` covers environment loading and the JSON response contract. The Vitest unit suite covers input validation, workshop time, resource occupancy, authentication, logging, and rate limiting.

### Integration tests with PostgreSQL

Create the test configuration from the template.

```sh
cp -n .env.example .env.test
```

Set `POSTGRES_DB=keyloop_test`, `POSTGRES_PORT=5433`, a local `POSTGRES_PASSWORD`, and a separate `JWT_SECRET` of at least 32 characters in `.env.test`. Keep the workshop time zone at the default `Asia/Ho_Chi_Minh` for the test fixtures. The separate Compose project keeps test data in its own container and volume. The integration tests create their own fixtures.

```sh
docker compose -p keyloop-test --env-file .env.test up -d --wait postgres
NODE_ENV=test npx prisma migrate deploy
npm run test:integration
```

The suite verifies that a successful booking is stored with the assigned resources, unavailable resources produce a conflict, and cancellation and completion release resources. Concurrency cases send five simultaneous requests against two bays or one qualified technician and check that only the available capacity is booked. Another case requests the same vehicle at two dealerships and checks that only one appointment is stored.

## AI Collaboration Narrative

### How I guided the AI

I gave the AI the three acceptance criteria for Scenario A and asked it to work in small steps, from request validation through availability checks and persistence. I asked it to make assumptions explicit and explain how each proposal would affect a customer trying to book. I chose customer self-booking, shared workshop hours, and a fixed duration per service, and recorded those decisions in the design document.

### How I reviewed and refined its output

For concurrent booking, the initial approach was to retry resource selection once after a conflicting write. I asked the AI to compare that with locking before checking availability. I chose a transaction lock per dealership so that a waiting request can see the newly stored appointment and pick another eligible resource. Reviewing that choice also exposed the cross-dealership case, which is covered by the database's vehicle overlap constraint.

I checked the resulting behavior against the scenario using integration tests on PostgreSQL. One test isolates bay capacity and another isolates technician capacity, so a failure identifies which limit the allocation ignored. The same-vehicle test across two dealerships checks that the rule holds outside the scope of a single dealership lock.

### How I ensured code quality

I reviewed the API contract and migrations alongside the service logic. Request validation handles input shape, the service enforces booking rules, and PostgreSQL guards the stored result under concurrent writes. I used focused unit tests for time and occupancy rules, HTTP integration tests for persistence and lifecycle transitions, and TypeScript and formatting checks for the final code. The [GenAI section of the design document](docs/system-design/SYSTEM-DESIGN.md#genai-in-the-design-process) records the design alternatives and their rationale.
