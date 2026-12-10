/** A loading screen shaped like a page: a title, a filter row, then cards and rows that shimmer. Shown while the real page is being read. */
export function PageSkeleton({ label = "Loading" }: { label?: string }) {
  return <div className="sk" role="status" aria-live="polite" aria-label={label}>
    <div className="sk-top"><i className="sk-b" style={{ width: 180, height: 26 }} /><span className="sk-say"><i className="spin" />{label}…</span></div>
    <div className="sk-row">{[120, 150, 110, 90].map((w, i) => <i key={i} className="sk-b" style={{ width: w, height: 34 }} />)}</div>
    <div className="sk-cols">{[0, 1, 2].map((c) => <div key={c} className="sk-col"><i className="sk-b" style={{ width: "55%", height: 16 }} />{[0, 1].slice(0, c === 2 ? 1 : 2).map((k) => <div key={k} className="sk-card"><i className="sk-b" style={{ width: "70%", height: 14 }} /><i className="sk-b" style={{ width: "45%", height: 12 }} /><i className="sk-b" style={{ width: "100%", height: 38 }} /></div>)}</div>)}</div>
    <div className="sk-rows">{[0, 1, 2, 3].map((r) => <i key={r} className="sk-b" style={{ width: "100%", height: 18 }} />)}</div>
  </div>;
}
