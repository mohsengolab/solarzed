"use client";

import { IRAN_TZ } from "@/lib/api";
import { useId, useRef, useEffect, useState, type ReactNode } from "react";
import type { StatsData } from "@/lib/api";
import { formatPhone } from "@/lib/countries";
import s from "./admin.module.css";
import c from "./stats.module.css";

export const n = (v: number) => v.toLocaleString("fa-IR", { maximumFractionDigits: 2 });
export const date = (v: string) => new Date(v.length === 10 ? `${v}T12:00:00Z` : v).toLocaleDateString("fa-IR", IRAN_TZ);
export const monthName = (v: string) => new Date(`${v}-15T12:00:00Z`).toLocaleDateString("fa-IR", { ...IRAN_TZ, month: "short", year: "numeric" });
export const TIERS: Record<string, string> = { bronze: "برنز", silver: "نقره", gold: "طلا", platinum: "پلاتین", diamond: "الماس" };
export const STATUS: Record<string, string> = { approved: "همکاری فعال", suspended: "تعلیق‌شده", pending: "در انتظار تأیید", inactive: "حساب غیرفعال", none: "بدون همکاری", unknown: "ثبت قدیمی" };
export type Tab = "overview" | "sales" | "installation" | "installers" | "geo" | "inventory";
export const TABS: [Tab, string][] = [["overview", "داشبورد مدیریتی"], ["sales", "فروش و توزیع"], ["installation", "نصب و مصرف"], ["installers", "عملکرد نصابان"], ["geo", "تحلیل جغرافیایی"], ["inventory", "موجودی و کیفیت داده"]];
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
export function MultiFilter({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }) {
  const [search, setSearch] = useState("");
  const selected = split(value);
  const id = useId();
  // Keep selected options visible even if a dependent source no longer contains them.
  const all = [...options, ...selected.filter(x => !options.some(o => o.value === x)).map(x => ({ value: x, label: x }))];
  return <details className={c.multi} name="stats-multi-filter" onKeyDown={e => { if (e.key === "Escape") { e.currentTarget.open = false; e.currentTarget.querySelector("summary")?.focus(); } }}>
    <summary>{label}<b>{selected.length ? n(selected.length) : "همه"}</b></summary>
    <div className={c.choices}>
      <label htmlFor={id} className={c.srOnly}>جستجو در {label}</label>
      <input id={id} type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder={`جستجوی ${label}`} />
      <button type="button" className={s.ghost} disabled={!selected.length} onClick={() => onChange("")}>همه / پاک کردن انتخاب</button>
      <div className={c.checkList}>{all.filter(o => `${o.label} ${o.value}`.toLocaleLowerCase().includes(search.toLocaleLowerCase())).map(o =>
        <label key={o.value}><input type="checkbox" checked={selected.includes(o.value)} onChange={e => onChange(e.target.checked ? [...selected, o.value].join(",") : selected.filter(v => v !== o.value).join(","))} /><bdi>{o.label}</bdi></label>)}</div>
      {!all.length && <p className={c.note}>گزینه‌ای ثبت نشده است.</p>}
    </div>
  </details>;
}

export function Spark({ values, label }: { values: number[]; label: string }) {
  const max = Math.max(1, ...values); const min = Math.min(0, ...values);
  const points = values.map((v, i) => `${values.length < 2 ? 50 : i * 100 / (values.length - 1)},${28 - (v - min) / (max - min) * 25}`).join(" ");
  return <svg viewBox="0 0 100 32" className={c.spark} role="img" aria-label={`${label}: ${values.map(n).join("، ")}`}><polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />{values.length === 1 && <circle cx="50" cy="28" r="2" fill="currentColor" />}</svg>;
}

export function Change({ current, previous, percent = false }: { current: number; previous: number | undefined; percent?: boolean }) {
  if (previous === undefined) return <small>بدون داده مقایسه</small>;
  const delta = current - previous;
  const text = percent ? `${n(Math.abs(delta))} واحد درصد` : previous === 0 ? (current === 0 ? "بدون تغییر" : "جدید؛ مبنای دوره قبل صفر است") : `${n(Math.abs(delta / previous * 100))}٪`;
  return <small className={c.change} data-direction={delta > 0 ? "up" : delta < 0 ? "down" : "flat"}>
    {delta > 0 ? "افزایش" : delta < 0 ? "کاهش" : "بدون تغییر"}{delta !== 0 && ` · ${text}`}
  </small>;
}

export function Bars({ rows, unit }: { rows: { label: string; value: number; sub?: string; onClick?: () => void }[]; unit?: string }) {
  const max = Math.max(1, ...rows.map(r => r.value));
  if (!rows.length) return <p className={s.empty}>داده‌ای مطابق این فیلترها ثبت نشده است.</p>;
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
  const [table, setTable] = useState(false);
  const series = installationsOnly ? [["installations", "نصب (خودرو)", c.installs], ["activeWarranties", "گارانتی تأییدشده", c.used]] as const
    : [["rollsDelivered", "رول تحویل‌شده", c.rolls], ["rollsUsed", "رول استفاده‌شده", c.used], ["installations", "نصب (خودرو)", c.installs]] as const;
  const max = Math.max(1, ...data.monthly.flatMap(r => series.map(([key]) => r[key])));
  const ticks = [...new Set([0, Math.ceil(max / 2), max])];
  return <Card title={installationsOnly ? "روند نصب و تأیید گارانتی" : "توزیع رول در برابر نصب واقعی"} action={<button type="button" className={s.ghost} onClick={() => setTable(v => !v)}>{table ? "نمایش نمودار" : "نمایش جدول"}</button>}>
    <p className={c.note}>هر رول می‌تواند روی چند خودرو مصرف شود. ماه‌ها در این نمودار میلادی و برچسب‌ها شمسی‌اند؛ با انتخاب ماه، همان بازه فیلتر می‌شود.</p>
    <div className={c.legend}>{series.map(([key, label, cls]) => <span key={key}><i className={cls} />{label}</span>)}</div>
    {table ? <div className={c.scroll}><table className={s.table}><thead><tr><th>ماه</th><th>دریافت رول</th><th>تحویل رول</th><th>رول استفاده‌شده</th><th>خودرو</th><th>متراژ</th></tr></thead><tbody>{data.monthly.map(r => <tr key={r.month}><td><button className={c.textButton} onClick={() => onMonth(r.month)}>{monthName(r.month)}</button></td><td>{n(r.rollsReceived)}</td><td>{n(r.rollsDelivered)}</td><td>{n(r.rollsUsed)}</td><td>{n(r.installations)}</td><td>{n(r.meters)}</td></tr>)}</tbody></table></div>
      : <div className={c.chartScroll}><div className={c.plot} style={{ minWidth: `${Math.max(520, data.monthly.length * 52)}px` }}>
        <div className={c.axis}>{[...ticks].reverse().map(t => <span key={t}>{n(t)}</span>)}</div>
        <div className={c.cols}>
          {ticks.map(t => <span key={t} className={c.grid} style={{ bottom: `${t / max * 100}%` }} />)}
          {data.monthly.map(r => <button key={r.month} type="button" className={c.col} onClick={() => onMonth(r.month)}
            aria-label={`${monthName(r.month)}: ${n(r.rollsDelivered)} رول تحویل، ${n(r.rollsUsed)} رول استفاده، ${n(r.installations)} خودرو؛ جزئیات ماه`}>
            <span className={c.pair}>{series.map(([key, label, cls]) => <span key={key} className={cls} style={{ height: `${r[key] / max * 100}%` }} title={`${label}: ${n(r[key])}`} />)}</span>
            <small>{monthName(r.month)}</small><span className={c.tip}><b>{monthName(r.month)}</b>{series.map(([key, label]) => <span key={key}>{label}: {n(r[key])}</span>)}<span>متراژ: {n(r.meters)} متر</span></span>
          </button>)}
        </div>
      </div></div>}
  </Card>;
}

const FUNNEL: Record<string, string> = { received: "ورود به انبار", cardIssued: "صدور کارت", handedOver: "تحویل به شبکه توزیع", installerReceived: "تحویل به نصاب", installed: "استفاده در نصب", activeWarranty: "گارانتی تأییدشده" };
export function Funnel({ data }: { data: StatsData }) {
  const first = data.funnel[0]?.count || 1;
  return <Card title="چرخه عمر رول‌های ورودی این دوره">
    <p className={c.note}>فقط رول‌های واردشده در بازه انتخابی و رویدادهای ثبت‌شده تا پایان بازه؛ هر مرحله زیرمجموعه مرحله قبل است. مسیرهای فاقد سابقه تحویل در مراحل بعد شمرده نمی‌شوند.</p>
    <ol className={c.funnel}>{data.funnel.map((x, i) => <li key={x.step}>
      <div><span>{FUNNEL[x.step] ?? x.step}</span><b>{n(x.count)} رول</b></div>
      <span className={c.funnelTrack}><span style={{ width: `${x.count / first * 100}%` }} /></span>
      {i > 0 && <small>{data.funnel[i - 1].count ? `${n(x.count / data.funnel[i - 1].count * 100)}٪ از مرحله قبل · ${n(data.funnel[i - 1].count - x.count)} رول فاصله` : "بدون مبنای مرحله قبل"}</small>}
    </li>)}</ol>
  </Card>;
}

export function InstallerDialog({ installer, data, onClose, onFilter }: { installer: StatsData["installers"][number]; data: StatsData; onClose: () => void; onFilter: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { const element = dialog.current; element?.showModal(); return () => { element?.close(); }; }, []);
  const peers = data.installers.filter(x => x.city === installer.city && x.country === installer.country && x.phone !== installer.phone);
  const average = peers.length ? peers.reduce((sum, p) => sum + p.installations, 0) / peers.length : null;
  const [other, setOther] = useState("");
  const compare = data.installers.find(x => x.phone === other);
  return <dialog ref={dialog} className={c.dialog} onCancel={onClose} onClick={e => { if (e.target === e.currentTarget) onClose(); }} aria-labelledby="installer-title">
    <header className={c.chartHead}><h2 id="installer-title">{installer.name}</h2><button className={s.ghost} onClick={onClose}>بستن جزئیات نصاب</button></header>
    <p><bdi>{formatPhone(installer.phone)}</bdi> · {installer.country || "کشور نامشخص"} / {installer.city || "شهر نامشخص"}</p>
    <p>{installer.address || "آدرس مرکز نصب ثبت نشده است."}</p>
    <p className={c.note}>{STATUS[installer.status] || installer.status} · عضویت: {installer.joinedAt ? date(installer.joinedAt) : "نامشخص"} · سطح {TIERS[installer.tier]}</p>
    <div className={c.kpis}>{[["نصب خودرو", installer.installations], ["رول استفاده‌شده", installer.rolls], ["مشتری یکتا", installer.customers], ["نصب تأییدشده", installer.approved], ["درخواست خدمات", installer.claims], ["نرخ شکایت (%)", installer.complaintRate], ["شاخص عملکرد", installer.performance], ["امتیاز", installer.score], ["فعالیت ۳۰ روز پایان بازه", installer.last30]].map(([label, value]) => <div className={c.kpi} key={label}><span>{label}</span><b>{n(Number(value))}</b></div>)}</div>
    <p className={c.note}>اجزای شاخص عملکرد: {[["volume", "نصب موفق"], ["quality", "کیفیت نصب"], ["registration", "ثبت صحیح گارانتی"], ["activity", "فعالیت مستمر"], ["satisfaction", "رضایت مشتری"]].map(([key, label]) => label + ": " + (installer.parts?.[key] == null ? "بدون داده" : n(installer.parts[key]!))).join(" · ")}</p>
    <p>میانگین نصب سایر نصابان همین شهر: <b>{average == null ? "نصاب دیگری برای مقایسه نیست" : n(average)}</b></p>
    <Card title="روند نصب نصاب"><Spark label="تعداد نصب ماهانه" values={installer.monthly.map(x => x.installations)} /><div className={c.miniMonths}>{installer.monthly.map(x => <span key={x.month}>{monthName(x.month)}: <b>{n(x.installations)}</b></span>)}</div></Card>
    <label className={c.field}>مقایسه با نصاب دیگر<select value={other} onChange={e => setOther(e.target.value)}><option value="">انتخاب نصاب</option>{data.installers.filter(x => x.phone !== installer.phone).map(x => <option value={x.phone} key={x.phone}>{x.name}</option>)}</select></label>
    {compare && <div className={c.scroll}><table className={s.table}><thead><tr><th>شاخص</th><th>{installer.name}</th><th>{compare.name}</th></tr></thead><tbody>{([['installations', 'نصب'], ['rolls', 'رول'], ['approvalRate', 'نرخ تأیید (%)'], ['complaintRate', 'نرخ شکایت (%)'], ['performance', 'شاخص عملکرد'], ['score', 'امتیاز']] as const).map(([key, label]) => <tr key={key}><td>{label}</td><td>{n(installer[key])}</td><td>{n(compare[key])}</td></tr>)}</tbody></table></div>}
    <p className={c.note}>رضایت مشتری، تصویر، سطح مهارت و گواهی آموزشی هنوز در پرونده‌ها ثبت نمی‌شوند؛ شاخص عملکرد فقط از داده‌های واقعی نصب، رد و مرجوعی ساخته می‌شود.</p>
    <button className={s.ghost} onClick={onFilter}>فیلتر کل داشبورد با این نصاب</button>
  </dialog>;
}
