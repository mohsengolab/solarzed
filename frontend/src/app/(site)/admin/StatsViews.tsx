"use client";
import dynamic from "next/dynamic";
import type { StatsData } from "@/lib/api";
import { countryFromText, formatPhone } from "@/lib/countries";
import { useAdminFmt } from "./AdminKit";
import { Bars, Card, Change, type Filters, Funnel, Monthly, Spark, type Tab, TIERS, useMonthName } from "./StatsKit";
import type { WidgetKey } from "./StatsPanel";
import StatsInstallers from "./StatsInstallers";
import s from "./admin.module.css";
import c from "./stats.module.css";

function MapLoading() {
  const { t } = useAdminFmt();
  return <p className={s.loading}>{t("Loading map…")}</p>;
}

const StatsMap = dynamic(() => import("./StatsMap"), { ssr: false, loading: () => <MapLoading /> });
type Metric = keyof StatsData["kpis"];
const KPI_CARDS: { key: Metric; label: string; tab: Tab; note: string; percent?: boolean; trend?: keyof StatsData["monthly"][number] }[] = [
  { key: "rollsDelivered", label: "Rolls delivered", tab: "sales", note: "Unique rolls in recorded transfers", trend: "rollsDelivered" },
  { key: "installations", label: "Recorded installs (vehicles)", tab: "installation", note: "Independent of roll count", trend: "installations" },
  { key: "installers", label: "Approved installers", tab: "installers", note: "Current profiles registered by range end" },
  { key: "activeInstallers", label: "Active installers", tab: "installers", note: "30 days ending at range end" },
  { key: "distributors", label: "Non-installer recipients", tab: "sales", note: "Roll recipients in this range" },
  { key: "activeWarranties", label: "Approved warranties", tab: "installation", note: "Current status of installs in period", trend: "activeWarranties" },
  { key: "pendingInstallation", label: "Delivered without install", tab: "sales", note: "Delivered rolls with no install after delivery" },
  { key: "installationRate", label: "Delivery-to-install rate", tab: "sales", note: "Share of delivered rolls installed in period", percent: true },
  { key: "activationRate", label: "Warranty approval rate", tab: "installation", note: "Approved warranties ÷ recorded installs", percent: true },
  { key: "avgRollsPerInstaller", label: "Avg rolls per installer", tab: "installers", note: "Unique rolls used per installer" },
];

export default function StatsViews({ data, tab, widgets, onTab, onMonth, onInstaller, onFilter }: {
  data: StatsData; tab: Tab; widgets: WidgetKey[]; onTab: (tab: Tab) => void; onMonth: (month: string) => void;
  onInstaller: (phone: string) => void; onFilter: (key: keyof Filters, value: string, next?: Tab, extra?: Partial<Filters>) => void;
}) {
  const { t, lang, n: fmtN, date } = useAdminFmt();
  const n = (v: number) => fmtN(v, { maximumFractionDigits: 2 });
  const monthName = useMonthName();
  const countryLabel = (raw: string) => raw === "—" ? raw : (countryFromText(raw)?.names[lang] ?? raw);

  function alertText(a: StatsData["alerts"][number]) {
    if (a.kind === "installerComplaints") return t("Complaint rate for {subject}: {value}%; review performance and service requests.", { subject: a.subject, value: n(a.value) });
    if (a.kind === "pendingReview") return t("{n} installations have been pending review for over 3 days.", { n: n(a.value) });
    if (a.kind === "lowStock") return t("Untouched stock for {subject}: {value} rolls.", { subject: a.subject, value: n(a.value) });
    if (a.kind === "installDrop") return t("Install drop in full month {month} vs prior month: {value}%.", { month: monthName(a.subject), value: n(a.value) });
    if (a.kind === "modelDrop") return t("Delivery drop for {subject} in latest full month vs prior month: {value}%.", { subject: a.subject, value: n(a.value) });
    if (a.kind === "distributorDrop") return t("Activity drop for {subject} in the last 30 days vs prior 30 days: {value}%.", { subject: a.subject, value: n(a.value) });
    if (a.kind === "withoutWarranty") return t("In {month}, {value}% of installs stayed without warranty (rejected by counter); higher than prior month.", { month: monthName(a.subject), value: n(a.value) });
    if (a.kind === "duplicateVin") return t("{n} VINs are registered more than once for the same film type; please review.", { n: n(a.value) });
    if (a.kind === "delayedInstallation") return t("{n} rolls were delivered over 30 days ago with no install by range end.", { n: n(a.value) });
    return a.subject;
  }

  const tiles = (metrics: [Metric, string][]) => <div className={c.kpis}>{metrics.map(([key, label]) => <div className={c.kpi} key={key}><span>{t(label)}</span><b>{n(data.kpis[key])}</b><Change current={data.kpis[key]} previous={data.comparison.kpis[key]} percent={key === "installationRate"} /></div>)}</div>;
  if (tab === "overview") return <>
    <div className={c.kpis}>{KPI_CARDS.map(x => <button type="button" key={x.key} className={c.kpi} onClick={() => onTab(x.tab)}>
      <span>{t(x.label)}</span><b>{n(data.kpis[x.key])}{x.percent ? "%" : ""}</b><Change current={data.kpis[x.key]} previous={data.comparison.kpis[x.key]} percent={x.percent} />
      <small>{t(x.note)}</small>{x.trend && <Spark label={t("Trend for {label}", { label: t(x.label) })} values={data.monthly.map(r => Number(r[x.trend!]))} />}
    </button>)}
      <div className={c.kpi + " " + c.unavailable}><span>{t("Revenue / sales amount")}</span><b>{t("Not recorded")}</b><small>{t("Pricing, sales invoices and payment status are not in the data model.")}</small></div>
      <div className={c.kpi + " " + c.unavailable}><span>{t("Customer satisfaction")}</span><b>{t("Not recorded")}</b><small>{t("Requires real customer surveys; placeholder scores are not shown.")}</small></div>
    </div>
    {widgets.map(w => <div key={w}>
      {w === "monthly" && <Monthly data={data} onMonth={onMonth} />}
      {w === "funnel" && <Funnel data={data} />}
      {w === "products" && <Card title={t("Most-installed products")} action={<button className={s.ghost} onClick={() => onTab("installation")}>{t("All products")}</button>}><Bars rows={data.byModel.filter(m => m.installations > 0).slice(0, 8).map(m => ({ label: m.model + " · " + (m.brand || ""), value: m.installations, sub: t("{delivered} rolls delivered · {meters} m used", { delivered: n(m.delivered), meters: n(m.meters) }), onClick: () => onFilter("model", m.model, "installation") }))} unit={t("vehicles")} /></Card>}
      {w === "installers" && <Card title={t("Top installers")} action={<button className={s.ghost} onClick={() => onTab("installers")}>{t("Ranking & comparison")}</button>}><Bars rows={data.installers.slice(0, 5).map(i => ({ label: i.name, value: i.installations, sub: t("{score} pts · {tier}", { score: n(i.score), tier: t(TIERS[i.tier] ?? i.tier) }), onClick: () => onInstaller(i.phone) }))} unit={t("installs")} /></Card>}
      {w === "geo" && <Card title={t("Markets by country")} action={<button className={s.ghost} onClick={() => onTab("geo")}>{t("Map & cities")}</button>}><Bars rows={data.byCountry.map(x => ({ label: countryLabel(x.country), value: x.installations, sub: t("{delivered} rolls delivered · {installers} active installers", { delivered: n(x.delivered), installers: n(x.installers) }), onClick: x.country === "—" ? undefined : () => onFilter("country", x.country, "geo") }))} unit={t("installs")} /></Card>}
      {w === "activity" && <div className={c.twoColumns}>
        <Card title={t("Management alerts ({n})", { n: n(data.alerts.length) })}><ul className={c.alerts}>{data.alerts.map((a, i) => <li key={i}>{alertText(a)}</li>)}</ul>{!data.alerts.length && <p className={s.empty}>{t("No alerts for these filters.")}</p>}</Card>
        <Card title={t("Latest events in this range")}><ol className={c.activity}>{data.activity.slice(0, 10).map((a, i) => <li key={a.reference + "-" + i}><b>{a.kind === "delivery" ? t("Roll delivery") : t("Install recorded")} · {a.subject}</b><span>{a.detail}</span><small>{date(a.at)} · <bdi>{a.reference}</bdi></small></li>)}</ol>{!data.activity.length && <p className={s.empty}>{t("No events recorded.")}</p>}</Card>
      </div>}
    </div>)}
  </>;
  if (tab === "sales") return <>
    <div className={c.notice}><b>{t("Distribution basis: actual roll deliveries")}</b><p>{t("A transfer record alone is not a sales invoice or payment. Each roll counts once in the period total; re-deliveries to different recipients increase the event count.")}</p></div>
    {tiles([["rollsDelivered", "Unique rolls delivered"], ["deliveryOrders", "Delivery batches"], ["transferEvents", "Transfer events"], ["pendingInstallation", "No install in period"], ["installationRate", "Conversion rate (%)"], ["newCustomers", "New install customers"]])}
    <Monthly data={data} onMonth={onMonth} />
    <Card title={t("Distribution by product")}><Bars rows={data.byModel.filter(x => x.delivered > 0).map(x => ({ label: x.model + " · " + (x.brand || ""), value: x.delivered, onClick: () => onFilter("model", x.model) }))} unit={t("rolls")} /></Card>
    <Card title={t("Recipients & distributors")}><p className={c.note}>{t("Recipient type comes from current partner status; non-installer recipients are not necessarily official distributors. A roll shared between multiple recipients is counted in each row.")}</p><div className={c.scroll}><table className={s.table}><thead><tr><th>{t("Recipient")}</th><th>{t("Type")}</th><th>{t("City")}</th><th>{t("Rolls delivered")}</th><th>{t("Batches")}</th><th>{t("Linked installs")}</th><th>{t("Current rolls")}</th><th>{t("Last delivery")}</th></tr></thead><tbody>{data.distributors.map(x => <tr key={x.phone}><td><button className={c.textButton} onClick={() => onFilter("distributor", x.phone)}>{x.name || formatPhone(x.phone)}</button></td><td>{x.kind === "installer" ? t("Installer") : t("Non-installer recipient")}</td><td>{countryLabel(x.country)} / {x.city}</td><td>{n(x.rolls)}</td><td>{n(x.orders)}</td><td>{n(x.installations)}</td><td>{n(x.currentRolls)}</td><td>{date(x.lastDelivery)}</td></tr>)}</tbody></table></div>{!data.distributors.length && <p className={s.empty}>{t("No deliveries recorded in this period.")}</p>}</Card>
    <Card title={t("Financial & sales channel data")}><p>{t("Sales amount, average price, monthly revenue, payments and direct/online sales channels are not currently recorded in the system. These metrics will become available once order and sales data are connected.")}</p></Card>
  </>;
  if (tab === "installation") return <>
    {tiles([["installations", "Vehicle installs"], ["activeWarranties", "Approved"], ["pendingWarranties", "Pending review"], ["rejectedWarranties", "Rejected by counter"], ["rollsUsed", "Unique rolls used"], ["metersUsed", "Meters used"], ["avgMetersPerVehicle", "Avg meters per vehicle"], ["avgInstallsPerInstaller", "Avg installs per installer"], ["openClaims", "Linked open service requests"], ["returns", "Returns due to installation"]])}
    <p className={c.note}>{t("“Rolls used” does not mean fully consumed. Average meters is calculated only from installs with positive length. Rejected warranty does not cancel the installation.")}</p>
    <Monthly data={data} onMonth={onMonth} installationsOnly />
    <div className={c.twoColumns}><Card title={t("Installs by product model")}><Bars rows={data.byModel.filter(x => x.installations > 0).map(x => ({ label: x.model + " · " + (x.brand || ""), value: x.installations, sub: t("{rolls} rolls · {meters} m", { rolls: n(x.rolls), meters: n(x.meters) }), onClick: () => onFilter("model", x.model) }))} unit={t("installs")} /></Card>
    <Card title={t("Film usage per vehicle")}><Bars rows={data.usage.map(x => ({ label: x.band, value: x.vehicles }))} unit={t("vehicles")} /><p className={c.note}>{t("{n} installs without valid length are excluded from usage bands.", { n: n(data.dataQuality.missingMeters) })}</p></Card></div>
    <div className={c.twoColumns}><Card title={t("Vehicle make")}><Bars rows={data.byMake.map(x => ({ label: x.make, value: x.installations, onClick: x.make === "—" ? undefined : () => onFilter("make", x.make) }))} unit={t("installs")} /></Card><Card title={t("Vehicle model")}><Bars rows={data.byVehicle.map(x => ({ label: x.make + " " + x.model, value: x.installations, sub: t("{meters} m used", { meters: n(x.meters) }), onClick: () => onFilter("vehicleModel", x.model, undefined, { make: x.make }) }))} unit={t("installs")} /></Card></div>
  </>;
  if (tab === "installers") return <StatsInstallers data={data} onInstaller={onInstaller} />;
  if (tab === "geo") return <>
    <Card title={t("Sales & installation map")}><p className={c.note}>{t("{mapped} of {total} installer profiles have coordinates. Each city dot averages its partners' locations; cities without coordinates appear in the table only. Revenue is not recorded so coloring by revenue is unavailable.", { mapped: n(data.dataQuality.mappedInstallers), total: n(data.installers.length) })}</p><StatsMap installers={data.installers} cities={data.byCity} onSelect={onInstaller} onCity={(city, country) => onFilter("city", city, undefined, { country })} /></Card>
    <div className={c.twoColumns}><Card title={t("Installs & distribution by country")}><Bars rows={data.byCountry.map(x => ({ label: countryLabel(x.country), value: x.installations, sub: t("{delivered} rolls delivered · {installers} installers · {meters} m", { delivered: n(x.delivered), installers: n(x.installers), meters: n(x.meters) }), onClick: x.country === "—" ? undefined : () => onFilter("country", x.country) }))} unit={t("installs")} /></Card>
    <Card title={t("Cities")}><div className={c.scroll}><table className={s.table}><thead><tr><th>{t("Country / city")}</th><th>{t("Rolls delivered")}</th><th>{t("Vehicles")}</th><th>{t("Installers")}</th><th>{t("Non-installer recipients")}</th><th>{t("Install growth")}</th><th>{t("Meters")}</th></tr></thead><tbody>{data.byCity.map(x => <tr key={x.country + "-" + x.city}><td>{x.city !== "—" ? <button className={c.textButton} onClick={() => onFilter("city", x.city, undefined, { country: x.country })}>{countryLabel(x.country)} / {x.city}</button> : `${countryLabel(x.country)} / ${x.city}`}</td><td>{n(x.delivered)}</td><td>{n(x.installations)}</td><td>{n(x.installers)}</td><td>{n(x.distributors)}</td><td>{x.growth == null ? "—" : `${x.growth > 0 ? "+" : ""}${n(x.growth)}%`}</td><td>{n(x.meters)}</td></tr>)}</tbody></table></div>{!data.byCity.length && <p className={s.empty}>{t("No geographic data in this range.")}</p>}</Card></div>
  </>;
  return <>
    <div className={c.kpis}>{[["Untouched in warehouse", data.kpis.rollsInStock], ["With partner, unused", data.kpis.rollsWithPartners], ["Partially used rolls", data.inventory.partlyUsed], ["Held by internal staff", data.inventory.heldByStaff], ["Known remaining meters", data.inventory.remainingMeters], ["Unknown remaining length", data.inventory.unknownLengths], ["Voided rolls", data.inventory.voidRolls]].map(([label, value]) => <div className={c.kpi} key={String(label)}><span>{t(String(label))}</span><b>{n(Number(value))}</b><small>{t("Current stock with roll and location filters")}</small></div>)}</div>
    <Card title={t("Stock & usage per product")}><p className={c.note}>{t("Unknown length is not assumed to be zero; “Known remaining” sums only rolls with recorded lengths.")}</p><div className={c.scroll}><table className={s.table}><thead><tr><th>{t("Product")}</th><th>{t("Warehouse")}</th><th>{t("Untouched with partner")}</th><th>{t("Rolls installed")}</th><th>{t("Vehicles")}</th><th>{t("Meters used")}</th><th>{t("Meters left")}</th><th>{t("Unknown length")}</th></tr></thead><tbody>{data.byModel.map(x => <tr key={x.model}><td><button className={c.textButton} onClick={() => onFilter("model", x.model)}>{x.model} · {x.brand}</button></td><td>{n(x.inStock)}</td><td>{n(x.withPartners)}</td><td>{n(x.rolls)}</td><td>{n(x.installations)}</td><td>{n(x.meters)}</td><td>{n(x.remainingMeters)}</td><td>{n(x.unknownLengths)}</td></tr>)}</tbody></table></div></Card>
    <Card title={t("Data quality & future metrics")}><ul className={c.quality}><li>{t("Installs without valid length:")} <b>{n(data.dataQuality.missingMeters)}</b></li><li>{t("Installs without linked roll:")} <b>{n(data.dataQuality.missingRoll)}</b></li><li>{t("Installs without installer number:")} <b>{n(data.dataQuality.missingInstaller)}</b></li></ul><p>{t("Revenue, selling price, payment status, marketing channels and training certificates are not in the current model. Role controls and roll, customer, warranty and warehouse management are available from the main panel menu.")}</p></Card>
  </>;
}
