import { repo } from "@/lib/server/context";
import { ContactsView, type Group } from "@/components/contacts-view";
import { MerchantForm } from "@/components/forms";
import type { Deal, Merchant } from "@/types";
import { isMerged } from "@/lib/deals/pipeline";

export default async function Merchants({ searchParams }: { searchParams: Promise<{ tab?: string; range?: string; q?: string }> }) {
  const { tab = "performance", range = "all", q = "" } = await searchParams;
  const [m0, d0] = await repo().listMany(["Merchants", "Deals"]);
  const all = d0 as unknown as Deal[], deals = all.filter((d) => !isMerged(d.status));
  const gone = new Set([...new Set(all.map((d) => d.merchant_id))].filter((m) => all.filter((d) => d.merchant_id === m).every((d) => isMerged(d.status))));
  const needle = q.trim().toLowerCase();
  const groups: Group[] = (m0 as unknown as Merchant[]).filter((m) => !gone.has(m.merchant_id) && (!needle || `${m.legal_name} ${m.merchant_id} ${m.owner}`.toLowerCase().includes(needle)))
    .map((m) => ({ key: m.merchant_id, name: m.legal_name, sub: [m.state].filter(Boolean).join(", ") || m.merchant_id, people: m.owner, industry: m.industry, deals: deals.filter((d) => d.merchant_id === m.merchant_id), href: `/merchants/${m.merchant_id}` }));
  return <ContactsView base="/merchants" title="Merchants" noun="Merchant" groups={groups} tab={tab} range={range} compareTitle="Merchant comparison" directoryHead={["Merchant", "People", "Industry", "Open", "Last seen"]}
    add={<details className="addbox"><summary className="btn pri">+ Add merchant</summary><div className="addpanel"><MerchantForm /></div></details>}>

  </ContactsView>;
}
