import { criteriaSheet } from "@/lib/server/reference";
import { dashboardInfo, lenderLimits } from "@/lib/criteria/sheet";
import { CriteriaDashboard } from "@/components/criteria-dashboard";

/** The Dashboard tab as a working page: type a merchant's numbers and see which lenders match, criterion by criterion. */
export default async function Dashboard() {
  const sheet = await criteriaSheet();
  return <div className="dash">
    <div className="dash-head"><h1>Criteria dashboard</h1></div>
    {sheet.error && <div className="err" style={{ marginBottom: 12 }}><b>Could not read the criteria tabs.</b> {sheet.error}</div>}
    <CriteriaDashboard lenders={lenderLimits(sheet.criteria)} info={dashboardInfo(sheet.dashboard)} />
  </div>;
}
