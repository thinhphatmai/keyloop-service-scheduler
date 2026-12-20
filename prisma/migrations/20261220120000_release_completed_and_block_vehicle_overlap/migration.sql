-- An appointment holds its resources until the earlier of its scheduled end and
-- its completion. LEAST ignores a null completed_at, and GREATEST keeps the
-- range valid when completion is recorded before the scheduled start.
BEGIN;

-- Keep the appointments stable between the check and the constraint changes.
LOCK TABLE "appointments" IN SHARE ROW EXCLUSIVE MODE;

-- Fail with a readable count instead of an error about one unnamed pair.
DO $$
DECLARE
    bay_pairs BIGINT;
    technician_pairs BIGINT;
    vehicle_pairs BIGINT;
BEGIN
    WITH held AS (
        SELECT
            "id",
            "service_bay_id",
            "technician_id",
            "vehicle_license_plate",
            tstzrange(
                "scheduled_start_at",
                GREATEST("scheduled_start_at", LEAST("scheduled_end_at", "completed_at")),
                '[)'
            ) AS "period"
        FROM "appointments"
        WHERE "canceled_at" IS NULL
    )
    SELECT
        count(*) FILTER (WHERE a."service_bay_id" = b."service_bay_id"),
        count(*) FILTER (WHERE a."technician_id" = b."technician_id"),
        count(*) FILTER (WHERE a."vehicle_license_plate" = b."vehicle_license_plate")
    INTO bay_pairs, technician_pairs, vehicle_pairs
    FROM held AS a
    JOIN held AS b ON a."id" < b."id" AND a."period" && b."period";

    IF bay_pairs > 0 OR technician_pairs > 0 OR vehicle_pairs > 0 THEN
        RAISE EXCEPTION USING
            MESSAGE = 'Cannot add the overlap constraints: existing appointments overlap',
            DETAIL = format(
                'Overlapping pairs by service bay: %s, by technician: %s, by vehicle: %s.',
                bay_pairs,
                technician_pairs,
                vehicle_pairs
            ),
            HINT = 'Cancel or reschedule the overlapping appointments, then retry the migration.';
    END IF;
END;
$$;

ALTER TABLE "appointments"
    DROP CONSTRAINT "appointments_service_bay_no_overlap",
    DROP CONSTRAINT "appointments_technician_no_overlap";

ALTER TABLE "appointments" ADD CONSTRAINT "appointments_service_bay_no_overlap"
    EXCLUDE USING gist (
        "service_bay_id" WITH =,
        tstzrange(
            "scheduled_start_at",
            GREATEST("scheduled_start_at", LEAST("scheduled_end_at", "completed_at")),
            '[)'
        ) WITH &&
    ) WHERE ("canceled_at" IS NULL);

ALTER TABLE "appointments" ADD CONSTRAINT "appointments_technician_no_overlap"
    EXCLUDE USING gist (
        "technician_id" WITH =,
        tstzrange(
            "scheduled_start_at",
            GREATEST("scheduled_start_at", LEAST("scheduled_end_at", "completed_at")),
            '[)'
        ) WITH &&
    ) WHERE ("canceled_at" IS NULL);

-- One vehicle cannot be in two places, at any dealership.
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_vehicle_no_overlap"
    EXCLUDE USING gist (
        "vehicle_license_plate" WITH =,
        tstzrange(
            "scheduled_start_at",
            GREATEST("scheduled_start_at", LEAST("scheduled_end_at", "completed_at")),
            '[)'
        ) WITH &&
    ) WHERE ("canceled_at" IS NULL);

COMMIT;
