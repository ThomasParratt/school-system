-- Online becomes a property of a session rather than a kind of location: a session's
-- location is where the instructor is, online or not. Sessions at an online location
-- move to the place it was taught from (the school by default) and become online;
-- online locations are then removed.

ALTER TABLE "class_sessions" ADD COLUMN "online" BOOLEAN NOT NULL DEFAULT false;

UPDATE "class_sessions" AS s
SET "online" = true,
    "location_id" = COALESCE(l."teach_from_id", (SELECT "id" FROM "locations" WHERE "is_school"))
FROM "locations" AS l
WHERE l."id" = s."location_id" AND l."online";

DELETE FROM "locations" WHERE "online";

ALTER TABLE "locations" DROP CONSTRAINT "locations_teach_from_id_fkey";
ALTER TABLE "locations" DROP COLUMN "online",
DROP COLUMN "teach_from_id";
