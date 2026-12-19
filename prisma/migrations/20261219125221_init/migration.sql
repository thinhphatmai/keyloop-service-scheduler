-- Enable equality on integer resource IDs in GiST exclusion constraints.
CREATE EXTENSION IF NOT EXISTS "btree_gist";

-- CreateEnum
CREATE TYPE "technician_level" AS ENUM ('junior', 'mid', 'senior');

-- CreateTable
CREATE TABLE "zones" (
    "id" INTEGER GENERATED ALWAYS AS IDENTITY,
    "name" VARCHAR(50) NOT NULL,

    CONSTRAINT "zones_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "zones_name_not_blank" CHECK ("name" ~ '[^[:space:]]')
);

-- CreateTable
CREATE TABLE "service_types" (
    "id" INTEGER GENERATED ALWAYS AS IDENTITY,
    "name" VARCHAR(255) NOT NULL,
    "duration_minutes" INTEGER NOT NULL,

    CONSTRAINT "service_types_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "service_types_name_not_blank" CHECK ("name" ~ '[^[:space:]]'),
    CONSTRAINT "service_types_duration_positive" CHECK ("duration_minutes" > 0)
);

-- CreateTable
CREATE TABLE "dealerships" (
    "id" INTEGER GENERATED ALWAYS AS IDENTITY,
    "name" VARCHAR(64) NOT NULL,
    "address" VARCHAR(255) NOT NULL,
    "zone_id" INTEGER NOT NULL,

    CONSTRAINT "dealerships_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "dealerships_name_not_blank" CHECK ("name" ~ '[^[:space:]]'),
    CONSTRAINT "dealerships_address_not_blank" CHECK ("address" ~ '[^[:space:]]')
);

-- CreateTable
CREATE TABLE "service_bays" (
    "id" INTEGER GENERATED ALWAYS AS IDENTITY,
    "code" VARCHAR(64) NOT NULL,
    "dealership_id" INTEGER NOT NULL,

    CONSTRAINT "service_bays_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "service_bays_code_not_blank" CHECK ("code" ~ '[^[:space:]]')
);

-- CreateTable
CREATE TABLE "users" (
    "id" INTEGER GENERATED ALWAYS AS IDENTITY,
    "full_name" VARCHAR(64) NOT NULL,
    "phone_number" VARCHAR(14),
    "password_hash" VARCHAR(255),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "users_full_name_not_blank" CHECK ("full_name" ~ '[^[:space:]]'),
    CONSTRAINT "users_phone_number_format"
        CHECK ("phone_number" IS NULL OR "phone_number" ~ '^[0-9]{8,14}$')
);

-- CreateTable
CREATE TABLE "customers" (
    "id" INTEGER GENERATED ALWAYS AS IDENTITY,
    "user_id" INTEGER NOT NULL,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admins" (
    "id" INTEGER GENERATED ALWAYS AS IDENTITY,
    "user_id" INTEGER NOT NULL,

    CONSTRAINT "admins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "technicians" (
    "id" INTEGER GENERATED ALWAYS AS IDENTITY,
    "user_id" INTEGER NOT NULL,
    "dealership_id" INTEGER NOT NULL,
    "level" "technician_level" NOT NULL DEFAULT 'junior',

    CONSTRAINT "technicians_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "technician_service_types" (
    "technician_id" INTEGER NOT NULL,
    "service_type_id" INTEGER NOT NULL,

    CONSTRAINT "technician_service_types_pkey" PRIMARY KEY ("technician_id","service_type_id")
);

-- CreateTable
CREATE TABLE "appointments" (
    "id" INTEGER GENERATED ALWAYS AS IDENTITY,
    "customer_id" INTEGER NOT NULL,
    "vehicle_license_plate" VARCHAR(32) NOT NULL,
    "service_type_id" INTEGER NOT NULL,
    "dealership_id" INTEGER NOT NULL,
    "service_bay_id" INTEGER NOT NULL,
    "technician_id" INTEGER NOT NULL,
    "scheduled_start_at" TIMESTAMPTZ(6) NOT NULL,
    "scheduled_end_at" TIMESTAMPTZ(6) NOT NULL,
    "started_at" TIMESTAMPTZ(6),
    "completed_at" TIMESTAMPTZ(6),
    "canceled_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "appointments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "appointments_scheduled_end_after_start"
        CHECK ("scheduled_end_at" > "scheduled_start_at")
);

-- CreateIndex
CREATE UNIQUE INDEX "zones_name_key" ON "zones"("name");

-- Match service names regardless of case and surrounding whitespace.
CREATE UNIQUE INDEX "service_types_normalized_name_key" ON "service_types"
    (lower(regexp_replace("name", '^[[:space:]]+|[[:space:]]+$', '', 'g')));

-- CreateIndex
CREATE UNIQUE INDEX "service_bays_dealership_id_code_key" ON "service_bays"("dealership_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "service_bays_dealership_id_id_key" ON "service_bays"("dealership_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "customers_user_id_key" ON "customers"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "admins_user_id_key" ON "admins"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "technicians_user_id_key" ON "technicians"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "technicians_dealership_id_id_key" ON "technicians"("dealership_id", "id");

-- AddForeignKey
ALTER TABLE "dealerships" ADD CONSTRAINT "dealerships_zone_id_fkey" FOREIGN KEY ("zone_id") REFERENCES "zones"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "service_bays" ADD CONSTRAINT "service_bays_dealership_id_fkey" FOREIGN KEY ("dealership_id") REFERENCES "dealerships"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "admins" ADD CONSTRAINT "admins_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "technicians" ADD CONSTRAINT "technicians_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "technicians" ADD CONSTRAINT "technicians_dealership_id_fkey" FOREIGN KEY ("dealership_id") REFERENCES "dealerships"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "technician_service_types" ADD CONSTRAINT "technician_service_types_technician_id_fkey" FOREIGN KEY ("technician_id") REFERENCES "technicians"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "technician_service_types" ADD CONSTRAINT "technician_service_types_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "service_types"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_service_type_id_fkey" FOREIGN KEY ("service_type_id") REFERENCES "service_types"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_dealership_id_fkey" FOREIGN KEY ("dealership_id") REFERENCES "dealerships"("id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_dealership_id_service_bay_id_fkey" FOREIGN KEY ("dealership_id", "service_bay_id") REFERENCES "service_bays"("dealership_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_dealership_id_technician_id_fkey" FOREIGN KEY ("dealership_id", "technician_id") REFERENCES "technicians"("dealership_id", "id") ON DELETE NO ACTION ON UPDATE NO ACTION;

-- Use half-open time ranges so adjacent appointments can share a resource.
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_service_bay_no_overlap"
    EXCLUDE USING gist (
        "service_bay_id" WITH =,
        tstzrange("scheduled_start_at", "scheduled_end_at", '[)') WITH &&
    ) WHERE ("canceled_at" IS NULL);

ALTER TABLE "appointments" ADD CONSTRAINT "appointments_technician_no_overlap"
    EXCLUDE USING gist (
        "technician_id" WITH =,
        tstzrange("scheduled_start_at", "scheduled_end_at", '[)') WITH &&
    ) WHERE ("canceled_at" IS NULL);
