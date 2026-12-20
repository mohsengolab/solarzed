"use client";

import { FormEvent, useEffect, useState } from "react";
import { adminTickets, adminTicketDetail, adminTicketReply, adminTicketClose, adminTicketOpen, type AdminTicketRow, type AdminTicketDetail } from "@/lib/api";
import s from "./admin.module.css";
import { usePaged, SortTh, Pager, FilterBar, countActive, useAdminFmt, STATUS_LABELS } from "./AdminKit";
import { useCan } from "./RolesPanel";
import { countryFromText, formatPhone } from "@/lib/countries";

const T_EMPTY = { q: "" };
const DEPARTMENT: Record<string, string> = { support: "Support", sales: "Sales" };

/** Support inbox: every ticket shows who is writing (mobile, name, profile) — never masked. */
export default function TicketsPanel() {
  const { t, lang, n, dateTime, err: fmtErr } = useAdminFmt();
  const canReply = useCan()("tickets.edit");
  const [status, setStatus] = useState("");
  const [department, setDepartment] = useState("");
  const [f, setF] = useState(T_EMPTY);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<AdminTicketDetail | null>(null);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const list = usePaged<AdminTicketRow>(adminTickets, { ...f, status, department }, { sort: "updatedAt" });
  const set = (k: keyof typeof T_EMPTY) => (e: { target: { value: string } }) => setF(p => ({ ...p, [k]: e.target.value }));

  useEffect(() => {
    if (selectedId == null) return;
    let live = true;
    adminTicketDetail(selectedId)
      .then(d => { if (live) setDetail(d); })
      .catch(e => { if (live) setMsg(fmtErr(e)); });
    return () => { live = false; };
  }, [selectedId, fmtErr]);

  // Keep the open conversation and the inbox live, so a user's follow-up shows without a reload.
  const reloadList = list.reload;
  useEffect(() => {
    let live = true;
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        if (selectedId != null) { const d = await adminTicketDetail(selectedId); if (live) setDetail(d); }
        if (live) await reloadList();
      } catch { /* transient: try again on the next tick */ }
    };
    const timer = window.setInterval(tick, 15_000);
    document.addEventListener("visibilitychange", tick);
    return () => { live = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, [selectedId, reloadList]);

  async function refresh(id: number) {
    setDetail(await adminTicketDetail(id));
  }

  async function act(action: () => Promise<unknown>) {
    if (selectedId == null) return;
    setBusy(true); setMsg("");
    try { await action(); await refresh(selectedId); await list.reload(); }
    catch (e) { setMsg(fmtErr(e)); }
    finally { setBusy(false); }
  }

  async function sendReply(e: FormEvent) {
    e.preventDefault();
    if (selectedId == null || !reply.trim()) return;
    await act(async () => { await adminTicketReply(selectedId, reply.trim()); setReply(""); });
  }

  const tone: Record<string, string> = { open: "pending", answered: "active", closed: "muted" };
  const sortProps = { sort: list.sort, onSort: list.toggleSort };
  return <section>
    <header className={s.panelHead}><div><span className={s.eyebrow}>{t("Support")}</span><h1>{t("Support tickets")}</h1></div></header>
    <p className={s.empty}>{t("Every ticket includes the author's mobile, name and profile details so anyone viewing the conversation knows who they are speaking with.")}</p>
    <div className={s.filters} role="group" aria-label={t("Ticket status")}>
      {[["", "All"], ["open", "Open"], ["answered", "Answered"], ["closed", "Closed"]].map(([value, label]) => (
        <button key={value} type="button" onClick={() => setStatus(value)} className={status === value ? s.segActive : s.seg} aria-pressed={status === value}>{t(label)}</button>
      ))}
    </div>
    <div className={s.filters} role="group" aria-label={t("Department")}>
      {[["", "All departments"], ["support", "Support"], ["sales", "Sales"]].map(([value, label]) => (
        <button key={value} type="button" onClick={() => setDepartment(value)} className={department === value ? s.segActive : s.seg} aria-pressed={department === value}>{t(label)}</button>
      ))}
    </div>
    <FilterBar active={countActive(f)} onClear={() => setF(T_EMPTY)}>
      <label className={s.wide}>{t("Search tickets")}<input type="search" placeholder={t("Code, subject, mobile, email or name")} value={f.q} onChange={set("q")} /></label>
    </FilterBar>
    {list.error && <p role="alert" className={s.errorText}>{list.error}</p>}
    <div className={s.card}>
      <table className={`${s.table} ${list.loading ? s.tableBusy : ""}`}>
        <thead><tr><SortTh column="code" label={t("Code")} {...sortProps} /><SortTh column="subject" label={t("Subject")} {...sortProps} />
          <SortTh column="department" label={t("Department")} {...sortProps} />
          <th>{t("Author")}</th><th>{t("Contact")}</th><SortTh column="status" label={t("Status")} {...sortProps} />
          <th>{t("Replies")}</th><SortTh column="updatedAt" label={t("Last activity")} {...sortProps} /></tr></thead>
        <tbody>
          {list.items.map(row => (
            <tr key={row.id} onClick={() => { setDetail(null); setReply(""); setMsg(""); setSelectedId(row.id); }} style={{ cursor: "pointer" }}>
              <td><code dir="ltr">{row.code}</code></td>
              <td>{row.subject}</td>
              <td>{t(DEPARTMENT[row.department] ?? row.department)}</td>
              <td>{[row.firstName, row.lastName].filter(Boolean).join(" ") || "—"}</td>
              <td dir="ltr">{row.userPhone ? formatPhone(row.userPhone) : row.userEmail ?? "—"}</td>
              <td><span className={s.badge} data-tone={tone[row.status] ?? "muted"}>{t(STATUS_LABELS[row.status] ?? row.status)}</span></td>
              <td>{n(row.replies)}</td>
              <td>{dateTime(row.updatedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!list.loading && !list.items.length && <p className={s.empty}>{t("No tickets match these filters.")}</p>}
      <Pager page={list.page} pageSize={list.pageSize} total={list.total} loading={list.loading} onPage={list.setPage} />
    </div>

    {selectedId != null && <div className={s.card} style={{ marginTop: 20 }}>
      {!detail ? <p className={s.loading}>{t("Loading…")}</p> : <>
        <div className={s.panelHead}>
          <h2>{detail.ticket.subject} · <code dir="ltr">{detail.ticket.code}</code> · <span className={s.badge} data-tone={detail.ticket.department === "sales" ? "active" : "pending"}>{t(DEPARTMENT[detail.ticket.department] ?? detail.ticket.department)}</span></h2>
          <div className={s.filters}>
            {canReply && (detail.ticket.status !== "closed"
              ? <button type="button" className={s.ghost} disabled={busy} onClick={() => act(() => adminTicketClose(selectedId))}>{t("Close ticket")}</button>
              : <button type="button" className={s.ghost} disabled={busy} onClick={() => act(() => adminTicketOpen(selectedId))}>{t("Reopen")}</button>)}
            <button type="button" className={s.ghost} onClick={() => { setSelectedId(null); setDetail(null); setReply(""); setMsg(""); }}>{t("Close conversation")}</button>
          </div>
        </div>
        <p className={s.empty}>
          {[detail.ticket.userPhone && `${t("Mobile")}: ${formatPhone(detail.ticket.userPhone)}`, detail.ticket.userEmail && `${t("Email")}: ${detail.ticket.userEmail}`].filter(Boolean).join(" · ") || "—"}
        </p>
        {(detail.ticket.firstName || detail.ticket.lastName || detail.ticket.country || detail.ticket.city || detail.ticket.job) && <p className={s.empty}>
          {[[detail.ticket.firstName, detail.ticket.lastName].filter(Boolean).join(" "), detail.ticket.country ? (countryFromText(detail.ticket.country)?.names[lang] ?? detail.ticket.country) : "", detail.ticket.city, detail.ticket.job].filter(Boolean).join(" · ")}
        </p>}
        {detail.profile && (detail.profile.phone || detail.profile.email || detail.profile.lastLoginAt) && <p className={s.empty}>
          {t("Current profile")}: {[detail.profile.phone, detail.profile.email].filter(Boolean).join(" · ") || "—"}
          {detail.profile.lastLoginAt ? ` · ${t("Last login")}: ${dateTime(detail.profile.lastLoginAt)}` : ""}
        </p>}
        <div style={{ display: "grid", gap: 12, margin: "18px 0" }}>
          {detail.replies.map(r => (
            <article key={r.id} style={{
              alignSelf: r.author === "staff" ? "flex-end" : "flex-start", maxWidth: 640, width: "100%",
              background: r.author === "staff" ? "rgba(31,195,207,.08)" : "rgba(255,255,255,.04)",
              border: `1px solid ${r.author === "staff" ? "rgba(31,195,207,.35)" : "rgba(255,255,255,.12)"}`,
              borderRadius: 12, padding: "10px 14px",
            }}>
              <b style={{ fontSize: 12 }}>{r.author === "staff" ? `${t(DEPARTMENT[detail.ticket.department] ?? "Support")}${r.authorLabel ? ` · ${r.authorLabel}` : ""}` : [detail.ticket.firstName, detail.ticket.lastName].filter(Boolean).join(" ") || t("User")}</b>
              <p style={{ margin: "6px 0", whiteSpace: "pre-wrap" }}>{r.message}</p>
              <span style={{ fontSize: 11, opacity: .6 }}>{dateTime(r.createdAt)}</span>
            </article>
          ))}
        </div>
        {canReply && <form onSubmit={sendReply} className={s.adminForm}>
          <label>{t("Your reply")}<textarea rows={3} maxLength={4000} required value={reply} onChange={e => setReply(e.target.value)} /></label>
          <button type="submit" className={s.btnPrimary} disabled={busy || !reply.trim()}>{busy ? t("Sending…") : t("Send reply")}</button>
        </form>}
      </>}
      {msg && <p role="alert" className={s.errorText}>{msg}</p>}
    </div>}
  </section>;
}
