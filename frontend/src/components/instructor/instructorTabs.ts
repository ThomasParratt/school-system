import { useTabParam } from "../../lib/tabs";

export const INSTRUCTOR_TABS = [
  { id: "overview", label: "My schedule" },
  { id: "rooms", label: "Room schedule" },
] as const;

export type InstructorTab = (typeof INSTRUCTOR_TABS)[number]["id"];

export function useInstructorTab() {
  return useTabParam<InstructorTab>(INSTRUCTOR_TABS);
}
