# Unified Service Scheduler

Backend implementation project for Scenario A of the Keyloop coding challenge. The scheduler lets a customer request a service for a vehicle at a dealership and receive a confirmed appointment when a service bay and a qualified technician are both available for the full service duration.

## Booking rules

- Customers book their own appointments. Each service type has a standard duration.
- All dealerships use the same workshop hours, Monday to Saturday from 07:30 to 17:00 in Vietnam time. An appointment must fit entirely within those hours.
- The system assigns a service bay and a technician from the selected dealership. The technician must be qualified for the requested service.
- Two confirmed appointments may share a bay or technician when their time windows do not overlap. One appointment may start exactly when the previous one ends.
- If the requested time cannot be booked, the system suggests the earliest available start after it at the same dealership, if one exists. A suggestion does not reserve resources.
- In the planned cancellation flow, customers can cancel their own appointments before the scheduled start if service has not started. The canceled appointment stays in history and releases both resources.

## Architecture

A mock client will call an Express REST API. A TypeScript service running on Node.js will validate requests, allocate resources, and persist confirmed appointments in PostgreSQL. Database constraints will protect against overlapping bookings when requests arrive concurrently.

- [Entity relationship diagram](docs/system-design/erd.mmd)
- [Database schema in DBML](docs/system-design/schema.dbml)

## Project status

This initial version contains the data model and booking design. API code, database migrations, and automated tests are planned. Setup, run, and test instructions and the AI collaboration narrative will be added as implementation progresses.
