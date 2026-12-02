import HeaderTabs from "../HeaderTabs";
import { ADMIN_TABS, useAdminTab } from "./adminTabs";

// The admin dashboard's tabs, shown in the page header.
export default function AdminTabs() {
  const [tab, openTab] = useAdminTab();
  return <HeaderTabs tabs={ADMIN_TABS} tab={tab} onOpen={openTab} />;
}
