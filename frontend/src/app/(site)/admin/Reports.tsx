"use client";

import { useCallback, useEffect, useState } from "react";
import { adminWarranties, adminRollsSearch, managementFetch, qs, type Paged } from "@/lib/api";
import s from "./admin.module.css";
import { usePaged, SortTh, Pager, FilterBar, countActive, downloadExcel, useAdminFmt } from "./AdminKit";
import { countryFromText, formatPhone } from "@/lib/countries";

// ── Date range: daily / weekly / monthly presets or dates picked by hand ─────

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

type Preset = "day" | "week" | "month" | "thisMonth" | "lastMonth" | "year" | "all" | "custom";
const PRESETS: [Preset, string][] = [
  ["day", "Daily (today)"], ["week", "Weekly (last 7 days)"], ["month", "Monthly (last 30 days)"],
  ["thisMonth", "This month"], ["lastMonth", "Last month"], ["year", "Last year"], ["all", "All time"], ["custom", "Custom"],
];

function rangeOf(p: Preset): { from: string; to: string } {
  const today = new Date();
  switch (p) {
    case "day": return { from: iso(today), to: iso(today) };
    case "week": return { from: iso(addDays(today, -6)), to: iso(today) };
    case "month": return { from: iso(addDays(today, -29)), to: iso(today) };
    case "thisMonth": return { from: iso(new Date(today.getFullYear(), today.getMonth(), 1)), to: iso(today) };
    case "lastMonth": return { from: iso(new Date(today.getFullYear(), today.getMonth() - 1, 1)), to: iso(new Date(today.getFullYear(), today.getMonth(), 0)) };
    case "year": return { from: iso(addDays(today, -364)), to: iso(today) };
    default: return { from: "", to: "" };
  }
}

function DateRange({ preset, from, to, onChange, label }: {
  preset: Preset; from: string; to: string; label: string; onChange: (v: { preset: Preset; from: string; to: string }) => void;
}) {
  const { t, date } = useAdminFmt();
  return <div className={s.card}>
    <h2>{t("Date range ({label})", { label })}</h2>
    <div className={s.filters}>
      {PRESETS.map(([key, text]) => <button key={key} type="button" className={preset === key ? s.btnPrimary : s.ghost}
        aria-pressed={preset === key} onClick={() => onChange({ preset: key, ...(key === "custom" ? { from, to } : rangeOf(key)) })}>{t(text)}</button>)}
    </div>
    <div className={s.filterGrid} style={{ marginTop: 12 }}>
      <label>{t("From date")}<input type="date" value={from} max={to || undefined} onChange={e => onChange({ preset: "custom", from: e.target.value, to })} /></label>
      <label>{t("To date")}<input type="date" value={to} min={from || undefined} onChange={e => onChange({ preset: "custom", from, to: e.target.value })} /></label>
    </div>
    <p className={s.empty}>{from || to ? t("From {from} to {to}", { from: from ? date(from) : t("beginning"), to: to ? date(to) : t("today") }) : t("No date limit")}</p>
  </div>;
}

/** Every page of a search (200 rows per request, at most 10,000 rows) for the Excel file. */
async function loadAll<T>(load: (q: string) => Promise<Paged<T>>, filters: Record<string, string>, sort: { sort: string; dir: string }) {
  const rows: T[] = [];
  for (let page = 1; page <= 50; page++) {
    const r = await load(qs({ ...filters, sort: sort.sort, dir: sort.dir, page, pageSize: 200 }));
    rows.push(...r.items);
    if (page * 200 >= r.total) break;
  }
  return rows;
}

/** Counts per status for the KPI row: one small request per status, with the same filters. */
function useCounts(load: (q: string) => Promise<Paged<unknown>>, filters: Record<string, string>, keys: string[], field: string) {
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const key = qs(filters);
  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => {
      Promise.all(["", ...keys].map(k => load(qs({ ...filters, [field]: k || filters[field], page: 1, pageSize: 1 })).then(r => [k, r.total] as const)))
        .then(r => { if (alive) setCounts(Object.fromEntries(r)); }).catch(() => { if (alive) setCounts(null); });
    }, 300);
    return () => { alive = false; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return counts;
}

const W_STATUS: Record<string, string> = { active: "Active", pending: "Pending", rejected: "Rejected" };
const TYPE: Record<string, string> = { tint: "Window film", ppf: "PPF" };

// ── Warranty report ──────────────────────────────────────────────────────────

type WRow = { code: string; owner: string; phone: string; make: string; model: string; vin: string; plate: string; type: string; installer: string;
  installed: string; status: string; filmEnds: string | null; createdAt: string; filmSerial: string; invoiceNumber: string; usedLengthM?: number | null;
  country?: string | null; flagsJson?: string } & Record<string, unknown>;

const W_FILTERS = { q: "", status: "", type: "", installer: "", make: "", expiringDays: "" };

export function ReportWarranties() {
  const { t, lang, n: fmtN, date, rtl, err: fmtErr } = useAdminFmt();
  const n = (v: number | undefined) => fmtN(v ?? 0);
  const [f, setF] = useState(W_FILTERS);
  const [range, setRange] = useState<{ preset: Preset; from: string; to: string }>({ preset: "month", ...rangeOf("month") });
  const [by, setBy] = useState<"created" | "installed">("created");
  const [msg, setMsg] = useState("");
  const [exporting, setExporting] = useState(false);
  const set = (k: keyof typeof W_FILTERS) => (e: { target: { value: string } }) => setF(p => ({ ...p, [k]: e.target.value }));

  const filters = { ...f, ...(by === "created" ? { createdFrom: range.from, createdTo: range.to } : { installedFrom: range.from, installedTo: range.to }) };
  const load = useCallback((q: string) => adminWarranties<WRow>(q), []);
  const list = usePaged<WRow>(load, filters, { pageSize: 25, sort: by === "created" ? "createdAt" : "installed", dir: "desc" });
  const counts = useCounts(load as (q: string) => Promise<Paged<unknown>>, filters, f.status ? [] : ["active", "pending", "rejected"], "status");
  const types = useCounts(load as (q: string) => Promise<Paged<unknown>>, filters, f.type ? [] : ["tint", "ppf"], "type");
  const sortProps = { sort: list.sort, onSort: list.toggleSort };

  async function exportExcel() {
    setExporting(true); setMsg("");
    try {
      const rows = await loadAll(load, filters, list.sort);
      downloadExcel("warranty-report", rows.map(w => ({
        ...w,
        status: t(W_STATUS[w.status] ?? w.status),
        type: t(TYPE[w.type] ?? w.type),
        country: w.country ? (countryFromText(w.country)?.names[lang] ?? w.country) : "",
        createdAt: w.createdAt ? date(w.createdAt) : "",
      })), [
        ["code", t("Warranty code")], ["status", t("Status")], ["type", t("Product type")], ["owner", t("Owner")], ["phone", t("Mobile")],
        ["make", t("Vehicle make")], ["model", t("Vehicle model")], ["vin", "VIN"], ["plate", t("Plate")], ["filmSerial", "ROLL NO"],
        ["usedLengthM", t("Used (m)")], ["invoiceNumber", t("Invoice number")], ["installer", t("Installer / seller")], ["country", t("Country")],
        ["installed", t("Installed")], ["filmEnds", t("Film warranty ends")], ["createdAt", t("Registered")],
      ], rtl);
      setMsg(t("{n} rows saved to Excel file.", { n: n(rows.length) }));
    } catch (e) { setMsg(fmtErr(e, "Export failed.")); }
    finally { setExporting(false); }
  }

  return <>
    <DateRange {...range} onChange={setRange} label={by === "created" ? t("Registration date") : t("Installation date")} />
    <FilterBar active={countActive(f)} onClear={() => setF(W_FILTERS)}>
      <label className={s.wide}>{t("Search")}<input type="search" placeholder={t("Code, owner, mobile, VIN, plate, ROLL NO, invoice")} value={f.q} onChange={set("q")} /></label>
      <label>{t("Date by")}<select value={by} onChange={e => setBy(e.target.value as typeof by)}><option value="created">{t("Registration date")}</option><option value="installed">{t("Installation date")}</option></select></label>
      <label>{t("Status")}<select value={f.status} onChange={set("status")}><option value="">{t("All statuses")}</option><option value="active">{t("Active")}</option><option value="pending">{t("Pending")}</option><option value="rejected">{t("Rejected")}</option></select></label>
      <label>{t("Product type")}<select value={f.type} onChange={set("type")}><option value="">{t("All types")}</option><option value="tint">{t("Window film")}</option><option value="ppf">PPF</option></select></label>
      <label>{t("Installer / seller")}<input value={f.installer} onChange={set("installer")} placeholder={t("Installer or seller name")} /></label>
      <label>{t("Vehicle make / model")}<input value={f.make} onChange={set("make")} placeholder="e.g. Toyota" /></label>
      <label>{t("Film warranty expiring")}<select value={f.expiringDays} onChange={set("expiringDays")}><option value="">{t("Any time")}</option><option value="30">{t("Within 30 days")}</option><option value="90">{t("Within 90 days")}</option><option value="365">{t("Within 1 year")}</option></select></label>
    </FilterBar>

    <div className={s.kpiGrid}>
      <div className={s.kpiCard} data-accent="teal"><span className={s.kpiLabel}>{t("Total warranties in range")}</span><span className={s.kpiValue}>{n(list.total)}</span></div>
      {!f.status && <>
        <div className={s.kpiCard} data-accent="green"><span className={s.kpiLabel}>{t("Active")}</span><span className={s.kpiValue}>{n(counts?.active)}</span></div>
        <div className={s.kpiCard} data-accent="yellow"><span className={s.kpiLabel}>{t("Pending")}</span><span className={s.kpiValue}>{n(counts?.pending)}</span></div>
        <div className={s.kpiCard} data-accent="red"><span className={s.kpiLabel}>{t("Rejected")}</span><span className={s.kpiValue}>{n(counts?.rejected)}</span></div>
      </>}
      {!f.type && <>
        <div className={s.kpiCard}><span className={s.kpiLabel}>{t("Window film")}</span><span className={s.kpiValue}>{n(types?.tint)}</span></div>
        <div className={s.kpiCard}><span className={s.kpiLabel}>PPF</span><span className={s.kpiValue}>{n(types?.ppf)}</span></div>
      </>}
    </div>

    <div className={s.card}>
      <div className={s.filters}>
        <h2 style={{ margin: 0, marginInlineEnd: "auto" }}>{t("Warranties report")}</h2>
        <button type="button" className={s.btnPrimary} onClick={exportExcel} disabled={exporting || !list.total}>{exporting ? t("Preparing…") : t("Export Excel ↓")}</button>
      </div>
      {msg && <p role="status" className={s.okText}>{msg}</p>}
      {list.error && <p role="alert" className={s.errorText}>{list.error}</p>}
      <div className={list.loading ? s.tableBusy : ""} style={{ overflowX: "auto" }}>
        <table className={s.table}><thead><tr>
          <SortTh column="code" label={t("Code")} {...sortProps} /><SortTh column="status" label={t("Status")} {...sortProps} /><SortTh column="type" label={t("Type")} {...sortProps} />
          <SortTh column="owner" label={t("Owner")} {...sortProps} /><th>{t("Mobile")}</th><SortTh column="make" label={t("Vehicle")} {...sortProps} /><th>{t("Plate")}</th>
          <th>ROLL NO</th><SortTh column="installer" label={t("Installer")} {...sortProps} /><SortTh column="installed" label={t("Installed")} {...sortProps} />
          <SortTh column="filmEnds" label={t("Warranty ends")} {...sortProps} /><SortTh column="createdAt" label={t("Registered")} {...sortProps} />
        </tr></thead><tbody>
          {list.items.map(w => <tr key={w.code}>
            <td><code dir="ltr">{w.code}</code></td>
            <td><span className={s.badge} data-tone={w.status}>{t(W_STATUS[w.status] ?? w.status)}</span></td>
            <td>{t(TYPE[w.type] ?? w.type)}</td><td>{w.owner}</td><td dir="ltr">{formatPhone(w.phone)}</td><td>{w.make} {w.model}</td><td dir="ltr">{w.plate}</td>
            <td><code dir="ltr">{w.filmSerial}</code></td><td>{w.installer}</td><td>{w.installed}</td><td>{w.filmEnds ?? "—"}</td>
            <td>{date(w.createdAt)}</td>
          </tr>)}
        </tbody></table>
        {!list.loading && list.items.length === 0 && <p className={s.empty}>{t("No warranties found for this range and filters.")}</p>}
      </div>
      <Pager page={list.page} pageSize={list.pageSize} total={list.total} loading={list.loading} onPage={list.setPage} />
    </div>
  </>;
}

// ── Roll report ──────────────────────────────────────────────────────────────

type RollRow = { id: string; number: number; rollNo?: string | null; modelCode: string; type: string; batch: string; supplier: string; qc: string; status: string;
  installs: number; receivedAt: string; widthCm?: number | null; lengthM?: number | null; remainingM?: number | null; usedM?: number;
  location?: { kind: string; name: string; phone?: string | null } | null } & Record<string, unknown>;

const R_FILTERS = { q: "", model: "", type: "", qc: "", status: "", supplier: "" };
const R_STATUS: Record<string, string> = { instock: "In stock", shipped: "Shipped", consumed: "Consumed", void: "Void" };
const QC: Record<string, string> = { pending: "Pending", approved: "Approved", rejected: "Rejected" };

export function ReportRolls() {
  const { t, n: fmtN, date, rtl, err: fmtErr } = useAdminFmt();
  const n = (v: number | undefined) => fmtN(v ?? 0);
  const [f, setF] = useState(R_FILTERS);
  const [range, setRange] = useState<{ preset: Preset; from: string; to: string }>({ preset: "month", ...rangeOf("month") });
  const [products, setProducts] = useState<{ code: string; name: string }[]>([]);
  const [msg, setMsg] = useState("");
  const [exporting, setExporting] = useState(false);
  const set = (k: keyof typeof R_FILTERS) => (e: { target: { value: string } }) => setF(p => ({ ...p, [k]: e.target.value }));

  useEffect(() => { managementFetch<{ items: { code: string; name: string }[] }>("products?pageSize=200").then(r => setProducts(r.items)).catch(() => {}); }, []);

  const filters = { ...f, receivedFrom: range.from, receivedTo: range.to };
  const load = useCallback((q: string) => adminRollsSearch<RollRow>(q), []);
  const list = usePaged<RollRow>(load, filters, { pageSize: 25, sort: "receivedAt", dir: "desc" });
  const counts = useCounts(load as (q: string) => Promise<Paged<unknown>>, filters, f.status ? [] : ["instock", "shipped", "consumed", "void"], "status");
  const sortProps = { sort: list.sort, onSort: list.toggleSort };
  const where = (r: RollRow) => r.location ? `${r.location.name}${r.location.phone ? ` (${formatPhone(r.location.phone)})` : ""}` : "";

  async function exportExcel() {
    setExporting(true); setMsg("");
    try {
      const rows = await loadAll(load, filters, list.sort);
      downloadExcel("roll-report", rows.map(r => ({
        ...r,
        type: t(TYPE[r.type] ?? r.type),
        status: t(R_STATUS[r.status] ?? r.status),
        qc: t(QC[r.qc] ?? r.qc),
        where: where(r),
        receivedAt: r.receivedAt ? date(r.receivedAt) : "",
      })), [
        ["number", "#"], ["id", "Serial Number"], ["rollNo", "ROLL NO"], ["modelCode", t("Product")], ["type", t("Type")], ["batch", t("Batch")],
        ["supplier", t("Supplier")], ["qc", t("Quality control")], ["status", t("Stock status")], ["where", t("Location / holder")],
        ["widthCm", t("Width (cm)")], ["lengthM", t("Length (m)")], ["usedM", t("Used (m)")], ["remainingM", t("Remaining (m)")],
        ["installs", t("Installations")], ["receivedAt", t("Received")],
      ], rtl);
      setMsg(t("{n} rows saved to Excel file.", { n: n(rows.length) }));
    } catch (e) { setMsg(fmtErr(e, "Export failed.")); }
    finally { setExporting(false); }
  }

  return <>
    <DateRange {...range} onChange={setRange} label={t("Received date")} />
    <FilterBar active={countActive(f)} onClear={() => setF(R_FILTERS)}>
      <label className={s.wide}>{t("Search")}<input type="search" placeholder={t("Serial Number, ROLL NO, Batch")} value={f.q} onChange={set("q")} /></label>
      <label>{t("Product")}<select value={f.model} onChange={set("model")}><option value="">{t("All products")}</option>{products.map(p => <option key={p.code} value={p.code}>{p.code}{p.name ? ` · ${p.name}` : ""}</option>)}</select></label>
      <label>{t("Type")}<select value={f.type} onChange={set("type")}><option value="">{t("All types")}</option><option value="tint">{t("Window film")}</option><option value="ppf">PPF</option></select></label>
      <label>{t("Quality control")}<select value={f.qc} onChange={set("qc")}><option value="">{t("All")}</option><option value="pending">{t("Pending")}</option><option value="approved">{t("Approved")}</option><option value="rejected">{t("Rejected")}</option></select></label>
      <label>{t("Stock status")}<select value={f.status} onChange={set("status")}><option value="">{t("All")}</option><option value="instock">{t("In stock")}</option><option value="shipped">{t("Shipped")}</option><option value="consumed">{t("Consumed")}</option><option value="void">{t("Void")}</option></select></label>
      <label>{t("Supplier")}<input value={f.supplier} onChange={set("supplier")} placeholder={t("Supplier code or name")} /></label>
    </FilterBar>

    <div className={s.kpiGrid}>
      <div className={s.kpiCard} data-accent="teal"><span className={s.kpiLabel}>{t("Total rolls in range")}</span><span className={s.kpiValue}>{n(list.total)}</span></div>
      {!f.status && <>
        <div className={s.kpiCard} data-accent="green"><span className={s.kpiLabel}>{t("In stock")}</span><span className={s.kpiValue}>{n(counts?.instock)}</span></div>
        <div className={s.kpiCard} data-accent="yellow"><span className={s.kpiLabel}>{t("Shipped")}</span><span className={s.kpiValue}>{n(counts?.shipped)}</span></div>
        <div className={s.kpiCard}><span className={s.kpiLabel}>{t("Consumed")}</span><span className={s.kpiValue}>{n(counts?.consumed)}</span></div>
        <div className={s.kpiCard} data-accent="red"><span className={s.kpiLabel}>{t("Void")}</span><span className={s.kpiValue}>{n(counts?.void)}</span></div>
      </>}
    </div>

    <div className={s.card}>
      <div className={s.filters}>
        <h2 style={{ margin: 0, marginInlineEnd: "auto" }}>{t("Rolls report")}</h2>
        <button type="button" className={s.btnPrimary} onClick={exportExcel} disabled={exporting || !list.total}>{exporting ? t("Preparing…") : t("Export Excel ↓")}</button>
      </div>
      {msg && <p role="status" className={s.okText}>{msg}</p>}
      {list.error && <p role="alert" className={s.errorText}>{list.error}</p>}
      <div className={list.loading ? s.tableBusy : ""} style={{ overflowX: "auto" }}>
        <table className={s.table}><thead><tr>
          <SortTh column="number" label="#" {...sortProps} /><SortTh column="id" label="Serial Number" {...sortProps} /><SortTh column="rollNo" label="ROLL NO" {...sortProps} />
          <SortTh column="modelCode" label={t("Product")} {...sortProps} /><SortTh column="type" label={t("Type")} {...sortProps} /><SortTh column="batch" label={t("Batch")} {...sortProps} />
          <SortTh column="qc" label="QC" {...sortProps} /><SortTh column="status" label={t("Status")} {...sortProps} /><th>{t("Location / holder")}</th>
          <th>{t("Length / left (m)")}</th><th>{t("Installs")}</th><SortTh column="receivedAt" label={t("Received")} {...sortProps} />
        </tr></thead><tbody>
          {list.items.map(r => <tr key={r.id}>
            <td>{n(r.number)}</td><td><code dir="ltr">{r.id}</code></td><td><code dir="ltr">{r.rollNo ?? "—"}</code></td>
            <td>{r.modelCode}</td><td>{t(TYPE[r.type] ?? r.type)}</td><td dir="ltr">{r.batch || "—"}</td>
            <td><span className={s.badge} data-tone={r.qc}>{t(QC[r.qc] ?? r.qc)}</span></td><td>{t(R_STATUS[r.status] ?? r.status)}</td>
            <td>{where(r) || "—"}</td>
            <td dir="ltr">{r.lengthM != null ? `${r.lengthM} / ${r.remainingM ?? "—"}` : "—"}</td>
            <td>{n(r.installs)}</td><td>{date(r.receivedAt)}</td>
          </tr>)}
        </tbody></table>
        {!list.loading && list.items.length === 0 && <p className={s.empty}>{t("No rolls found for this range and filters.")}</p>}
      </div>
      <Pager page={list.page} pageSize={list.pageSize} total={list.total} loading={list.loading} onPage={list.setPage} />
    </div>
  </>;
}
