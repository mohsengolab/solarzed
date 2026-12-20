"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { managementFetch, type Paged } from "@/lib/api";
import s from "./admin.module.css";
import { backdropProps } from "@/components/backdrop";
import { usePaged, SortTh, Pager, FilterBar, countActive, useAdminFmt } from "./AdminKit";
import { useCan } from "./RolesPanel";
import { ClaimPhotos } from "./PartnersPanels";
import { formatPhone } from "@/lib/countries";

// ── Labels (policy §4–§6) ─────────────────────────────────────────────────────

export const STAGES: Record<string, string> = {
  received: "1 · Request received", initialReview: "2 · Initial review", technicalAssessment: "3 · Technical assessment",
  decided: "4 · Decision & remedy", closed: "5 · Execution & close",
};
const CAUSES: Record<string, string> = {
  undetermined: "Undetermined", film: "Film defect", installation: "Installation workmanship", vehicle: "Glass / vehicle parts", external: "External factor (impact, chemicals…)",
};
const DECISIONS: Record<string, string> = { none: "No decision", needsMoreReview: "Needs more review", accepted: "Accepted", rejected: "Rejected with reason" };
const REMEDIES: Record<string, string> = {
  none: "—", fixInstallation: "Fix installation / defect", replaceFilm: "Replace defective section or reinstall film",
  replaceProduct: "Replace with equivalent product", refund: "Refund / other legal remedy", other: "Other (in note)",
};
const CHANNELS: Record<string, string> = { phone: "Phone", installer: "Installation center", website: "Website / warranty link", email: "Email", inPerson: "In person" };
const LATE: Record<string, string> = { acknowledge: "Acknowledgement", initialReview: "Initial review", decision: "Technical decision" };

const ENTITY: Record<string, string> = { warranty: "Warranty", claim: "Service request", roll: "Roll", product: "Product", settings: "Settings", user: "User" };
const ACTIONS: Record<string, string> = {
  created: "Created", updated: "Updated", stageChanged: "Stage changed", reopened: "Reopened", decision: "Warranty decision",
  claimOpened: "Service request opened", registered: "Public form registration", activated: "Activated via QR", received: "Received in warehouse",
  archived: "Archived", restored: "Restored", passwordReset: "Password reset",
};
const FIELDS: Record<string, string> = {
  stage: "Stage", cause: "Cause", decision: "Decision", decisionNote: "Decision reason", remedy: "Remedy", remedyNote: "Execution note",
  requiredDocuments: "Required documents", laborCost: "Labor cost", partsCost: "Parts / film cost", otherCost: "Other costs",
  status: "Status", reviewNote: "Review note", filmEnds: "Film warranty ends", installEnds: "Installation warranty ends",
  claim: "Service request", warrantyCode: "Warranty code", channel: "Channel", description: "Description", qc: "QC", batch: "Batch", supplier: "Supplier",
  modelCode: "Model", name: "Name", archived: "Archived", role: "Role", active: "Active", displayName: "Display name",
};

const camel = (v: string) => v ? v[0].toLowerCase() + v.slice(1) : v;

// ── Types ─────────────────────────────────────────────────────────────────────

type Due = { acknowledgeBy: string; initialReviewBy: string; decisionBy: string | null; overdue: boolean; overdueStage: string | null };
export type Claim = {
  id: string; warrantyCode: string; channel: string; description: string; contactPhone?: string | null; requiredDocuments: string | null;
  stage: string; cause: string; decision: string; decisionNote: string | null; remedy: string; remedyNote: string | null;
  laborCost: number | null; partsCost: number | null; otherCost: number | null; totalCost: number;
  createdAt: string; createdBy: string; acknowledgedAt: string | null; initialReviewedAt: string | null; documentsCompleteAt: string | null;
  decidedAt: string | null; closedAt: string | null; updatedAt: string; revision: number; due: Due;
};
type ClaimRow = { claim: Claim; vehicle: { owner: string; make: string; model: string; plate: string; type: string } | null };
export type AuditRow = { id: number; entityType: string; entityId: string; action: string; actor: string; at: string; reason: string | null; changes: Record<string, [unknown, unknown]> };
type ClaimDetail = {
  claim: Claim;
  warranty: Record<string, string | null>;
  roll: { id: string; modelCode: string; batch: string; supplier: string } | null;
  history: AuditRow[];
  photos?: { id: number; createdAt: string }[];
};

// ── Shared pieces ─────────────────────────────────────────────────────────────

function DueBadge({ c }: { c: Claim }) {
  const { t, dateTime } = useAdminFmt();
  const when = (v?: string | null) => dateTime(v, { dateStyle: "short", timeStyle: "short" });
  if (c.stage === "closed") return <span className={s.badge} data-tone="active">{t("Closed")}</span>;
  if (c.due.overdue) return <span className={s.badge} data-tone="rejected">{t("Overdue: {stage}", { stage: t(LATE[c.due.overdueStage ?? ""] ?? "") })}</span>;
  const next = c.stage === "received" ? c.due.acknowledgeBy : c.stage === "initialReview" ? c.due.initialReviewBy : c.stage === "technicalAssessment" ? c.due.decisionBy : null;
  return next ? <span className={s.badge} data-tone="pending">{t("Due {date}", { date: when(next) })}</span> : <span className={s.badge} data-tone="muted">—</span>;
}

export function AuditList({ rows }: { rows: AuditRow[] }) {
  const { t, dateTime, rtl } = useAdminFmt();
  const when = (v?: string | null) => dateTime(v, { dateStyle: "short", timeStyle: "short" });
  const valueLabel = (v: unknown) => {
    if (v === null || v === undefined || v === "") return "—";
    if (typeof v === "boolean") return v ? t("Yes") : t("No");
    const key = camel(String(v));
    const found = STAGES[key] ?? DECISIONS[key] ?? CAUSES[key] ?? REMEDIES[key] ?? CHANNELS[key];
    return found ? t(found) : String(v);
  };
  const arrow = rtl ? " ← " : " → ";
  if (!rows.length) return <p className={s.empty}>{t("No history recorded.")}</p>;
  return <div className={s.history}>{rows.map(a => (
    <p key={a.id}>
      <b>{when(a.at)}</b> · {t(ACTIONS[a.action] ?? a.action)} · <span dir="ltr">{a.actor}</span>
      {Object.entries(a.changes).map(([k, [o, nv]]) => <span key={k}><br />{t(FIELDS[k] ?? k)}: {valueLabel(o)}{arrow}{valueLabel(nv)}</span>)}
      {a.reason && <><br /><i>{t("Reason")}: {a.reason}</i></>}
    </p>
  ))}</div>;
}

export function NewClaimForm({ warrantyCode, onCreated }: { warrantyCode?: string; onCreated: (c: Claim) => void }) {
  const { t, err: fmtErr } = useAdminFmt();
  const blank = { warrantyCode: warrantyCode ?? "", channel: "phone", description: "", requiredDocuments: "" };
  const [form, setForm] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMsg("");
    try {
      const c = await managementFetch<Claim>("claims", form);
      setForm(blank); setMsg(t("Service request opened with tracking ID {id}.", { id: c.id })); onCreated(c);
    } catch (ex) { setMsg(fmtErr(ex)); } finally { setBusy(false); }
  }
  return <form className={`${s.card} ${s.adminForm}`} onSubmit={submit}>
    <h2>{t("Open service request")}</h2>
    <div className={s.row2}>
      {!warrantyCode && <label>{t("Warranty code")}<input required maxLength={32} dir="ltr" placeholder="SZ-…" value={form.warrantyCode} onChange={e => setForm({ ...form, warrantyCode: e.target.value.toUpperCase() })} /></label>}
      <label>{t("Channel")}<select value={form.channel} onChange={e => setForm({ ...form, channel: e.target.value })}>{Object.entries(CHANNELS).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select></label>
    </div>
    <label>{t("Issue description (at least 10 characters)")}<textarea required minLength={10} maxLength={2000} rows={3} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></label>
    <label>{t("Required documents from customer (optional)")}<input maxLength={1000} placeholder={t("e.g. close-up photo of bubbling, invoice photo")} value={form.requiredDocuments} onChange={e => setForm({ ...form, requiredDocuments: e.target.value })} /></label>
    <div className={s.filters}><button className={s.btnPrimary} disabled={busy}>{busy ? t("Submitting…") : t("Submit & issue tracking ID")}</button></div>
    {msg && <p role="status">{msg}</p>}
  </form>;
}

/** Claims and change log for one warranty, shown inside the warranty dialog. */
export function WarrantyActivity({ code }: { code: string }) {
  const { t, err: fmtErr } = useAdminFmt();
  const [data, setData] = useState<{ claims: Claim[]; history: AuditRow[] } | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => managementFetch<{ claims: Claim[]; history: AuditRow[] }>(`warranties/${encodeURIComponent(code)}/activity`)
    .then(d => { setData(d); setError(""); }).catch(e => setError(fmtErr(e))), [code, fmtErr]);
  useEffect(() => { load(); }, [load]);
  if (error) return <p role="alert" className={s.errorText}>{error}</p>;
  if (!data) return <p className={s.loading}>{t("Loading…")}</p>;
  return <>
    <h3>{t("Requests for this warranty")}</h3>
    {data.claims.length === 0 ? <p className={s.empty}>{t("No service requests recorded.")}</p> :
      <table className={s.table}><thead><tr><th>{t("Tracking ID")}</th><th>{t("Stage")}</th><th>{t("Decision")}</th><th>{t("Due")}</th></tr></thead><tbody>
        {data.claims.map(c => <tr key={c.id}><td><a href={`#claims`} onClick={() => sessionStorage.setItem("sz-open-claim", c.id)}><code dir="ltr">{c.id}</code></a></td>
          <td>{t(STAGES[c.stage] ?? c.stage)}</td><td>{t(DECISIONS[c.decision] ?? c.decision)}</td><td><DueBadge c={c} /></td></tr>)}
      </tbody></table>}
    <NewClaimForm warrantyCode={code} onCreated={load} />
    <h3>{t("Warranty change log")}</h3>
    <AuditList rows={data.history} />
  </>;
}

// ── Claim dialog ──────────────────────────────────────────────────────────────

function ClaimDialog({ id, onClose, onSaved }: { id: string; onClose: () => void; onSaved: () => void }) {
  const { t, dateTime, err: fmtErr } = useAdminFmt();
  const when = (v?: string | null) => dateTime(v, { dateStyle: "short", timeStyle: "short" });
  const canEditClaim = useCan()("claims.edit");
  const [detail, setDetail] = useState<ClaimDetail | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => managementFetch<ClaimDetail>(`claims/${encodeURIComponent(id)}`).then(d => {
    setDetail(d);
    const c = d.claim;
    setForm({
      stage: c.stage, cause: c.cause, decision: c.decision, decisionNote: c.decisionNote ?? "", remedy: c.remedy, remedyNote: c.remedyNote ?? "",
      requiredDocuments: c.requiredDocuments ?? "", laborCost: c.laborCost?.toString() ?? "", partsCost: c.partsCost?.toString() ?? "",
      otherCost: c.otherCost?.toString() ?? "", reason: "",
    });
  }).catch(e => setMsg(fmtErr(e))), [id, fmtErr]);
  useEffect(() => { load(); }, [load]);

  const set = (k: string) => (e: { target: { value: string } }) => setForm(f => ({ ...f, [k]: e.target.value }));
  const num = (v: string) => v.trim() === "" ? null : Number(v);

  async function save(e: FormEvent) {
    e.preventDefault(); if (!detail) return;
    setBusy(true); setMsg("");
    try {
      await managementFetch(`claims/${encodeURIComponent(id)}`, {
        revision: detail.claim.revision, stage: form.stage, cause: form.cause, decision: form.decision,
        decisionNote: form.decisionNote, remedy: form.remedy, remedyNote: form.remedyNote, requiredDocuments: form.requiredDocuments,
        laborCost: num(form.laborCost), partsCost: num(form.partsCost), otherCost: num(form.otherCost), reason: form.reason,
      }, "PUT");
      setMsg(t("Saved.")); onSaved(); await load();
    } catch (ex) { setMsg(fmtErr(ex)); } finally { setBusy(false); }
  }

  const c = detail?.claim;
  const w = detail?.warranty;
  const stageOrder = Object.keys(STAGES);
  const goingBack = c ? stageOrder.indexOf(form.stage) < stageOrder.indexOf(c.stage) : false;

  return <div className={s.dialog} role="dialog" aria-modal="true" aria-label={t("Service request case")} {...backdropProps(onClose)}>
    <div className={s.dialogInner}>
      <button type="button" onClick={onClose} className={s.dialogClose} aria-label={t("Close")}>×</button>
      <h2>{t("Service request case")} — <span dir="ltr">{id}</span></h2>
      {!detail ? <p className={s.loading}>{msg || t("Loading…")}</p> : <>
        <dl>
          {[[t("Warranty code"), w?.code], [t("Warranty status"), w?.status], [t("Owner"), w?.owner], [t("Mobile"), w?.phone], [t("Vehicle"), `${w?.make} ${w?.model}`],
            ["VIN", w?.vin], [t("Plate"), w?.plate], [t("Installer"), w?.installer && `${w.installer}${w.installerPhone ? ` (⁦${formatPhone(w.installerPhone)}⁩)` : ""}`], [t("Installed"), w?.installed], [t("Film warranty ends"), w?.filmEnds],
            [t("Warranty approved by"), w?.reviewedBy], ...(c!.contactPhone ? [[t("Customer contact mobile"), `⁦${formatPhone(c!.contactPhone)}⁩`]] : []),
            ["Serial Number / Batch", detail.roll ? `${detail.roll.id} · ${detail.roll.batch} · ${detail.roll.supplier}` : "—"],
            [t("Channel"), t(CHANNELS[c!.channel] ?? c!.channel)], [t("Registered"), `${when(c!.createdAt)} · ${c!.createdBy}`]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || "—"}</dd></div>)}
        </dl>
        <p><b>{t("Issue description")}:</b> {c!.description}</p>
        {(detail.photos?.length ?? 0) > 0 && <><b>{t("Customer photos")}</b><ClaimPhotos ids={detail.photos!.map(p => p.id)} /></>}
        <p className={s.empty} style={{ margin: "4px 0" }}>{t("If the cause is installation and the service request is accepted, it is recorded as a return in the installer panel and deducts from their score.")}</p>
        <p>
          <DueBadge c={c!} />{" "}
          {t("Acknowledge by {date}", { date: when(c!.due.acknowledgeBy) })} · {t("Initial review by {date}", { date: when(c!.due.initialReviewBy) })}
          {c!.due.decisionBy && <> · {t("Decision by {date}", { date: when(c!.due.decisionBy) })}</>}
        </p>
        <form className={s.adminForm} onSubmit={save}><fieldset disabled={!canEditClaim} style={{ display: "contents" }}>
          <div className={s.row2}>
            <label>{t("Stage")}<select aria-label={t("Stage")} value={form.stage} onChange={set("stage")}>{Object.entries(STAGES).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select></label>
            <label>{t("Defect cause")}<select aria-label={t("Defect cause")} value={form.cause} onChange={set("cause")}>{Object.entries(CAUSES).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select></label>
            <label>{t("Decision")}<select aria-label={t("Decision")} value={form.decision} onChange={set("decision")}>{Object.entries(DECISIONS).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select></label>
            <label>{t("Remedy")}<select aria-label={t("Remedy")} value={form.remedy} onChange={set("remedy")} disabled={form.decision === "rejected"}>{Object.entries(REMEDIES).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select></label>
          </div>
          <label>{t("Required documents (communicated to customer)")}<input maxLength={1000} value={form.requiredDocuments} onChange={set("requiredDocuments")} /></label>
          <label>{t("Decision reason")} {form.decision === "rejected" && <span style={{ color: "var(--sz-red)" }}>{t("(required)")}</span>}<textarea maxLength={1000} rows={2} value={form.decisionNote} onChange={set("decisionNote")} /></label>
          <label>{t("Remedy execution note")}<textarea maxLength={1000} rows={2} value={form.remedyNote} onChange={set("remedyNote")} /></label>
          <div className={s.row2}>
            <label>{t("Labor cost")}<input type="number" min={0} step="any" dir="ltr" value={form.laborCost} onChange={set("laborCost")} /></label>
            <label>{t("Parts / film cost")}<input type="number" min={0} step="any" dir="ltr" value={form.partsCost} onChange={set("partsCost")} /></label>
            <label>{t("Other (shipping, removal…)")}<input type="number" min={0} step="any" dir="ltr" value={form.otherCost} onChange={set("otherCost")} /></label>
          </div>
          <label>{t("Reason for this change")} {goingBack && <span style={{ color: "var(--sz-red)" }}>{t("(required when moving to an earlier stage)")}</span>}<input maxLength={1000} value={form.reason} onChange={set("reason")} /></label>
          <div className={s.filters}><button className={s.btnPrimary} disabled={busy}>{busy ? t("Saving…") : t("Save case")}</button></div>
          {msg && <p role="status">{msg}</p>}
        </fieldset></form>
        <h3>{t("Case change log")}</h3>
        <AuditList rows={detail.history} />
      </>}
    </div>
  </div>;
}

// ── Claims panel ──────────────────────────────────────────────────────────────

const CL_EMPTY = { q: "", open: "true", overdue: "", stage: "", decision: "", cause: "", createdFrom: "", createdTo: "" };

export function ClaimsPanel() {
  const { t, n: fmtN, dateTime } = useAdminFmt();
  const when = (v?: string | null) => dateTime(v, { dateStyle: "short", timeStyle: "short" });
  const canEdit = useCan()("claims.edit");
  const [f, setF] = useState(CL_EMPTY);
  // A claim link in the warranty dialog asks this panel to open that claim.
  const [openId, setOpenId] = useState<string | null>(() => {
    try {
      const id = typeof window === "undefined" ? null : sessionStorage.getItem("sz-open-claim");
      if (id) sessionStorage.removeItem("sz-open-claim");
      return id;
    } catch { return null; }
  });
  const [showNew, setShowNew] = useState(false);
  const load = useCallback((q: string) => managementFetch<Paged<ClaimRow>>(`claims${q}`), []);
  const list = usePaged<ClaimRow>(load, f, { sort: "createdAt" });
  const set = (k: keyof typeof CL_EMPTY) => (e: { target: { value: string } }) => setF(p => ({ ...p, [k]: e.target.value }));
  const sortProps = { sort: list.sort, onSort: list.toggleSort };

  return <section>
    <header className={s.panelHead}>
      <div><span className={s.eyebrow}>{t("After-sales service")}</span><h1>{t("Service requests")}</h1></div>
      {canEdit && <button type="button" className={s.btnPrimary} onClick={() => setShowNew(v => !v)}>{showNew ? t("Close form") : t("New service request")}</button>}
    </header>
    <p className={s.empty}>{t("Target SLAs: acknowledge within 2 business days, initial review within 3 business days, decision within 7 business days after documents are complete (Friday off). These are operational targets, not statutory deadlines.")}</p>
    {showNew && canEdit && <NewClaimForm onCreated={c => { list.reload(); setOpenId(c.id); setShowNew(false); }} />}
    <FilterBar active={countActive(f, CL_EMPTY)} onClear={() => setF(CL_EMPTY)}>
      <label className={s.wide}>{t("Search")}<input type="search" placeholder={t("Tracking ID, warranty code, owner, mobile, VIN, plate, description")} value={f.q} onChange={set("q")} /></label>
      <label>{t("Show")}<select value={f.open} onChange={set("open")}><option value="true">{t("Open only")}</option><option value="">{t("All")}</option></select></label>
      <label>{t("Due")}<select value={f.overdue} onChange={set("overdue")}><option value="">{t("All")}</option><option value="true">{t("Overdue only")}</option></select></label>
      <label>{t("Stage")}<select value={f.stage} onChange={set("stage")}><option value="">{t("All")}</option>{Object.entries(STAGES).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select></label>
      <label>{t("Decision")}<select value={f.decision} onChange={set("decision")}><option value="">{t("All")}</option>{Object.entries(DECISIONS).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select></label>
      <label>{t("Cause")}<select value={f.cause} onChange={set("cause")}><option value="">{t("All")}</option>{Object.entries(CAUSES).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select></label>
      <label>{t("Registered from")}<input type="date" value={f.createdFrom} onChange={set("createdFrom")} /></label>
      <label>{t("Registered to")}<input type="date" value={f.createdTo} onChange={set("createdTo")} /></label>
    </FilterBar>
    {list.error && <p role="alert" className={s.errorText}>{list.error}</p>}
    <div className={s.card}>
      <table className={`${s.table} ${list.loading ? s.tableBusy : ""}`}>
        <thead><tr><SortTh column="id" label={t("Tracking ID")} {...sortProps} /><SortTh column="warrantyCode" label={t("Warranty")} {...sortProps} /><th>{t("Vehicle / owner")}</th>
          <SortTh column="stage" label={t("Stage")} {...sortProps} /><SortTh column="decision" label={t("Decision")} {...sortProps} /><th>{t("Cause")}</th><th>{t("Due")}</th><th>{t("Cost")}</th>
          <SortTh column="createdAt" label={t("Registered")} {...sortProps} /></tr></thead>
        <tbody>{list.items.map(({ claim: c, vehicle: v }) => (
          <tr key={c.id} onClick={() => setOpenId(c.id)} style={{ cursor: "pointer" }}>
            <td><code dir="ltr">{c.id}</code></td><td><code dir="ltr">{c.warrantyCode}</code></td>
            <td>{v ? `${v.make} ${v.model} · ${v.owner}` : "—"}</td><td>{t(STAGES[c.stage] ?? c.stage)}</td>
            <td><span className={s.badge} data-tone={c.decision === "accepted" ? "active" : c.decision === "rejected" ? "rejected" : "muted"}>{t(DECISIONS[c.decision] ?? c.decision)}</span></td>
            <td>{t(CAUSES[c.cause] ?? c.cause)}</td><td><DueBadge c={c} /></td><td dir="ltr">{c.totalCost ? fmtN(c.totalCost) : "—"}</td><td>{when(c.createdAt)}</td>
          </tr>))}
        </tbody>
      </table>
      {!list.loading && !list.items.length && <p className={s.empty}>{t("No service requests match these filters.")}</p>}
      <Pager page={list.page} pageSize={list.pageSize} total={list.total} loading={list.loading} onPage={list.setPage} />
    </div>
    {openId && <ClaimDialog id={openId} onClose={() => setOpenId(null)} onSaved={list.reload} />}
  </section>;
}

// ── Change log panel ──────────────────────────────────────────────────────────

const H_EMPTY = { q: "", entityType: "", actor: "", from: "", to: "" };

export function HistoryPanel() {
  const { t, dateTime, rtl } = useAdminFmt();
  const when = (v?: string | null) => dateTime(v, { dateStyle: "short", timeStyle: "short" });
  const valueLabel = (v: unknown) => {
    if (v === null || v === undefined || v === "") return "—";
    if (typeof v === "boolean") return v ? t("Yes") : t("No");
    const key = camel(String(v));
    const found = STAGES[key] ?? DECISIONS[key] ?? CAUSES[key] ?? REMEDIES[key] ?? CHANNELS[key];
    return found ? t(found) : String(v);
  };
  const arrow = rtl ? " ← " : " → ";
  const [f, setF] = useState(H_EMPTY);
  const load = useCallback((q: string) => managementFetch<Paged<AuditRow>>(`audit${q}`), []);
  const list = usePaged<AuditRow>(load, f, { pageSize: 50 });
  const set = (k: keyof typeof H_EMPTY) => (e: { target: { value: string } }) => setF(p => ({ ...p, [k]: e.target.value }));
  return <section>
    <header className={s.panelHead}><div><span className={s.eyebrow}>{t("Audit trail")}</span><h1>{t("Change log")}</h1></div></header>
    <p className={s.empty}>{t("Every change to warranties, service requests, rolls, products, settings and users is recorded with time, user, previous and new values, and reason. These records cannot be edited or deleted.")}</p>
    <FilterBar active={countActive(f)} onClear={() => setF(H_EMPTY)}>
      <label className={s.wide}>{t("Search")}<input type="search" placeholder={t("ID, user, reason or value")} value={f.q} onChange={set("q")} /></label>
      <label>{t("Type")}<select value={f.entityType} onChange={set("entityType")}><option value="">{t("All")}</option>{Object.entries(ENTITY).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select></label>
      <label>{t("User")}<input value={f.actor} onChange={set("actor")} /></label>
      <label>{t("From")}<input type="date" value={f.from} onChange={set("from")} /></label>
      <label>{t("To")}<input type="date" value={f.to} onChange={set("to")} /></label>
    </FilterBar>
    {list.error && <p role="alert" className={s.errorText}>{list.error}</p>}
    <div className={s.card}>
      <table className={`${s.table} ${list.loading ? s.tableBusy : ""}`}>
        <thead><tr><th>{t("Time")}</th><th>{t("Item")}</th><th>{t("Action")}</th><th>{t("User")}</th><th>{t("Changes")}</th><th>{t("Reason")}</th></tr></thead>
        <tbody>{list.items.map(a => (
          <tr key={a.id}>
            <td>{when(a.at)}</td><td>{t(ENTITY[a.entityType] ?? a.entityType)} <code dir="ltr">{a.entityId}</code></td>
            <td>{t(ACTIONS[a.action] ?? a.action)}</td><td dir="ltr">{a.actor}</td>
            <td>{Object.entries(a.changes).map(([k, [o, nv]]) => <div key={k}>{t(FIELDS[k] ?? k)}: {valueLabel(o)}{arrow}{valueLabel(nv)}</div>)}</td>
            <td>{a.reason ?? "—"}</td>
          </tr>))}
        </tbody>
      </table>
      {!list.loading && !list.items.length && <p className={s.empty}>{t("No history found.")}</p>}
      <Pager page={list.page} pageSize={list.pageSize} total={list.total} loading={list.loading} onPage={list.setPage} />
    </div>
  </section>;
}
