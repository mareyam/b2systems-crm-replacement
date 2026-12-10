"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { api } from "./client";
import { buildEmail, hasPlaceholder, validEmail, type EmailContext } from "@/lib/outreach/template";

export interface EmailSetup { dealId: string; attachments: string[]; requested: string; purpose: string; ctx: EmailContext; from: string; configured: boolean; sent: Record<string, { at: string; to: string }> }
export interface EmailTarget { group: "b2" | "alex"; lenderKey: string; lenderName: string; emails: string[]; portal: string }
const store = { get: (k: string) => { try { return localStorage.getItem(k) ?? ""; } catch { return ""; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } } };

/** One of the three boxes at the top. It lives outside the pop-up component so typing never rebuilds it and the cursor stays put. */
function FillBox({ label, hint, value, onChange, disabled }: { label: string; hint: string; value: string; onChange: (v: string) => void; disabled: boolean }) {
  return <label className={`em-fld${value.trim() ? " ok" : ""}`}><span>{label}</span><input value={value} onChange={(e) => onChange(e.target.value)} placeholder={hint} aria-label={label} disabled={disabled} /></label>;
}

/** "Write email" next to a matching lender. Fill in three boxes at the top and the message writes itself; Send goes through GoHighLevel. */
export function EmailButton({ setup, target }: { setup: EmailSetup; target: EmailTarget }) {
  const router = useRouter();
  const [open, setOpen] = useState(false), [to, setTo] = useState(""), [fill, setFill] = useState({ name: "", amount: "", purpose: "" });
  const [edited, setEdited] = useState<{ subject: string; body: string } | null>(null);
  const [busy, setBusy] = useState(false), [err, setErr] = useState(""), [done, setDone] = useState(false);
  const prior = setup.sent[target.lenderKey];
  const draft = useMemo(() => buildEmail(setup.ctx, target.lenderName, fill), [setup.ctx, target.lenderName, fill]);
  const subject = edited?.subject ?? draft.subject, body = edited?.body ?? draft.body;
  useEffect(() => { if (open) document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = ""; }; }, [open]);
  const show = () => { setFill({ name: store.get("em-name"), amount: setup.requested, purpose: setup.purpose }); setEdited(null); setTo(target.emails[0] ?? ""); setErr(""); setDone(false); setOpen(true); };
  const blocked = !setup.configured ? "GoHighLevel is not set up on this server." : !validEmail(to) ? "Type the lender's email address." : hasPlaceholder(subject) || hasPlaceholder(body) ? "Fill in your name, the amount and the use of funds at the top." : "";
  const set = (k: keyof typeof fill, v: string) => { setFill({ ...fill, [k]: v }); if (k === "name") store.set("em-name", v); };
  async function send() {
    setBusy(true); setErr("");
    try {
      // remember what was typed, so the next email to any lender has it already
      if (fill.amount !== setup.requested || fill.purpose !== setup.purpose) await api(`/api/deals/${encodeURIComponent(setup.dealId)}/request`, "PATCH", { requested_amount: fill.amount, use_of_funds: fill.purpose });
      await api(`/api/deals/${encodeURIComponent(setup.dealId)}/outreach`, "POST", { lenderKey: target.lenderKey, lenderName: target.lenderName, group: target.group, to: to.trim(), subject, body, resend: !!prior }); setDone(true); router.refresh(); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  return <>
    <button className="em-btn" onClick={show}>{prior ? "Write another" : "Write email"}</button>
    {prior && <small className="em-sent" title={`To ${prior.to}`}>Emailed {prior.at.slice(0, 10)}</small>}
    {open && <div className="em-scrim" onClick={() => !busy && setOpen(false)}><div className={`em-dlg${done ? " done" : ""}`} role="dialog" aria-label={`Email ${target.lenderName}`} onClick={(e) => e.stopPropagation()}>
      <div className="em-h"><div><small>WRITE EMAIL</small><b>{target.lenderName}</b></div><button onClick={() => !busy && setOpen(false)} aria-label="Close">✕</button></div>
      {done ? <div className="em-ok"><span className="em-tick">✓</span><b>Email sent</b><p className="em-msg">GoHighLevel sent it to {to.trim() || target.lenderName}. It is saved in Emails. The reply will arrive in GoHighLevel.</p><div className="em-acts"><Link className="em-cancel" href="/emails" onClick={() => setOpen(false)}>View in Emails</Link><button className="em-send" onClick={() => setOpen(false)}>Close</button></div></div> : <div className="em-body">
        <div className="em-top">
          <div className="em-two"><div className="em-row"><span>From</span><b>{setup.from || "not set"}</b></div>
            <label className="em-row"><span>To</span><input value={to} onChange={(e) => setTo(e.target.value)} placeholder="lender@example.com" aria-label="To" /></label></div>
          {target.emails.length > 1 && <div className="em-sug">{target.emails.map((m) => <button key={m} className={m === to ? "on" : ""} onClick={() => setTo(m)}>{m}</button>)}</div>}
          {!target.emails.length && <p className="em-warn">{target.portal ? <>This lender may use a portal: <b>{target.portal}</b>. </> : null}No email address is on file, so type one above.</p>}
          <div className="em-fill"><div className="em-ft">{setup.requested && setup.purpose ? "Filled in from this deal. Change anything if you need to." : "Fill in what is missing. It is saved on the deal, so you are asked only once."}</div>
            <div className="em-three"><FillBox label="Your name" hint="Maryam" value={fill.name} onChange={(v) => set("name", v)} disabled={!!edited} /><FillBox label="Amount requested" hint="$150,000" value={fill.amount} onChange={(v) => set("amount", v)} disabled={!!edited} /><FillBox label="Use of funds" hint="Equipment, payroll, inventory…" value={fill.purpose} onChange={(v) => set("purpose", v)} disabled={!!edited} /></div></div>
        </div>
        <label className="em-sub"><span>Subject</span><input value={subject} onChange={(e) => setEdited({ subject: e.target.value, body })} aria-label="Subject" /></label>
        <textarea value={body} onChange={(e) => setEdited({ subject, body: e.target.value })} aria-label="Message" />
        <div className="em-att" aria-label="Attachments"><span>Attached</span>{setup.attachments.length ? setup.attachments.map((n) => <b key={n} title={n}>📎 {n}</b>) : <em>No bank statements: none were uploaded with this deal.</em>}</div>
        {edited && <p className="em-note">You edited the message by hand, so the three boxes no longer change it. <button className="em-link" onClick={() => setEdited(null)}>Use the template again</button></p>}
        {err && <p className="em-err">{err}</p>}
        <div className="em-f"><span className="em-note">{blocked || `Send writes to ${to.trim()} now.`}</span><button className="em-cancel" onClick={() => setOpen(false)} disabled={busy}>Cancel</button><button className="em-send" onClick={send} disabled={busy || !!blocked}>{busy ? "Sending…" : "Send email"}</button></div></div>}
    </div></div>}
  </>;
}
