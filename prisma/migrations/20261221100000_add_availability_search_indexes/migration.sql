-- The search for a free bay or technician reads the appointments that end after
-- the requested start, or that are still running. Both conditions need an index:
-- with only one of them PostgreSQL reads the whole history of each resource.
-- Prisma cannot declare partial indexes, so these live only here.

CREATE INDEX "appointments_service_bay_end_idx"
    ON "appointments" ("service_bay_id", "scheduled_end_at")
    WHERE "canceled_at" IS NULL;

CREATE INDEX "appointments_service_bay_running_idx"
    ON "appointments" ("service_bay_id")
    WHERE "canceled_at" IS NULL AND "started_at" IS NOT NULL AND "completed_at" IS NULL;

CREATE INDEX "appointments_technician_end_idx"
    ON "appointments" ("technician_id", "scheduled_end_at")
    WHERE "canceled_at" IS NULL;

CREATE INDEX "appointments_technician_running_idx"
    ON "appointments" ("technician_id")
    WHERE "canceled_at" IS NULL AND "started_at" IS NOT NULL AND "completed_at" IS NULL;
