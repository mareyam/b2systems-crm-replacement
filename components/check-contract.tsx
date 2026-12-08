"use client";
import { useRouter } from "next/navigation";
import { api, useAction } from "./client";

/** "Check contract status": asks GoHighLevel's API for the contract's status now, then refreshes the page. Without a submission id it checks them all. */
export function CheckContract({ submissionId, className = "chip" }: { submissionId?: string; className?: string }) {
  const { run, error, busy } = useAction(), router = useRouter();
  return <span className="sc"><button type="button" className={className} disabled={busy} onClick={async () => { if (await run(() => api("/api/contracts/check", "POST", submissionId ? { submissionId } : {}))) router.refresh(); }}>{busy ? "Checking…" : "Check contract status"}</button>{error && <small style={{ color: "#e5484d", display: "block", maxWidth: 320 }}>{error}</small>}</span>;
}
