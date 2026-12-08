import Link from "next/link";
import { notFound } from "next/navigation";
import { repo } from "@/lib/server/context";
import { toMerchant } from "@/lib/google-sheets/records";
import { Badge, PageHeader, Panel, Table } from "@/components/ui";
import { MerchantForm, NewDealButton } from "@/components/forms";
import { DeleteMerchant } from "@/components/delete-merchant";
export default async function Merchant({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const row = await repo().get("Merchants", id);
  if (!row) notFound();
  const m = toMerchant(row), deals = await repo().find("Deals", { merchant_id: id });
  return <><PageHeader title={m.legal_name} sub={m.merchant_id}><NewDealButton merchantId={id} /><DeleteMerchant id={id} name={m.legal_name} /></PageHeader>
    <MerchantForm merchant={m} key={m.updated_at} />
    <Panel title="Associated deals"><Table head={["Deal", "Status", "Created"]} rows={deals.map((d) => [<Link key="l" className="link" href={`/deals/${d.deal_id}`}>{d.deal_id}</Link>, <Badge key="b">{d.status}</Badge>, d.created_at])} /></Panel></>;
}
