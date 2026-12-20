"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  adminPartners, adminAddPartner, adminPartnerStatus, adminReviewList, adminReviewDecide, adminReviewResendCard, adminClaimPhoto, adminReviewPhoto, adminWarrantyPhotos,
  PHOTO_KINDS, type PartnerRow, type ReviewItem,
} from "@/lib/api";
import s from "./admin.module.css";
import own from "./partners.module.css";
import { FilterBar, countActive, downloadExcel, useAdminFmt } from "./AdminKit";
import { useCan } from "./RolesPanel";
import { countryFromText, formatPhone, findCountry, isValidMobile, toE164 } from "@/lib/countries";
import type { CountryCode } from "libphonenumber-js/mobile";
import PhoneInput from "@/components/PhoneInput";
import CountrySelect from "@/components/CountrySelect";
import pick from "@/components/CountrySelect.module.css";
import { PartnerDetailDialog } from "./PartnerDetailDialog";

const STATUS_KEY: Record<PartnerRow["status"], string> = { pending: "Pending approval", approved: "Approved", suspended: "Suspended" };
const KIND_EN = Object.fromEntries(PHOTO_KINDS.map(k => [k.kind, k.labelEn])) as Record<string, string>;
const EMPTY = { phone: "", shopName: "", firstName: "", lastName: "", country: "", city: "", address: "", email: "" };
/** Filters applied on the loaded list (the API returns up to 500 partners). */
const P_FILTERS = { country: "", city: "", activity: "", appliedFrom: "", appliedTo: "", lastFrom: "", lastTo: "", sort: "" };
const day = (v: string | null) => v ? v.slice(0, 10) : "";

// ── Partners (installers) ────────────────────────────────────────────────────

export function PartnersPanel({ onReview: _onReview }: { onReview: () => void }) {
  const { t, lang, locale, n, date, rtl, err: fmtErr } = useAdminFmt();
  const canEdit = useCan()("partners.edit");
  const distinct = useCallback((values: (string | null)[]) => [...new Set(values.map(v => v?.trim()).filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b, locale)), [locale]);
  const [rows, setRows] = useState<PartnerRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [form, setForm] = useState(EMPTY);
  const [adding, setAdding] = useState(false);
  const [phoneCountry, setPhoneCountry] = useState<CountryCode>("IR");
  const [countryCode, setCountryCode] = useState<CountryCode>("IR");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [pf, setPf] = useState(P_FILTERS);
  const [detail, setDetail] = useState<number | null>(null);
  const setP = (k: keyof typeof P_FILTERS) => (e: { target: { value: string } }) => setPf(p => ({ ...p, [k]: e.target.value, ...(k === "country" ? { city: "" } : {}) }));

  const countryLabel = (raw: string | null | undefined) => raw ? (countryFromText(raw)?.names[lang] ?? raw) : "";
  const countries = useMemo(() => distinct(rows.map(r => r.country)), [rows, distinct]);
  const cities = useMemo(() => distinct(rows.filter(r => !pf.country || r.country?.trim() === pf.country).map(r => r.city)), [rows, pf.country, distinct]);
  const shown = useMemo(() => {
    const list = rows.filter(p =>
      (!pf.country || p.country?.trim() === pf.country) &&
      (!pf.city || p.city?.trim() === pf.city) &&
      (!pf.appliedFrom || day(p.appliedAt) >= pf.appliedFrom) && (!pf.appliedTo || (!!p.appliedAt && day(p.appliedAt) <= pf.appliedTo)) &&
      (!pf.lastFrom || day(p.lastInstall) >= pf.lastFrom) && (!pf.lastTo || (!!p.lastInstall && day(p.lastInstall) <= pf.lastTo)) &&
      (pf.activity === "" ||
        (pf.activity === "working" && p.warranties > 0) || (pf.activity === "idle" && p.warranties === 0) ||
        (pf.activity === "review" && p.pendingReview > 0) || (pf.activity === "rejected" && p.rejected > 0) ||
        (pf.activity === "cartons" && p.cartons > 0)));
    const by: Record<string, (a: PartnerRow, b: PartnerRow) => number> = {
      warranties: (a, b) => b.warranties - a.warranties,
      cartons: (a, b) => b.cartons - a.cartons,
      last: (a, b) => day(b.lastInstall).localeCompare(day(a.lastInstall)),
      applied: (a, b) => day(b.appliedAt).localeCompare(day(a.appliedAt)),
      name: (a, b) => (a.shopName ?? "").localeCompare(b.shopName ?? "", locale),
      rank: (a, b) => (a.rank || 1e9) - (b.rank || 1e9),
      perMonth: (a, b) => b.perMonth - a.perMonth,
      returns: (a, b) => b.returns - a.returns,
    };
    return pf.sort && by[pf.sort] ? [...list].sort(by[pf.sort]) : list;
  }, [rows, pf, locale]);

  function exportExcel() {
    downloadExcel("partners", shown.map(p => ({ ...p, status: t(STATUS_KEY[p.status]), name: [p.firstName, p.lastName].filter(Boolean).join(" "),
      country: countryLabel(p.country),
      active: p.active ? t("Yes") : t("No"), joinedAt: date(p.joinedAt), appliedAt: date(p.appliedAt), reviewedAt: date(p.reviewedAt), lastInstall: date(p.lastInstall) })), [
      ["shopName", t("Shop / workshop")], ["rank", t("Rank")], ["joinedAt", t("Joined date")], ["returns", t("Returns")], ["perMonth", t("Avg installs / month")], ["name", t("Full name")], ["phone", t("Mobile")], ["country", t("Country")], ["city", t("City")],
      ["status", t("Partner status")], ["active", t("Active account")], ["warranties", t("Registered warranties")],
      ["rejected", t("Sent back")], ["cartons", t("Cartons held")], ["appliedAt", t("Applied date")], ["reviewedAt", t("Reviewed date")], ["lastInstall", t("Last install")],
    ], rtl);
  }

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (status) params.set("status", status);
    if (q.trim()) params.set("q", q.trim());
    const r = await adminPartners(params.size ? `?${params}` : "");
    setRows(r.partners); setCounts(r.counts);
  }, [status, q]);
  useEffect(() => {
    const timer = setTimeout(() => { load().catch(e => setMsg(fmtErr(e))); }, 250);
    return () => clearTimeout(timer);
  }, [load, fmtErr]);

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!isValidMobile(form.phone, phoneCountry)) { setMsg(t("The mobile number is not valid for the selected country.")); return; }
    setBusy(true); setMsg("");
    try {
      await adminAddPartner({ ...form, phone: toE164(form.phone, phoneCountry), country: findCountry(countryCode)?.names.en ?? countryCode });
      setForm(EMPTY); setPhoneCountry("IR"); setCountryCode("IR"); setAdding(false); setMsg(t("Partner added and approved. They can sign in with this mobile.")); await load(); }
    catch (e) { setMsg(fmtErr(e)); } finally { setBusy(false); }
  }

  async function change(p: PartnerRow, next: "approved" | "suspended" | "none") {
    const name = p.shopName ?? p.phone;
    const ask = next === "approved" ? t("Approve partner “{name}”?", { name })
      : next === "suspended" ? t("Suspend partner “{name}”? They will no longer be able to register warranties.", { name })
      : t("Remove “{name}” from partners? Their account and registered warranties will remain.", { name });
    if (!window.confirm(ask)) return;
    setMsg("");
    try { await adminPartnerStatus(p.id, next); await load(); }
    catch (e) { setMsg(fmtErr(e)); }
  }

  const total = (counts.pending ?? 0) + (counts.approved ?? 0) + (counts.suspended ?? 0);
  return <section>
    <header className={s.panelHead}>
      <div><span className={s.eyebrow}>{t("Installers & shops")}</span><h1>{t("Partners")}</h1></div>
      {canEdit && <button type="button" className={s.btnPrimary} onClick={() => setAdding(v => !v)}>{adding ? t("Close") : t("+ Add partner")}</button>}
    </header>
    <p className={s.empty}>{t("Partners sign in with their mobile, scan the warranty card inside the carton, and submit vehicle details, customer mobile and installation photos. Warranties are issued in the customer's name and activate once the counter approves the photos.")}</p>

    <div className={s.kpiGrid}>
      {([["", "All", total, "teal"], ["pending", "Pending approval", counts.pending ?? 0, "yellow"], ["approved", "Approved", counts.approved ?? 0, "green"], ["suspended", "Suspended", counts.suspended ?? 0, "red"]] as const)
        .map(([key, label, value, accent]) => <button key={key} type="button" className={`${s.kpiCard} ${own.kpiButton}`} data-accent={accent} aria-pressed={status === key} onClick={() => setStatus(key)}>
          <span className={s.kpiLabel}>{t(label)}</span><span className={s.kpiValue}>{n(value)}</span>
        </button>)}
    </div>

    {adding && canEdit && <form className={`${s.card} ${s.adminForm}`} onSubmit={add}>
      <h2>{t("Add partner")}</h2>
      <div className={s.row2}>
        <PhoneInput label={t("Mobile")} country={phoneCountry} value={form.phone} onChange={v => setForm({ ...form, phone: v })}
          onCountry={code => { setPhoneCountry(code); setCountryCode(code); }} />
        <label>{t("Shop / workshop name")}<input required maxLength={200} value={form.shopName} onChange={e => setForm({ ...form, shopName: e.target.value })} /></label>
        <label>{t("First name")}<input maxLength={100} value={form.firstName} onChange={e => setForm({ ...form, firstName: e.target.value })} /></label>
        <label>{t("Last name")}<input maxLength={100} value={form.lastName} onChange={e => setForm({ ...form, lastName: e.target.value })} /></label>
        <div className={pick.field}><span>{t("Country")}</span><CountrySelect value={countryCode} onChange={setCountryCode} label={t("Country")} /></div>
        <label>{t("City")}<input maxLength={100} value={form.city} onChange={e => setForm({ ...form, city: e.target.value })} /></label>
        <label>{t("Email")}<input type="email" dir="ltr" maxLength={254} placeholder="name@example.com" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></label>
        <label>{t("Address")}<input maxLength={500} value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} /></label>
      </div>
      <div className={s.filters}><button className={s.btnPrimary} disabled={busy}>{busy ? t("Saving…") : t("Add & approve partner")}</button></div>
    </form>}

    <FilterBar active={countActive({ q, ...pf })} onClear={() => { setQ(""); setPf(P_FILTERS); }}>
      <label className={s.wide}>{t("Search")}<input type="search" placeholder={t("Mobile, name, shop name, city or country")} value={q} onChange={e => setQ(e.target.value)} /></label>
      <label>{t("Country")}<select value={pf.country} onChange={setP("country")}><option value="">{t("All countries")}</option>{countries.map(c => <option key={c} value={c}>{countryLabel(c)}</option>)}</select></label>
      <label>{t("City")}<select value={pf.city} onChange={setP("city")}><option value="">{t("All cities")}</option>{cities.map(c => <option key={c}>{c}</option>)}</select></label>
      <label>{t("Activity")}<select value={pf.activity} onChange={setP("activity")}>
        <option value="">{t("All")}</option><option value="working">{t("Has registered warranties")}</option><option value="idle">{t("No warranties")}</option>
        <option value="review">{t("Waiting for counter")}</option><option value="rejected">{t("Has sent-back items")}</option><option value="cartons">{t("Holds cartons")}</option>
      </select></label>
      <label>{t("Sort")}<select value={pf.sort} onChange={setP("sort")}>
        <option value="">{t("Default (new applications)")}</option><option value="warranties">{t("Most warranties")}</option><option value="cartons">{t("Most cartons")}</option>
        <option value="last">{t("Last install")}</option><option value="applied">{t("Newest joined")}</option><option value="name">{t("Shop name")}</option>
        <option value="rank">{t("Rank")}</option><option value="perMonth">{t("Most installs / month")}</option><option value="returns">{t("Most returns")}</option>
      </select></label>
      <label>{t("Joined from")}<input type="date" value={pf.appliedFrom} onChange={setP("appliedFrom")} /></label>
      <label>{t("Joined to")}<input type="date" value={pf.appliedTo} onChange={setP("appliedTo")} /></label>
      <label>{t("Last install from")}<input type="date" value={pf.lastFrom} onChange={setP("lastFrom")} /></label>
      <label>{t("Last install to")}<input type="date" value={pf.lastTo} onChange={setP("lastTo")} /></label>
    </FilterBar>
    <div className={s.filters}>
      <span className={s.empty}>{shown.length !== rows.length ? t("{shown} of {total} partners", { shown: n(shown.length), total: n(rows.length) }) : t("{n} partners", { n: n(shown.length) })}</span>
      <button type="button" className={s.ghost} onClick={exportExcel} disabled={!shown.length}>{t("Export Excel ↓")}</button>
    </div>
    {msg && <p role="status">{msg}</p>}
    <div className={s.card}><table className={s.table}><thead><tr>
      <th>{t("Shop")}</th><th>{t("Rank")}</th><th>{t("Joined date")}</th><th>{t("Returns")}</th><th>{t("Installs / month")}</th><th>{t("Mobile")}</th><th>{t("City / country")}</th><th>{t("Status")}</th><th>{t("Registered warranties")}</th><th>{t("Cartons held")}</th><th>{t("Last install")}</th><th>{t("Actions")}</th>
    </tr></thead><tbody>
      {shown.map(p => <tr key={p.id}>
        <td><button type="button" className={own.nameButton} title={t("Full partner details")} onClick={() => setDetail(p.id)}><b>{p.shopName ?? "—"}</b></button>{(p.firstName || p.lastName) && <small className={own.sub}>{[p.firstName, p.lastName].filter(Boolean).join(" ")}</small>}</td>
        <td>{p.rank ? n(p.rank) : "—"}</td>
        <td>{date(p.joinedAt)}</td>
        <td>{p.returns > 0 ? <b style={{ color: "var(--sz-red)" }}>{n(p.returns)}</b> : n(0)}</td>
        <td title={t("Average installs per month since joining")}>{n(p.perMonth)}</td>
        <td dir="ltr">{formatPhone(p.phone)}</td>
        <td>{[p.city, countryLabel(p.country)].filter(Boolean).join(", ") || "—"}</td>
        <td><span className={s.badge} data-tone={p.status === "suspended" ? "rejected" : p.status}>{t(STATUS_KEY[p.status])}</span>{p.status === "pending" && p.appliedAt && <small className={own.sub}>{t("Applied: {date}", { date: date(p.appliedAt) })}</small>}</td>
        <td>{n(p.warranties)}{p.rejected > 0 && <small className={own.sub}>{t("{n} sent back", { n: n(p.rejected) })}</small>}</td>
        <td>{n(p.cartons)}</td>
        <td>{date(p.lastInstall)}</td>
        <td className={own.actions}>{canEdit && <>
          {p.status !== "approved" && <button type="button" className={s.ghost} onClick={() => change(p, "approved")}>{t("Approve")}</button>}
          {p.status !== "suspended" && <button type="button" className={s.danger} onClick={() => change(p, "suspended")}>{t("Suspend")}</button>}
          {p.status !== "approved" && <button type="button" className={s.ghost} onClick={() => change(p, "none")}>{t("Remove partner")}</button>}
        </>}</td>
      </tr>)}
    </tbody></table>
      {shown.length === 0 && <p className={s.empty}>{status || q || countActive(pf) ? t("No partners match these filters.") : t("No partners yet. Partners apply from My account on the site or can be added here.")}</p>}
    </div>
    {detail != null && <PartnerDetailDialog id={detail} onClose={() => setDetail(null)} />}
  </section>;
}

// ── Counter: installation photo review ───────────────────────────────────────

function Photo({ id, alt, onOpen, load = adminReviewPhoto }: { id: number; alt: string; onOpen: (url: string) => void; load?: (id: number) => Promise<string> }) {
  const { t } = useAdminFmt();
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current: string | null = null; let alive = true;
    load(id).then(u => { current = u; if (alive) setUrl(u); else URL.revokeObjectURL(u); }).catch(() => alive && setFailed(true));
    return () => { alive = false; if (current) URL.revokeObjectURL(current); };
  }, [id, load]);
  return <button type="button" className={own.thumb} disabled={!url} onClick={() => url && onOpen(url)}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {url ? <img src={url} alt={alt} /> : <span>{failed ? t("Error") : "…"}</span>}
    <small>{alt}</small>
  </button>;
}

/** Installation photos of one warranty, with a click-to-zoom view; used inside the warranty decision dialog. */
export function WarrantyPhotos({ refId }: { refId: string }) {
  const { t, err: fmtErr } = useAdminFmt();
  const [items, setItems] = useState<{ id: number; kind: string }[] | null>(null);
  const [error, setError] = useState("");
  const [zoom, setZoom] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    adminWarrantyPhotos(refId).then(r => alive && setItems(r.items)).catch(e => alive && setError(fmtErr(e)));
    return () => { alive = false; };
  }, [refId, fmtErr]);
  if (error) return <p role="alert" className={s.errorText}>{error}</p>;
  if (!items) return <p className={s.loading}>{t("Loading photos…")}</p>;
  return <>
    {items.length === 0 ? <p className={s.empty}>{t("No photos uploaded for this warranty.")}</p> :
      <div className={own.photos}>{items.map(p => <Photo key={p.id} id={p.id} alt={t(KIND_EN[p.kind] ?? p.kind)} onOpen={setZoom} />)}</div>}
    {zoom && <div className={own.lightbox} style={{ zIndex: 110 }} role="dialog" aria-label={t("Photo preview")} onClick={() => setZoom(null)}>
      <button type="button" aria-label={t("Close")}>×</button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={zoom} alt="" />
    </div>}
  </>;
}

/** Photos a customer attached to a warranty claim, with click-to-zoom. */
export function ClaimPhotos({ ids }: { ids: number[] }) {
  const { t, n } = useAdminFmt();
  const [zoom, setZoom] = useState<string | null>(null);
  if (!ids.length) return <p className={s.empty}>{t("No photos attached.")}</p>;
  return <>
    <div className={own.photos}>{ids.map((id, i) => <Photo key={id} id={id} alt={t("Photo {n}", { n: n(i + 1) })} onOpen={setZoom} load={adminClaimPhoto} />)}</div>
    {zoom && <div className={own.lightbox} style={{ zIndex: 110 }} role="dialog" aria-label={t("Photo preview")} onClick={() => setZoom(null)}>
      <button type="button" aria-label={t("Close")}>×</button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={zoom} alt="" />
    </div>}
  </>;
}

export function ReviewPanel() {
  const { t, lang, n, date, err: fmtErr } = useAdminFmt();
  const canDecide = useCan()("review.edit");
  const [tab, setTab] = useState<"pending" | "active" | "rejected">("pending");
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [pending, setPending] = useState(0);
  const [loading, setLoading] = useState(true);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [zoom, setZoom] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try { const r = await adminReviewList(tab); setItems(r.items); setPending(r.pending); }
    catch (e) { setMsg(fmtErr(e)); } finally { setLoading(false); }
  }, [tab, fmtErr]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function decide(item: ReviewItem, approve: boolean) {
    const note = (notes[item.ref] ?? "").trim();
    if (!approve && !note) { setMsg(t("Write a reason when sending back so the installer knows what to fix.")); return; }
    setBusy(item.ref); setMsg("");
    try { await adminReviewDecide(item.ref, approve, note || undefined); setMsg(approve ? t("Warranty approved and activated.") : t("Sent back to installer.")); await load(); }
    catch (e) { setMsg(fmtErr(e)); } finally { setBusy(null); }
  }

  async function resendCard(item: ReviewItem) {
    setBusy(item.ref); setMsg("");
    try { await adminReviewResendCard(item.ref); setMsg(t("Gold card SMS sent to {phone}.", { phone: formatPhone(item.ownerPhone) })); await load(); }
    catch (e) { setMsg(fmtErr(e)); } finally { setBusy(null); }
  }

  return <section>
    <header className={s.panelHead}><div><span className={s.eyebrow}>{t("Counter")}</span><h1>{t("Installation photo review")}</h1></div></header>
    <p className={s.empty}>{t("Compare the photos against the vehicle details: plate in the vehicle photo, installed film, and VIN if visible. Once approved, the warranty activates on the customer's mobile. If photos are insufficient, send back with a reason so the installer can upload new ones.")}</p>
    <div className={s.reportTabs}>
      {([["pending", t("Pending ({n})", { n: n(pending) })], ["active", t("Approved")], ["rejected", t("Sent back")]] as const).map(([key, label]) =>
        <button key={key} type="button" onClick={() => setTab(key)} className={tab === key ? s.reportTabActive : s.reportTab}>{label}</button>)}
    </div>
    {msg && <p role="status">{msg}</p>}
    {loading ? <p className={s.empty}>{t("Loading…")}</p> : items.length === 0
      ? <p className={s.empty}>{tab === "pending" ? t("Nothing to review.") : t("No items.")}</p>
      : <div className={own.list}>{items.map(item => <article key={item.ref} className={`${s.card} ${own.item}`}>
        <div className={own.itemHead}>
          <div>
            <h2>{item.make} {item.model} <span dir="ltr" className={own.plate}>{item.plate}</span></h2>
            <small className={own.sub}>{t("Installer")}: <b>{item.installer}</b> (<span dir="ltr">{formatPhone(item.installerPhone)}</span>) · {date(item.createdAt)}</small>
          </div>
          <span className={s.badge} data-tone={item.status}>{item.status === "pending" ? t("Pending") : item.status === "active" ? t("Active") : t("Sent back")}</span>
        </div>
        <dl className={own.facts}>
          <dt>VIN</dt><dd dir="ltr">{item.vin}</dd>
          <dt>{t("Customer")}</dt><dd>{item.owner} · <span dir="ltr">{formatPhone(item.ownerPhone)}</span></dd>
          <dt>{t("Product / ROLL NO")}</dt><dd>{item.product ?? "—"} · <code dir="ltr">{item.carton}</code></dd>
          <dt>{t("Installed")}</dt><dd>{date(item.installed)}</dd>
          <dt>{t("Country")}</dt><dd>{item.country ? (countryFromText(item.country)?.names[lang] ?? item.country) : "—"}</dd>
          <dt>{t("Used length")}</dt><dd>{item.usedLengthM != null ? t("{n} m", { n: n(item.usedLengthM) }) : "—"}</dd>
          <dt>{item.type === "tint" ? t("Windows") : t("Panels")}</dt><dd>{item.areas.join(", ")}</dd>
          <dt>{t("Warranty code")}</dt><dd dir="ltr">{item.code}</dd>
        </dl>
        {item.flags.includes("vin_repeat") && <p className={s.errorText}>{t("This VIN already had a warranty of the same type.")}</p>}
        {item.flags.includes("roll_high_count") && <p className={s.errorText}>{t("More vehicles than usual have been registered on this roll.")}</p>}
        {item.flags.includes("roll_burst") && <p className={s.errorText}>{t("Many registrations were submitted from this roll in the past 24 hours.")}</p>}
        {item.flags.includes("roll_overuse") && <p className={s.errorText}>{t("Declared length exceeds the remaining length of this roll.")}</p>}
        <div className={own.photos}>{item.photos.map(p => <Photo key={p.id} id={p.id} alt={t(KIND_EN[p.kind] ?? p.kind)} onOpen={setZoom} />)}
          {item.photos.length === 0 && <p className={s.empty}>{t("No photos uploaded.")}</p>}</div>
        {item.status === "pending" ? canDecide && <div className={own.decide}>
          <label>{t("Note for installer (required to send back)")}<input maxLength={500} value={notes[item.ref] ?? ""} onChange={e => setNotes(prev => ({ ...prev, [item.ref]: e.target.value }))} placeholder={t("e.g. plate is not readable in the vehicle photo")} /></label>
          <div className={s.filters}>
            <button type="button" className={s.btnPrimary} disabled={busy === item.ref || item.photos.length === 0} onClick={() => decide(item, true)}>{t("Approve & activate warranty")}</button>
            <button type="button" className={s.danger} disabled={busy === item.ref} onClick={() => decide(item, false)}>{t("Send back to installer")}</button>
          </div>
        </div> : <>
          {item.reviewNote && <p className={own.sub}>{t("Note")}: {item.reviewNote}{item.reviewedAt && ` · ${date(item.reviewedAt)}`}</p>}
          {item.status === "active" && canDecide && <div className={s.filters}>
            <span className={own.sub}>{item.cardSentAt ? t("Gold card SMS: sent · {date}", { date: date(item.cardSentAt) }) : t("Gold card SMS: not sent")}</span>
            <button type="button" className={s.btnPrimary} disabled={busy === item.ref} onClick={() => resendCard(item)}>{busy === item.ref ? t("Sending…") : item.cardSentAt ? t("Resend card SMS") : t("Send card SMS")}</button>
          </div>}
        </>}
      </article>)}</div>}
    {zoom && <div className={own.lightbox} role="dialog" aria-label={t("Photo preview")} onClick={() => setZoom(null)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={zoom} alt="" />
      <button type="button" aria-label={t("Close")}>×</button>
    </div>}
  </section>;
}
