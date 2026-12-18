"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { productGroups, type ProductGroup } from "@/lib/api";
import { adminSession, adminUsers, adminCreateUser, adminUpdateUser, adminResetPassword, managementFetch, fa, FA_DATE, IRAN_TZ, qs, type AdminUserRow, type AdminRole, type Paged } from "@/lib/api";
import s from "./admin.module.css";
import { usePaged, SortTh, Pager, FilterBar, countActive, downloadExcel, errorText as message } from "./AdminKit";
import { useCan } from "./RolesPanel";
import { CustomerWarrantyDialog } from "./CustomerWarrantyDialog";
import { formatPhone } from "@/lib/countries";

type WarrantyMode = "tracked" | "serial";
const MODE: Record<WarrantyMode, string> = { tracked: "گارانتی با ردیابی", serial: "گارانتی با سریال" };
const num = (v: number) => v.toLocaleString("fa-IR");
const term = (months: number) => months % 12 === 0 ? `${num(months / 12)} سال` : `${num(months)} ماه`;
type Product = { code: string; name: string; type: string; series: string; description: string; archived: boolean; updatedAt?: string;
  thicknessMil?: number | null; vlt?: number | null; irr?: number | null; uv?: number | null; tser?: number | null; warrantyMonths?: number | null; warrantyMode: WarrantyMode; groupId?: number | null };
const empty: Product = { code: "", name: "", type: "tint", groupId: null, series: "", description: "", archived: false,
  thicknessMil: null, vlt: null, irr: null, uv: null, tser: null, warrantyMonths: null, warrantyMode: "tracked" };
const P_EMPTY = { q: "", type: "", series: "", availability: "" };

export function ProductsPanel() {
  const canEdit = useCan()("products.edit");
  const [form, setForm] = useState<Product>(empty);
  const [editing, setEditing] = useState(false);
  // Months per unit of the warranty field: 12 = entered in years, 1 = in months. Stored in months.
  const [unit, setUnit] = useState<1 | 12>(12);
  const [rolls, setRolls] = useState<Record<string, { active: number; inactive: number }>>({});
  const [f, setF] = useState(P_EMPTY);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [seriesList, setSeriesList] = useState<string[]>([]);
  // Product groups («گروه‌های محصول»): a model is filed under a group, whose type it takes.
  const [groups, setGroups] = useState<ProductGroup[]>([]);
  useEffect(() => { productGroups().then(r => setGroups(r.items)).catch(() => {}); }, []);
  const groupName = (id?: number | null) => groups.find(g => g.id === id)?.name;
  const load = useCallback(async (query: string) => {
    const r = await managementFetch<Paged<Product> & { series: string[]; rolls: Record<string, { active: number; inactive: number }> }>(`products${query}`);
    setSeriesList(r.series);
    setRolls(r.rolls);
    return r;
  }, []);
  const list = usePaged<Product>(load, f, { sort: "code", dir: "asc", pageSize: 50 });
  const set = (k: keyof typeof P_EMPTY) => (e: { target: { value: string } }) => setF(p => ({ ...p, [k]: e.target.value }));

  async function save(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMsg("");
    try {
      // Everything but the model (e.g. 1015 or PC15) is editable; the model identifies the product.
      await managementFetch<Product>(editing ? `products/${encodeURIComponent(form.code)}` : "products", form, editing ? "PUT" : "POST");
      list.reload(); setForm(empty); setEditing(false); setMsg("محصول ذخیره شد.");
    } catch (e) { setMsg(message(e)); } finally { setBusy(false); }
  }

  async function remove(code: string) {
    if (!window.confirm(`محصول ${code} برای همیشه حذف شود؟ حذف ممکن نیست اگر رولی در موجودی داشته باشد.`)) return;
    setMsg("");
    try { await managementFetch(`products/${encodeURIComponent(code)}`, undefined, "DELETE"); setMsg("محصول حذف شد."); list.reload(); if (editing && form.code === code) { setEditing(false); setForm(empty); } }
    catch (e) { setMsg(message(e)); }
  }
  const sortProps = { sort: list.sort, onSort: list.toggleSort };
  return <section>
    <header className={s.panelHead}><div><span className={s.eyebrow}>کاتالوگ محصولات</span><h1>محصولات</h1></div></header>
    <p className={s.empty}>هر محصول با «مدل» شناخته می‌شود و مدل تکراری ساخته نمی‌شود؛ رول‌ها زیر مدل قرار می‌گیرند. برند می‌تواند برای چند مدل یکسان باشد. محصولات فعال به‌صورت خودکار و بر اساس نوع و سری در وب‌سایت نمایش داده می‌شوند. همه فیلدها جز مدل قابل ویرایش‌اند (نوع، وقتی رولی از این مدل در موجودی باشد، تغییر نمی‌کند).</p>
    {canEdit && <form className={`${s.card} ${s.adminForm}`} onSubmit={save}>
      <h2>{editing ? "ویرایش محصول" : "تعریف محصول"}</h2>
      <div className={s.row2}>
        <label>مدل<input required maxLength={24} pattern="[A-Za-z0-9\-]+" title="حروف انگلیسی، عدد و خط تیره" disabled={editing} value={form.code} placeholder="مثلاً PC15 یا 1015" onChange={e => setForm({ ...form, code: e.target.value.replace(/[۰-۹]/g, d => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/\s+/g, "-").replace(/[^A-Za-z0-9-]+/g, "").toUpperCase() })} dir="ltr" /></label>
        <label>برند<input required maxLength={120} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
        <label>گروه محصول<select required value={form.groupId ?? ""} onChange={e => { const g = groups.find(x => x.id === Number(e.target.value)); setForm({ ...form, groupId: g?.id ?? null, type: g?.type ?? form.type }); }}>
          <option value="">{groups.length ? "گروه را انتخاب کنید" : "ابتدا در «گروه‌های محصول» گروه تعریف کنید"}</option>
          {groups.filter(g => !g.archived || g.id === form.groupId).map(g => <option key={g.id} value={g.id}>{g.name} ({g.type === "ppf" ? "PPF" : "فیلم شیشه"})</option>)}
        </select></label>
        <label>سری<input maxLength={80} list="series-options" value={form.series} onChange={e => setForm({ ...form, series: e.target.value })} /></label>
      </div>
      <datalist id="series-options">{seriesList.map(x => <option key={x} value={x} />)}</datalist>
      <label>توضیحات<textarea maxLength={2000} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></label>
      <h3 style={{ marginTop: 8, fontWeight: 600 }}>مشخصات فنی</h3>
      <div className={s.row2} style={{ marginTop: 8 }}>
        <label>ضخامت (Mil)<input type="number" step="0.1" min="0" max="20" placeholder="مثلاً ۲" value={form.thicknessMil ?? ""} onChange={e => setForm({ ...form, thicknessMil: e.target.value ? Number(e.target.value) : null })} dir="ltr" /></label>
        <label>VLT%<input type="number" min="0" max="100" placeholder="درصد عبور نور مرئی" value={form.vlt ?? ""} onChange={e => setForm({ ...form, vlt: e.target.value ? Number(e.target.value) : null })} dir="ltr" /></label>
        <label>IRR% (950nm)<input type="number" min="0" max="100" placeholder="درصد رد مادون قرمز" value={form.irr ?? ""} onChange={e => setForm({ ...form, irr: e.target.value ? Number(e.target.value) : null })} dir="ltr" /></label>
        <label>UV%<input type="number" min="0" max="100" placeholder="درصد رد UV" value={form.uv ?? ""} onChange={e => setForm({ ...form, uv: e.target.value ? Number(e.target.value) : null })} dir="ltr" /></label>
        <label>TSER%<input type="number" min="0" max="100" placeholder="رد کل انرژی خورشیدی" value={form.tser ?? ""} onChange={e => setForm({ ...form, tser: e.target.value ? Number(e.target.value) : null })} dir="ltr" /></label>
        <label>مدت گارانتی<input type="number" min="1" max={360 / unit} step="1" placeholder={unit === 12 ? "مثلاً ۷" : "مثلاً ۳۰"} value={form.warrantyMonths != null ? form.warrantyMonths / unit : ""} onChange={e => setForm({ ...form, warrantyMonths: e.target.value ? Number(e.target.value) * unit : null })} dir="ltr" /></label>
        <label>واحد گارانتی<select value={unit} onChange={e => { const next = Number(e.target.value) as 1 | 12; setForm({ ...form, warrantyMonths: form.warrantyMonths != null ? form.warrantyMonths / unit * next : null }); setUnit(next); }}><option value={12}>سال</option><option value={1}>ماه</option></select></label>
        <label>نوع گارانتی<select value={form.warrantyMode} onChange={e => setForm({ ...form, warrantyMode: e.target.value as WarrantyMode })}><option value="tracked">گارانتی با ردیابی — خریداران رول را به هم انتقال می‌دهند</option><option value="serial">گارانتی با سریال — آخرین خریدار سریال را می‌زند و فعال می‌شود</option></select></label>
      </div>
      {<label>وضعیت عرضه<select value={String(form.archived)} onChange={e => setForm({ ...form, archived: e.target.value === "true" })}><option value="false">فعال</option><option value="true">بایگانی — برای موجودی جدید در دسترس نیست</option></select></label>}
      <div className={s.filters}><button className={s.btnPrimary} disabled={busy}>{busy ? "در حال ذخیره…" : "ذخیره محصول"}</button>{editing && <button type="button" className={s.ghost} onClick={() => { setEditing(false); setForm(empty); }}>لغو ویرایش</button>}</div>
      {msg && <p role="status">{msg}</p>}
    </form>}
    <FilterBar active={countActive(f)} onClear={() => setF(P_EMPTY)}>
      <label className={s.wide}>جستجوی محصول<input type="search" placeholder="مدل، برند، سری یا توضیحات" value={f.q} onChange={set("q")} /></label>
      <label>نوع<select value={f.type} onChange={set("type")}><option value="">همه انواع</option><option value="tint">فیلم شیشه</option><option value="ppf">PPF</option></select></label>
      <label>فیلتر سری<select value={f.series} onChange={set("series")}><option value="">همه سری‌ها</option>{seriesList.map(x => <option key={x} value={x}>{x}</option>)}</select></label>
      <label>نمایش<select value={f.availability} onChange={set("availability")}><option value="">فعال و بایگانی</option><option value="active">فقط فعال</option><option value="archived">فقط بایگانی</option></select></label>
    </FilterBar>
    {list.error && <p role="alert" className={s.errorText}>{list.error}</p>}
    <div className={s.card}><table className={`${s.table} ${list.loading ? s.tableBusy : ""}`}><thead><tr>
      <SortTh column="code" label="مدل" {...sortProps} /><SortTh column="name" label="برند" {...sortProps} /><SortTh column="type" label="گروه / نوع" {...sortProps} />
      <SortTh column="series" label="سری" {...sortProps} /><th>VLT%</th><th>IRR%</th><th>TSER%</th><th>گارانتی</th><th>نوع گارانتی</th><th>رول‌های موجود</th><th>وضعیت</th><SortTh column="updatedAt" label="به‌روزرسانی" {...sortProps} />{canEdit && <th>عملیات</th>}</tr></thead><tbody>
      {list.items.map(p => <tr key={p.code}><td><code dir="ltr">{p.code}</code></td><td>{p.name}</td><td>{groupName(p.groupId) ?? (p.type === "ppf" ? "PPF" : "فیلم شیشه")}</td><td>{p.series}</td>
        <td dir="ltr">{p.vlt != null ? p.vlt : "—"}</td><td dir="ltr">{p.irr != null ? p.irr : "—"}</td>
        <td dir="ltr">{p.tser != null ? p.tser : "—"}</td><td>{p.warrantyMonths != null ? term(p.warrantyMonths) : "—"}</td><td>{MODE[p.warrantyMode]}</td>
        <td><b>{num((rolls[p.code]?.active ?? 0) + (rolls[p.code]?.inactive ?? 0))}</b><small style={{ display: "block", opacity: .7 }}>{num(rolls[p.code]?.active ?? 0)} فعال · {num(rolls[p.code]?.inactive ?? 0)} غیرفعال</small></td>
        <td><span className={s.badge} data-tone={p.archived ? "muted" : "active"}>{p.archived ? "بایگانی" : "فعال"}</span></td>
        <td>{p.updatedAt ? new Date(p.updatedAt).toLocaleDateString(FA_DATE, IRAN_TZ) : "—"}</td>
        {canEdit && <td>
          <button type="button" className={s.ghost} onClick={() => { setForm({ ...empty, ...p }); setUnit(p.warrantyMonths != null && p.warrantyMonths % 12 !== 0 ? 1 : 12); setEditing(true); setMsg(""); window.scrollTo({ top: 0, behavior: "smooth" }); }}>ویرایش {p.code}</button>
          <button type="button" className={s.danger} disabled={busy} onClick={() => remove(p.code)}>حذف</button>
        </td>}</tr>)}
    </tbody></table>
      {!list.loading && list.items.length === 0 && <p className={s.empty}>{countActive(f) ? "محصولی با این فیلترها یافت نشد." : "هنوز محصولی تعریف نشده است."}</p>}
      <Pager page={list.page} pageSize={list.pageSize} total={list.total} loading={list.loading} onPage={list.setPage} />
    </div>
  </section>;
}

type CustomerRecord = { code: string; owner: string; phone: string; make: string; model: string; vin: string; plate: string; type: string; installed: string; status: string; filmEnds: string | null;
  installer?: string; country?: string | null; filmSerial?: string; invoiceNumber?: string; createdAt?: string };
type CustomerPage = Paged<CustomerRecord> & { phones: string[] };
const C_EMPTY = { q: "", make: "", status: "", type: "", installer: "", country: "", installedFrom: "", installedTo: "", createdFrom: "", createdTo: "", expiringDays: "" };
const C_STATUS: Record<string, string> = { active: "فعال", pending: "در انتظار", rejected: "رد شده" };
const C_TYPE: Record<string, string> = { tint: "فیلم شیشه", ppf: "PPF" };

export function CustomersPanel() {
  const [f, setF] = useState(C_EMPTY);
  const [phones, setPhones] = useState<string[]>([]);
  const load = useCallback(async (query: string) => {
    const r = await managementFetch<CustomerPage>(`customers${query}`);
    setPhones(r.phones);
    return r;
  }, []);
  const list = usePaged<CustomerRecord>(load, f, { pageSize: 20 });
  const set = (k: keyof typeof C_EMPTY) => (e: { target: { value: string } }) => setF(p => ({ ...p, [k]: e.target.value }));
  const [exporting, setExporting] = useState(false);
  const [exportMsg, setExportMsg] = useState("");
  // The warranty opened in full (inquiry details, installer details and photos).
  const [openCode, setOpenCode] = useState<string | null>(null);

  // Every customer matching the filters (200 per request, up to 5,000 customers), one row per warranty.
  async function exportExcel() {
    setExporting(true); setExportMsg("");
    try {
      const rows: CustomerRecord[] = [];
      for (let page = 1; page <= 25; page++) {
        const r = await managementFetch<CustomerPage>(`customers${qs({ ...f, page, pageSize: 200 })}`);
        rows.push(...r.items);
        if (page * 200 >= r.total) break;
      }
      downloadExcel("customers", rows.map(r => ({ ...r, status: C_STATUS[r.status] ?? r.status, type: C_TYPE[r.type] ?? r.type,
        createdAt: r.createdAt ? new Date(r.createdAt).toLocaleDateString(FA_DATE, IRAN_TZ) : "" })), [
        ["owner", "مشتری"], ["phone", "موبایل"], ["make", "برند خودرو"], ["model", "مدل خودرو"], ["vin", "VIN"], ["plate", "پلاک"],
        ["code", "کد گارانتی"], ["type", "نوع محصول"], ["status", "وضعیت"], ["filmSerial", "ROLL NO"], ["invoiceNumber", "شماره فاکتور"],
        ["installer", "نصاب"], ["country", "کشور"], ["installed", "تاریخ نصب"], ["filmEnds", "پایان گارانتی فیلم"], ["createdAt", "تاریخ ثبت"],
      ]);
      setExportMsg(`${fa(String(rows.length))} ردیف در فایل اکسل ذخیره شد.`);
    } catch (e) { setExportMsg(message(e)); } finally { setExporting(false); }
  }
  return <section><header className={s.panelHead}><div><span className={s.eyebrow}>مشتریان</span><h1>مشتریان و خودروها</h1></div>
    <button type="button" className={s.btnPrimary} onClick={exportExcel} disabled={exporting || !list.total}>{exporting ? "در حال آماده‌سازی…" : "خروجی اکسل ↓"}</button></header>
    <FilterBar active={countActive(f)} onClear={() => setF(C_EMPTY)}>
      <label className={s.wide}>جستجوی نام، موبایل یا VIN<input type="search" placeholder="نام، موبایل، VIN، پلاک یا کد گارانتی" value={f.q} onChange={set("q")} /></label>
      <label>برند / مدل خودرو<input value={f.make} onChange={set("make")} /></label>
      <label>وضعیت گارانتی<select value={f.status} onChange={set("status")}><option value="">هر وضعیت</option><option value="pending">در انتظار</option><option value="active">فعال</option><option value="rejected">رد شده</option></select></label>
      <label>نوع محصول<select value={f.type} onChange={set("type")}><option value="">همه انواع</option><option value="tint">فیلم شیشه</option><option value="ppf">PPF</option></select></label>
      <label>نصاب<input value={f.installer} onChange={set("installer")} placeholder="نام یا موبایل نصاب" /></label>
      <label>کشور<input value={f.country} onChange={set("country")} /></label>
      <label>نصب از<input type="date" value={f.installedFrom} onChange={set("installedFrom")} /></label>
      <label>نصب تا<input type="date" value={f.installedTo} onChange={set("installedTo")} /></label>
      <label>ثبت از<input type="date" value={f.createdFrom} onChange={set("createdFrom")} /></label>
      <label>ثبت تا<input type="date" value={f.createdTo} onChange={set("createdTo")} /></label>
      <label>انقضای گارانتی فیلم<select value={f.expiringDays} onChange={set("expiringDays")}><option value="">هر زمان</option><option value="30">تا ۳۰ روز آینده</option><option value="90">تا ۹۰ روز آینده</option><option value="365">تا ۱ سال آینده</option></select></label>
    </FilterBar>
    {list.error && <p role="alert" className={s.errorText}>{list.error}</p>}
    {exportMsg && <p role="status" className={s.okText}>{exportMsg}</p>}
    <p className={s.empty}>{fa(String(list.total))} مشتری با این فیلترها</p>
    <p className={s.empty}>اطلاعات مشتری از ثبت‌های گارانتی می‌آید. هر مشتری تاریخچه کامل خود را می‌بیند.</p>
    <div className={list.loading ? s.tableBusy : ""}>
      {phones.map(phone => {
        const records = list.items.filter(r => r.phone === phone);
        if (!records.length) return null;
        return <article className={s.card} key={phone}><h2>{records[0].owner} · <span dir="ltr">{formatPhone(phone)}</span></h2><table className={s.table}><thead><tr><th>گارانتی</th><th>خودرو</th><th>VIN</th><th>پلاک</th><th>نوع</th><th>نصب</th><th>وضعیت</th><th>پایان گارانتی</th></tr></thead><tbody>{records.map(r => <tr key={r.code}><td><button type="button" className={s.ghost} title="همه اطلاعات و عکس‌های گارانتی" onClick={() => setOpenCode(r.code)}><code dir="ltr">{r.code}</code></button></td><td>{r.make} {r.model}</td><td dir="ltr">{r.vin}</td><td dir="ltr">{r.plate}</td><td>{C_TYPE[r.type] ?? r.type}</td><td>{r.installed}</td><td><span className={s.badge} data-tone={r.status}>{fa(r.status)}</span></td><td>{r.filmEnds ?? "—"}</td></tr>)}</tbody></table></article>;
      })}
    </div>
    {!list.loading && phones.length === 0 && <p className={s.empty}>مشتری‌ای با این فیلترها یافت نشد.</p>}
    {openCode && <CustomerWarrantyDialog code={openCode} onClose={() => setOpenCode(null)} />}
    <div className={s.card}><Pager page={list.page} pageSize={list.pageSize} total={list.total} loading={list.loading} onPage={list.setPage} /></div>
  </section>;
}

export function AccountPanel(_props: { role?: "superadmin" | "admin" | "counter" }) {
  const [form, setForm] = useState({ username: "admin", currentPassword: "", newPassword: "", confirm: "" });
  const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => { adminSession().then(r => setForm(f => ({ ...f, username: r.username }))).catch(() => {}); }, []);
  async function save(e: FormEvent) {
    e.preventDefault(); setMsg("");
    if (form.newPassword !== form.confirm) { setMsg("رمزهای جدید یکسان نیستند."); return; }
    setBusy(true);
    try {
      await managementFetch("account/password", { username: form.username, currentPassword: form.currentPassword, newPassword: form.newPassword });
      setForm({ ...form, currentPassword: "", newPassword: "", confirm: "" });
      setMsg("رمز عبور تغییر کرد. همه نشست‌ها خارج شدند؛ با رمز جدید وارد شوید.");
    }
    catch (e) { setMsg(message(e)); } finally { setBusy(false); }
  }
  return <section><header className={s.panelHead}><h1>امنیت حساب کاربری</h1></header><form className={`${s.card} ${s.adminForm}`} onSubmit={save} style={{ maxWidth: 540 }}>
    <label>نام کاربری حساب<input required autoComplete="username" readOnly value={form.username} dir="ltr" /></label>
    <label>رمز عبور فعلی<input required type="password" autoComplete="current-password" value={form.currentPassword} onChange={e => setForm({ ...form, currentPassword: e.target.value })} dir="ltr" /></label>
    <label>رمز عبور جدید<input required minLength={12} maxLength={72} type="password" autoComplete="new-password" value={form.newPassword} onChange={e => setForm({ ...form, newPassword: e.target.value })} dir="ltr" /></label>
    <label>تأیید رمز عبور جدید<input required type="password" autoComplete="new-password" value={form.confirm} onChange={e => setForm({ ...form, confirm: e.target.value })} dir="ltr" /></label>
    <p className={s.empty}>حداقل ۱۲ کاراکتر استفاده کنید. تغییر رمز همه نشست‌ها را خارج می‌کند. نشست‌ها پس از ۸ ساعت منقضی می‌شوند؛ ورودهای ناموفق پیاپی حساب را ۱۵ دقیقه قفل می‌کند.</p>
    <button className={s.btnPrimary} disabled={busy}>تغییر رمز عبور</button>{msg && <p role="status">{msg}</p>}
  </form></section>;
}

// ── Users (super administrator only) ─────────────────────────────────────────

const U_EMPTY = { username: "", displayName: "", password: "", role: "counter" as AdminRole, active: true };

export function UsersPanel() {
  const [rows, setRows] = useState<AdminUserRow[]>([]);
  const [form, setForm] = useState(U_EMPTY);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [resetFor, setResetFor] = useState<number | null>(null);
  const [newPassword, setNewPassword] = useState("");

  const load = useCallback(() => adminUsers().then(r => setRows(r.users)).catch(e => setMsg(message(e))), []);
  useEffect(() => { load(); }, [load]);

  async function create(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMsg("");
    try {
      await adminCreateUser({ username: form.username.trim(), password: form.password, role: form.role, displayName: form.displayName.trim() || undefined, active: form.active });
      setForm(U_EMPTY); setMsg("کاربر ساخته شد."); await load();
    } catch (ex) { setMsg(message(ex)); } finally { setBusy(false); }
  }

  async function update(user: AdminUserRow, patch: { role?: AdminRole; active?: boolean }) {
    setMsg("");
    try { await adminUpdateUser(user.id, patch); setMsg("کاربر به‌روزرسانی شد."); await load(); }
    catch (ex) { setMsg(message(ex)); }
  }

  async function resetPassword(id: number) {
    setMsg("");
    try { await adminResetPassword(id, newPassword); setNewPassword(""); setResetFor(null); setMsg("رمز عبور بازنشانی شد."); }
    catch (ex) { setMsg(message(ex)); }
  }

  const roleName = (r: string) => (r === "superadmin" ? "مدیر کل" : r === "admin" ? "مدیر" : "کانتر");
  return <section>
    <header className={s.panelHead}><div><span className={s.eyebrow}>کاربران</span><h1>مدیریت کاربران</h1></div></header>
    <form className={`${s.card} ${s.adminForm}`} onSubmit={create}>
      <h2>ساخت کاربر</h2>
      <p className={s.empty}>مدیر کل (دسترسی کامل و لیست مشتریان)، مدیر یا کانتر اضافه کنید.</p>
      <div className={s.row2}>
        <label>نام کاربری<input required minLength={3} maxLength={50} pattern="[A-Za-z0-9._-]+" autoComplete="off" value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} dir="ltr" /></label>
        <label>نام (اختیاری)<input maxLength={100} value={form.displayName} onChange={e => setForm({ ...form, displayName: e.target.value })} /></label>
        <label>رمز عبور<input required minLength={12} maxLength={72} type="password" autoComplete="new-password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} dir="ltr" /></label>
        <label>نقش<select value={form.role} onChange={e => setForm({ ...form, role: e.target.value as AdminRole })}>
          <option value="superadmin">مدیر کل — همه چیز + لیست مشتریان</option>
          <option value="admin">مدیر — دسترسی‌ها طبق «دسترسی نقش‌ها»</option>
          <option value="counter">کانتر — دسترسی‌ها طبق «دسترسی نقش‌ها»</option>
        </select></label>
        <label>وضعیت<select value={String(form.active)} onChange={e => setForm({ ...form, active: e.target.value === "true" })}><option value="true">فعال</option><option value="false">غیرفعال</option></select></label>
      </div>
      <button className={s.btnPrimary} disabled={busy}>{busy ? "در حال ساخت…" : "ساخت کاربر"}</button>
      {msg && <p role="status">{msg}</p>}
    </form>
    <div className={s.card}>
      <table className={s.table}><thead><tr><th>نام کاربری</th><th>نام</th><th>نقش</th><th>وضعیت</th><th>عملیات</th></tr></thead>
        <tbody>{rows.map(u => <tr key={u.id}>
          <td><code dir="ltr">{u.username}</code></td>
          <td>{u.displayName ?? "—"}</td>
          <td><select value={u.role} onChange={e => update(u, { role: e.target.value as AdminRole })}>
            <option value="superadmin">{roleName("superadmin")}</option>
            <option value="admin">{roleName("admin")}</option>
            <option value="counter">{roleName("counter")}</option>
          </select></td>
          <td><span className={s.badge} data-tone={u.active ? "active" : "muted"}>{u.active ? "فعال" : "غیرفعال"}</span></td>
          <td>
            <button type="button" className={s.ghost} onClick={() => update(u, { active: !u.active })}>{u.active ? "غیرفعال" : "فعال"}</button>
            <button type="button" className={s.ghost} onClick={() => { setResetFor(u.id); setNewPassword(""); }}>بازنشانی رمز</button>
          </td>
        </tr>)}</tbody></table>
      {!rows.length && <p className={s.empty}>هنوز کاربری ثبت نشده است.</p>}
      {resetFor !== null && <div className={s.adminForm} style={{ marginTop: 16 }}>
        <label>رمز عبور جدید<input type="password" minLength={12} maxLength={72} autoComplete="new-password" value={newPassword} onChange={e => setNewPassword(e.target.value)} dir="ltr" /></label>
        <div className={s.filters}>
          <button type="button" className={s.btnPrimary} disabled={newPassword.length < 12} onClick={() => resetPassword(resetFor)}>ذخیره رمز</button>
          <button type="button" className={s.ghost} onClick={() => setResetFor(null)}>بستن</button>
        </div>
      </div>}
    </div>
  </section>;
}
