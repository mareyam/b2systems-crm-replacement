import { backend, extractionProvider, googleAuthMode, missingConfig, spreadsheetId } from "@/lib/server/env";
import { repo } from "@/lib/server/context";
import { Badge, PageHeader, Panel, Table } from "@/components/ui";
import { ActionButton } from "@/components/actions";
import { SETTINGS } from "@/lib/underwriting/config";
const state = (ok: boolean) => <Badge>{ok ? "configured" : "missing"}</Badge>;
export default async function Settings() {
  const missing = missingConfig(), x = extractionProvider();
  let schema: Awaited<ReturnType<ReturnType<typeof repo>["schemaStatus"]>> = [], error = "";
  try { schema = await repo().schemaStatus(); } catch (e) { error = e instanceof Error ? e.message : String(e); }
  return <><PageHeader title="Settings" />
    <Panel title="Google integration and API configuration" desc="Only presence is shown. Secrets stay on the server.">
      <Table head={["Item", "Status"]} rows={[["Data backend", backend() === "local" ? "Local test mode" : "Google"], ["Google authentication", backend() === "local" ? "not used" : <span key="a">{state(!!googleAuthMode())} {googleAuthMode()}</span>], ["Spreadsheet", state(!!spreadsheetId())], ["Drive folder", state(!!process.env.GOOGLE_DRIVE_FOLDER_ID)], ["Extraction provider", x.label], [`${x.label} API key`, state(x.configured)], ["Extraction model", x.model], ["App password", state(!!process.env.APP_PASSWORD)]]} />
      {missing.length > 0 && <div className="err">Missing: {missing.join(", ")}</div>}
    </Panel>
    <Panel title="Spreadsheet connection and schema" desc="Setup only creates missing tabs and appends missing columns on the right. It never deletes, reorders or overwrites data.">
      {error ? <div className="err">{error}</div> : <><Table head={["Tab", "Present", "Rows below header", "Columns to add"]} rows={schema.map((s) => [s.tab, s.exists ? "yes" : "no", s.rows, s.missing.join(", ") || "—"])} /><div className="mt-3"><ActionButton url="/api/settings/setup" label="Apply setup" /></div></>}
    </Panel>
    <Panel title="Application settings" desc="Defined in lib/underwriting/config.ts."><Table head={["Setting", "Value"]} rows={Object.entries(SETTINGS).map(([k, v]) => [k, String(v)])} /></Panel>
  </>;
}
