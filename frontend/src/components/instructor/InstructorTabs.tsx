import HeaderTabs from "../HeaderTabs";
import { INSTRUCTOR_TABS, useInstructorTab } from "./instructorTabs";

// The instructor dashboard's tabs, shown in the page header.
export default function InstructorTabs() {
  const [tab, openTab] = useInstructorTab();
  return <HeaderTabs tabs={INSTRUCTOR_TABS} tab={tab} onOpen={openTab} />;
}
