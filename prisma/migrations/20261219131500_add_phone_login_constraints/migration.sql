BEGIN;

-- Keep credential data stable between validation and the schema changes.
LOCK TABLE "users" IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
    missing_phone_numbers BIGINT;
    missing_or_blank_password_hashes BIGINT;
    duplicate_phone_numbers BIGINT;
BEGIN
    SELECT
        count(*) FILTER (WHERE "phone_number" IS NULL),
        count(*) FILTER (
            WHERE "password_hash" IS NULL OR "password_hash" !~ '[^[:space:]]'
        )
    INTO missing_phone_numbers, missing_or_blank_password_hashes
    FROM "users";

    SELECT count(*)
    INTO duplicate_phone_numbers
    FROM (
        SELECT "phone_number"
        FROM "users"
        WHERE "phone_number" IS NOT NULL
        GROUP BY "phone_number"
        HAVING count(*) > 1
    ) AS duplicates;

    IF missing_phone_numbers > 0
        OR missing_or_blank_password_hashes > 0
        OR duplicate_phone_numbers > 0 THEN
        RAISE EXCEPTION USING
            MESSAGE = 'Cannot require login credentials for existing users',
            DETAIL = format(
                'Users missing a phone number: %s. Users with a missing or blank password hash: %s. Duplicate phone numbers: %s.',
                missing_phone_numbers,
                missing_or_blank_password_hashes,
                duplicate_phone_numbers
            ),
            HINT = 'Correct the existing user data before retrying the migration.';
    END IF;
END;
$$;

ALTER TABLE "users"
    ALTER COLUMN "phone_number" SET NOT NULL,
    ALTER COLUMN "password_hash" SET NOT NULL,
    ADD CONSTRAINT "users_password_hash_not_blank"
        CHECK ("password_hash" ~ '[^[:space:]]');

CREATE UNIQUE INDEX "users_phone_number_key" ON "users" ("phone_number");

COMMIT;
