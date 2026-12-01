import type { Transaction } from "@/types";
import { labelOf } from "@/lib/transactions/classify";
import { fmt } from "@/lib/money";
export function Evidence({ ids, all }: { ids: string[]; all: Transaction[] }) {
  if (!ids.length) return <span className="m">—</span>;
  const set = new Set(ids), rows = all.filter((t) => set.has(t.tx_id));
  return <details><summary className="cursor-pointer link">{rows.length} transaction(s)</summary><div className="max-h-64 overflow-auto"><table><tbody>{rows.map((t) => <tr key={t.tx_id}><td>{t.date}</td><td>{t.description}</td><td className="r">{fmt(t.amount)}</td><td>{labelOf(t)}</td></tr>)}</tbody></table></div></details>;
}
