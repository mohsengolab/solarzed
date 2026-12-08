"use client";
import { useEffect, useMemo, useState } from "react";
import { IRAN_TZ, adminStats, type StatsData, fa } from "@/lib/api";
import { errorText } from "./AdminKit";
import { date, EMPTY, type Filters, InstallerDialog, MultiFilter, n, split, type Tab, TABS, validFilters } from "./StatsKit";
import StatsViews from "./StatsViews";
import StatsExport from "./StatsExport";
import s from "./admin.module.css";
import c from "./stats.module.css";

type Saved = { name: string; filters: Filters; tab: Tab; widgets: string[] };
const STORAGE = "solarzed.stats.views.v1";
const WIDGETS = ["روند ماهانه", "چرخه رول", "محصولات", "نصابان برتر", "جغرافیا", "فعالیت‌ها"];
const options = (values: string[]) => [...new Set(values)].filter(Boolean).map(value => ({ value, label: value }));

export default function StatsPanel() {
  const [f, setF] = useState<Filters>({ ...EMPTY });
  const [result, setResult] = useState<{ query: string; data: StatsData } | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [live, setLive] = useState(false);
  const [tab, setTab] = useState<Tab>("overview");
  const [saved, setSaved] = useState<Saved[]>([]);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [widgets, setWidgets] = useState(WIDGETS);
  const [installer, setInstaller] = useState("");
  const [dragged, setDragged] = useState("");
  const query = useMemo(() => new URLSearchParams(Object.entries(f).filter(([, value]) => value)).toString(), [f]);
  const validation = f.from && f.to && f.from > f.to ? "تاریخ شروع باید قبل از تاریخ پایان باشد."
    : Boolean(f.compareFrom) !== Boolean(f.compareTo) ? "برای مقایسه سفارشی، هر دو تاریخ را انتخاب کنید."
    : f.compareFrom && f.compareTo && f.compareFrom > f.compareTo ? "بازه مقایسه معتبر نیست." : "";

  useEffect(() => {
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(STORAGE) || "[]");
      if (Array.isArray(raw)) setSaved(raw.slice(0, 20).flatMap(v => {
        if (!v || typeof v.name !== "string" || !TABS.some(([t]) => t === v.tab)) return [];
        const filters = validFilters(v.filters);
        return filters ? [{ name: v.name.slice(0, 60), filters, tab: v.tab, widgets: Array.isArray(v.widgets) ? [...new Set<string>(v.widgets.filter((x: unknown) => typeof x === "string" && WIDGETS.includes(x)))] : WIDGETS }] : [];
      }));
    } catch { /* Browser storage is optional. */ }
  }, []);
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      if (validation) { setLoading(false); return; }
      setLoading(true);
      adminStats(query).then(data => { if (current) { setResult({ query, data }); setError(""); } })
        .catch(e => { if (current) setError(fa(errorText(e))); })
        .finally(() => { if (current) setLoading(false); });
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [query, reload, validation]);
  useEffect(() => {
    if (!live) return;
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") setReload(v => v + 1); }, 60_000);
    return () => window.clearInterval(timer);
  }, [live]);
  const data = result?.data, o = data?.options;
  const stale = result?.query !== query || Boolean(validation);
  const disabled = !data || stale || loading || Boolean(error);
  const selected = data?.installers.find(i => i.phone === installer);
  const set = (key: keyof Filters, value: string) => {
    setF(previous => ({ ...previous, [key]: value, ...(key === "country" ? { city: "" } : {}), ...(key === "make" ? { vehicleModel: "" } : {}) }));
    setError("");
  };
  function preset(days: number) {
    const end = new Date(), start = new Date(); start.setDate(start.getDate() - days + 1);
    const iso = (d: Date) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
    setF(p => ({ ...p, from: iso(start), to: iso(end) }));
  }
  function month(value: string) {
    const end = new Date(value + "-01T12:00:00Z"); end.setUTCMonth(end.getUTCMonth() + 1); end.setUTCDate(0);
    const a = value + "-01", b = end.toISOString().slice(0, 10);
    setF(p => ({ ...p, from: data && data.range.from > a ? data.range.from : a, to: data && data.range.to < b ? data.range.to : b }));
  }
  function persist(next: Saved[]) {
    try { localStorage.setItem(STORAGE, JSON.stringify(next)); setSaved(next); setMessage("نماها در همین مرورگر ذخیره شدند."); }
    catch { setMessage("مرورگر اجازه ذخیره نما را نداد."); }
  }
  return <section className={c.root} aria-label="داشبورد آمار">
    <header className={s.panelHead}><div><span className={s.eyebrow}>SOLARZED / مرکز تحلیل</span><h1>داشبورد فروش، نصب و نصاب‌ها</h1><p className={c.note}>از تحویل رول تا نصب روی خودرو؛ یک نمای مشترک برای تصمیم‌های مدیریتی</p></div>
      <div className={c.actions}><button className={s.ghost} disabled={loading} onClick={() => setReload(v => v + 1)}>بازخوانی آمار</button><button className={s.ghost} disabled={disabled} onClick={() => window.print()}>چاپ / ذخیره PDF</button></div>
    </header>
    <div className={c.filterBox + " " + c.noPrint}>
      <div className={c.toolbar}><div className={c.presets} aria-label="بازه‌های آماده">{[[30, "۳۰ روز"], [90, "۹۰ روز"], [365, "یک سال"]].map(([days, label]) => <button key={days} className={s.ghost} onClick={() => preset(Number(days))}>{label}</button>)}
        <button className={s.ghost} onClick={() => setF({ ...EMPTY })}>بازنشانی فیلترها ({n(Object.values(f).filter(Boolean).length)})</button></div><label className={c.check}><input type="checkbox" checked={live} onChange={e => setLive(e.target.checked)} />به‌روزرسانی هر ۶۰ ثانیه</label></div>
      <div className={c.filters} role="group" aria-label="فیلترهای سراسری آمار">
        <label className={c.field}>از تاریخ<input type="date" value={f.from} max={f.to || undefined} onChange={e => set("from", e.target.value)} /></label>
        <label className={c.field}>تا تاریخ<input type="date" value={f.to} min={f.from || undefined} onChange={e => set("to", e.target.value)} /></label>
        <MultiFilter label="کشور" value={f.country} options={options(o?.countries || [])} onChange={v => set("country", v)} />
        <MultiFilter label="شهر" value={f.city} options={options((o?.cities || []).filter(x => !f.country || split(f.country).includes(x.country)).map(x => x.city))} onChange={v => set("city", v)} />
      </div>
      <details className={c.advanced}><summary>فیلترهای تخصصی محصول، نصاب، خودرو و توزیع ({n([f.model, f.installer, f.distributor, f.batch, f.type, f.status, f.make, f.vehicleModel, f.search].filter(Boolean).length)})</summary><div className={c.filters}>
        <MultiFilter label="مدل محصول" value={f.model} options={(o?.models || []).map(x => ({ value: x.code, label: x.code + " · " + x.brand }))} onChange={v => set("model", v)} />
        <MultiFilter label="نصاب / مرکز نصب" value={f.installer} options={(o?.installers || []).map(x => ({ value: x.phone, label: x.name }))} onChange={v => set("installer", v)} />
        <MultiFilter label="گیرنده / نماینده" value={f.distributor} options={(o?.distributors || []).map(x => ({ value: x.phone, label: x.name }))} onChange={v => set("distributor", v)} />
        <MultiFilter label="سری ساخت" value={f.batch} options={options(o?.batches || [])} onChange={v => set("batch", v)} />
        <MultiFilter label="نوع رول" value={f.type} options={[{ value: "tint", label: "فیلم شیشه" }, { value: "ppf", label: "محافظ بدنه PPF" }]} onChange={v => set("type", v)} />
        <MultiFilter label="وضعیت نصب / گارانتی" value={f.status} options={[{ value: "active", label: "تأییدشده" }, { value: "pending", label: "در انتظار بررسی" }, { value: "rejected", label: "رد شده" }]} onChange={v => set("status", v)} />
        <MultiFilter label="برند خودرو" value={f.make} options={options(o?.makes || [])} onChange={v => set("make", v)} />
        <MultiFilter label="مدل خودرو" value={f.vehicleModel} options={options((o?.vehicles || []).filter(x => !f.make || split(f.make).some(make => make.toLowerCase() === x.make.toLowerCase())).map(x => x.model))} onChange={v => set("vehicleModel", v)} />
        <label className={c.field}>جستجوی رول، سریال یا بچ<input type="search" value={f.search} onChange={e => set("search", e.target.value)} placeholder="شناسه یا سریال رول" /></label>
      </div></details>
      <details className={c.advanced}><summary>مقایسه دو دوره، نماهای ذخیره‌شده و چیدمان</summary>
        <div className={c.filters}><label className={c.field}>شروع دوره مقایسه<input type="date" value={f.compareFrom} onChange={e => set("compareFrom", e.target.value)} /></label><label className={c.field}>پایان دوره مقایسه<input type="date" value={f.compareTo} onChange={e => set("compareTo", e.target.value)} /></label>
          <button className={s.ghost} onClick={() => setF(p => ({ ...p, compareFrom: "", compareTo: "" }))}>دوره قبل با طول برابر</button>
          <label className={c.field}>نام نمای مدیریتی<input maxLength={60} value={name} onChange={e => setName(e.target.value)} /></label>
          <button className={s.ghost} disabled={!name.trim()} onClick={() => { persist([...saved.filter(v => v.name !== name.trim()), { name: name.trim(), filters: { ...f }, tab, widgets }].slice(-20)); setName(""); }}>ذخیره نما</button></div>
        <div className={c.saved}>{saved.map(v => <span key={v.name}><button className={s.ghost} onClick={() => { setF(v.filters); setTab(v.tab); setWidgets(v.widgets); setMessage("نمای «" + v.name + "» اعمال شد."); }}>{v.name}</button><button className={c.textButton} aria-label={"حذف نمای " + v.name} onClick={() => persist(saved.filter(x => x.name !== v.name))}>حذف</button></span>)}</div>
        <p className={c.note}>ویجت‌های نمای مدیریتی را انتخاب کنید و با کشیدن و رها کردن (یا دکمه «بالاتر») مرتب کنید. ذخیره نما مخصوص همین مرورگر است.</p>
        <div className={c.widgetOptions}>{WIDGETS.map(w => <label className={c.check} key={w}><input type="checkbox" checked={widgets.includes(w)} onChange={e => setWidgets(p => e.target.checked ? [...p, w] : p.filter(x => x !== w))} />{w}</label>)}</div>
        <div className={c.saved}>{widgets.map((w, index) => <span key={w} draggable className={dragged === w ? c.dragging : undefined}
          onDragStart={e => { setDragged(w); e.dataTransfer.effectAllowed = "move"; }} onDragEnd={() => setDragged("")}
          onDragOver={e => { if (dragged) e.preventDefault(); }}
          onDrop={e => { e.preventDefault(); setWidgets(p => { const next = p.filter(x => x !== dragged); next.splice(next.indexOf(w) + (p.indexOf(dragged) < index ? 1 : 0), 0, dragged); return dragged ? next : p; }); setDragged(""); }}>{w}<button className={c.textButton} disabled={index === 0} onClick={() => setWidgets(p => { const next = [...p]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; return next; })} aria-label={"انتقال " + w + " به بالا"}>بالاتر</button></span>)}</div>
      </details><p className={c.note}>تاریخ نصب برای خودروها، تاریخ رویداد برای تحویل و دریافت؛ موجودی، وضعیت گارانتی و اطلاعات همکاری مربوط به وضعیت فعلی‌اند. فیلتر خودرو و وضعیت فقط آمار نصب را محدود می‌کند.</p>
    </div>
    {(validation || error) && <div role="alert" className={s.errorText}>{validation || error}{!validation && <button className={s.ghost} onClick={() => setReload(v => v + 1)}>تلاش دوباره</button>}</div>}
    {message && <p role="status" className={c.note}>{message}</p>}
    <div role="status" aria-live="polite" className={c.resultBar}>{validation || error ? "آمار جدید دریافت نشد." : loading || stale ? "در حال دریافت آمار مطابق فیلترها…" : data ? n(data.kpis.installations) + " نصب · " + n(data.kpis.rollsDelivered) + " رول تحویل · " + n(data.installers.length) + " پرونده نصاب" : "داده‌ای بارگذاری نشده است."}
      {data && <span>بازه: {date(data.range.from)} تا {date(data.range.to)} · آخرین دریافت: {new Date(data.generatedAt).toLocaleTimeString("fa-IR", IRAN_TZ)}</span>}</div>
    {data && <div className={stale || loading ? c.busy : undefined} aria-busy={loading || stale} inert={stale}>
      <p className={c.comparison}>مقایسه با {date(data.comparison.from)} تا {date(data.comparison.to)}؛ تغییر نرخ‌ها با واحد درصد نمایش داده می‌شود. وضعیت پرونده‌های هر دو دوره، وضعیت فعلی آن‌هاست.</p>
      <div className={c.tabs} role="tablist" aria-label="نماهای داشبورد">{TABS.map(([value, label]) => <button type="button" role="tab" id={"stats-tab-" + value} aria-controls="stats-panel" aria-selected={tab === value} key={value} onClick={() => setTab(value)} className={tab === value ? c.tabActive : ""}>{label}</button>)}</div>
      <div role="tabpanel" id="stats-panel" aria-labelledby={"stats-tab-" + tab}>
        <StatsViews data={data} tab={tab} widgets={widgets} onTab={setTab} onMonth={month} onInstaller={setInstaller} onFilter={(key, value, next, extra) => { set(key, value); if (extra) setF(p => ({ ...p, ...extra })); if (next) setTab(next); }} />
      </div>
      <StatsExport data={data} query={query} disabled={disabled} />
      {selected && <InstallerDialog key={selected.phone} installer={selected} data={data} onClose={() => setInstaller("")} onFilter={() => { set("installer", selected.phone); setInstaller(""); }} />}
    </div>}
  </section>;
}
