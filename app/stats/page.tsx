import { StatsView } from "@/components/stats/view";
import { statsData } from "@/lib/server/stats";
import "./stats.css";

export const dynamic = "force-dynamic";

export default async function Stats() {
  const data = await statsData();
  // only what the page shows goes to the browser
  const deals = data.deals.map((d) => ({ month: d.month, date: d.date, business: d.business.v, status: d.status, approved: d.approved, requested: d.requested,
    offers: d.offers.map((o) => ({ lender: o.lender.v, state: o.state, reason: o.state === "Declined" ? (o.status.v || o.declined.v || o.approved.v).slice(0, 220) : "" })) }));
  const funded = data.funded.map(({ month, date, business, lender, amount, counted, consolidation, product, renewal, commission }) => ({ month, date, business, lender, amount, counted, consolidation, product, renewal, commission }));
  return <StatsView deals={deals} funded={funded} readAt={data.readAt} duplicates={data.issues.duplicateFunded} headline={data.headline} />;
}
