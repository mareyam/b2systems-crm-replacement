import Link from "next/link";
import { repo } from "@/lib/server/context";
import { PageHeader, Panel, Table } from "@/components/ui";
import { MerchantForm } from "@/components/forms";
export default async function Merchants() {
  const [merchants, deals] = await repo().listMany(["Merchants", "Deals"]);
  return <><PageHeader title="Merchants" />
    <Panel title="Merchant list"><Table head={["Merchant", "Owner", "Industry", "State", "Deals"]} rows={merchants.map((m) => [<Link key="l" className="link" href={`/merchants/${m.merchant_id}`}>{m.legal_name}</Link>, m.owner, m.industry, m.state, deals.filter((d) => d.merchant_id === m.merchant_id).length])} /></Panel>
    <MerchantForm /></>;
}
