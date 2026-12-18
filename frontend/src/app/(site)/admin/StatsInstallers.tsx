"use client";
import { useState } from "react";
import type { StatsData } from "@/lib/api";
import { formatPhone } from "@/lib/countries";
import { downloadExcel } from "./AdminKit";
import { Card, n, STATUS, TIERS } from "./StatsKit";
import s from "./admin.module.css";
import c from "./stats.module.css";

const EMPTY_RANK = { search: "", tier: "", status: "", min: "", rolls: "", complaints: "", active: false, joinedFrom: "", joinedTo: "" };
export default function StatsInstallers({ data, onInstaller }: { data: StatsData; onInstaller: (phone: string) => void }) {
  const [f, setF] = useState(EMPTY_RANK);
  const [sort, setSort] = useState<"performance" | "score" | "installations" | "complaintRate" | "rolls" | "last30">("performance");
  const list = data.installers.filter(i =>
    (!f.search || (i.name + " " + i.phone + " " + (i.city || "")).toLocaleLowerCase().includes(f.search.toLocaleLowerCase()))
    && (!f.tier || i.tier === f.tier) && (!f.status || i.status === f.status) && (!f.min || i.installations >= Number(f.min))
    && (!f.rolls || i.rolls >= Number(f.rolls)) && (!f.complaints || i.complaintRate <= Number(f.complaints)) && (!f.active || i.last30 > 0)
    && (!f.joinedFrom || Boolean(i.joinedAt && i.joinedAt.slice(0, 10) >= f.joinedFrom)) && (!f.joinedTo || Boolean(i.joinedAt && i.joinedAt.slice(0, 10) <= f.joinedTo)))
    .sort((a, b) => sort === "complaintRate" ? a[sort] - b[sort] : b[sort] - a[sort]);
  function exportRows() {
    downloadExcel("solarzed-installer-ranking-" + data.range.to, list.map(i => ({ ...i, tier: TIERS[i.tier], from: data.range.from, to: data.range.to, filters: JSON.stringify(f), scoreRank: data.installers.indexOf(i) + 1 })),
      [["scoreRank", "رتبه امتیاز"], ["name", "نصاب"], ["phone", "موبایل"], ["country", "کشور"], ["city", "شهر"], ["installations", "نصب"], ["rolls", "رول"], ["customers", "مشتری"], ["approved", "تأیید"], ["rejected", "رد"], ["pending", "در انتظار"], ["claims", "درخواست خدمات"], ["returns", "مرجوعی"], ["complaintRate", "نرخ شکایت (%)"], ["approvalRate", "نرخ تأیید (%)"], ["meters", "متراژ"], ["last30", "۳۰ روز"], ["performance", "شاخص عملکرد"], ["score", "امتیاز"], ["tier", "سطح"], ["from", "از تاریخ"], ["to", "تا تاریخ"], ["filters", "فیلترهای رتبه‌بندی"]]);
  }
  return <Card title="رتبه‌بندی و عملکرد نصابان" action={<button className={s.ghost} disabled={!list.length} onClick={exportRows}>اکسل رتبه‌بندی فیلترشده</button>}>
    <p className={c.note}>رتبه بر اساس شاخص عملکرد (۰ تا ۱۰۰) است: {[["volume", "نصب موفق نسبت به پرکارترین نصاب"], ["satisfaction", "رضایت مشتری"], ["quality", "کیفیت نصب (بدون مرجوعی)"], ["registration", "ثبت صحیح گارانتی"], ["activity", "فعالیت مستمر ماهانه"]].map(([key, label]) => label + " " + n(data.rules.weights?.[key] ?? 0) + "٪").join("، ")}. نصابی که هنوز امتیازی از مشتری نگرفته، وزن رضایت او کنار گذاشته و بقیه به ۱۰۰٪ مقیاس می‌شوند.</p>
    <p className={c.note}>امتیاز و سطح (برای انگیزه نصاب): هر تأیید {n(data.rules.perApproved)}+؛ هر رد {n(Math.abs(data.rules.perRejected))}−؛ هر مرجوعی پذیرفته‌شده با علت نصب {n(Math.abs(data.rules.perReturn))}−؛ هر رول خریداری‌شده {n(data.rules.perRoll)}+؛ هر ماه دارای نصب تأییدشده {n(data.rules.perActiveMonth)}+؛ و ستاره‌های مشتری. نرخ شکایت بر مبنای نصب‌های دارای حداقل یک درخواست خدماتست.</p>
    <p className={c.note}>آستانه سطح‌ها: {Object.entries(data.rules.tiers).map(([tier, value]) => (TIERS[tier] || tier) + ": " + n(value)).join(" · ")}</p>
    <div className={c.filters + " " + c.noPrint}>
      <label className={c.field}>جستجوی نصاب<input type="search" value={f.search} onChange={e => setF(p => ({ ...p, search: e.target.value }))} /></label>
      <label className={c.field}>سطح نصاب<select value={f.tier} onChange={e => setF(p => ({ ...p, tier: e.target.value }))}><option value="">همه سطح‌ها</option>{Object.entries(TIERS).map(([v, label]) => <option value={v} key={v}>{label}</option>)}</select></label>
      <label className={c.field}>وضعیت همکاری<select value={f.status} onChange={e => setF(p => ({ ...p, status: e.target.value }))}><option value="">همه وضعیت‌ها</option>{Object.entries(STATUS).map(([v, label]) => <option value={v} key={v}>{label}</option>)}</select></label>
      <label className={c.field}>حداقل نصب<input type="number" min={0} value={f.min} onChange={e => setF(p => ({ ...p, min: e.target.value }))} /></label>
      <label className={c.field}>حداقل رول استفاده‌شده<input type="number" min={0} value={f.rolls} onChange={e => setF(p => ({ ...p, rolls: e.target.value }))} /></label>
      <label className={c.field}>حداکثر نرخ شکایت (%)<input type="number" min={0} max={100} value={f.complaints} onChange={e => setF(p => ({ ...p, complaints: e.target.value }))} /></label>
      <label className={c.field}>عضویت از<input type="date" value={f.joinedFrom} onChange={e => setF(p => ({ ...p, joinedFrom: e.target.value }))} /></label>
      <label className={c.field}>عضویت تا<input type="date" value={f.joinedTo} onChange={e => setF(p => ({ ...p, joinedTo: e.target.value }))} /></label>
      <label className={c.field}>مرتب‌سازی<select value={sort} onChange={e => setSort(e.target.value as typeof sort)}><option value="performance">شاخص عملکرد</option><option value="score">امتیاز بیشتر</option><option value="installations">نصب بیشتر</option><option value="rolls">رول بیشتر</option><option value="complaintRate">شکایت کمتر</option><option value="last30">فعالیت ۳۰ روز</option></select></label>
      <label className={c.check}><input type="checkbox" checked={f.active} onChange={e => setF(p => ({ ...p, active: e.target.checked }))} />دارای نصب در ۳۰ روز پایان بازه</label>
      <button className={s.ghost} onClick={() => setF(EMPTY_RANK)}>پاک کردن فیلتر رتبه‌بندی</button>
    </div>
    <p className={c.note}>{n(list.length)} نصاب از {n(data.installers.length)} پرونده؛ انتخاب نام، جزئیات و مقایسه را باز می‌کند. رتبه جدول بر اساس شاخص عملکرد است.</p>
    <div className={c.scroll}><table className={s.table}><thead><tr><th>رتبه</th><th>نصاب</th><th>کشور / شهر</th><th>نصب</th><th>رول</th><th>تأیید</th><th>رد</th><th>درخواست خدمات</th><th>مرجوعی</th><th>شکایت (%)</th><th>۳۰ روز</th><th>شاخص عملکرد</th><th>امتیاز</th><th>سطح</th></tr></thead><tbody>{list.map(x => <tr key={x.phone}><td>{n(data.installers.indexOf(x) + 1)}</td><td><button className={c.textButton} onClick={() => onInstaller(x.phone)}>{x.name}</button><small className={c.phone} dir="ltr">{formatPhone(x.phone)}</small></td><td>{x.country || "—"} / {x.city || "—"}</td><td>{n(x.installations)}</td><td>{n(x.rolls)}</td><td>{n(x.approved)}</td><td>{n(x.rejected)}</td><td>{n(x.claims)}</td><td>{n(x.returns)}</td><td>{n(x.complaintRate)}</td><td>{n(x.last30)}</td><td><b>{n(x.performance)}</b></td><td>{n(x.score)}</td><td><span className={c.tier} data-tier={x.tier}>{TIERS[x.tier]}</span></td></tr>)}</tbody></table></div>
    {!list.length && <p className={s.empty}>نصابی با این شرایط پیدا نشد.</p>}
  </Card>;
}
