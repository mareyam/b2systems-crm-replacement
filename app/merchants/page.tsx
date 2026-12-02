import { repo } from "@/lib/server/context";
import { ContactsView, type Group } from "@/components/contacts-view";
import { MerchantForm } from "@/components/forms";
import type { Deal, Merchant } from "@/types";

export default async function Merchants({ searchParams }: { searchParams: Promise<{ tab?: string; range?: string; q?: string }> }) {
  const { tab = "performance", range = "all", q = "" } = await searchParams;
  const [m0, d0] = await repo().listMany(["Merchants", "Deals"]);
  const deals = d0 as unknown as Deal[];
  const needle = q.trim().toLowerCase();
  const groups: Group[] = (m0 as unknown as Merchant[]).filter((m) => !needle || `${m.legal_name} ${m.merchant_id} ${m.owner}`.toLowerCase().includes(needle))
    .map((m) => ({ key: m.merchant_id, name: m.legal_name, sub: [m.state].filter(Boolean).join(", ") || m.merchant_id, people: m.owner, industry: m.industry, deals: deals.filter((d) => d.merchant_id === m.merchant_id), href: `/merchants/${m.merchant_id}` }));
  return <ContactsView base="/merchants" title="Merchants" noun="Merchant" groups={groups} tab={tab} range={range} compareTitle="Merchant comparison" directoryHead={["Merchant", "People", "Industry", "Open", "Last seen"]}
    add={<details className="addbox"><summary className="btn pri">+ Add merchant</summary><div className="addpanel"><MerchantForm /></div></details>}>
    <form className="dsearch no-print" action="/merchants"><input name="q" defaultValue={q} placeholder="Search merchants..." className="input" /><input type="hidden" name="tab" value={tab} /></form>
  </ContactsView>;
}
