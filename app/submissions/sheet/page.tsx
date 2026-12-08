import Link from "next/link";
import { SUBMISSIONS, readSubmissions } from "@/lib/server/submissions-sheet";

export const dynamic = "force-dynamic";

/** The submissions spreadsheet shown in the app, with its own colours and links. Read only. */
export default async function Submissions({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string }> }) {
  const { tab: gid = SUBMISSIONS.november, q = "" } = await searchParams;
  const url = `https://docs.google.com/spreadsheets/d/${SUBMISSIONS.id}/edit#gid=${encodeURIComponent(gid)}`;
  const data = await readSubmissions(gid).catch((e: Error) => ({ error: e.message }));
  const head = <div className="dash-head"><h1>Submissions</h1><a className="sm-open" href={url} target="_blank" rel="noreferrer">Open in Google Sheets</a></div>;
  if ("error" in data) return <div className="dash">{head}<div className="sm-msg"><b>The app cannot open this sheet yet.</b><p>In Google Sheets, press <b>Share</b> and add the Google account the app uses (Viewer is enough). Then reload this page.</p><small>{data.error}</small></div></div>;

  // the column titles are the row that starts with "DATE"; anything above it is the month's summary line
  const at = Math.max(0, data.rows.findIndex((r) => /^date:?$/i.test(r[0]?.text.trim() ?? "")));
  const titles = data.rows[at] ?? [], body = data.rows.slice(at + 1);
  const summary = data.rows.slice(0, at).flat().map((c) => c.text.trim()).filter(Boolean).join(" · ");
  // one deal is several rows, starting at the row with a date; only the first 20 deals are shown
  const deals: (typeof body)[] = [];
  for (const r of body) if (!deals.length || /^\d{1,2}[-/]\d{1,2}/.test(r[0]?.text.trim() ?? "")) deals.push([r]); else deals[deals.length - 1].push(r);
  const found = q ? deals.filter((d) => d.some((r) => r.some((c) => c.text.toLowerCase().includes(q.toLowerCase())))) : deals;
  const shown = found.slice(0, 20), rows = shown.flat();
  // empty columns are not shown, nor are columns with no title that hold only a stray note or two (under 5% of the rows)
  const cols = titles.map((_, i) => i).filter((i) => rows.filter((r) => r[i]?.text.trim()).length > (titles[i].text.trim() ? 0 : rows.length * 0.05));
  return <div className="dash">{head}
    <div className="sm-bar">
      <nav className="sm-tabs">{data.tabs.map((t) => <Link key={t.id} href={`/submissions/sheet?tab=${t.id}`} className={t.id === data.tab?.id ? "on" : ""}>{t.title}</Link>)}</nav>
      <form action="/submissions/sheet"><input type="hidden" name="tab" value={data.tab?.id ?? ""} /><input name="q" defaultValue={q} placeholder="Search…" className="input" /></form>
    </div>
    {summary && <p className="sm-sum">{summary}</p>}
    <div className="sm-wrap"><table className="sm-t">
      <thead><tr>{cols.map((i) => <th key={i} style={{ background: titles[i].bg, color: titles[i].fg }}>{titles[i].text}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{cols.map((j) => [r[j], j] as const).map(([c, j]) => <td key={j} title={c.text} style={{ background: c.bg, color: c.fg, fontWeight: c.bold ? 600 : undefined }}>{c.link ? <a href={c.link} target="_blank" rel="noreferrer">{c.text || "Link"}</a> : c.text}</td>)}</tr>)}</tbody>
    </table></div>
    <p className="fm-s">Showing {shown.length} of {found.length} deals · read only</p>
  </div>;
}
