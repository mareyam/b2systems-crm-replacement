import Link from "next/link";
import { repo } from "@/lib/server/context";
import { PageHeader, Panel, Table } from "@/components/ui";
import { MerchantForm } from "@/components/forms";
export default async function Merchants({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? "").trim();
  const [merchants, deals] = await repo().listMany(["Merchants", "Deals"]);
  return <><PageHeader title="Merchants" />
    <form className="bar"><input type="search" name="q" className="input flex-1" placeholder="Search name, owner or ID" defaultValue={q} /><button className="btn">Search</button></form>
    <Panel title="Merchant list"><Table head={["Merchant", "Owner", "Industry", "State", "Deals"]} rows={merchants.filter((m) => `${m.legal_name} ${m.merchant_id} ${m.owner}`.toLowerCase().includes(q.toLowerCase())).map((m) => [<Link key="l" className="link" href={`/merchants/${m.merchant_id}`}>{m.legal_name}</Link>, m.owner, m.industry, m.state, deals.filter((d) => d.merchant_id === m.merchant_id).length])} /></Panel>
    <MerchantForm /></>;
}
