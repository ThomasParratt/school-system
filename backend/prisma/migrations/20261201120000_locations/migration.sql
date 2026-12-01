-- Locations become rows that admins manage, so travel times can be looked up between
-- them, and every session gets an end time.

-- CreateTable
CREATE TABLE "locations" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "online" BOOLEAN NOT NULL DEFAULT false,
    "is_school" BOOLEAN NOT NULL DEFAULT false,
    "teach_from_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "locations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "locations_name_key" ON "locations"("name");

-- At most one location is the school. Prisma can't express a partial index.
CREATE UNIQUE INDEX "locations_one_school_key" ON "locations"("is_school") WHERE "is_school";

-- AddForeignKey
ALTER TABLE "locations" ADD CONSTRAINT "locations_teach_from_id_fkey" FOREIGN KEY ("teach_from_id") REFERENCES "locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Each distinct free-text location becomes a location without an address; admins add
-- addresses afterwards. "Online" (any case) becomes an online location.
INSERT INTO "locations" ("name", "online", "updated_at")
SELECT DISTINCT btrim("location"), lower(btrim("location")) = 'online', CURRENT_TIMESTAMP
FROM "class_sessions";

ALTER TABLE "class_sessions" ADD COLUMN "location_id" INTEGER;

UPDATE "class_sessions" AS s
SET "location_id" = l."id"
FROM "locations" AS l
WHERE l."name" = btrim(s."location");

ALTER TABLE "class_sessions" ALTER COLUMN "location_id" SET NOT NULL;
ALTER TABLE "class_sessions" DROP COLUMN "location";

-- CreateIndex
CREATE INDEX "class_sessions_location_id_idx" ON "class_sessions"("location_id");

-- AddForeignKey
ALTER TABLE "class_sessions" ADD CONSTRAINT "class_sessions_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A session without an end is one lesson: 45 minutes.
UPDATE "class_sessions" SET "ends_at" = "starts_at" + INTERVAL '45 minutes' WHERE "ends_at" IS NULL;
ALTER TABLE "class_sessions" ALTER COLUMN "ends_at" SET NOT NULL;
