import Link from "next/link";
import { repo } from "@/lib/server/context";
import { Badge, PageHeader, Panel, Table } from "@/components/ui";
export default async function Deals() {
  const [deals, merchants, statements] = await repo().listMany(["Deals", "Merchants", "Statements"]);
  return <><PageHeader title="Deals" sub="Start a new application from a merchant profile." />
    <Panel title="Funding applications"><Table head={["Deal", "Merchant", "Underwriting status", "Statements", "Processing"]} rows={deals.map((d) => { const s = statements.filter((x) => x.deal_id === d.deal_id); return [<Link key="l" className="link" href={`/deals/${d.deal_id}`}>{d.deal_id}</Link>, merchants.find((m) => m.merchant_id === d.merchant_id)?.legal_name ?? d.merchant_id, <Badge key="b">{d.status}</Badge>, s.length, [...new Set(s.map((x) => x.status))].join(", ") || "—"]; })} /></Panel></>;
}
