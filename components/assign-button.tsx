"use client";
import { api, useAction } from "./client";

/** Marks one transaction as an existing funding payment (position) using the normal reclassify API; the change is logged. */
export function AssignButton({ txId, expected, assigned }: { txId: string; expected: string; assigned: boolean }) {
  const { run, busy, error } = useAction();
  return <span className="tx-assign"><button disabled={busy || assigned} onClick={() => run(() => api("/api/transactions", "PATCH", { items: [{ txId, expected }], category: "funding_payment", reason: "Assigned to position from the statement viewer" }))}>{assigned ? "Assigned to position" : busy ? "Saving…" : "Assign to position"}</button>{error && <small>{error}</small>}</span>;
}
