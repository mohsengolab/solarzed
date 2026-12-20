"use client";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { managementFetch } from "@/lib/api";
import s from "./admin.module.css";
import { useAdminFmt, PURPOSE_LABELS } from "./AdminKit";
import { useCan } from "./RolesPanel";

type Policy = { enabled: boolean; otpMinutes: number; resendSeconds: number; dailyLimit: number };
type EmailStatus = { configured: boolean; host: string; port: number; from: string; senderName: string; user: string; passwordStored: boolean };
type Status = { configured: boolean; connected: boolean; keyStored: boolean; mode: string; pattern: string; codeVariable: string; line: string; endpoint: string | null; updatedAt: string | null; policy: Policy; email: EmailStatus;
  warranty: { pattern: string; linkVariable: string; configured: boolean };
  transfer?: { pattern: string; countVariable: string; linkVariable: string; configured: boolean } };
type LogEntry = { at: string; phone: string; purpose: string; ok: boolean; error: string | null };
type Note = { ok: boolean; text: string } | null;

const fetchAll = () => Promise.all([managementFetch<Status>("sms"), managementFetch<LogEntry[]>("sms/log")]);

const Msg = ({ note }: { note: Note }) => note ? <p role={note.ok ? "status" : "alert"} className={note.ok ? s.okText : s.errorText}>{note.text}</p> : null;

export default function SmsSettingsPanel() {
  const { t, dateTime, msg: apiMsg, err: fmtErr } = useAdminFmt();
  const canEdit = useCan()("sms.edit");
  const [status, setStatus] = useState<Status | null>(null);
  const [form, setForm] = useState({ mode: "soap", endpoint: "http://185.112.33.61/wbs/send.php", token: "", pattern: "2675", line: "21000051112", codeVariable: "code1" });
  const [policy, setPolicy] = useState<Policy>({ enabled: true, otpMinutes: 5, resendSeconds: 60, dailyLimit: 10 });
  const [phone, setPhone] = useState("");
  const [warranty, setWarranty] = useState({ pattern: "", linkVariable: "link" });
  const [transfer, setTransfer] = useState({ pattern: "", countVariable: "count", linkVariable: "link" });
  const [emailForm, setEmailForm] = useState({ host: "", port: "587", from: "", name: "", user: "", password: "", enableSsl: true });
  const [testEmail, setTestEmail] = useState("");
  const [log, setLog] = useState<LogEntry[]>([]);
  const [busy, setBusy] = useState("");
  const [notes, setNotes] = useState<Record<string, Note>>({});
  const note = (k: string, n: Note) => setNotes(p => ({ ...p, [k]: n }));

  const apply = useCallback(([r, entries]: [Status, LogEntry[]]) => {
    setStatus(r); setLog(entries); setPolicy(r.policy);
    if (r.warranty) setWarranty({ pattern: r.warranty.pattern, linkVariable: r.warranty.linkVariable });
    if (r.transfer) setTransfer({ pattern: r.transfer.pattern, countVariable: r.transfer.countVariable, linkVariable: r.transfer.linkVariable });
    setForm(f => ({ ...f, pattern: r.pattern, line: r.line || f.line, codeVariable: r.codeVariable,
      ...(r.mode === "rest" || r.mode === "soap" ? { mode: r.mode } : {}), ...(r.endpoint ? { endpoint: r.endpoint } : {}) }));
    setEmailForm(e => ({ ...e, host: r.email.host || e.host, port: String(r.email.port || 587), from: r.email.from || e.from,
      name: r.email.senderName || e.name, user: r.email.user || e.user }));
  }, []);
  const load = useCallback(() => fetchAll().then(apply), [apply]);
  useEffect(() => {
    let live = true;
    fetchAll().then(d => { if (live) apply(d); })
      .catch(e => { if (live) setNotes(p => ({ ...p, load: { ok: false, text: fmtErr(e, "Could not load SMS settings.") } })); });
    return () => { live = false; };
  }, [apply, fmtErr]);

  async function run(key: string, action: () => Promise<{ message?: string }>) {
    setBusy(key); note(key, null);
    try { const r = await action(); note(key, { ok: true, text: apiMsg(r.message ?? "Saved.") }); await load(); }
    catch (e) { note(key, { ok: false, text: fmtErr(e, "Request failed.") }); }
    finally { setBusy(""); }
  }

  function saveConnection(e: FormEvent) {
    e.preventDefault();
    run("connection", async () => { const r = await managementFetch<{ message: string }>("sms", form); setForm(f => ({ ...f, token: "" })); return r; });
  }
  function savePolicy(e: FormEvent) { e.preventDefault(); run("policy", () => managementFetch<{ message: string }>("sms/policy", policy)); }
  function saveWarranty(e: FormEvent) { e.preventDefault(); run("warranty", () => managementFetch<{ message: string }>("sms/warranty", { ...warranty, pattern: warranty.pattern.trim() })); }
  function saveTransfer(e: FormEvent) { e.preventDefault(); run("transfer", () => managementFetch<{ message: string }>("sms/transfer", { ...transfer, pattern: transfer.pattern.trim() })); }
  function sendUnsentCards() {
    if (!window.confirm(t("Send gold card SMS for all active warranties that have not received one yet (up to 200)?"))) return;
    run("warrantyUnsent", () => managementFetch<{ message: string }>("sms/warranty/send-unsent", {}));
  }
  function sendTest(e: FormEvent) { e.preventDefault(); run("test", () => managementFetch<{ message: string }>("sms/test", { phone: phone.trim() })); }
  function saveEmail(e: FormEvent) {
    e.preventDefault();
    run("email", () => managementFetch<{ message: string }>("sms/email", {
      host: emailForm.host.trim(), port: Number(emailForm.port) || 587, from: emailForm.from.trim(), name: emailForm.name.trim(),
      user: emailForm.user.trim(), password: emailForm.password, enableSsl: emailForm.enableSsl,
    }).then(r => { setEmailForm(f => ({ ...f, password: "" })); return r; }));
  }
  function sendTestEmail(e: FormEvent) { e.preventDefault(); run("emailTest", () => managementFetch<{ message: string }>("sms/email/test", { to: testEmail.trim() })); }
  function disconnect() {
    if (!window.confirm(t("Disconnect SMS and delete the stored API key? Customer activation will stop until reconnected."))) return;
    run("connection", () => managementFetch<{ message: string }>("sms", undefined, "DELETE"));
  }

  const state = !status ? t("Loading…") : status.configured ? t("Active") : status.connected ? t("Paused") : t("Disconnected");
  const tone = !status ? "muted" : status.configured ? "active" : status.connected ? "pending" : "rejected";
  return <section>
    <header className={s.panelHead}><div><span className={s.eyebrow}>{t("SMS")}</span><h1>{t("SMS gateway")}</h1></div>
      <button type="button" className={s.ghost} onClick={() => load().catch(e => note("load", { ok: false, text: fmtErr(e) }))}>{t("Refresh")}</button></header>
    <Msg note={notes.load ?? null} />

    <div className={s.statusGrid}>
      <div className={s.kpi}><span>{t("Status")}</span><b><span className={s.badge} data-tone={tone}>{state}</span></b></div>
      <div className={s.kpi}><span>{t("Provider")}</span><b style={{ fontSize: 16 }}>{status?.mode === "soap" ? t("Faraz · SOAP") : t("Faraz · HTTPS")}</b></div>
      <div className={s.kpi}><span>{t("Sender line")}</span><b style={{ fontSize: 16 }} dir="ltr">{status?.line || "—"}</b></div>
      <div className={s.kpi}><span>{t("Pattern")}</span><b style={{ fontSize: 16 }} dir="ltr">{status?.pattern || "—"}</b></div>
      <div className={s.kpi}><span>{t("Last verified")}</span><b style={{ fontSize: 14 }}>{dateTime(status?.updatedAt)}</b></div>
    </div>
    {status && !status.configured && <p className={s.empty}>{t(status.connected ? "Sending is paused. Customer activation is unavailable until sending is resumed." : "SMS is not connected. Customer activation remains unavailable.")}</p>}

    {!canEdit && <p className={s.empty}>{t("Your access to this page is read-only.")}</p>}
    <fieldset disabled={!canEdit} style={{ display: "contents" }}>
    <div className={s.row2} style={{ alignItems: "start" }}>
      <form onSubmit={saveConnection} className={`${s.card} ${s.adminForm}`}>
        <h2>{t("Connection")}</h2>
        <label>{t("Connection type")}<select value={form.mode} onChange={e => setForm({ ...form, mode: e.target.value })}>
          <option value="soap">{t("SOAP web service (token)")}</option>
          <option value="rest">{t("REST HTTPS (API key)")}</option></select></label>
        {form.mode === "soap" && <label>{t("Web service URL")}<input required maxLength={300} value={form.endpoint} dir="ltr" onChange={e => setForm({ ...form, endpoint: e.target.value })} /></label>}
        <label>{form.mode === "soap" ? t("Faraz token") : t("Faraz API key")}<input type="password" autoComplete="off" required={!status?.keyStored || status.mode !== form.mode} maxLength={2048} value={form.token} dir="ltr"
          placeholder={status?.keyStored ? t("Stored securely — leave empty to keep it") : ""} onChange={e => setForm({ ...form, token: e.target.value })} /></label>
        <label>{t("OTP pattern ID")}<input required maxLength={100} pattern="[A-Za-z0-9_\-]+" value={form.pattern} onChange={e => setForm({ ...form, pattern: e.target.value })} dir="ltr" /></label>
        <label>{t("Sender line")}<input required inputMode="numeric" pattern="[0-9]{3,24}" value={form.line} onChange={e => setForm({ ...form, line: e.target.value })} dir="ltr" /></label>
        <label>{t("OTP variable name")}<input required maxLength={50} pattern="[A-Za-z][A-Za-z0-9_]*" value={form.codeVariable} onChange={e => setForm({ ...form, codeVariable: e.target.value })} dir="ltr" /></label>
        <p className={s.empty}>{t("The variable name must match the approved pattern exactly (e.g. code or code1).")} {t(form.mode === "soap" ? "SOAP mode has no automatic check; send a test SMS after saving." : "Saving checks your account and pattern without sending a message.")} {t("The key is encrypted on the server and never returned to this page.")}</p>
        <button disabled={!!busy} className={s.btnPrimary}>{busy === "connection" ? t("Verifying…") : t("Verify connection and save SMS")}</button>
        {status?.keyStored && <button type="button" className={s.danger} disabled={!!busy} onClick={disconnect}>{t("Disconnect and delete key")}</button>}
        <Msg note={notes.connection ?? null} />
      </form>

      <div className={s.adminForm}>
        <form onSubmit={savePolicy} className={`${s.card} ${s.adminForm}`}>
          <h2>{t("Verification rules")}</h2>
          <label className={s.switch}><input type="checkbox" checked={policy.enabled} onChange={e => setPolicy({ ...policy, enabled: e.target.checked })} /> {t("Sending enabled")}</label>
          <label>{t("Code validity (minutes)")}<input type="number" min={2} max={15} required value={policy.otpMinutes} onChange={e => setPolicy({ ...policy, otpMinutes: Number(e.target.value) })} /></label>
          <label>{t("Wait before resending (seconds)")}<input type="number" min={30} max={600} required value={policy.resendSeconds} onChange={e => setPolicy({ ...policy, resendSeconds: Number(e.target.value) })} /></label>
          <label>{t("Daily messages per mobile")}<input type="number" min={1} max={50} required value={policy.dailyLimit} onChange={e => setPolicy({ ...policy, dailyLimit: Number(e.target.value) })} /></label>
          <button disabled={!!busy} className={s.btnPrimary}>{busy === "policy" ? t("Saving…") : t("Save rules")}</button>
          <Msg note={notes.policy ?? null} />
        </form>

        <form onSubmit={saveWarranty} className={`${s.card} ${s.adminForm}`}>
          <h2>{t("Warranty activation SMS (gold card)")}</h2>
          <p className={s.empty}>{t("When a warranty activates (after the counter approves the photos), an SMS with the gold card link is sent to the customer's mobile (the warranty code is never sent). Create a separate pattern in Faraz with one variable: the card link.")}
            {status && <> {t("Status")}: <b>{status.warranty?.configured ? t("Active") : t("Not set")}</b></>}</p>
          <label>{t("Warranty pattern ID")}<input maxLength={100} pattern="[A-Za-z0-9_\-]+" value={warranty.pattern} onChange={e => setWarranty({ ...warranty, pattern: e.target.value })} dir="ltr" placeholder={t("Empty = disabled")} /></label>
          <label>{t("Card link variable")}<input required maxLength={50} pattern="[A-Za-z][A-Za-z0-9_]*" value={warranty.linkVariable} onChange={e => setWarranty({ ...warranty, linkVariable: e.target.value })} dir="ltr" /></label>
          <button disabled={!!busy} className={s.btnPrimary}>{busy === "warranty" ? t("Saving…") : t("Save warranty pattern")}</button>
          <Msg note={notes.warranty ?? null} />
          <button type="button" disabled={!!busy || !status?.warranty?.configured} className={s.ghost} onClick={sendUnsentCards}>{busy === "warrantyUnsent" ? t("Sending…") : t("Send for active warranties without SMS")}</button>
          <Msg note={notes.warrantyUnsent ?? null} />
        </form>

        <form onSubmit={saveTransfer} className={`${s.card} ${s.adminForm}`}>
          <h2>{t("Roll transfer SMS")}</h2>
          <p className={s.empty}>{t("When rolls are sent to a seller or installer mobile, an SMS with the roll count and portal link is sent to the recipient. Create a separate pattern in Faraz with two variables: roll count and link.")}
            {status && <> {t("Status")}: <b>{status.transfer?.configured ? t("Active") : t("Not set")}</b></>}</p>
          <label>{t("Roll transfer pattern ID")}<input maxLength={100} pattern="[A-Za-z0-9_\-]+" value={transfer.pattern} onChange={e => setTransfer({ ...transfer, pattern: e.target.value })} dir="ltr" placeholder={t("Empty = disabled")} /></label>
          <label>{t("Roll count variable")}<input required maxLength={50} pattern="[A-Za-z][A-Za-z0-9_]*" value={transfer.countVariable} onChange={e => setTransfer({ ...transfer, countVariable: e.target.value })} dir="ltr" /></label>
          <label>{t("Link variable")}<input required maxLength={50} pattern="[A-Za-z][A-Za-z0-9_]*" value={transfer.linkVariable} onChange={e => setTransfer({ ...transfer, linkVariable: e.target.value })} dir="ltr" /></label>
          <button disabled={!!busy} className={s.btnPrimary}>{busy === "transfer" ? t("Saving…") : t("Save roll transfer pattern")}</button>
          <Msg note={notes.transfer ?? null} />
        </form>

        <form onSubmit={sendTest} className={`${s.card} ${s.adminForm}`}>
          <h2>{t("Send test message")}</h2>
          <p className={s.empty}>{t("Sends one real SMS with a random code using the approved pattern. Limited to 5 tests per 10 minutes.")}</p>
          <label>{t("Mobile number")}<input required inputMode="tel" placeholder="+98 912 345 6789" value={phone} onChange={e => setPhone(e.target.value)} dir="ltr" /></label>
          <button disabled={!!busy || !status?.configured} className={s.ghost}>{busy === "test" ? t("Sending…") : t("Send test SMS")}</button>
          <Msg note={notes.test ?? null} />
        </form>

        <form onSubmit={saveEmail} className={`${s.card} ${s.adminForm}`}>
          <h2>{t("Email channel")}</h2>
          <p className={s.empty}>{t("Users with a registered email receive sign-in codes by email (instead of or alongside SMS).")}</p>
          <div className={s.statusGrid} style={{ marginBottom: 14 }}>
            <div className={s.kpi}><span>{t("Status")}</span><b><span className={s.badge} data-tone={status?.email.configured ? "active" : "muted"}>{status?.email.configured ? t("Active") : t("Not set")}</span></b></div>
            <div className={s.kpi}><span>{t("Host")}</span><b style={{ fontSize: 14 }} dir="ltr">{status?.email.host || "—"}</b></div>
          </div>
          <div className={s.row2}>
            <label>{t("SMTP host")}<input required maxLength={253} placeholder="smtp.example.com" value={emailForm.host} dir="ltr" onChange={e => setEmailForm({ ...emailForm, host: e.target.value })} /></label>
            <label>{t("Port")}<input type="number" min={1} max={65535} required value={emailForm.port} dir="ltr" onChange={e => setEmailForm({ ...emailForm, port: e.target.value })} /></label>
            <label>{t("Sender address")}<input required maxLength={254} type="email" placeholder="no-reply@example.com" value={emailForm.from} dir="ltr" onChange={e => setEmailForm({ ...emailForm, from: e.target.value })} /></label>
            <label>{t("Sender name")}<input maxLength={100} value={emailForm.name} onChange={e => setEmailForm({ ...emailForm, name: e.target.value })} /></label>
            <label>{t("SMTP user")}<input autoComplete="off" maxLength={254} value={emailForm.user} dir="ltr" placeholder={t("Leave empty for anonymous sending")} onChange={e => setEmailForm({ ...emailForm, user: e.target.value })} /></label>
            <label>{t("SMTP password")}<input type="password" autoComplete="new-password" maxLength={512} value={emailForm.password} dir="ltr"
              placeholder={status?.email.passwordStored ? t("Stored securely — leave empty to keep it") : ""}
              onChange={e => setEmailForm({ ...emailForm, password: e.target.value })} /></label>
          </div>
          <label className={s.switch}><input type="checkbox" checked={emailForm.enableSsl} onChange={e => setEmailForm({ ...emailForm, enableSsl: e.target.checked })} /> {t("Use SSL/TLS")}</label>
          <button disabled={!!busy} className={s.btnPrimary}>{busy === "email" ? t("Saving…") : t("Save email settings")}</button>
          <Msg note={notes.email ?? null} />
        </form>

        <form onSubmit={sendTestEmail} className={`${s.card} ${s.adminForm}`}>
          <h2>{t("Send test email")}</h2>
          <p className={s.empty}>{t("Sends one real email with a random code. Limited to 5 tests per 10 minutes.")}</p>
          <label>{t("Email address")}<input required type="email" maxLength={254} placeholder="you@example.com" value={testEmail} dir="ltr" onChange={e => setTestEmail(e.target.value)} /></label>
          <button disabled={!!busy || !status?.email.configured} className={s.ghost}>{busy === "emailTest" ? t("Sending…") : t("Send test email")}</button>
          <Msg note={notes.emailTest ?? null} />
        </form>
      </div>
    </div>
    </fieldset>

    <div className={s.card}>
      <h2>{t("Recent activity")}</h2>
      {log.length === 0 ? <p className={s.empty}>{t("No messages sent since the server started.")}</p> :
        <table className={s.table}><thead><tr><th>{t("Time")}</th><th>{t("Mobile")}</th><th>{t("Purpose")}</th><th>{t("Result")}</th><th>{t("Detail")}</th></tr></thead><tbody>
          {log.map((x, i) => <tr key={i}><td>{dateTime(x.at)}</td><td dir="ltr">{x.phone}</td><td>{t(PURPOSE_LABELS[x.purpose] ?? x.purpose)}</td>
            <td><span className={s.badge} data-tone={x.ok ? "ok" : "fail"}>{x.ok ? t("Submitted") : t("Failed")}</span></td><td>{x.error ? apiMsg(x.error) : "—"}</td></tr>)}
        </tbody></table>}
      <p className={s.empty}>{t("Numbers are masked and verification codes are never stored. This log lives in memory and clears when the server restarts.")}</p>
    </div>
  </section>;
}
