-- AlterTable
ALTER TABLE "class_sessions" ADD COLUMN     "room_id" INTEGER;

-- CreateIndex
CREATE INDEX "class_sessions_room_id_starts_at_idx" ON "class_sessions"("room_id", "starts_at");

-- AddForeignKey
ALTER TABLE "class_sessions" ADD CONSTRAINT "class_sessions_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

