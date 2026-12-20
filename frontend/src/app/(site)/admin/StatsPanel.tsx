"use client";
import { useEffect, useMemo, useState } from "react";
import { adminStats, type StatsData } from "@/lib/api";
import { useAdminFmt } from "./AdminKit";
import { EMPTY, type Filters, InstallerDialog, MultiFilter, split, type Tab, TABS, validFilters } from "./StatsKit";
import StatsViews from "./StatsViews";
import StatsExport from "./StatsExport";
import s from "./admin.module.css";
import c from "./stats.module.css";

export type WidgetKey = "monthly" | "funnel" | "products" | "installers" | "geo" | "activity";
type Saved = { name: string; filters: Filters; tab: Tab; widgets: WidgetKey[] };
const STORAGE = "solarzed.stats.views.v1";
const WIDGETS: WidgetKey[] = ["monthly", "funnel", "products", "installers", "geo", "activity"];
const WIDGET_LABELS: Record<WidgetKey, string> = {
  monthly: "Monthly trend",
  funnel: "Roll lifecycle",
  products: "Products",
  installers: "Top installers",
  geo: "Geography",
  activity: "Activity",
};
// Migrate legacy Persian widget names saved in localStorage to stable English keys.
const LEGACY_WIDGET_MAP: Record<string, WidgetKey> = {
  "روند ماهانه": "monthly",
  "چرخه رول": "funnel",
  "محصولات": "products",
  "نصابان برتر": "installers",
  "جغرافیا": "geo",
  "فعالیت‌ها": "activity",
};
const normalizeWidget = (raw: unknown): WidgetKey | null => {
  if (typeof raw !== "string") return null;
  if ((WIDGETS as string[]).includes(raw)) return raw as WidgetKey;
  return LEGACY_WIDGET_MAP[raw] ?? null;
};
const options = (values: string[]) => [...new Set(values)].filter(Boolean).map(value => ({ value, label: value }));

export default function StatsPanel() {
  const { t, n: fmtN, date, time, err: fmtErr } = useAdminFmt();
  const n = (v: number) => fmtN(v, { maximumFractionDigits: 2 });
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
  const [widgets, setWidgets] = useState<WidgetKey[]>(WIDGETS);
  const [installer, setInstaller] = useState("");
  const [dragged, setDragged] = useState<WidgetKey | "">("");
  const query = useMemo(() => new URLSearchParams(Object.entries(f).filter(([, value]) => value)).toString(), [f]);
  const validation = f.from && f.to && f.from > f.to ? t("Start date must be before end date.")
    : Boolean(f.compareFrom) !== Boolean(f.compareTo) ? t("Select both dates for a custom comparison.")
    : f.compareFrom && f.compareTo && f.compareFrom > f.compareTo ? t("Comparison range is not valid.") : "";

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const raw: unknown = JSON.parse(localStorage.getItem(STORAGE) || "[]");
        if (Array.isArray(raw)) setSaved(raw.slice(0, 20).flatMap((v): Saved[] => {
          if (!v || typeof v.name !== "string" || !TABS.some(([tabKey]) => tabKey === v.tab)) return [];
          const filters = validFilters(v.filters);
          const mapped: WidgetKey[] = Array.isArray(v.widgets)
            ? [...new Set<WidgetKey>(v.widgets.map((item: unknown) => normalizeWidget(item)).filter((x: WidgetKey | null): x is WidgetKey => x !== null))]
            : WIDGETS;
          return filters ? [{ name: v.name.slice(0, 60), filters, tab: v.tab as Tab, widgets: mapped.length ? mapped : WIDGETS }] : [];
        }));
      } catch { /* Browser storage is optional. */ }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      if (validation) { setLoading(false); return; }
      setLoading(true);
      adminStats(query).then(data => { if (current) { setResult({ query, data }); setError(""); } })
        .catch(e => { if (current) setError(fmtErr(e)); })
        .finally(() => { if (current) setLoading(false); });
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [query, reload, validation, fmtErr]);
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
    try { localStorage.setItem(STORAGE, JSON.stringify(next)); setSaved(next); setMessage(t("Views saved in this browser.")); }
    catch { setMessage(t("The browser did not allow saving views.")); }
  }
  return <section className={c.root} aria-label={t("Statistics dashboard")}>
    <header className={s.panelHead}><div><span className={s.eyebrow}>{t("SOLARZED / Analytics center")}</span><h1>{t("Sales, installation & installer dashboard")}</h1><p className={c.note}>{t("From roll delivery to vehicle installation; one shared view for management decisions")}</p></div>
      <div className={c.actions}><button className={s.ghost} disabled={loading} onClick={() => setReload(v => v + 1)}>{t("Refresh statistics")}</button><button className={s.ghost} disabled={disabled} onClick={() => window.print()}>{t("Print / Save PDF")}</button></div>
    </header>
    <div className={c.filterBox + " " + c.noPrint}>
      <div className={c.toolbar}><div className={c.presets} aria-label={t("Preset ranges")}>{[[30, "30 days"], [90, "90 days"], [365, "1 year"]].map(([days, label]) => <button key={days} className={s.ghost} onClick={() => preset(Number(days))}>{t(String(label))}</button>)}
        <button className={s.ghost} onClick={() => setF({ ...EMPTY })}>{t("Reset filters ({n})", { n: n(Object.values(f).filter(Boolean).length) })}</button></div><label className={c.check}><input type="checkbox" checked={live} onChange={e => setLive(e.target.checked)} />{t("Auto-refresh every 60s")}</label></div>
      <div className={c.filters} role="group" aria-label={t("Global statistics filters")}>
        <label className={c.field}>{t("From date")}<input type="date" value={f.from} max={f.to || undefined} onChange={e => set("from", e.target.value)} /></label>
        <label className={c.field}>{t("To date")}<input type="date" value={f.to} min={f.from || undefined} onChange={e => set("to", e.target.value)} /></label>
        <MultiFilter label={t("Country")} value={f.country} options={options(o?.countries || [])} onChange={v => set("country", v)} />
        <MultiFilter label={t("City")} value={f.city} options={options((o?.cities || []).filter(x => !f.country || split(f.country).includes(x.country)).map(x => x.city))} onChange={v => set("city", v)} />
      </div>
      <details className={c.advanced}><summary>{t("Advanced product, installer, vehicle & distribution filters ({n})", { n: n([f.model, f.installer, f.distributor, f.batch, f.type, f.status, f.make, f.vehicleModel, f.search].filter(Boolean).length) })}</summary><div className={c.filters}>
        <MultiFilter label={t("Product model")} value={f.model} options={(o?.models || []).map(x => ({ value: x.code, label: x.code + " · " + x.brand }))} onChange={v => set("model", v)} />
        <MultiFilter label={t("Installer / shop")} value={f.installer} options={(o?.installers || []).map(x => ({ value: x.phone, label: x.name }))} onChange={v => set("installer", v)} />
        <MultiFilter label={t("Recipient / distributor")} value={f.distributor} options={(o?.distributors || []).map(x => ({ value: x.phone, label: x.name }))} onChange={v => set("distributor", v)} />
        <MultiFilter label={t("Batch")} value={f.batch} options={options(o?.batches || [])} onChange={v => set("batch", v)} />
        <MultiFilter label={t("Roll type")} value={f.type} options={[{ value: "tint", label: t("Window film") }, { value: "ppf", label: t("Paint protection film (PPF)") }]} onChange={v => set("type", v)} />
        <MultiFilter label={t("Install / warranty status")} value={f.status} options={[{ value: "active", label: t("Approved") }, { value: "pending", label: t("Pending review") }, { value: "rejected", label: t("Rejected") }]} onChange={v => set("status", v)} />
        <MultiFilter label={t("Vehicle make")} value={f.make} options={options(o?.makes || [])} onChange={v => set("make", v)} />
        <MultiFilter label={t("Vehicle model")} value={f.vehicleModel} options={options((o?.vehicles || []).filter(x => !f.make || split(f.make).some(make => make.toLowerCase() === x.make.toLowerCase())).map(x => x.model))} onChange={v => set("vehicleModel", v)} />
        <label className={c.field}>{t("Search roll, serial or batch")}<input type="search" value={f.search} onChange={e => set("search", e.target.value)} placeholder={t("Roll ID or serial")} /></label>
      </div></details>
      <details className={c.advanced}><summary>{t("Period comparison, saved views & layout")}</summary>
        <div className={c.filters}><label className={c.field}>{t("Comparison start")}<input type="date" value={f.compareFrom} onChange={e => set("compareFrom", e.target.value)} /></label><label className={c.field}>{t("Comparison end")}<input type="date" value={f.compareTo} onChange={e => set("compareTo", e.target.value)} /></label>
          <button className={s.ghost} onClick={() => setF(p => ({ ...p, compareFrom: "", compareTo: "" }))}>{t("Equal previous period")}</button>
          <label className={c.field}>{t("View name")}<input maxLength={60} value={name} onChange={e => setName(e.target.value)} /></label>
          <button className={s.ghost} disabled={!name.trim()} onClick={() => { persist([...saved.filter(v => v.name !== name.trim()), { name: name.trim(), filters: { ...f }, tab, widgets }].slice(-20)); setName(""); }}>{t("Save view")}</button></div>
        <div className={c.saved}>{saved.map(v => <span key={v.name}><button className={s.ghost} onClick={() => { setF(v.filters); setTab(v.tab); setWidgets(v.widgets); setMessage(t("View “{name}” applied.", { name: v.name })); }}>{v.name}</button><button className={c.textButton} aria-label={t("Delete view {name}", { name: v.name })} onClick={() => persist(saved.filter(x => x.name !== v.name))}>{t("Delete")}</button></span>)}</div>
        <p className={c.note}>{t("Choose dashboard widgets and drag to reorder (or use Move up). Views are saved in this browser only.")}</p>
        <div className={c.widgetOptions}>{WIDGETS.map(w => <label className={c.check} key={w}><input type="checkbox" checked={widgets.includes(w)} onChange={e => setWidgets(p => e.target.checked ? [...p, w] : p.filter(x => x !== w))} />{t(WIDGET_LABELS[w])}</label>)}</div>
        <div className={c.saved}>{widgets.map((w, index) => <span key={w} draggable className={dragged === w ? c.dragging : undefined}
          onDragStart={e => { setDragged(w); e.dataTransfer.effectAllowed = "move"; }} onDragEnd={() => setDragged("")}
          onDragOver={e => { if (dragged) e.preventDefault(); }}
          onDrop={e => { e.preventDefault(); if (!dragged) return; setWidgets(p => { const next = p.filter(x => x !== dragged); next.splice(next.indexOf(w) + (p.indexOf(dragged) < index ? 1 : 0), 0, dragged); return next; }); setDragged(""); }}>{t(WIDGET_LABELS[w])}<button className={c.textButton} disabled={index === 0} onClick={() => setWidgets(p => { const next = [...p]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; return next; })} aria-label={t("Move {widget} up", { widget: t(WIDGET_LABELS[w]) })}>{t("Move up")}</button></span>)}</div>
      </details><p className={c.note}>{t("Install date is used for vehicles, event date for deliveries and receipts; stock, warranty status and partner details reflect current state. Vehicle and status filters only narrow installation stats.")}</p>
    </div>
    {(validation || error) && <div role="alert" className={s.errorText}>{validation || error}{!validation && <button className={s.ghost} onClick={() => setReload(v => v + 1)}>{t("Try again")}</button>}</div>}
    {message && <p role="status" className={c.note}>{message}</p>}
    <div role="status" aria-live="polite" className={c.resultBar}>{validation || error ? t("New statistics could not be loaded.") : loading || stale ? t("Loading statistics for selected filters…") : data ? t("{installs} installs · {delivered} rolls delivered · {installers} installer profiles", { installs: n(data.kpis.installations), delivered: n(data.kpis.rollsDelivered), installers: n(data.installers.length) }) : t("No data loaded.")}
      {data && <span>{t("Range: {from} to {to} · Last updated: {time}", { from: date(data.range.from), to: date(data.range.to), time: time(data.generatedAt) })}</span>}</div>
    {data && <div className={stale || loading ? c.busy : undefined} aria-busy={loading || stale} inert={stale}>
      <p className={c.comparison}>{t("Compared with {from} to {to}; rate changes are shown in percentage points. Profile statuses in both periods reflect current state.", { from: date(data.comparison.from), to: date(data.comparison.to) })}</p>
      <div className={c.tabs} role="tablist" aria-label={t("Dashboard views")}>{TABS.map(([value, label]) => <button type="button" role="tab" id={"stats-tab-" + value} aria-controls="stats-panel" aria-selected={tab === value} key={value} onClick={() => setTab(value)} className={tab === value ? c.tabActive : ""}>{t(label)}</button>)}</div>
      <div role="tabpanel" id="stats-panel" aria-labelledby={"stats-tab-" + tab}>
        <StatsViews data={data} tab={tab} widgets={widgets} onTab={setTab} onMonth={month} onInstaller={setInstaller} onFilter={(key, value, next, extra) => { set(key, value); if (extra) setF(p => ({ ...p, ...extra })); if (next) setTab(next); }} />
      </div>
      <StatsExport data={data} query={query} disabled={disabled} />
      {selected && <InstallerDialog key={selected.phone} installer={selected} data={data} onClose={() => setInstaller("")} onFilter={() => { set("installer", selected.phone); setInstaller(""); }} />}
    </div>}
  </section>;
}
