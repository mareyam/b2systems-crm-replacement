import { repo } from "@/lib/server/context";
import { ContactsView, type Group } from "@/components/contacts-view";
import type { Deal, Merchant } from "@/types";
import { isMerged } from "@/lib/deals/pipeline";

/** Applicants are the owners recorded on merchant profiles. */
export default async function Applicants({ searchParams }: { searchParams: Promise<{ tab?: string; range?: string }> }) {
  const { tab = "performance", range = "all" } = await searchParams;
  const [m0, d0] = await repo().listMany(["Merchants", "Deals"]);
  const all = d0 as unknown as Deal[], deals = all.filter((d) => !isMerged(d.status));
  const gone = new Set([...new Set(all.map((d) => d.merchant_id))].filter((m) => all.filter((d) => d.merchant_id === m).every((d) => isMerged(d.status))));
  const by = new Map<string, Merchant[]>();
  for (const m of m0 as unknown as Merchant[]) if (m.owner?.trim() && !gone.has(m.merchant_id)) by.set(m.owner.trim(), [...(by.get(m.owner.trim()) ?? []), m]);
  const groups: Group[] = [...by.entries()].map(([owner, ms]) => ({ key: owner, name: owner, sub: ms.map((m) => m.legal_name).join(", "), people: ms.map((m) => m.email).filter(Boolean).join(", "), industry: ms[0].industry, deals: deals.filter((d) => ms.some((m) => m.merchant_id === d.merchant_id)), href: `/merchants/${ms[0].merchant_id}` }));
  return <ContactsView base="/applicants" title="Applicants" noun="Applicant" groups={groups} tab={tab} range={range} compareTitle="Applicant participation" directoryHead={["Applicant", "Email", "Industry", "Open", "Last seen"]} />;
}
