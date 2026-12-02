import { criteriaSheet } from "@/lib/server/reference";
import { dashboardInfo, lenderLimits } from "@/lib/criteria/sheet";
import { CriteriaDashboard } from "@/components/criteria-dashboard";

/** The Dashboard tab as a working page: type a merchant's numbers and see which lenders match, criterion by criterion. */
export default async function Dashboard({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams, sheet = await criteriaSheet();
  const fromDeal = sp.deal ? { id: sp.deal, name: sp.name ?? sp.deal, values: Object.fromEntries(["revenue", "tib", "credit", "nsf", "posMin", "posMax", "adb", "avgTx"].map((k) => [k, sp[k] ?? ""])) } : undefined;
  return <div className="dash">
    <div className="dash-head"><h1>Criteria dashboard</h1></div>
    {sheet.error && <div className="err" style={{ marginBottom: 12 }}><b>Could not read the criteria tabs.</b> {sheet.error}</div>}
    <CriteriaDashboard lenders={lenderLimits(sheet.criteria)} info={dashboardInfo(sheet.dashboard)} fromDeal={fromDeal} />
  </div>;
}
