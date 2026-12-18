"use client";
import { useState } from "react";
import type { StatsData } from "@/lib/api";
import { downloadExcel } from "./AdminKit";
import { TIERS, STATUS } from "./StatsKit";
import s from "./admin.module.css";
import c from "./stats.module.css";

export default function StatsExport({ data, query, disabled }: { data: StatsData; query: string; disabled: boolean }) {
  const [report, setReport] = useState("monthly");
  const [selected, setSelected] = useState<string[]>([]);
  const reports: Record<string, { label: string; rows: Record<string, unknown>[]; columns: [string, string][] }> = {
    summary: { label: "شاخص‌های مدیریتی", rows: Object.entries(data.kpis).map(([metric, value]) => ({ metric, value, previous: data.comparison.kpis[metric as keyof StatsData["kpis"]] })), columns: [["metric", "شاخص"], ["value", "دوره جاری"], ["previous", "دوره مقایسه"]] },
    monthly: { label: "روند ماهانه", rows: data.monthly, columns: [["month", "ماه میلادی"], ["rollsReceived", "رول ورودی"], ["rollsDelivered", "رول تحویل"], ["rollsUsed", "رول استفاده‌شده"], ["installations", "خودرو"], ["activeWarranties", "گارانتی تأییدشده"], ["meters", "متراژ"]] },
    products: { label: "محصولات و موجودی", rows: data.byModel, columns: [["model", "مدل"], ["brand", "محصول"], ["delivered", "رول تحویل"], ["installations", "خودرو"], ["rolls", "رول استفاده‌شده"], ["meters", "متراژ مصرفی"], ["inStock", "انبار دست‌نخورده"], ["withPartners", "نزد همکار دست‌نخورده"], ["remainingMeters", "باقیمانده شناخته‌شده"], ["unknownLengths", "طول نامشخص"]] },
    installers: { label: "همه نصابان مطابق فیلترهای سراسری", rows: data.installers.map(i => ({ ...i, tier: TIERS[i.tier], status: STATUS[i.status] || i.status })), columns: [["name", "نصاب"], ["phone", "موبایل"], ["country", "کشور"], ["city", "شهر"], ["installations", "نصب"], ["rolls", "رول"], ["customers", "مشتری"], ["approved", "تأیید"], ["rejected", "رد"], ["pending", "در انتظار"], ["claims", "درخواست خدمات"], ["returns", "مرجوعی"], ["complaintRate", "نرخ شکایت (%)"], ["approvalRate", "نرخ تأیید (%)"], ["meters", "متراژ"], ["last30", "۳۰ روز"], ["performance", "شاخص عملکرد"], ["score", "امتیاز"], ["tier", "سطح"], ["status", "وضعیت"]] },
    distributors: { label: "توزیع و گیرندگان", rows: data.distributors, columns: [["name", "گیرنده"], ["phone", "موبایل"], ["country", "کشور"], ["city", "شهر"], ["rolls", "رول یکتا"], ["orders", "نوبت تحویل"], ["installations", "نصب مرتبط"], ["currentRolls", "رول فعلی"], ["lastDelivery", "آخرین تحویل"]] },
    geography: { label: "جغرافیا", rows: data.byCity, columns: [["country", "کشور"], ["city", "شهر"], ["delivered", "رول تحویل"], ["installations", "خودرو"], ["installers", "نصاب دارای نصب"], ["meters", "متراژ"]] },
    vehicles: { label: "خودروها", rows: data.byVehicle, columns: [["make", "برند"], ["model", "مدل خودرو"], ["installations", "نصب"], ["meters", "متراژ"]] },
  };
  function download() {
    const r = reports[report];
    downloadExcel("solarzed-" + report + "-" + data.range.from + "-" + data.range.to,
      r.rows.map(row => ({ ...row, reportFrom: data.range.from, reportTo: data.range.to, filters: query, comparisonFrom: data.comparison.from, comparisonTo: data.comparison.to })),
      [["reportFrom", "از تاریخ"], ["reportTo", "تا تاریخ"], ["comparisonFrom", "مقایسه از"], ["comparisonTo", "مقایسه تا"], ["filters", "فیلترهای گزارش"], ...r.columns.filter(([key]) => !selected.length || selected.includes(key))]);
  }
  return <details className={c.reportBuilder + " " + c.noPrint}><summary>گزارش اختصاصی و خروجی اکسل</summary>
    <div className={c.filters}><label className={c.field}>نوع گزارش<select aria-label="نوع گزارش" value={report} onChange={e => { setReport(e.target.value); setSelected([]); }}>{Object.entries(reports).map(([key, r]) => <option value={key} key={key}>{r.label}</option>)}</select></label>
      <button className={s.ghost} disabled={disabled || !reports[report].rows.length} onClick={download}>دریافت اکسل</button><button className={s.ghost} onClick={() => setSelected([])}>همه ستون‌ها</button></div>
    <div className={c.widgetOptions}>{reports[report].columns.map(([key, label]) => <label className={c.check} key={key}><input type="checkbox" checked={!selected.length || selected.includes(key)} onChange={e => {
      const current = selected.length ? selected : reports[report].columns.map(([k]) => k); const next = e.target.checked ? [...current, key] : current.filter(k => k !== key);
      if (next.length) setSelected(next);
    }} />{label}</label>)}</div>
    <p className={c.note}>خروجی شامل همه ردیف‌های مطابق فیلترهای سراسری و مشخصات بازه و فیلترهاست. برای خروجی فیلترهای تخصصی نصاب، از دکمه داخل رتبه‌بندی استفاده کنید. چاپ/PDF محتوای نمای باز را چاپ می‌کند.</p>
  </details>;
}
