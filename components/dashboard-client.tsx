"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
};

export function Filters({ period, from, to }: { period: string; from: string; to: string }) {
  const r = useRouter();
  const go = (o: Record<string, string>) => r.push(`/?${new URLSearchParams({ period, from, to, ...o }).toString()}`);
  return <div className="b2-filters">
    <span className="b2-ctl sq" title="Filters"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 5h16l-6 7v6l-4 2v-8z" /></svg></span>
    <label className="b2-ctl"><select value={period} onChange={(e) => r.push(`/?period=${e.target.value}`)} aria-label="Period"><option value="week">Weekly</option><option value="month">Monthly</option><option value="all">All time</option></select></label>
    <span className="b2-ctl"><input type="date" value={from} onChange={(e) => go({ period: "custom", from: e.target.value })} aria-label="From" /><span>–</span><input type="date" value={to} onChange={(e) => go({ period: "custom", to: e.target.value })} aria-label="To" /></span>
  </div>;
}

export function Banner() {
  const [gone, setGone] = useState(false);
  useEffect(() => { setGone(store.get("b2-banner") === "x"); }, []);
  if (gone) return null;
  return <div className="b2-banner"><div><h2>Know other brokers?</h2><p>Your organization earns $500 in bill credit for every qualifying referral.</p></div>
    <span className="ref" title="Referral program is not part of this app">Refer &amp; earn $500</span>
    <button className="x" aria-label="Close" onClick={() => { store.set("b2-banner", "x"); setGone(true); }}>✕</button></div>;
}

export function GettingStarted({ steps }: { steps: { id: string; title: string; desc: string; done: boolean; href: string }[] }) {
  const [hidden, setHidden] = useState<string[]>([]);
  useEffect(() => { try { setHidden(JSON.parse(store.get("b2-steps") ?? "[]")); } catch { /* ignore */ } }, []);
  const dismiss = (id: string) => { const n = [...hidden, id]; setHidden(n); store.set("b2-steps", JSON.stringify(n)); };
  const shown = steps.filter((s) => s.done || !hidden.includes(s.id));
  if (!shown.length) return null;
  return <section className="b2-start"><h2>Getting started</h2><p>Complete these steps to complete your account setup.</p>
    <div className="b2-steps">{steps.map((s, i) => !shown.includes(s) ? null : <div className="b2-step" key={s.id}>
      <span className={`n${s.done ? " ok" : ""}`}>{s.done ? "✓" : i + 1}</span><div><b>{s.title}</b><span className="d">{s.desc}</span></div>
      {!s.done && <div className="btns"><Link className="st" href={s.href}>Start</Link><button className="ds" onClick={() => dismiss(s.id)}>Dismiss</button></div>}</div>)}</div></section>;
}
