import HeaderTabs from "../HeaderTabs";
import { ADMIN_TABS, useAdminTab } from "./adminTabs";
import { useAuth } from "../../context/useAuth";
import { usePendingUnavailabilityCount } from "../../hooks/usePendingUnavailabilityCount";

// The admin dashboard's tabs, shown in the page header. Unavailability carries the
// number of requests awaiting a decision.
export default function AdminTabs() {
  const [tab, openTab] = useAdminTab();
  const { token } = useAuth();
  const pending = usePendingUnavailabilityCount(token);
  return (
    <HeaderTabs
      tabs={ADMIN_TABS}
      tab={tab}
      onOpen={openTab}
      badges={{ unavailability: pending > 0 ? { count: pending, label: `${pending} awaiting approval` } : undefined }}
    />
  );
}
