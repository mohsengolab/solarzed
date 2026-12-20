"use client";
import { useState } from "react";
import type { StatsData } from "@/lib/api";
import { countryFromText } from "@/lib/countries";
import { downloadExcel, useAdminFmt } from "./AdminKit";
import { TIERS, STATUS } from "./StatsKit";
import s from "./admin.module.css";
import c from "./stats.module.css";

export default function StatsExport({ data, query, disabled }: { data: StatsData; query: string; disabled: boolean }) {
  const { t, lang, rtl } = useAdminFmt();
  const countryLabel = (raw?: string | null) => raw ? (countryFromText(raw)?.names[lang] ?? raw) : "";
  const [report, setReport] = useState("monthly");
  const [selected, setSelected] = useState<string[]>([]);
  const reports: Record<string, { label: string; rows: Record<string, unknown>[]; columns: [string, string][] }> = {
    summary: { label: t("Management KPIs"), rows: Object.entries(data.kpis).map(([metric, value]) => ({ metric, value, previous: data.comparison.kpis[metric as keyof StatsData["kpis"]] })), columns: [["metric", t("Metric")], ["value", t("Current period")], ["previous", t("Comparison period")]] },
    monthly: { label: t("Monthly trend"), rows: data.monthly, columns: [["month", t("Gregorian month")], ["rollsReceived", t("Rolls received")], ["rollsDelivered", t("Rolls delivered")], ["rollsUsed", t("Rolls used")], ["installations", t("Vehicles")], ["activeWarranties", t("Approved warranties")], ["meters", t("Meters")]] },
    products: { label: t("Products & stock"), rows: data.byModel, columns: [["model", t("Model")], ["brand", t("Product")], ["delivered", t("Rolls delivered")], ["installations", t("Vehicles")], ["rolls", t("Rolls used")], ["meters", t("Meters used")], ["inStock", t("Untouched in warehouse")], ["withPartners", t("Untouched with partner")], ["remainingMeters", t("Known remaining")], ["unknownLengths", t("Unknown length")]] },
    installers: { label: t("All installers matching global filters"), rows: data.installers.map(i => ({ ...i, country: countryLabel(i.country), tier: t(TIERS[i.tier] ?? i.tier), status: t(STATUS[i.status] || i.status) })), columns: [["name", t("Installer")], ["phone", t("Mobile")], ["country", t("Country")], ["city", t("City")], ["installations", t("Installs")], ["rolls", t("Rolls")], ["customers", t("Customers")], ["approved", t("Approved")], ["rejected", t("Rejected")], ["pending", t("Pending")], ["claims", t("Service requests")], ["returns", t("Returns")], ["complaintRate", t("Complaint rate (%)")], ["approvalRate", t("Approval rate (%)")], ["meters", t("Meters")], ["last30", t("30 days")], ["performance", t("Performance index")], ["score", t("Score")], ["tier", t("Tier")], ["status", t("Status")]] },
    distributors: { label: t("Distribution & recipients"), rows: data.distributors.map(d => ({ ...d, country: countryLabel(d.country) })), columns: [["name", t("Recipient")], ["phone", t("Mobile")], ["country", t("Country")], ["city", t("City")], ["rolls", t("Unique rolls")], ["orders", t("Delivery batches")], ["installations", t("Linked installs")], ["currentRolls", t("Current rolls")], ["lastDelivery", t("Last delivery")]] },
    geography: { label: t("Geography"), rows: data.byCity.map(g => ({ ...g, country: countryLabel(g.country) })), columns: [["country", t("Country")], ["city", t("City")], ["delivered", t("Rolls delivered")], ["installations", t("Vehicles")], ["installers", t("Active installers")], ["meters", t("Meters")]] },
    vehicles: { label: t("Vehicles"), rows: data.byVehicle, columns: [["make", t("Make")], ["model", t("Vehicle model")], ["installations", t("Installs")], ["meters", t("Meters")]] },
  };
  function download() {
    const r = reports[report];
    downloadExcel("solarzed-" + report + "-" + data.range.from + "-" + data.range.to,
      r.rows.map(row => ({ ...row, reportFrom: data.range.from, reportTo: data.range.to, filters: query, comparisonFrom: data.comparison.from, comparisonTo: data.comparison.to })),
      [["reportFrom", t("From date")], ["reportTo", t("To date")], ["comparisonFrom", t("Compare from")], ["comparisonTo", t("Compare to")], ["filters", t("Report filters")], ...r.columns.filter(([key]) => !selected.length || selected.includes(key))], rtl);
  }
  return <details className={c.reportBuilder + " " + c.noPrint}><summary>{t("Custom report & Excel export")}</summary>
    <div className={c.filters}><label className={c.field}>{t("Report type")}<select aria-label={t("Report type")} value={report} onChange={e => { setReport(e.target.value); setSelected([]); }}>{Object.entries(reports).map(([key, r]) => <option value={key} key={key}>{r.label}</option>)}</select></label>
      <button className={s.ghost} disabled={disabled || !reports[report].rows.length} onClick={download}>{t("Download Excel")}</button><button className={s.ghost} onClick={() => setSelected([])}>{t("All columns")}</button></div>
    <div className={c.widgetOptions}>{reports[report].columns.map(([key, label]) => <label className={c.check} key={key}><input type="checkbox" checked={!selected.length || selected.includes(key)} onChange={e => {
      const current = selected.length ? selected : reports[report].columns.map(([k]) => k); const next = e.target.checked ? [...current, key] : current.filter(k => k !== key);
      if (next.length) setSelected(next);
    }} />{label}</label>)}</div>
    <p className={c.note}>{t("Export includes all rows matching global filters plus range and filter metadata. To export advanced installer filters, use the button inside the ranking card. Print/PDF prints the open view.")}</p>
  </details>;
}
