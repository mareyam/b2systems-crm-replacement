"use client";
import { useState } from "react";
import { api, useAction } from "./client";

/** The Active switch of a funder. Click it to turn the funder on or off; the change is written to the funders Google Sheet. */
export function ActiveToggle({ name, active }: { name: string; active: boolean }) {
  const [on, setOn] = useState(active), { run, error, busy } = useAction();
  const flip = async () => { const next = !on; setOn(next); const ok = await run(() => api("/api/funders/active", "PATCH", { name, active: next })); if (!ok) setOn(!next); };
  return <><button type="button" className={`sw sw-btn${on ? " on" : ""}`} role="switch" aria-checked={on} aria-label={`${name} active`} disabled={busy} onClick={flip} />{error && <small style={{ color: "#e5484d" }}> {error}</small>}</>;
}
