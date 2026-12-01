"use client";

import { useEffect, useMemo, useState } from "react";
import { adminStats, type StatsData, fa } from "@/lib/api";
import { formatPhone } from "@/lib/countries";
import { errorText, downloadExcel } from "./AdminKit";
import s from "./admin.module.css";
import c from "./stats.module.css";

const n = (v: number) => v.toLocaleString("fa-IR");
const monthName = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("fa-IR", { month: "short", year: "numeric" });
const TIERS: Record<string, string> = { bronze: "برنز", silver: "نقره", gold: "طلا", platinum: "پلاتین", diamond: "الماس" };
const FUNNEL: Record<string, string> = { received: "وارد انبار شده", cardIssued: "کارت گارانتی صادر شده", handedOver: "تحویل نماینده / نصاب", installed: "مصرف در نصب", activeWarranty: "دارای گارانتی فعال" };
type Tab = "sales" | "products" | "installers" | "geo";
const TABS: [Tab, string][] = [["sales", "فروش و نصب"], ["products", "محصولات و خودروها"], ["installers", "نصاب‌ها (رتبه و امتیاز)"], ["geo", "جغرافیا"]];
const EMPTY = { from: "", to: "", country: "", model: "", installer: "" };

/** Horizontal bars, one hue, value written beside each bar: magnitude lists (models, makes, cities). */
function Bars({ rows, unit }: { rows: { label: string; value: number; sub?: string }[]; unit?: string }) {
  const max = Math.max(1, ...rows.map(r => r.value));
  if (!rows.length) return <p className={s.empty}>داده‌ای در این بازه نیست.</p>;
  return <ul className={c.bars}>{rows.map(r => <li key={r.label} title={`${r.label}: ${n(r.value)}${unit ? ` ${unit}` : ""}`}>
    <span className={c.barLabel}><bdi>{r.label}</bdi>{r.sub && <small>{r.sub}</small>}</span>
    <span className={c.barTrack}><span className={c.barFill} style={{ width: `${(r.value / max) * 100}%` }} /></span>
    <b className={c.barValue}>{n(r.value)}{unit && <small> {unit}</small>}</b>
  </li>)}</ul>;
}

/** Monthly rolls received vs installations: grouped columns on one axis, with a hover tooltip and a table view. */
function Monthly({ rows }: { rows: StatsData["monthly"] }) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const max = Math.max(1, ...rows.flatMap(r => [r.rollsReceived, r.installations]));
  const ticks = [0, Math.ceil(max / 2), max];
  return <div className={s.card}>
    <div className={c.chartHead}>
      <h2>رول دریافت‌شده در برابر نصب (ماهانه)</h2>
      <div className={c.legend}>
        <span><i className={c.swRolls} />رول دریافت‌شده</span>
        <span><i className={c.swInstalls} />نصب (خودرو)</span>
        <button type="button" className={s.ghost} onClick={() => setTable(v => !v)}>{table ? "نمودار" : "جدول"}</button>
      </div>
    </div>
    <p className={c.note}>هر رول ممکن است روی چند خودرو مصرف شود؛ تعداد رول و تعداد نصب دو شاخص جدا هستند.</p>
    {table ? <table className={s.table}><thead><tr><th>ماه</th><th>رول دریافت‌شده</th><th>نصب</th><th>متراژ مصرفی</th></tr></thead>
      <tbody>{rows.map(r => <tr key={r.month}><td>{monthName(r.month)}</td><td>{n(r.rollsReceived)}</td><td>{n(r.installations)}</td><td>{n(r.meters)} متر</td></tr>)}</tbody></table>
    : <div className={c.plot} onMouseLeave={() => setHover(null)}>
      <div className={c.axis}>{[...ticks].reverse().map(t => <span key={t}>{n(t)}</span>)}</div>
      <div className={c.cols}>
        {ticks.map(t => <span key={t} className={c.grid} style={{ bottom: `${(t / max) * 100}%` }} />)}
        {rows.map((r, i) => <div key={r.month} className={c.col} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0}
          aria-label={`${monthName(r.month)}: ${n(r.rollsReceived)} رول، ${n(r.installations)} نصب`}>
          <div className={c.pair}>
            <span className={c.rolls} style={{ height: `${(r.rollsReceived / max) * 100}%` }} />
            <span className={c.installs} style={{ height: `${(r.installations / max) * 100}%` }} />
          </div>
          <small>{monthName(r.month)}</small>
          {hover === i && <div className={c.tip} role="tooltip">
            <b>{monthName(r.month)}</b>
            <span><i className={c.swRolls} />رول دریافت‌شده: {n(r.rollsReceived)}</span>
            <span><i className={c.swInstalls} />نصب: {n(r.installations)}</span>
            <span>متراژ مصرفی: {n(r.meters)} متر</span>
          </div>}
        </div>)}
      </div>
    </div>}
  </div>;
}

export default function StatsPanel() {
  const [f, setF] = useState(EMPTY);
  const [data, setData] = useState<StatsData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>("sales");
  const query = useMemo(() => new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString(), [f]);

  useEffect(() => {
    let alive = true;
    Promise.resolve().then(() => { if (alive) setLoading(true); });
    adminStats(query).then(d => { if (alive) { setData(d); setError(""); } })
      .catch(e => { if (alive) setError(fa(errorText(e))); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [query]);

  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) => setF(p => ({ ...p, [k]: e.target.value }));
  const k = data?.kpis;
  const active = Object.values(f).filter(Boolean).length;

  return <section>
    <header className={s.panelHead}>
      <div><span className={s.eyebrow}>آمار</span><h1>داشبورد فروش، نصب و نصاب‌ها</h1></div>
      {data && <span className={c.range}>بازه: {new Date(data.range.from).toLocaleDateString("fa-IR")} تا {new Date(data.range.to).toLocaleDateString("fa-IR")}</span>}
    </header>

    {/* Global filters: one row above every chart. */}
    <div className={c.filters} role="group" aria-label="فیلترها">
      <label>از تاریخ نصب<input type="date" value={f.from} onChange={set("from")} /></label>
      <label>تا تاریخ<input type="date" value={f.to} onChange={set("to")} /></label>
      <label>کشور<select value={f.country} onChange={set("country")}><option value="">همه کشورها</option>{data?.options.countries.map(x => <option key={x} value={x}>{x}</option>)}</select></label>
      <label>مدل محصول<select value={f.model} onChange={set("model")}><option value="">همه مدل‌ها</option>{data?.options.models.map(m => <option key={m.code} value={m.code}>{m.code} · {m.brand}</option>)}</select></label>
      <label>نصاب<select value={f.installer} onChange={set("installer")}><option value="">همه نصاب‌ها</option>{data?.options.installers.map(i => <option key={i.phone} value={i.phone}>{i.name}</option>)}</select></label>
      {active > 0 && <button type="button" className={s.ghost} onClick={() => setF(EMPTY)}>پاک کردن فیلترها ({n(active)})</button>}
      {!f.from && !f.to && <small className={c.note}>بدون بازه: ۱۲ ماه اخیر</small>}
    </div>

    {error && <p role="alert" className={s.errorText}>{error}</p>}
    {!data ? <p className={s.loading}>{loading ? "در حال بارگذاری…" : ""}</p> : <div className={loading ? c.busy : undefined}>
      <div className={c.kpis}>
        {([
          ["رول دریافت‌شده", k!.rollsReceived, "در این بازه"],
          ["رول در انبار", k!.rollsInStock, "هنوز تحویل نشده"],
          ["رول نزد نماینده / نصاب", k!.rollsWithPartners, "تحویل‌شده، هنوز نصب نشده"],
          ["رول مصرف‌شده در نصب", k!.rollsUsed, `${n(k!.vehiclesPerRoll)} خودرو به ازای هر رول`],
          ["نصب‌ها (خودرو)", k!.installations, `${n(k!.pendingWarranties)} در انتظار · ${n(k!.rejectedWarranties)} رد شده`],
          ["گارانتی فعال", k!.activeWarranties, `نرخ فعال‌سازی ${n(k!.activationRate)}٪`],
          ["نصاب‌ها", k!.installers, `${n(k!.activeInstallers)} فعال در ۳۰ روز اخیر`],
          ["نمایندگان", k!.distributors, "دارندگان رول که نصاب نیستند"],
          ["متراژ مصرفی", k!.metersUsed, `میانگین ${n(k!.avgMetersPerVehicle)} متر برای هر خودرو`],
          ["میانگین نصب هر نصاب", k!.avgInstallsPerInstaller, "در این بازه"],
          ["ادعاهای باز", k!.openClaims, "درخواست‌های گارانتی در جریان"],
          ["مرجوعی‌ها", k!.returns, "ادعای پذیرفته با علت نصب"],
        ] as [string, number, string][]).map(([label, value, sub]) => <div key={label} className={c.kpi}>
          <span>{label}</span><b>{n(value)}</b><small>{sub}</small>
        </div>)}
      </div>

      {data.alerts.length > 0 && <div className={`${s.card} ${c.alerts}`}>
        <h2>هشدارها</h2>
        <ul>{data.alerts.map((a, i) => <li key={i} data-kind={a.kind}>
          <span aria-hidden="true">⚠</span>
          {a.kind === "installerComplaints" && <>نرخ شکایت نصاب <b><bdi>{a.subject}</bdi></b> بالاست ({n(a.value)}٪).</>}
          {a.kind === "pendingReview" && <>{n(a.value)} گارانتی بیش از ۳ روز در انتظار بررسی کانتر مانده است.</>}
          {a.kind === "lowStock" && <>موجودی مدل <b><bdi>{a.subject}</bdi></b> کم است ({n(a.value)} رول دست‌نخورده).</>}
          {a.kind === "installDrop" && <>نصب در {monthName(a.subject)} نسبت به ماه قبل {n(a.value)}٪ کاهش داشته است.</>}
        </li>)}</ul>
      </div>}

      <div className={s.reportTabs} role="tablist">
        {TABS.map(([t, l]) => <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={tab === t ? s.reportTabActive : s.reportTab}>{l}</button>)}
      </div>

      {tab === "sales" && <>
        <Monthly rows={data.monthly} />
        <div className={s.card}>
          <h2>چرخه عمر رول‌ها</h2>
          <p className={c.note}>هر مرحله با شناسه یکتای رول شمرده می‌شود؛ بیشترین ریزش را بین دو مرحله پشت‌سرهم ببینید.</p>
          <Bars rows={data.funnel.map((x, i) => ({ label: FUNNEL[x.step] ?? x.step, value: x.count,
            sub: i > 0 && data.funnel[i - 1].count ? `${n(Math.round((x.count / data.funnel[i - 1].count) * 100))}٪ از مرحله قبل` : undefined }))} unit="رول" />
        </div>
      </>}

      {tab === "products" && <>
        <div className={s.card}>
          <h2>نصب بر اساس مدل محصول</h2>
          <Bars rows={data.byModel.map(m => ({ label: m.brand ? `${m.model} · ${m.brand}` : m.model, value: m.installations, sub: `${n(m.rolls)} رول · ${n(m.meters)} متر` }))} unit="نصب" />
        </div>
        <div className={s.card}>
          <h2>برند خودرو (بیشترین نصب)</h2>
          <Bars rows={data.byMake.map(m => ({ label: m.make, value: m.installations }))} unit="نصب" />
        </div>
        <div className={s.card}>
          <h2>متراژ مصرفی هر خودرو</h2>
          <p className={c.note}>برای برنامه‌ریزی تولید: هر خودرو چند متر فیلم مصرف کرده است.</p>
          <Bars rows={data.usage.map(u => ({ label: `${u.band.replace("<", "کمتر از ").replace("+", " و بیشتر")} متر`, value: u.vehicles }))} unit="خودرو" />
        </div>
      </>}

      {tab === "installers" && <div className={s.card}>
        <div className={c.chartHead}>
          <h2>رتبه‌بندی نصاب‌ها</h2>
          <button type="button" className={s.ghost} disabled={!data.installers.length} onClick={() => downloadExcel("installers", data.installers.map((x, i) => ({ ...x, rank: i + 1, tier: TIERS[x.tier] ?? x.tier })), [
            ["rank", "رتبه"], ["name", "نصاب"], ["phone", "موبایل"], ["city", "شهر"], ["installations", "نصب"], ["approved", "تأییدشده"], ["rejected", "رد شده"],
            ["claims", "ادعا"], ["returns", "مرجوعی"], ["meters", "متراژ"], ["last30", "نصب ۳۰ روز اخیر"], ["score", "امتیاز"], ["tier", "سطح"]])}>خروجی اکسل</button>
        </div>
        <p className={c.note}>
          امتیاز: هر نصب تأییدشده {n(data.rules.perApproved)}+، هر نصب ردشده توسط کانتر {n(Math.abs(data.rules.perRejected))}−، هر مرجوعی (ادعای پذیرفته با علت نصب) {n(Math.abs(data.rules.perReturn))}−.
          سطح‌ها: نقره از {n(data.rules.tiers.silver)}، طلا از {n(data.rules.tiers.gold)}، پلاتین از {n(data.rules.tiers.platinum)}، الماس از {n(data.rules.tiers.diamond)} امتیاز.
        </p>
        {!data.installers.length ? <p className={s.empty}>نصبی از نصاب‌ها در این بازه ثبت نشده است.</p> :
        <div className={c.scroll}><table className={s.table}>
          <thead><tr><th>#</th><th>نصاب</th><th>شهر</th><th>نصب</th><th>تأیید</th><th>رد</th><th>ادعا</th><th>مرجوعی</th><th>نرخ شکایت</th><th>متراژ</th><th>۳۰ روز</th><th>امتیاز</th><th>سطح</th></tr></thead>
          <tbody>{data.installers.map((x, i) => <tr key={x.phone}>
            <td>{n(i + 1)}</td>
            <td style={{ whiteSpace: "nowrap" }}><b>{x.name}</b><small dir="ltr" style={{ display: "block", opacity: .7 }}>{formatPhone(x.phone)}</small></td>
            <td>{x.city || "—"}</td><td>{n(x.installations)}</td><td>{n(x.approved)}</td><td>{n(x.rejected)}</td>
            <td>{n(x.claims)}</td><td style={x.returns ? { color: "var(--sz-red)", fontWeight: 700 } : undefined}>{n(x.returns)}</td>
            <td>{n(x.complaintRate)}٪</td><td>{n(x.meters)}</td><td>{n(x.last30)}</td>
            <td><b>{n(x.score)}</b></td><td><span className={c.tier} data-tier={x.tier}>{TIERS[x.tier] ?? x.tier}</span></td>
          </tr>)}</tbody>
        </table></div>}
      </div>}

      {tab === "geo" && <>
        <div className={s.card}>
          <h2>نصب بر اساس کشور</h2>
          <Bars rows={data.byCountry.map(x => ({ label: x.country, value: x.installations, sub: `${n(x.installers)} نصاب · ${n(x.meters)} متر` }))} unit="نصب" />
        </div>
        <div className={s.card}>
          <h2>نصب بر اساس شهر نصاب</h2>
          <Bars rows={data.byCity.map(x => ({ label: x.city, value: x.installations, sub: `${n(x.installers)} نصاب · ${n(x.meters)} متر` }))} unit="نصب" />
        </div>
      </>}
    </div>}
  </section>;
}
