"use client";
import { useState } from "react";
import type { StatsData } from "@/lib/api";
import { countryFromText, formatPhone } from "@/lib/countries";
import { downloadExcel, useAdminFmt } from "./AdminKit";
import { Card, STATUS, TIERS } from "./StatsKit";
import s from "./admin.module.css";
import c from "./stats.module.css";

const EMPTY_RANK = { search: "", tier: "", status: "", min: "", rolls: "", complaints: "", active: false, joinedFrom: "", joinedTo: "" };
export default function StatsInstallers({ data, onInstaller }: { data: StatsData; onInstaller: (phone: string) => void }) {
  const { t, lang, n: fmtN, rtl } = useAdminFmt();
  const n = (v: number) => fmtN(v, { maximumFractionDigits: 2 });
  const countryLabel = (raw?: string | null) => raw ? (countryFromText(raw)?.names[lang] ?? raw) : "—";
  const [f, setF] = useState(EMPTY_RANK);
  const [sort, setSort] = useState<"performance" | "score" | "installations" | "complaintRate" | "rolls" | "last30">("performance");
  const list = data.installers.filter(i =>
    (!f.search || (i.name + " " + i.phone + " " + (i.city || "")).toLocaleLowerCase().includes(f.search.toLocaleLowerCase()))
    && (!f.tier || i.tier === f.tier) && (!f.status || i.status === f.status) && (!f.min || i.installations >= Number(f.min))
    && (!f.rolls || i.rolls >= Number(f.rolls)) && (!f.complaints || i.complaintRate <= Number(f.complaints)) && (!f.active || i.last30 > 0)
    && (!f.joinedFrom || Boolean(i.joinedAt && i.joinedAt.slice(0, 10) >= f.joinedFrom)) && (!f.joinedTo || Boolean(i.joinedAt && i.joinedAt.slice(0, 10) <= f.joinedTo)))
    .sort((a, b) => sort === "complaintRate" ? a[sort] - b[sort] : b[sort] - a[sort]);
  function exportRows() {
    downloadExcel("solarzed-installer-ranking-" + data.range.to, list.map(i => ({ ...i, tier: t(TIERS[i.tier] ?? i.tier), country: countryLabel(i.country), from: data.range.from, to: data.range.to, filters: JSON.stringify(f), scoreRank: data.installers.indexOf(i) + 1 })),
      [["scoreRank", t("Score rank")], ["name", t("Installer")], ["phone", t("Mobile")], ["country", t("Country")], ["city", t("City")], ["installations", t("Installs")], ["rolls", t("Rolls")], ["customers", t("Customers")], ["approved", t("Approved")], ["rejected", t("Rejected")], ["pending", t("Pending")], ["claims", t("Service requests")], ["returns", t("Returns")], ["complaintRate", t("Complaint rate (%)")], ["approvalRate", t("Approval rate (%)")], ["meters", t("Meters")], ["last30", t("30 days")], ["performance", t("Performance index")], ["score", t("Score")], ["tier", t("Tier")], ["from", t("From date")], ["to", t("To date")], ["filters", t("Ranking filters")]], rtl);
  }
  return <Card title={t("Installer ranking & performance")} action={<button className={s.ghost} disabled={!list.length} onClick={exportRows}>{t("Export filtered ranking (Excel)")}</button>}>
    <p className={c.note}>{t("Ranking uses the performance index (0–100):")} {[["volume", "Successful installs vs top installer"], ["satisfaction", "Customer satisfaction"], ["quality", "Install quality (no returns)"], ["registration", "Accurate warranty registration"], ["activity", "Consistent monthly activity"]].map(([key, label]) => `${t(label)} ${n(data.rules.weights?.[key] ?? 0)}%`).join(", ")}. {t("If an installer has no customer ratings yet, satisfaction weight is omitted and the rest are rescaled to 100%.")}</p>
    <p className={c.note}>{t("Points and tier (installer motivation): +{approved} per approval; −{rejected} per rejection; −{ret} per accepted installation-cause return; +{roll} per roll purchased; +{month} per active install month; plus customer stars. Complaint rate is based on installs with at least one service request.", { approved: n(data.rules.perApproved), rejected: n(Math.abs(data.rules.perRejected)), ret: n(Math.abs(data.rules.perReturn)), roll: n(data.rules.perRoll), month: n(data.rules.perActiveMonth) })}</p>
    <p className={c.note}>{t("Tier thresholds:")} {Object.entries(data.rules.tiers).map(([tier, value]) => `${t(TIERS[tier] || tier)}: ${n(value)}`).join(" · ")}</p>
    <div className={c.filters + " " + c.noPrint}>
      <label className={c.field}>{t("Search installer")}<input type="search" value={f.search} onChange={e => setF(p => ({ ...p, search: e.target.value }))} /></label>
      <label className={c.field}>{t("Installer tier")}<select value={f.tier} onChange={e => setF(p => ({ ...p, tier: e.target.value }))}><option value="">{t("All tiers")}</option>{Object.entries(TIERS).map(([v, label]) => <option value={v} key={v}>{t(label)}</option>)}</select></label>
      <label className={c.field}>{t("Partner status")}<select value={f.status} onChange={e => setF(p => ({ ...p, status: e.target.value }))}><option value="">{t("All statuses")}</option>{Object.entries(STATUS).map(([v, label]) => <option value={v} key={v}>{t(label)}</option>)}</select></label>
      <label className={c.field}>{t("Min installs")}<input type="number" min={0} value={f.min} onChange={e => setF(p => ({ ...p, min: e.target.value }))} /></label>
      <label className={c.field}>{t("Min rolls used")}<input type="number" min={0} value={f.rolls} onChange={e => setF(p => ({ ...p, rolls: e.target.value }))} /></label>
      <label className={c.field}>{t("Max complaint rate (%)")}<input type="number" min={0} max={100} value={f.complaints} onChange={e => setF(p => ({ ...p, complaints: e.target.value }))} /></label>
      <label className={c.field}>{t("Joined from")}<input type="date" value={f.joinedFrom} onChange={e => setF(p => ({ ...p, joinedFrom: e.target.value }))} /></label>
      <label className={c.field}>{t("Joined to")}<input type="date" value={f.joinedTo} onChange={e => setF(p => ({ ...p, joinedTo: e.target.value }))} /></label>
      <label className={c.field}>{t("Sort")}<select value={sort} onChange={e => setSort(e.target.value as typeof sort)}><option value="performance">{t("Performance index")}</option><option value="score">{t("Highest score")}</option><option value="installations">{t("Most installs")}</option><option value="rolls">{t("Most rolls")}</option><option value="complaintRate">{t("Lowest complaints")}</option><option value="last30">{t("30-day activity")}</option></select></label>
      <label className={c.check}><input type="checkbox" checked={f.active} onChange={e => setF(p => ({ ...p, active: e.target.checked }))} />{t("Active in last 30 days of range")}</label>
      <button className={s.ghost} onClick={() => setF(EMPTY_RANK)}>{t("Clear ranking filters")}</button>
    </div>
    <p className={c.note}>{t("{shown} of {total} installer profiles; click a name to open details and comparison. Table rank follows the performance index.", { shown: n(list.length), total: n(data.installers.length) })}</p>
    <div className={c.scroll}><table className={s.table}><thead><tr><th>{t("Rank")}</th><th>{t("Installer")}</th><th>{t("Country / city")}</th><th>{t("Installs")}</th><th>{t("Rolls")}</th><th>{t("Approved")}</th><th>{t("Rejected")}</th><th>{t("Service requests")}</th><th>{t("Returns")}</th><th>{t("Complaints (%)")}</th><th>{t("30 days")}</th><th>{t("Performance index")}</th><th>{t("Score")}</th><th>{t("Tier")}</th></tr></thead><tbody>{list.map(x => <tr key={x.phone}><td>{n(data.installers.indexOf(x) + 1)}</td><td><button className={c.textButton} onClick={() => onInstaller(x.phone)}>{x.name}</button><small className={c.phone} dir="ltr">{formatPhone(x.phone)}</small></td><td>{countryLabel(x.country)} / {x.city || "—"}</td><td>{n(x.installations)}</td><td>{n(x.rolls)}</td><td>{n(x.approved)}</td><td>{n(x.rejected)}</td><td>{n(x.claims)}</td><td>{n(x.returns)}</td><td>{n(x.complaintRate)}</td><td>{n(x.last30)}</td><td><b>{n(x.performance)}</b></td><td>{n(x.score)}</td><td><span className={c.tier} data-tier={x.tier}>{t(TIERS[x.tier] ?? x.tier)}</span></td></tr>)}</tbody></table></div>
    {!list.length && <p className={s.empty}>{t("No installers match these criteria.")}</p>}
  </Card>;
}
