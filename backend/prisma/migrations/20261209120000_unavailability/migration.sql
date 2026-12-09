-- CreateEnum
CREATE TYPE "UnavailabilityStatus" AS ENUM ('pending', 'approved', 'rejected');

-- CreateEnum
CREATE TYPE "UnavailabilityRepeat" AS ENUM ('none', 'daily', 'weekly');

-- CreateTable
CREATE TABLE "unavailability" (
    "id" SERIAL NOT NULL,
    "instructor_id" INTEGER NOT NULL,
    "starts_at" TIMESTAMP(3) NOT NULL,
    "ends_at" TIMESTAMP(3) NOT NULL,
    "repeat" "UnavailabilityRepeat" NOT NULL DEFAULT 'none',
    "repeat_until" DATE,
    "skipped_starts" TIMESTAMP(3)[],
    "reason" TEXT,
    "status" "UnavailabilityStatus" NOT NULL DEFAULT 'pending',
    "rejection_reason" TEXT,
    "rejection_acknowledged" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "unavailability_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "unavailability_instructor_id_starts_at_idx" ON "unavailability"("instructor_id", "starts_at");

-- AddForeignKey
ALTER TABLE "unavailability" ADD CONSTRAINT "unavailability_instructor_id_fkey" FOREIGN KEY ("instructor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
