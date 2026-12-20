-- CreateEnum
CREATE TYPE "DeliveryStatus" AS ENUM ('queued', 'assigned', 'accepted', 'en_route', 'arrived', 'delivered', 'failed', 'exception', 'cancelled');

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('dispatcher', 'driver', 'operations_manager');

-- CreateEnum
CREATE TYPE "Locale" AS ENUM ('en', 'ar');

-- CreateEnum
CREATE TYPE "DeliveryPriority" AS ENUM ('low', 'normal', 'high', 'urgent');

-- CreateEnum
CREATE TYPE "VehicleType" AS ENUM ('motorcycle', 'car', 'van', 'bicycle', 'other');

-- CreateEnum
CREATE TYPE "DriverActiveStatus" AS ENUM ('available', 'on_shift', 'offline', 'inactive');

-- CreateEnum
CREATE TYPE "StopType" AS ENUM ('pickup', 'dropoff');

-- CreateEnum
CREATE TYPE "StopStatus" AS ENUM ('pending', 'arrived', 'completed', 'skipped', 'failed');

-- CreateEnum
CREATE TYPE "ProofType" AS ENUM ('photo', 'pin', 'otp');

-- CreateEnum
CREATE TYPE "LocationSource" AS ENUM ('simulated', 'foreground', 'background');

-- CreateEnum
CREATE TYPE "MembershipStatus" AS ENUM ('active', 'suspended');

-- CreateEnum
CREATE TYPE "VehicleActiveStatus" AS ENUM ('active', 'inactive');

-- CreateEnum
CREATE TYPE "DeliveryEventSource" AS ENUM ('dispatcher', 'driver', 'system');

-- CreateEnum
CREATE TYPE "OutboxAggregateType" AS ENUM ('delivery', 'driver');

-- CreateEnum
CREATE TYPE "PushPlatform" AS ENUM ('android', 'ios');

-- CreateTable
CREATE TABLE "organizations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "default_timezone" TEXT NOT NULL DEFAULT 'Africa/Cairo',
    "location_retention_days" INTEGER NOT NULL DEFAULT 30,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "organizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "password_hash" TEXT,
    "preferred_locale" "Locale" NOT NULL DEFAULT 'en',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "memberships" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "UserRole" NOT NULL,
    "status" "MembershipStatus" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organization_invites" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "role" "UserRole" NOT NULL,
    "token_hash" TEXT NOT NULL,
    "invited_by_user_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "accepted_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organization_invites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "family_id" UUID NOT NULL,
    "device_label" TEXT,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "replaced_by_token_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "type" "VehicleType" NOT NULL,
    "plate_number" TEXT,
    "active_status" "VehicleActiveStatus" NOT NULL DEFAULT 'active',
    "deactivated_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "vehicles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "driver_profiles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "vehicle_id" UUID,
    "active_status" "DriverActiveStatus" NOT NULL DEFAULT 'offline',
    "deactivated_at" TIMESTAMPTZ(6),
    "location_consent_granted_at" TIMESTAMPTZ(6),
    "last_lat" DOUBLE PRECISION,
    "last_lng" DOUBLE PRECISION,
    "last_accuracy_m" DOUBLE PRECISION,
    "last_location_captured_at" TIMESTAMPTZ(6),
    "last_location_received_at" TIMESTAMPTZ(6),
    "last_location_is_simulated" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "driver_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deliveries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "reference_code" TEXT NOT NULL,
    "recipient_label" TEXT NOT NULL,
    "destination_address" TEXT NOT NULL,
    "destination_lat" DOUBLE PRECISION NOT NULL,
    "destination_lng" DOUBLE PRECISION NOT NULL,
    "priority" "DeliveryPriority" NOT NULL DEFAULT 'normal',
    "delivery_window_start" TIMESTAMPTZ(6),
    "delivery_window_end" TIMESTAMPTZ(6),
    "status" "DeliveryStatus" NOT NULL DEFAULT 'queued',
    "assigned_driver_id" UUID,
    "created_by_user_id" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_stops" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "delivery_id" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "stop_type" "StopType" NOT NULL DEFAULT 'dropoff',
    "address" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "instructions" TEXT,
    "status" "StopStatus" NOT NULL DEFAULT 'pending',
    "completed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "delivery_stops_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "delivery_id" UUID NOT NULL,
    "actor_user_id" UUID,
    "actor_key" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "from_status" "DeliveryStatus",
    "to_status" "DeliveryStatus" NOT NULL,
    "source" "DeliveryEventSource" NOT NULL,
    "reason" TEXT,
    "occurred_at_server" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "client_occurred_at" TIMESTAMPTZ(6),
    "idempotency_key" UUID NOT NULL,
    "payload" JSONB,

    CONSTRAINT "delivery_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "driver_locations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "driver_profile_id" UUID NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "accuracy_m" DOUBLE PRECISION NOT NULL,
    "heading" DOUBLE PRECISION,
    "speed" DOUBLE PRECISION,
    "captured_at_device" TIMESTAMPTZ(6) NOT NULL,
    "received_at_server" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_simulated" BOOLEAN NOT NULL DEFAULT false,
    "source" "LocationSource" NOT NULL,

    CONSTRAINT "driver_locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proofs_of_delivery" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "delivery_id" UUID NOT NULL,
    "uploaded_by_user_id" UUID NOT NULL,
    "proof_type" "ProofType" NOT NULL DEFAULT 'photo',
    "object_key" TEXT,
    "content_type" TEXT,
    "size_bytes" INTEGER,
    "recipient_label" TEXT,
    "metadata" JSONB,
    "captured_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "proofs_of_delivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "realtime_outbox" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "sequence" BIGSERIAL NOT NULL,
    "organization_id" UUID NOT NULL,
    "event_type" TEXT NOT NULL,
    "aggregate_type" "OutboxAggregateType" NOT NULL,
    "aggregate_id" UUID NOT NULL,
    "payload" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "published_at" TIMESTAMPTZ(6),

    CONSTRAINT "realtime_outbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "device_push_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "platform" "PushPlatform" NOT NULL,
    "token" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "last_seen_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "device_push_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "organizations_slug_key" ON "organizations"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "memberships_organization_id_role_status_idx" ON "memberships"("organization_id", "role", "status");

-- CreateIndex
CREATE INDEX "memberships_user_id_idx" ON "memberships"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "memberships_organization_id_user_id_key" ON "memberships"("organization_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "memberships_organization_id_id_key" ON "memberships"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "organization_invites_token_hash_key" ON "organization_invites"("token_hash");

-- CreateIndex
CREATE INDEX "organization_invites_organization_id_email_idx" ON "organization_invites"("organization_id", "email");

-- CreateIndex
CREATE INDEX "organization_invites_organization_id_expires_at_idx" ON "organization_invites"("organization_id", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "organization_invites_organization_id_id_key" ON "organization_invites"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "refresh_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "refresh_tokens_family_id_idx" ON "refresh_tokens"("family_id");

-- CreateIndex
CREATE INDEX "refresh_tokens_organization_id_user_id_revoked_at_idx" ON "refresh_tokens"("organization_id", "user_id", "revoked_at");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_organization_id_id_key" ON "refresh_tokens"("organization_id", "id");

-- CreateIndex
CREATE INDEX "vehicles_organization_id_active_status_idx" ON "vehicles"("organization_id", "active_status");

-- CreateIndex
CREATE UNIQUE INDEX "vehicles_organization_id_id_key" ON "vehicles"("organization_id", "id");

-- CreateIndex
CREATE INDEX "driver_profiles_organization_id_active_status_idx" ON "driver_profiles"("organization_id", "active_status");

-- CreateIndex
CREATE INDEX "driver_profiles_organization_id_last_location_received_at_idx" ON "driver_profiles"("organization_id", "last_location_received_at");

-- CreateIndex
CREATE UNIQUE INDEX "driver_profiles_organization_id_id_key" ON "driver_profiles"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "driver_profiles_organization_id_user_id_key" ON "driver_profiles"("organization_id", "user_id");

-- CreateIndex
CREATE INDEX "deliveries_organization_id_status_priority_created_at_idx" ON "deliveries"("organization_id", "status", "priority", "created_at");

-- CreateIndex
CREATE INDEX "deliveries_organization_id_assigned_driver_id_status_idx" ON "deliveries"("organization_id", "assigned_driver_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "deliveries_organization_id_id_key" ON "deliveries"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "deliveries_organization_id_reference_code_key" ON "deliveries"("organization_id", "reference_code");

-- CreateIndex
CREATE INDEX "delivery_stops_organization_id_delivery_id_sequence_idx" ON "delivery_stops"("organization_id", "delivery_id", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_stops_organization_id_id_key" ON "delivery_stops"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_stops_organization_id_delivery_id_sequence_key" ON "delivery_stops"("organization_id", "delivery_id", "sequence");

-- CreateIndex
CREATE INDEX "delivery_events_organization_id_delivery_id_occurred_at_ser_idx" ON "delivery_events"("organization_id", "delivery_id", "occurred_at_server");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_events_organization_id_id_key" ON "delivery_events"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_events_organization_id_actor_key_idempotency_key_key" ON "delivery_events"("organization_id", "actor_key", "idempotency_key");

-- CreateIndex
CREATE INDEX "driver_locations_organization_id_driver_profile_id_received_idx" ON "driver_locations"("organization_id", "driver_profile_id", "received_at_server" DESC);

-- CreateIndex
CREATE INDEX "driver_locations_organization_id_received_at_server_idx" ON "driver_locations"("organization_id", "received_at_server");

-- CreateIndex
CREATE UNIQUE INDEX "driver_locations_organization_id_id_key" ON "driver_locations"("organization_id", "id");

-- CreateIndex
CREATE INDEX "proofs_of_delivery_organization_id_delivery_id_idx" ON "proofs_of_delivery"("organization_id", "delivery_id");

-- CreateIndex
CREATE UNIQUE INDEX "proofs_of_delivery_organization_id_id_key" ON "proofs_of_delivery"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "proofs_of_delivery_organization_id_object_key_key" ON "proofs_of_delivery"("organization_id", "object_key");

-- CreateIndex
CREATE UNIQUE INDEX "realtime_outbox_sequence_key" ON "realtime_outbox"("sequence");

-- CreateIndex
CREATE INDEX "realtime_outbox_published_at_sequence_idx" ON "realtime_outbox"("published_at", "sequence");

-- CreateIndex
CREATE INDEX "realtime_outbox_organization_id_sequence_idx" ON "realtime_outbox"("organization_id", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "realtime_outbox_organization_id_id_key" ON "realtime_outbox"("organization_id", "id");

-- CreateIndex
CREATE INDEX "device_push_tokens_organization_id_user_id_is_active_idx" ON "device_push_tokens"("organization_id", "user_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "device_push_tokens_organization_id_id_key" ON "device_push_tokens"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "device_push_tokens_organization_id_token_key" ON "device_push_tokens"("organization_id", "token");

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "organization_invites" ADD CONSTRAINT "organization_invites_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "organization_invites" ADD CONSTRAINT "organization_invites_organization_id_invited_by_user_id_fkey" FOREIGN KEY ("organization_id", "invited_by_user_id") REFERENCES "memberships"("organization_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_organization_id_user_id_fkey" FOREIGN KEY ("organization_id", "user_id") REFERENCES "memberships"("organization_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_organization_id_replaced_by_token_id_fkey" FOREIGN KEY ("organization_id", "replaced_by_token_id") REFERENCES "refresh_tokens"("organization_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "driver_profiles" ADD CONSTRAINT "driver_profiles_organization_id_user_id_fkey" FOREIGN KEY ("organization_id", "user_id") REFERENCES "memberships"("organization_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "driver_profiles" ADD CONSTRAINT "driver_profiles_organization_id_vehicle_id_fkey" FOREIGN KEY ("organization_id", "vehicle_id") REFERENCES "vehicles"("organization_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_organization_id_assigned_driver_id_fkey" FOREIGN KEY ("organization_id", "assigned_driver_id") REFERENCES "driver_profiles"("organization_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_organization_id_created_by_user_id_fkey" FOREIGN KEY ("organization_id", "created_by_user_id") REFERENCES "memberships"("organization_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_stops" ADD CONSTRAINT "delivery_stops_organization_id_delivery_id_fkey" FOREIGN KEY ("organization_id", "delivery_id") REFERENCES "deliveries"("organization_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_events" ADD CONSTRAINT "delivery_events_organization_id_delivery_id_fkey" FOREIGN KEY ("organization_id", "delivery_id") REFERENCES "deliveries"("organization_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_events" ADD CONSTRAINT "delivery_events_organization_id_actor_user_id_fkey" FOREIGN KEY ("organization_id", "actor_user_id") REFERENCES "memberships"("organization_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "driver_locations" ADD CONSTRAINT "driver_locations_organization_id_driver_profile_id_fkey" FOREIGN KEY ("organization_id", "driver_profile_id") REFERENCES "driver_profiles"("organization_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "proofs_of_delivery" ADD CONSTRAINT "proofs_of_delivery_organization_id_delivery_id_fkey" FOREIGN KEY ("organization_id", "delivery_id") REFERENCES "deliveries"("organization_id", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "proofs_of_delivery" ADD CONSTRAINT "proofs_of_delivery_organization_id_uploaded_by_user_id_fkey" FOREIGN KEY ("organization_id", "uploaded_by_user_id") REFERENCES "memberships"("organization_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "realtime_outbox" ADD CONSTRAINT "realtime_outbox_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "device_push_tokens" ADD CONSTRAINT "device_push_tokens_organization_id_user_id_fkey" FOREIGN KEY ("organization_id", "user_id") REFERENCES "memberships"("organization_id", "user_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Why: PostgreSQL CHECK constraints enforce lowercase identifiers, finite geographic
-- coordinates, non negative counters, actorKey consistency, and simulated GPS honesty
-- at the database layer. Prisma v6 ignores CHECK constraints during schema diffing so
-- future `prisma migrate dev` runs stay drift free.

ALTER TABLE "organizations"
  ADD CONSTRAINT "organizations_slug_lower_chk" CHECK ("slug" = lower("slug")),
  ADD CONSTRAINT "organizations_location_retention_days_chk" CHECK ("location_retention_days" >= 1 AND "location_retention_days" <= 365);

ALTER TABLE "users"
  ADD CONSTRAINT "users_email_lower_chk" CHECK ("email" = lower("email"));

ALTER TABLE "organization_invites"
  ADD CONSTRAINT "organization_invites_email_lower_chk" CHECK ("email" = lower("email"));

ALTER TABLE "deliveries"
  ADD CONSTRAINT "deliveries_destination_coords_chk" CHECK ("destination_lat" BETWEEN -90 AND 90 AND "destination_lng" BETWEEN -180 AND 180),
  ADD CONSTRAINT "deliveries_version_non_negative_chk" CHECK ("version" >= 0),
  ADD CONSTRAINT "deliveries_window_order_chk" CHECK ("delivery_window_end" IS NULL OR "delivery_window_start" IS NULL OR "delivery_window_end" >= "delivery_window_start");

ALTER TABLE "delivery_stops"
  ADD CONSTRAINT "delivery_stops_sequence_positive_chk" CHECK ("sequence" >= 1),
  ADD CONSTRAINT "delivery_stops_coords_chk" CHECK ("lat" BETWEEN -90 AND 90 AND "lng" BETWEEN -180 AND 180);

ALTER TABLE "delivery_events"
  ADD CONSTRAINT "delivery_events_system_actor_chk" CHECK (("source" = 'system') = ("actor_user_id" IS NULL)),
  ADD CONSTRAINT "delivery_events_actor_key_chk" CHECK (("actor_user_id" IS NULL AND "actor_key" = 'system') OR ("actor_user_id" IS NOT NULL AND "actor_key" = "actor_user_id"::text));

ALTER TABLE "driver_profiles"
  ADD CONSTRAINT "driver_profiles_last_lat_chk" CHECK ("last_lat" IS NULL OR "last_lat" BETWEEN -90 AND 90),
  ADD CONSTRAINT "driver_profiles_last_lng_chk" CHECK ("last_lng" IS NULL OR "last_lng" BETWEEN -180 AND 180),
  ADD CONSTRAINT "driver_profiles_last_accuracy_chk" CHECK ("last_accuracy_m" IS NULL OR ("last_accuracy_m" >= 0 AND "last_accuracy_m" < 'Infinity'::float8));

ALTER TABLE "driver_locations"
  ADD CONSTRAINT "driver_locations_coords_chk" CHECK ("lat" BETWEEN -90 AND 90 AND "lng" BETWEEN -180 AND 180),
  ADD CONSTRAINT "driver_locations_accuracy_chk" CHECK ("accuracy_m" >= 0 AND "accuracy_m" < 'Infinity'::float8),
  ADD CONSTRAINT "driver_locations_heading_chk" CHECK ("heading" IS NULL OR ("heading" >= 0 AND "heading" <= 360)),
  ADD CONSTRAINT "driver_locations_speed_chk" CHECK ("speed" IS NULL OR ("speed" >= 0 AND "speed" < 'Infinity'::float8)),
  ADD CONSTRAINT "driver_locations_simulated_source_chk" CHECK (("source" = 'simulated') = "is_simulated");

ALTER TABLE "proofs_of_delivery"
  ADD CONSTRAINT "proofs_of_delivery_size_bytes_chk" CHECK ("size_bytes" IS NULL OR "size_bytes" > 0);
