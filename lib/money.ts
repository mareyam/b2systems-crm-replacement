export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const sum = (a: number[]) => r2(a.reduce((x, y) => x + Math.round(y * 100), 0) / 100);
export const same = (a: number, b: number) => Math.abs(a - b) < 0.005;
export const fmt = (n: number | null) =>
  n === null ? "—" : (n < 0 ? "−" : "") + "$" + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtSigned = (n: number) => (n < 0 ? "" : "+") + fmt(n);
const MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
export const fmtDate = (d: string) => { const [y, m, day] = d.split("-"); return y && m && day ? `${MON[+m - 1]} ${+day}, ${y}` : d || "—"; };
export function eachDay(start: string, end: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(start + "T00:00:00Z"), e = Date.parse(end + "T00:00:00Z"); t <= e && out.length < 4000; t += 864e5) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}
