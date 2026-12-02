"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "./client";
import { buildEmail, hasPlaceholder, validEmail, type EmailContext } from "@/lib/outreach/template";

export interface EmailSetup { dealId: string; ctx: EmailContext; from: string; configured: boolean; sent: Record<string, { at: string; to: string }> }
export interface EmailTarget { group: "b2" | "alex"; lenderKey: string; lenderName: string; emails: string[]; portal: string }

/** "Write email" next to a matching lender: a pop-up with the template filled in, and Send through GoHighLevel. */
export function EmailButton({ setup, target }: { setup: EmailSetup; target: EmailTarget }) {
  const router = useRouter();
  const [open, setOpen] = useState(false), [to, setTo] = useState(""), [subject, setSubject] = useState(""), [body, setBody] = useState("");
  const [busy, setBusy] = useState(false), [err, setErr] = useState(""), [done, setDone] = useState<{ conversationId: string } | null>(null);
  const prior = setup.sent[target.lenderKey];
  const show = () => { const d = buildEmail(setup.ctx, target.lenderName); setSubject(d.subject); setBody(d.body); setTo(target.emails[0] ?? ""); setErr(""); setDone(null); setOpen(true); };
  const blocked = !setup.configured ? "GoHighLevel is not set up on this server." : !validEmail(to) ? "Enter the lender's email address." : hasPlaceholder(subject) || hasPlaceholder(body) ? "Fill in the [bracketed] parts first." : "";
  async function send() {
    setBusy(true); setErr("");
    try { const r = await api<{ conversationId: string }>(`/api/deals/${encodeURIComponent(setup.dealId)}/outreach`, "POST", { lenderKey: target.lenderKey, lenderName: target.lenderName, group: target.group, to: to.trim(), subject, body, resend: !!prior }); setDone(r); router.refresh(); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  return <>
    <button className="em-btn" onClick={show}>{prior ? "Write another" : "Write email"}</button>
    {prior && <small className="em-sent" title={`To ${prior.to}`}>Emailed {prior.at.slice(0, 10)}</small>}
    {open && <div className="em-scrim" onClick={() => !busy && setOpen(false)}><div className="em-dlg" role="dialog" aria-label={`Email ${target.lenderName}`} onClick={(e) => e.stopPropagation()}>
      <div className="em-h"><b>Email {target.lenderName}</b><button onClick={() => !busy && setOpen(false)} aria-label="Close">✕</button></div>
      {done ? <div className="em-ok"><b>Sent through GoHighLevel</b><span>The reply will arrive in GoHighLevel under Conversations.</span><button className="em-send" onClick={() => setOpen(false)}>Close</button></div> : <>
        <div className="em-row"><span>From</span><b>{setup.from || "not set"}</b></div>
        <label className="em-row"><span>To</span><input value={to} onChange={(e) => setTo(e.target.value)} placeholder="lender@example.com" aria-label="To" /></label>
        {target.emails.length > 1 && <div className="em-sug">{target.emails.map((m) => <button key={m} className={m === to ? "on" : ""} onClick={() => setTo(m)}>{m}</button>)}</div>}
        {!target.emails.length && <p className="em-note">{target.portal ? <>This lender may use a portal: <b>{target.portal}</b>. </> : null}No email address is on file. Type one above.</p>}
        <label className="em-row"><span>Subject</span><input value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Subject" /></label>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={18} aria-label="Message" />
        {err && <p className="em-err">{err}</p>}
        <div className="em-f"><span className="em-note">{blocked || `This sends the email to ${to.trim()} now.`}</span><button className="em-cancel" onClick={() => setOpen(false)} disabled={busy}>Cancel</button><button className="em-send" onClick={send} disabled={busy || !!blocked}>{busy ? "Sending…" : "Send"}</button></div></>}
    </div></div>}
  </>;
}
