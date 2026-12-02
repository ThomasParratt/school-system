-- The school is a fixed location: there is always exactly one, and the API can't change
-- which one it is. Make sure it exists, taking over a location named "School" if there
-- is one.
UPDATE "locations" SET "is_school" = true
WHERE "name" = 'School' AND NOT EXISTS (SELECT 1 FROM "locations" WHERE "is_school");

INSERT INTO "locations" ("name", "is_school", "updated_at")
SELECT 'School', true, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "locations" WHERE "is_school");
