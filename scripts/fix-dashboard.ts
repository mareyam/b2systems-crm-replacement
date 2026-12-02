/**
 * Repairs the Dashboard tab of the funders spreadsheet. Its per-lender formulas read other lenders' columns of the Criteria tab
 * (for example "CFG" read the FundKite column) and the header list skipped the first 11 lenders. Each lender column now looks its own
 * criteria up by name, covers all lenders, and a number-only guard blanks any parameter or lender value that is not a number.
 * Saves the old formulas locally first. Preview by default; --apply writes. Usage: fix-dashboard.ts <spreadsheet id> [--apply]
 */
import { mkdir, writeFile } from "node:fs/promises";
import { googleFetch } from "../lib/server/google-auth";
import { columnLetter } from "../lib/google-sheets/google-client";
import { lenderLimits, score, CRITERIA, type CriterionKey } from "../lib/criteria/sheet";

const id = process.argv[2], apply = process.argv.includes("--apply");
if (!id || id.startsWith("--")) throw new Error("Usage: fix-dashboard.ts <spreadsheet id> [--apply]");
const api = `https://sheets.googleapis.com/v4/spreadsheets/${id}`;
const get = async (range: string, mode: string) => ((await (await googleFetch(`${api}/values/${encodeURIComponent(range)}?valueRenderOption=${mode}`)).json()).values ?? []) as unknown[][];

const criteria = await get("Criteria!A1:EZ40", "UNFORMATTED_VALUE");
const n = (criteria[0] ?? []).slice(1).filter((h) => String(h ?? "").trim()).length; // lenders on the Criteria tab
const lastCrit = columnLetter(n), firstDash = 2, lastDash = columnLetter(firstDash + n - 1); // Criteria B..; Dashboard C..
const rowOf = (re: RegExp) => criteria.findIndex((r) => re.test(String(r[0] ?? ""))) + 1;
const map = CRITERIA.map((c, i) => ({ dashRow: i + 2, critRow: rowOf(c.re), op: c.test }));
console.log(`Criteria lenders: ${n} (B..${lastCrit}); Dashboard columns C..${lastDash}; criteria rows:`, map.map((m) => m.critRow).join(","));
if (map.some((m) => m.critRow < 1)) throw new Error("A criteria row was not found by its label; nothing changed.");

const formula = (col: string, m: (typeof map)[number]) => {
  const look = `INDEX(Criteria!$B$${m.critRow}:$${lastCrit}$${m.critRow},MATCH(${col}$1,Criteria!$B$1:$${lastCrit}$1,0))`;
  // a lender's number may be typed as text such as "$50,000.00" or "550"; read those, but leave anything else ("3/5", "N/A") blank
  const pass = m.op === ">=" ? `$B${m.dashRow}>=VALUE(t)` : `$B${m.dashRow}<=VALUE(t)`;
  return `=IF(NOT(ISNUMBER($B${m.dashRow})),"",LET(x,${look},t,SUBSTITUTE(SUBSTITUTE(x&"","$",""),",",""),IFERROR(IF(REGEXMATCH(t,"^[0-9]+(\\.[0-9]+)?$"),IF(${pass},"✔","❌"),""),"")))`;
};
const grid: string[][] = Array.from({ length: 12 }, () => []);
for (let k = 0; k < n; k++) {
  const col = columnLetter(firstDash + k);
  map.forEach((m, r) => grid[r].push(formula(col, m)));
  grid[8].push(`=COUNTIF(${col}2:${col}9,"✔")`);
  grid[9].push(`=COUNTIF(${col}2:${col}9,"❌")`);
  grid[10].push(`=COUNTBLANK(${col}2:${col}9)`);
  grid[11].push(`=(${col}10/SUM(${col}10:${col}12))`);
}
console.log("sample C2:", grid[0][0].slice(0, 170));
if (!apply) { console.log("Preview only. Re-run with --apply to rewrite the Dashboard formulas."); process.exit(0); }

const before = { formulas: await get("Dashboard!A1:CZ47", "FORMULA"), values: await get("Dashboard!A1:CZ47", "UNFORMATTED_VALUE") };
await mkdir(".private", { recursive: true });
const file = `.private/dashboard-before-fix-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
await writeFile(file, JSON.stringify({ spreadsheet: id, savedAt: new Date().toISOString(), ...before }));
console.log("old Dashboard saved:", file);
await googleFetch(`${api}/values:batchUpdate`, {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ valueInputOption: "USER_ENTERED", data: [
    { range: "Dashboard!C1", values: [[`=ARRAY_CONSTRAIN(ARRAYFORMULA(Criteria!B1:${lastCrit}1),1,${n})`]] },
    { range: `Dashboard!C2:${lastDash}13`, values: grid },
    { range: "Dashboard!A15", values: [[`=TRANSPOSE(FILTER(C1:${lastDash}1,C13:${lastDash}13=1))`]] },
  ] }),
});

// verify: the sheet's results must equal the app's rules applied to each lender's own numbers
await new Promise((r) => setTimeout(r, 2500));
const sheetVals = await get(`Dashboard!A1:${lastDash}13`, "UNFORMATTED_VALUE");
const params = Object.fromEntries(CRITERIA.map((c, i) => [c.key, typeof sheetVals[i + 1]?.[1] === "number" ? (sheetVals[i + 1][1] as number) : null])) as Record<CriterionKey, number | null>;
const lim = lenderLimits(criteria);
let wrong = 0, cells = 0;
for (let k = 0; k < n; k++) {
  const name = String(sheetVals[0]?.[2 + k] ?? "").replace(/\s+/g, " ").trim(), l = lim.find((x) => x.name === name);
  if (!l) { wrong++; console.log("no lender for header", JSON.stringify(name)); continue; }
  const s = score(l, params);
  s.marks.forEach((m, i) => {
    cells++;
    const got = String(sheetVals[i + 1]?.[2 + k] ?? "");
    if (got !== m) { wrong++; if (wrong < 6) console.log("MISMATCH", name, CRITERIA[i].key, "sheet:", JSON.stringify(got), "app:", JSON.stringify(m)); }
  });
}
console.log(`${n} lenders, ${cells} cells compared with the app's rules, ${wrong} different.`);
process.exit(wrong ? 1 : 0);
