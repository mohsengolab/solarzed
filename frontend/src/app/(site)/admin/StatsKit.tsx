"use client";

import { useId, useRef, useEffect, useState, type ReactNode } from "react";
import type { StatsData } from "@/lib/api";
import { formatPhone } from "@/lib/countries";
import { useAdminFmt } from "./AdminKit";
import s from "./admin.module.css";
import c from "./stats.module.css";

export const TIERS: Record<string, string> = { bronze: "Bronze", silver: "Silver", gold: "Gold", platinum: "Platinum", diamond: "Diamond" };
export const STATUS: Record<string, string> = { approved: "Active partner", suspended: "Suspended", pending: "Pending approval", inactive: "Inactive account", none: "No partnership", unknown: "Legacy record" };
export type Tab = "overview" | "sales" | "installation" | "installers" | "geo" | "inventory";
export const TABS: [Tab, string][] = [["overview", "Executive dashboard"], ["sales", "Sales & distribution"], ["installation", "Installation & usage"], ["installers", "Installer performance"], ["geo", "Geography"], ["inventory", "Inventory & data quality"]];
export const EMPTY = { from: "", to: "", country: "", city: "", model: "", installer: "", distributor: "", batch: "", type: "", status: "", make: "", vehicleModel: "", search: "", compareFrom: "", compareTo: "" };
export type Filters = typeof EMPTY;
export const split = (v: string) => v ? v.split(",") : [];
export function validFilters(value: unknown): Filters | null {
  if (!value || typeof value !== "object") return null;
  const out = { ...EMPTY };
  for (const key of Object.keys(EMPTY) as (keyof Filters)[]) {
    const v = (value as Record<string, unknown>)[key];
    if (typeof v === "string" && v.length <= 2000) out[key] = v;
  }
  return out;
}

export function useMonthName() {
  const { date } = useAdminFmt();
  return (v: string) => date(`${v}-15T12:00:00Z`, { month: "short", year: "numeric" });
}

export function MultiFilter({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }) {
  const { t, n } = useAdminFmt();
  const [search, setSearch] = useState("");
  const selected = split(value);
  const id = useId();
  // Keep selected options visible even if a dependent source no longer contains them.
  const all = [...options, ...selected.filter(x => !options.some(o => o.value === x)).map(x => ({ value: x, label: x }))];
  return <details className={c.multi} name="stats-multi-filter" onKeyDown={e => { if (e.key === "Escape") { e.currentTarget.open = false; e.currentTarget.querySelector("summary")?.focus(); } }}>
    <summary>{label}<b>{selected.length ? n(selected.length) : t("All")}</b></summary>
    <div className={c.choices}>
      <label htmlFor={id} className={c.srOnly}>{t("Search in {label}", { label })}</label>
      <input id={id} type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder={t("Search {label}", { label })} />
      <button type="button" className={s.ghost} disabled={!selected.length} onClick={() => onChange("")}>{t("All / clear selection")}</button>
      <div className={c.checkList}>{all.filter(o => `${o.label} ${o.value}`.toLocaleLowerCase().includes(search.toLocaleLowerCase())).map(o =>
        <label key={o.value}><input type="checkbox" checked={selected.includes(o.value)} onChange={e => onChange(e.target.checked ? [...selected, o.value].join(",") : selected.filter(v => v !== o.value).join(","))} /><bdi>{o.label}</bdi></label>)}</div>
      {!all.length && <p className={c.note}>{t("No options recorded.")}</p>}
    </div>
  </details>;
}

export function Spark({ values, label }: { values: number[]; label: string }) {
  const { n } = useAdminFmt();
  const max = Math.max(1, ...values); const min = Math.min(0, ...values);
  const points = values.map((v, i) => `${values.length < 2 ? 50 : i * 100 / (values.length - 1)},${28 - (v - min) / (max - min) * 25}`).join(" ");
  return <svg viewBox="0 0 100 32" className={c.spark} role="img" aria-label={`${label}: ${values.map(v => n(v, { maximumFractionDigits: 2 })).join(", ")}`}><polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />{values.length === 1 && <circle cx="50" cy="28" r="2" fill="currentColor" />}</svg>;
}

export function Change({ current, previous, percent = false }: { current: number; previous: number | undefined; percent?: boolean }) {
  const { t, n: fmtN } = useAdminFmt();
  const n = (v: number) => fmtN(v, { maximumFractionDigits: 2 });
  if (previous === undefined) return <small>{t("No comparison data")}</small>;
  const delta = current - previous;
  const text = percent ? t("{n} percentage points", { n: n(Math.abs(delta)) }) : previous === 0 ? (current === 0 ? t("No change") : t("New; prior period is zero")) : `${n(Math.abs(delta / previous * 100))}%`;
  return <small className={c.change} data-direction={delta > 0 ? "up" : delta < 0 ? "down" : "flat"}>
    {delta > 0 ? t("Up") : delta < 0 ? t("Down") : t("No change")}{delta !== 0 && ` · ${text}`}
  </small>;
}

export function Bars({ rows, unit }: { rows: { label: string; value: number; sub?: string; onClick?: () => void }[]; unit?: string }) {
  const { t, n: fmtN } = useAdminFmt();
  const n = (v: number) => fmtN(v, { maximumFractionDigits: 2 });
  const max = Math.max(1, ...rows.map(r => r.value));
  if (!rows.length) return <p className={s.empty}>{t("No data recorded for these filters.")}</p>;
  return <ul className={c.bars}>{rows.map((r, i) => <li key={`${r.label}-${i}`}>
    <span className={c.barLabel}>{r.onClick ? <button type="button" className={c.textButton} onClick={r.onClick}><bdi>{r.label}</bdi></button> : <bdi>{r.label}</bdi>}{r.sub && <small>{r.sub}</small>}</span>
    <span className={c.barTrack} aria-hidden="true"><span className={c.barFill} style={{ width: `${r.value / max * 100}%` }} /></span>
    <b className={c.barValue}>{n(r.value)}{unit && <small> {unit}</small>}</b>
  </li>)}</ul>;
}

export function Card({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return <div className={`${s.card} ${c.card}`}><div className={c.chartHead}><h2>{title}</h2>{action}</div>{children}</div>;
}

export function Monthly({ data, onMonth, installationsOnly = false }: { data: StatsData; onMonth: (month: string) => void; installationsOnly?: boolean }) {
  const { t, n: fmtN } = useAdminFmt();
  const n = (v: number) => fmtN(v, { maximumFractionDigits: 2 });
  const monthName = useMonthName();
  const [table, setTable] = useState(false);
  const series = installationsOnly ? [["installations", t("Installs (vehicles)"), c.installs], ["activeWarranties", t("Approved warranties"), c.used]] as const
    : [["rollsDelivered", t("Rolls delivered"), c.rolls], ["rollsUsed", t("Rolls used"), c.used], ["installations", t("Installs (vehicles)"), c.installs]] as const;
  const max = Math.max(1, ...data.monthly.flatMap(r => series.map(([key]) => r[key])));
  const ticks = [...new Set([0, Math.ceil(max / 2), max])];
  return <Card title={installationsOnly ? t("Installation & warranty approval trend") : t("Roll distribution vs actual installations")} action={<button type="button" className={s.ghost} onClick={() => setTable(v => !v)}>{table ? t("Show chart") : t("Show table")}</button>}>
    <p className={c.note}>{t("Each roll can be used on multiple vehicles. Dates are grouped by Gregorian month and formatted in the selected language; clicking a month filters to that range.")}</p>
    <div className={c.legend}>{series.map(([key, label, cls]) => <span key={key}><i className={cls} />{label}</span>)}</div>
    {table ? <div className={c.scroll}><table className={s.table}><thead><tr><th>{t("Month")}</th><th>{t("Rolls received")}</th><th>{t("Rolls delivered")}</th><th>{t("Rolls used")}</th><th>{t("Vehicles")}</th><th>{t("Meters")}</th></tr></thead><tbody>{data.monthly.map(r => <tr key={r.month}><td><button className={c.textButton} onClick={() => onMonth(r.month)}>{monthName(r.month)}</button></td><td>{n(r.rollsReceived)}</td><td>{n(r.rollsDelivered)}</td><td>{n(r.rollsUsed)}</td><td>{n(r.installations)}</td><td>{n(r.meters)}</td></tr>)}</tbody></table></div>
      : <div className={c.chartScroll}><div className={c.plot} style={{ minWidth: `${Math.max(520, data.monthly.length * 52)}px` }}>
        <div className={c.axis}>{[...ticks].reverse().map(tick => <span key={tick}>{n(tick)}</span>)}</div>
        <div className={c.cols}>
          {ticks.map(tick => <span key={tick} className={c.grid} style={{ bottom: `${tick / max * 100}%` }} />)}
          {data.monthly.map(r => <button key={r.month} type="button" className={c.col} onClick={() => onMonth(r.month)}
            aria-label={t("{month}: {delivered} rolls delivered, {used} rolls used, {installs} vehicles; month details", { month: monthName(r.month), delivered: n(r.rollsDelivered), used: n(r.rollsUsed), installs: n(r.installations) })}>
            <span className={c.pair}>{series.map(([key, label, cls]) => <span key={key} className={cls} style={{ height: `${r[key] / max * 100}%` }} title={`${label}: ${n(r[key])}`} />)}</span>
            <small>{monthName(r.month)}</small><span className={c.tip}><b>{monthName(r.month)}</b>{series.map(([key, label]) => <span key={key}>{label}: {n(r[key])}</span>)}<span>{t("Meters: {n} m", { n: n(r.meters) })}</span></span>
          </button>)}
        </div>
      </div></div>}
  </Card>;
}

const FUNNEL: Record<string, string> = { received: "Warehouse intake", cardIssued: "Card issued", handedOver: "Delivered to distribution", installerReceived: "Delivered to installer", installed: "Used in installation", activeWarranty: "Approved warranty" };
export function Funnel({ data }: { data: StatsData }) {
  const { t, n: fmtN } = useAdminFmt();
  const n = (v: number) => fmtN(v, { maximumFractionDigits: 2 });
  const first = data.funnel[0]?.count || 1;
  return <Card title={t("Lifecycle of rolls received in this period")}>
    <p className={c.note}>{t("Only rolls received in the selected range and events recorded through the end of the range; each stage is a subset of the previous one. Paths without a handover record are not counted in later stages.")}</p>
    <ol className={c.funnel}>{data.funnel.map((x, i) => <li key={x.step}>
      <div><span>{t(FUNNEL[x.step] ?? x.step)}</span><b>{t("{n} rolls", { n: n(x.count) })}</b></div>
      <span className={c.funnelTrack}><span style={{ width: `${x.count / first * 100}%` }} /></span>
      {i > 0 && <small>{data.funnel[i - 1].count ? t("{pct}% of previous · {gap} rolls gap", { pct: n(x.count / data.funnel[i - 1].count * 100), gap: n(data.funnel[i - 1].count - x.count) }) : t("No baseline from previous stage")}</small>}
    </li>)}</ol>
  </Card>;
}

export function InstallerDialog({ installer, data, onClose, onFilter }: { installer: StatsData["installers"][number]; data: StatsData; onClose: () => void; onFilter: () => void }) {
  const { t, n: fmtN, date } = useAdminFmt();
  const n = (v: number) => fmtN(v, { maximumFractionDigits: 2 });
  const monthName = useMonthName();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { const element = dialog.current; element?.showModal(); return () => { element?.close(); }; }, []);
  const peers = data.installers.filter(x => x.city === installer.city && x.country === installer.country && x.phone !== installer.phone);
  const average = peers.length ? peers.reduce((sum, p) => sum + p.installations, 0) / peers.length : null;
  const [other, setOther] = useState("");
  const compare = data.installers.find(x => x.phone === other);
  return <dialog ref={dialog} className={c.dialog} onCancel={onClose} onClick={e => { if (e.target === e.currentTarget) onClose(); }} aria-labelledby="installer-title">
    <header className={c.chartHead}><h2 id="installer-title">{installer.name}</h2><button className={s.ghost} onClick={onClose}>{t("Close installer details")}</button></header>
    <p><bdi>{formatPhone(installer.phone)}</bdi> · {installer.country || t("Unknown country")} / {installer.city || t("Unknown city")}</p>
    <p>{installer.address || t("Shop address not recorded.")}</p>
    <p className={c.note}>{t(STATUS[installer.status] || installer.status)} · {t("Joined")}: {installer.joinedAt ? date(installer.joinedAt) : t("Unknown")} · {t("Tier")} {t(TIERS[installer.tier] ?? installer.tier)}</p>
    <div className={c.kpis}>{[["Vehicle installs", installer.installations], ["Rolls used", installer.rolls], ["Unique customers", installer.customers], ["Approved installs", installer.approved], ["Service requests", installer.claims], ["Complaint rate (%)", installer.complaintRate], ["Performance index", installer.performance], ["Score", installer.score], ["Activity in last 30 days", installer.last30]].map(([label, value]) => <div className={c.kpi} key={String(label)}><span>{t(String(label))}</span><b>{n(Number(value))}</b></div>)}</div>
    <p className={c.note}>{t("Performance index components:")} {[["volume", "Successful installs"], ["quality", "Install quality"], ["registration", "Accurate registration"], ["activity", "Consistent activity"], ["satisfaction", "Customer satisfaction"]].map(([key, label]) => `${t(label)}: ${installer.parts?.[key] == null ? t("No data") : n(installer.parts[key]!)}`).join(" · ")}</p>
    <p>{t("Average installs of other installers in this city:")} <b>{average == null ? t("No other installer to compare") : n(average)}</b></p>
    <Card title={t("Installer installation trend")}><Spark label={t("Monthly installs")} values={installer.monthly.map(x => x.installations)} /><div className={c.miniMonths}>{installer.monthly.map(x => <span key={x.month}>{monthName(x.month)}: <b>{n(x.installations)}</b></span>)}</div></Card>
    <label className={c.field}>{t("Compare with another installer")}<select value={other} onChange={e => setOther(e.target.value)}><option value="">{t("Select installer")}</option>{data.installers.filter(x => x.phone !== installer.phone).map(x => <option value={x.phone} key={x.phone}>{x.name}</option>)}</select></label>
    {compare && <div className={c.scroll}><table className={s.table}><thead><tr><th>{t("Metric")}</th><th>{installer.name}</th><th>{compare.name}</th></tr></thead><tbody>{([["installations", "Installs"], ["rolls", "Rolls"], ["approvalRate", "Approval rate (%)"], ["complaintRate", "Complaint rate (%)"], ["performance", "Performance index"], ["score", "Score"]] as const).map(([key, label]) => <tr key={key}><td>{t(label)}</td><td>{n(installer[key])}</td><td>{n(compare[key])}</td></tr>)}</tbody></table></div>}
    <p className={c.note}>{t("Customer satisfaction, skill level and training certificates are not yet recorded on profiles; the performance index is built solely from real install, rejection and return data.")}</p>
    <button className={s.ghost} onClick={onFilter}>{t("Filter dashboard by this installer")}</button>
  </dialog>;
}
