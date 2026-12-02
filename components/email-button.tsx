"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { api } from "./client";
import { buildEmail, hasPlaceholder, validEmail, type EmailContext } from "@/lib/outreach/template";

export interface EmailSetup { dealId: string; ctx: EmailContext; from: string; configured: boolean; sent: Record<string, { at: string; to: string }> }
export interface EmailTarget { group: "b2" | "alex"; lenderKey: string; lenderName: string; emails: string[]; portal: string }
const store = { get: (k: string) => { try { return localStorage.getItem(k) ?? ""; } catch { return ""; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } } };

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
  const show = () => { setFill({ name: store.get("em-name"), amount: "", purpose: "" }); setEdited(null); setTo(target.emails[0] ?? ""); setErr(""); setDone(false); setOpen(true); };
  const blocked = !setup.configured ? "GoHighLevel is not set up on this server." : !validEmail(to) ? "Type the lender's email address." : hasPlaceholder(subject) || hasPlaceholder(body) ? "Fill in your name, the amount and the use of funds at the top." : "";
  const set = (k: keyof typeof fill, v: string) => { setFill({ ...fill, [k]: v }); if (k === "name") store.set("em-name", v); };
  async function send() {
    setBusy(true); setErr("");
    try { await api(`/api/deals/${encodeURIComponent(setup.dealId)}/outreach`, "POST", { lenderKey: target.lenderKey, lenderName: target.lenderName, group: target.group, to: to.trim(), subject, body, resend: !!prior }); setDone(true); router.refresh(); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  const Field = ({ k, label, hint }: { k: keyof typeof fill; label: string; hint: string }) => <label className={`em-fld${fill[k].trim() ? " ok" : ""}`}><span>{label}</span><input value={fill[k]} onChange={(e) => set(k, e.target.value)} placeholder={hint} aria-label={label} disabled={!!edited} /></label>;
  return <>
    <button className="em-btn" onClick={show}>{prior ? "Write another" : "Write email"}</button>
    {prior && <small className="em-sent" title={`To ${prior.to}`}>Emailed {prior.at.slice(0, 10)}</small>}
    {open && <div className="em-scrim" onClick={() => !busy && setOpen(false)}><div className="em-dlg" role="dialog" aria-label={`Email ${target.lenderName}`} onClick={(e) => e.stopPropagation()}>
      <div className="em-h"><div><small>WRITE EMAIL</small><b>{target.lenderName}</b></div><button onClick={() => !busy && setOpen(false)} aria-label="Close">✕</button></div>
      {done ? <div className="em-ok"><span className="em-tick">✓</span><b>Sent through GoHighLevel</b><span>The reply will arrive in GoHighLevel under Conversations.</span><button className="em-send" onClick={() => setOpen(false)}>Close</button></div> : <div className="em-body">
        <div className="em-top">
          <div className="em-two"><div className="em-row"><span>From</span><b>{setup.from || "not set"}</b></div>
            <label className="em-row"><span>To</span><input value={to} onChange={(e) => setTo(e.target.value)} placeholder="lender@example.com" aria-label="To" /></label></div>
          {target.emails.length > 1 && <div className="em-sug">{target.emails.map((m) => <button key={m} className={m === to ? "on" : ""} onClick={() => setTo(m)}>{m}</button>)}</div>}
          {!target.emails.length && <p className="em-warn">{target.portal ? <>This lender may use a portal: <b>{target.portal}</b>. </> : null}No email address is on file, so type one above.</p>}
          <div className="em-fill"><div className="em-ft">Fill in these three. The email below updates as you type.</div>
            <div className="em-three"><Field k="name" label="Your name" hint="Maryam" /><Field k="amount" label="Amount requested" hint="$150,000" /><Field k="purpose" label="Use of funds" hint="Equipment, payroll, inventory…" /></div></div>
        </div>
        <label className="em-sub"><span>Subject</span><input value={subject} onChange={(e) => setEdited({ subject: e.target.value, body })} aria-label="Subject" /></label>
        <textarea value={body} onChange={(e) => setEdited({ subject, body: e.target.value })} aria-label="Message" />
        {edited && <p className="em-note">You edited the message by hand, so the three boxes no longer change it. <button className="em-link" onClick={() => setEdited(null)}>Use the template again</button></p>}
        {err && <p className="em-err">{err}</p>}
        <div className="em-f"><span className="em-note">{blocked || `Send writes to ${to.trim()} now.`}</span><button className="em-cancel" onClick={() => setOpen(false)} disabled={busy}>Cancel</button><button className="em-send" onClick={send} disabled={busy || !!blocked}>{busy ? "Sending…" : "Send email"}</button></div></div>}
    </div></div>}
  </>;
}
