import Link from "next/link";
import { repo } from "@/lib/server/context";
import { Badge, Cards, PageHeader, Panel, Table } from "@/components/ui";
import { missingConfig } from "@/lib/server/env";

export default async function Dashboard() {
  if (missingConfig().some((m) => m.startsWith("GOOGLE"))) return <div className="panel"><h3>Google is not connected yet</h3><p>Add the missing credentials listed in <Link className="link" href="/settings">Settings</Link>.</p></div>;
  const [merchants, deals, statements, audit] = await repo().listMany(["Merchants", "Deals", "Statements", "Audit_Log"]);
  const active = deals.filter((d) => !["closed", "declined"].includes(d.status));
  const waiting = deals.filter((d) => d.status === "awaiting review" || statements.some((s) => s.deal_id === d.deal_id && /review|processing|not yet/i.test(s.status)));
  const byStatus = [...new Set(deals.map((d) => d.status))].map((s) => [<Badge key="b">{s || "unset"}</Badge>, deals.filter((d) => d.status === s).length]);
  const name = (id: string) => merchants.find((m) => m.merchant_id === id)?.legal_name ?? id;
  return <>
    <PageHeader title="Dashboard" />
    <Cards items={[["Total merchants", merchants.length], ["Active deals", active.length], ["Statements processed", statements.filter((s) => s.status !== "processing").length], ["Deals awaiting review", waiting.length]]} />
    <Panel title="Deals awaiting review"><Table head={["Deal", "Merchant", "Status"]} rows={waiting.map((d) => [<Link key="l" className="link" href={`/deals/${d.deal_id}`}>{d.deal_id}</Link>, name(d.merchant_id), d.status])} empty="No deals waiting." /></Panel>
    <Panel title="Underwriting status"><Table head={["Status", "Deals"]} rows={byStatus} /></Panel>
    <Panel title="Recent activity"><Table head={["When", "Who", "Action", "Record", "Change"]} rows={audit.slice(-15).reverse().map((a) => [a.timestamp, a.actor, a.action, a.entity_id, a.new_value.slice(0, 120)])} empty="No activity recorded yet." /></Panel>
  </>;
}
