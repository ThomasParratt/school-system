import { useTabParam } from "../../lib/tabs";

export const ADMIN_TABS = [
  { id: "overview", label: "Overview" },
  { id: "instructors", label: "Instructors" },
  { id: "students", label: "Students" },
  { id: "courses", label: "Courses" },
  { id: "locations", label: "Locations" },
  { id: "unavailability", label: "Unavailability" },
  { id: "rooms", label: "Room schedule" },
] as const;

export type AdminTab = (typeof ADMIN_TABS)[number]["id"];

export function useAdminTab() {
  return useTabParam<AdminTab>(ADMIN_TABS);
}
