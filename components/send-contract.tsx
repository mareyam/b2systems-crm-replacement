"use client";
import { useRouter } from "next/navigation";
import { api, useAction } from "./client";
import { CheckContract } from "./check-contract";

/** The Send Contract button of an email conversation. It always acts on the conversation's own Lender Submission id. Once sent it shows the contract's status. */
export function SendContract({ submissionId, status }: { submissionId: string; status?: string }) {
  const { run, error, busy } = useAction(), router = useRouter();
  if (status && status !== "Not Sent") return <><span className="chip">Contract: {status}</span><CheckContract submissionId={submissionId} /></>;
  return <span className="sc"><button type="button" className="chip" disabled={busy} onClick={async () => { if (confirm("Send the funding agreement to this lender now? The merchant signs first, then the lender.") && (await run(() => api(`/api/submissions/${encodeURIComponent(submissionId)}/contract`, "POST", {})))) router.refresh(); }}>{busy ? "Sending…" : "Send Contract"}</button>{error && <small style={{ color: "#e5484d", display: "block", maxWidth: 320 }}>{error}</small>}</span>;
}
