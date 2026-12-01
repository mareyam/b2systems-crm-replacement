import type { ReactNode } from "react";
export const PageHeader = ({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) => (
  <div className="flex flex-wrap items-start justify-between gap-3 mb-4"><div><h1>{title}</h1>{sub && <div className="sub">{sub}</div>}</div>{children}</div>
);
export const Cards = ({ items }: { items: [string, ReactNode, ReactNode?][] }) => (
  <div className="cards">{items.map(([k, v, s]) => <div className="stat" key={k}><div className="k">{k}</div><div className="v">{v}</div>{s && <div className="m">{s}</div>}</div>)}</div>
);
const tone = (s: string) => (/^(pass|eligible|completed|extracted|confirmed|configured)/i.test(s) ? "good" : /^(fail|ineligible|high|missing)/i.test(s) ? "bad" : /(review|medium|unverified|open|processing)/i.test(s) ? "warn" : "");
export const Badge = ({ children }: { children: string }) => <span className={`badge ${tone(children)}`}>{children}</span>;
export const Panel = ({ title, desc, children }: { title: string; desc?: ReactNode; children: ReactNode }) => (
  <section className="panel"><h3>{title}</h3>{desc && <p className="m mb-2">{desc}</p>}<div className="scroll">{children}</div></section>
);
export const Table = ({ head, rows, empty = "Nothing here yet." }: { head: string[]; rows: ReactNode[][]; empty?: string }) =>
  rows.length ? <div className="scroll"><table><thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div> : <div className="empty">{empty}</div>;
export const Issues = ({ issues }: { issues: string[] }) => issues.length ? <div className="err"><b>Records with conflicting IDs are excluded from this deal:</b>{issues.slice(0, 10).map((i) => <div key={i}>{i}</div>)}</div> : null;
