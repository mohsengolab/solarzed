"use client";
import dynamic from "next/dynamic";
import type { StatsData } from "@/lib/api";
import { formatPhone } from "@/lib/countries";
import { Bars, Card, Change, date, type Filters, Funnel, monthName, Monthly, n, Spark, type Tab, TIERS } from "./StatsKit";
import StatsInstallers from "./StatsInstallers";
import s from "./admin.module.css";
import c from "./stats.module.css";

const StatsMap = dynamic(() => import("./StatsMap"), { ssr: false, loading: () => <p className={s.loading}>در حال بارگذاری نقشه…</p> });
type Metric = keyof StatsData["kpis"];
const KPI_CARDS: { key: Metric; label: string; tab: Tab; note: string; percent?: boolean; trend?: keyof StatsData["monthly"][number] }[] = [
  { key: "rollsDelivered", label: "رول تحویل‌شده", tab: "sales", note: "رول یکتا در تحویل‌های ثبت‌شده", trend: "rollsDelivered" },
  { key: "installations", label: "نصب ثبت‌شده (خودرو)", tab: "installation", note: "مستقل از تعداد رول‌ها", trend: "installations" },
  { key: "installers", label: "نصابان تأییدشده", tab: "installers", note: "پرونده فعلی ثبت‌شده تا پایان بازه" },
  { key: "activeInstallers", label: "نصابان دارای فعالیت", tab: "installers", note: "۳۰ روز منتهی به پایان بازه" },
  { key: "distributors", label: "گیرندگان غیرنصاب", tab: "sales", note: "گیرندگان رول در همین بازه" },
  { key: "activeWarranties", label: "گارانتی تأییدشده", tab: "installation", note: "وضعیت فعلی نصب‌های این دوره", trend: "activeWarranties" },
  { key: "pendingInstallation", label: "تحویل بدون نصب در دوره", tab: "sales", note: "رول تحویل‌شده بدون نصب پس از تحویل" },
  { key: "installationRate", label: "تبدیل تحویل به نصب", tab: "sales", note: "درصد رول‌های تحویلی که در دوره نصب دارند", percent: true },
  { key: "activationRate", label: "نرخ تأیید گارانتی", tab: "installation", note: "گارانتی تأییدشده ÷ نصب ثبت‌شده", percent: true },
  { key: "avgRollsPerInstaller", label: "میانگین رول هر نصاب", tab: "installers", note: "رول یکتای استفاده‌شده برای هر نصاب" },
];
function alertText(a: StatsData["alerts"][number]) {
  if (a.kind === "installerComplaints") return "نرخ شکایت " + a.subject + ": " + n(a.value) + "٪؛ عملکرد و درخواست‌های خدمات بررسی شود.";
  if (a.kind === "pendingReview") return n(a.value) + " نصب بیش از ۳ روز در انتظار بررسی است.";
  if (a.kind === "lowStock") return "موجودی دست‌نخورده " + a.subject + ": " + n(a.value) + " رول.";
  if (a.kind === "installDrop") return "افت نصب در ماه کامل " + monthName(a.subject) + " نسبت به ماه قبل: " + n(a.value) + "٪.";
  if (a.kind === "modelDrop") return "افت تحویل رول " + a.subject + " در آخرین ماه کامل نسبت به ماه قبل: " + n(a.value) + "٪.";
  if (a.kind === "distributorDrop") return "کاهش فعالیت " + a.subject + " در ۳۰ روز اخیر نسبت به ۳۰ روز قبل: " + n(a.value) + "٪.";
  if (a.kind === "withoutWarranty") return "در ماه " + monthName(a.subject) + "، " + n(a.value) + "٪ نصب‌ها بدون گارانتی (رد شده توسط کانتر) ماندند؛ بیشتر از ماه قبل.";
  if (a.kind === "duplicateVin") return n(a.value) + " شماره شاسی (VIN) بیش از یک‌بار برای یک نوع فیلم ثبت شده است؛ بررسی شود.";
  if (a.kind === "delayedInstallation") return n(a.value) + " رول بیش از ۳۰ روز از تحویلشان گذشته و تا پایان بازه نصبی ندارند.";
  return a.subject;
}
export default function StatsViews({ data, tab, widgets, onTab, onMonth, onInstaller, onFilter }: {
  data: StatsData; tab: Tab; widgets: string[]; onTab: (t: Tab) => void; onMonth: (month: string) => void;
  onInstaller: (phone: string) => void; onFilter: (key: keyof Filters, value: string, next?: Tab, extra?: Partial<Filters>) => void;
}) {
  const tiles = (metrics: [Metric, string][]) => <div className={c.kpis}>{metrics.map(([key, label]) => <div className={c.kpi} key={key}><span>{label}</span><b>{n(data.kpis[key])}</b><Change current={data.kpis[key]} previous={data.comparison.kpis[key]} percent={key === "installationRate"} /></div>)}</div>;
  if (tab === "overview") return <>
    <div className={c.kpis}>{KPI_CARDS.map(x => <button type="button" key={x.key} className={c.kpi} onClick={() => onTab(x.tab)}>
      <span>{x.label}</span><b>{n(data.kpis[x.key])}{x.percent ? "٪" : ""}</b><Change current={data.kpis[x.key]} previous={data.comparison.kpis[x.key]} percent={x.percent} />
      <small>{x.note}</small>{x.trend && <Spark label={"روند " + x.label} values={data.monthly.map(r => Number(r[x.trend!]))} />}
    </button>)}
      <div className={c.kpi + " " + c.unavailable}><span>درآمد / مبلغ فروش</span><b>ثبت نمی‌شود</b><small>قیمت، فاکتور فروش و وضعیت پرداخت در مدل داده موجود نیست.</small></div>
      <div className={c.kpi + " " + c.unavailable}><span>رضایت مشتری</span><b>ثبت نمی‌شود</b><small>نیازمند نظرسنجی واقعی مشتری؛ امتیاز فرضی نمایش داده نمی‌شود.</small></div>
    </div>
    {widgets.map(w => <div key={w}>
      {w === "روند ماهانه" && <Monthly data={data} onMonth={onMonth} />}
      {w === "چرخه رول" && <Funnel data={data} />}
      {w === "محصولات" && <Card title="محصولات پرنصب" action={<button className={s.ghost} onClick={() => onTab("installation")}>همه محصولات</button>}><Bars rows={data.byModel.filter(m => m.installations > 0).slice(0, 8).map(m => ({ label: m.model + " · " + (m.brand || ""), value: m.installations, sub: n(m.delivered) + " رول تحویل · " + n(m.meters) + " متر مصرف", onClick: () => onFilter("model", m.model, "installation") }))} unit="خودرو" /></Card>}
      {w === "نصابان برتر" && <Card title="نصابان برتر" action={<button className={s.ghost} onClick={() => onTab("installers")}>رتبه‌بندی و مقایسه</button>}><Bars rows={data.installers.slice(0, 5).map(i => ({ label: i.name, value: i.installations, sub: n(i.score) + " امتیاز · " + TIERS[i.tier], onClick: () => onInstaller(i.phone) }))} unit="نصب" /></Card>}
      {w === "جغرافیا" && <Card title="بازارها بر اساس کشور" action={<button className={s.ghost} onClick={() => onTab("geo")}>نقشه و شهرها</button>}><Bars rows={data.byCountry.map(x => ({ label: x.country, value: x.installations, sub: n(x.delivered) + " رول تحویل · " + n(x.installers) + " نصاب دارای نصب", onClick: x.country === "—" ? undefined : () => onFilter("country", x.country, "geo") }))} unit="نصب" /></Card>}
      {w === "فعالیت‌ها" && <div className={c.twoColumns}>
        <Card title={"هشدارهای مدیریتی (" + n(data.alerts.length) + ")"}><ul className={c.alerts}>{data.alerts.map((a, i) => <li key={i}>{alertText(a)}</li>)}</ul>{!data.alerts.length && <p className={s.empty}>هشداری برای این فیلترها ثبت نشده است.</p>}</Card>
        <Card title="آخرین رویدادهای این بازه"><ol className={c.activity}>{data.activity.slice(0, 10).map((a, i) => <li key={a.reference + "-" + i}><b>{a.kind === "delivery" ? "تحویل رول" : "ثبت نصب"} · {a.subject}</b><span>{a.detail}</span><small>{date(a.at)} · <bdi>{a.reference}</bdi></small></li>)}</ol>{!data.activity.length && <p className={s.empty}>رویدادی وجود ندارد.</p>}</Card>
      </div>}
    </div>)}
  </>;
  if (tab === "sales") return <>
    <div className={c.notice}><b>مبنای آمار توزیع: تحویل واقعی رول</b><p>ثبت انتقال، به‌تنهایی سند فروش یا پرداخت نیست. هر رول در جمع دوره یک‌بار شمرده می‌شود؛ تحویل مجدد به افراد مختلف، تعداد رویدادها را افزایش می‌دهد.</p></div>
    {tiles([["rollsDelivered", "رول یکتای تحویل‌شده"], ["deliveryOrders", "نوبت تحویل (بچ انتقال)"], ["transferEvents", "رویداد تحویل"], ["pendingInstallation", "بدون نصب در همین دوره"], ["installationRate", "نرخ تبدیل (%)"], ["newCustomers", "مشتریان جدید نصب"]])}
    <Monthly data={data} onMonth={onMonth} />
    <Card title="توزیع بر اساس محصول"><Bars rows={data.byModel.filter(x => x.delivered > 0).map(x => ({ label: x.model + " · " + (x.brand || ""), value: x.delivered, onClick: () => onFilter("model", x.model) }))} unit="رول" /></Card>
    <Card title="گیرندگان و نمایندگان"><p className={c.note}>نوع گیرنده از وضعیت فعلی همکاری مشخص می‌شود؛ گیرنده غیرنصاب الزاماً نماینده رسمی نیست. رول مشترک میان چند گیرنده در مجموع ردیف‌ها تکرار می‌شود.</p><div className={c.scroll}><table className={s.table}><thead><tr><th>گیرنده</th><th>نوع</th><th>شهر</th><th>رول تحویل</th><th>نوبت</th><th>نصب مرتبط</th><th>رول فعلی</th><th>آخرین تحویل</th></tr></thead><tbody>{data.distributors.map(x => <tr key={x.phone}><td><button className={c.textButton} onClick={() => onFilter("distributor", x.phone)}>{x.name || formatPhone(x.phone)}</button></td><td>{x.kind === "installer" ? "نصاب" : "گیرنده غیرنصاب"}</td><td>{x.country} / {x.city}</td><td>{n(x.rolls)}</td><td>{n(x.orders)}</td><td>{n(x.installations)}</td><td>{n(x.currentRolls)}</td><td>{date(x.lastDelivery)}</td></tr>)}</tbody></table></div>{!data.distributors.length && <p className={s.empty}>تحویل واقعی در این دوره ثبت نشده است.</p>}</Card>
    <Card title="اطلاعات مالی و کانال فروش"><p>مبلغ فروش، متوسط قیمت، درآمد ماهانه، پرداخت و کانال فروش مستقیم/آنلاین در سیستم فعلی ثبت نمی‌شوند. این شاخص‌ها پس از اتصال اطلاعات سفارش و فروش قابل محاسبه خواهند بود.</p></Card>
  </>;
  if (tab === "installation") return <>
    {tiles([["installations", "نصب خودرو"], ["activeWarranties", "تأییدشده"], ["pendingWarranties", "در انتظار بررسی"], ["rejectedWarranties", "رد شده توسط کانتر"], ["rollsUsed", "رول یکتای استفاده‌شده"], ["metersUsed", "متراژ مصرفی"], ["avgMetersPerVehicle", "میانگین متر هر خودرو"], ["avgInstallsPerInstaller", "میانگین نصب هر نصاب"], ["openClaims", "درخواست‌های خدمات باز مرتبط"], ["returns", "مرجوعی با علت نصب"]])}
    <p className={c.note}>«رول استفاده‌شده» به معنی اتمام کامل رول نیست. میانگین متراژ فقط از نصب‌های دارای متراژ مثبت محاسبه می‌شود. رد گارانتی، معادل لغو نصب نیست.</p>
    <Monthly data={data} onMonth={onMonth} installationsOnly />
    <div className={c.twoColumns}><Card title="نصب بر اساس مدل محصول"><Bars rows={data.byModel.filter(x => x.installations > 0).map(x => ({ label: x.model + " · " + (x.brand || ""), value: x.installations, sub: n(x.rolls) + " رول · " + n(x.meters) + " متر", onClick: () => onFilter("model", x.model) }))} unit="نصب" /></Card>
    <Card title="مصرف فیلم برای هر خودرو"><Bars rows={data.usage.map(x => ({ label: x.band, value: x.vehicles }))} unit="خودرو" /><p className={c.note}>{n(data.dataQuality.missingMeters)} نصب بدون متراژ معتبر، خارج از دسته‌بندی مصرف است.</p></Card></div>
    <div className={c.twoColumns}><Card title="برند خودرو"><Bars rows={data.byMake.map(x => ({ label: x.make, value: x.installations, onClick: x.make === "—" ? undefined : () => onFilter("make", x.make) }))} unit="نصب" /></Card><Card title="مدل خودرو"><Bars rows={data.byVehicle.map(x => ({ label: x.make + " " + x.model, value: x.installations, sub: n(x.meters) + " متر مصرف", onClick: () => onFilter("vehicleModel", x.model, undefined, { make: x.make }) }))} unit="نصب" /></Card></div>
  </>;
  if (tab === "installers") return <StatsInstallers data={data} onInstaller={onInstaller} />;
  if (tab === "geo") return <>
    <Card title="نقشه فروش و نصب"><p className={c.note}>{n(data.dataQuality.mappedInstallers)} پرونده نصاب از {n(data.installers.length)} دارای مختصات است. نقطه هر شهر میانگین محل همکاران همان شهر است؛ شهرهای بدون مختصات فقط در جدول می‌آیند. درآمد ثبت نمی‌شود و رنگ‌بندی بر اساس آن ممکن نیست.</p><StatsMap installers={data.installers} cities={data.byCity} onSelect={onInstaller} onCity={(city, country) => onFilter("city", city, undefined, { country })} /></Card>
    <div className={c.twoColumns}><Card title="نصب و توزیع بر اساس کشور"><Bars rows={data.byCountry.map(x => ({ label: x.country, value: x.installations, sub: n(x.delivered) + " رول تحویل · " + n(x.installers) + " نصاب · " + n(x.meters) + " متر", onClick: x.country === "—" ? undefined : () => onFilter("country", x.country) }))} unit="نصب" /></Card>
    <Card title="شهرها"><div className={c.scroll}><table className={s.table}><thead><tr><th>کشور / شهر</th><th>رول تحویل</th><th>خودرو</th><th>نصاب</th><th>گیرنده غیرنصاب</th><th>رشد نصب</th><th>متراژ</th></tr></thead><tbody>{data.byCity.map(x => <tr key={x.country + "-" + x.city}><td>{x.city !== "—" ? <button className={c.textButton} onClick={() => onFilter("city", x.city, undefined, { country: x.country })}>{x.country} / {x.city}</button> : x.country + " / " + x.city}</td><td>{n(x.delivered)}</td><td>{n(x.installations)}</td><td>{n(x.installers)}</td><td>{n(x.distributors)}</td><td>{x.growth == null ? "—" : (x.growth > 0 ? "+" : "") + n(x.growth) + "٪"}</td><td>{n(x.meters)}</td></tr>)}</tbody></table></div>{!data.byCity.length && <p className={s.empty}>داده جغرافیایی در این بازه وجود ندارد.</p>}</Card></div>
  </>;
  return <>
    <div className={c.kpis}>{[["انبار دست‌نخورده", data.kpis.rollsInStock], ["نزد همکار، بدون مصرف", data.kpis.rollsWithPartners], ["رول با مصرف جزئی", data.inventory.partlyUsed], ["رول نزد کارکنان داخلی", data.inventory.heldByStaff], ["متراژ باقیمانده شناخته‌شده", data.inventory.remainingMeters], ["طول باقیمانده نامشخص", data.inventory.unknownLengths], ["رول باطل‌شده", data.inventory.voidRolls]].map(([label, value]) => <div className={c.kpi} key={label}><span>{label}</span><b>{n(Number(value))}</b><small>موجودی فعلی با فیلترهای رول و محل</small></div>)}</div>
    <Card title="موجودی و مصرف هر محصول"><p className={c.note}>طول نامشخص صفر فرض نمی‌شود؛ «باقیمانده شناخته‌شده» مجموع رول‌هایی است که طول قابل استناد دارند.</p><div className={c.scroll}><table className={s.table}><thead><tr><th>محصول</th><th>انبار</th><th>نزد همکار دست‌نخورده</th><th>رول در نصب</th><th>خودرو</th><th>متر مصرف</th><th>متر باقیمانده</th><th>طول نامشخص</th></tr></thead><tbody>{data.byModel.map(x => <tr key={x.model}><td><button className={c.textButton} onClick={() => onFilter("model", x.model)}>{x.model} · {x.brand}</button></td><td>{n(x.inStock)}</td><td>{n(x.withPartners)}</td><td>{n(x.rolls)}</td><td>{n(x.installations)}</td><td>{n(x.meters)}</td><td>{n(x.remainingMeters)}</td><td>{n(x.unknownLengths)}</td></tr>)}</tbody></table></div></Card>
    <Card title="کیفیت داده و شاخص‌های قابل توسعه"><ul className={c.quality}><li>نصب بدون متراژ معتبر: <b>{n(data.dataQuality.missingMeters)}</b></li><li>نصب بدون رول موجود: <b>{n(data.dataQuality.missingRoll)}</b></li><li>نصب بدون شماره نصاب: <b>{n(data.dataQuality.missingInstaller)}</b></li></ul><p>درآمد، قیمت فروش، وضعیت پرداخت، کانال بازاریابی و گواهی مهارت در مدل فعلی وجود ندارند. کنترل نقش‌ها و مدیریت رول، مشتری، گارانتی و انبار از منوی اصلی پنل در دسترس است.</p></Card>
  </>;
}
