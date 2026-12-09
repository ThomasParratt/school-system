import { prisma } from "../../../src/lib/prisma.js";

export async function cleanupTestData() {
  await prisma.attendance.deleteMany();
  await prisma.unavailability.deleteMany();
  await prisma.enrollment.deleteMany();
  await prisma.classSession.deleteMany();
  await prisma.location.deleteMany();
  await prisma.room.deleteMany();
  await prisma.course.deleteMany();
  await prisma.user.deleteMany();
}
