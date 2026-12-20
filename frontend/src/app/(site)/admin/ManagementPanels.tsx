"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { productGroups, type ProductGroup } from "@/lib/api";
import { adminSession, adminUsers, adminCreateUser, adminUpdateUser, adminResetPassword, managementFetch, qs, type AdminUserRow, type AdminRole, type Paged } from "@/lib/api";
import s from "./admin.module.css";
import { usePaged, SortTh, Pager, FilterBar, countActive, downloadExcel, useAdminFmt, STATUS_LABELS } from "./AdminKit";
import { useCan } from "./RolesPanel";
import { CustomerWarrantyDialog } from "./CustomerWarrantyDialog";
import { countryFromText, formatPhone } from "@/lib/countries";

type WarrantyMode = "tracked" | "serial";
const MODE: Record<WarrantyMode, string> = { tracked: "Tracked warranty", serial: "Serial warranty" };
type Product = { code: string; name: string; type: string; series: string; description: string; archived: boolean; updatedAt?: string;
  thicknessMil?: number | null; vlt?: number | null; irr?: number | null; uv?: number | null; tser?: number | null; warrantyMonths?: number | null; warrantyMode: WarrantyMode; groupId?: number | null };
const empty: Product = { code: "", name: "", type: "tint", groupId: null, series: "", description: "", archived: false,
  thicknessMil: null, vlt: null, irr: null, uv: null, tser: null, warrantyMonths: null, warrantyMode: "tracked" };
const P_EMPTY = { q: "", type: "", series: "", availability: "" };

export function ProductsPanel() {
  const { t, n, date, err: fmtErr } = useAdminFmt();
  const canEdit = useCan()("products.edit");
  const term = (months: number) => months % 12 === 0
    ? t(months === 12 ? "{n} year" : "{n} years", { n: n(months / 12) })
    : t(months === 1 ? "{n} month" : "{n} months", { n: n(months) });
  const [form, setForm] = useState<Product>(empty);
  const [editing, setEditing] = useState(false);
  // Months per unit of the warranty field: 12 = entered in years, 1 = in months. Stored in months.
  const [unit, setUnit] = useState<1 | 12>(12);
  const [rolls, setRolls] = useState<Record<string, { active: number; inactive: number }>>({});
  const [f, setF] = useState(P_EMPTY);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [seriesList, setSeriesList] = useState<string[]>([]);
  // Product groups: a model is filed under a group, whose type it takes.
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
      list.reload(); setForm(empty); setEditing(false); setMsg(t("Product saved."));
    } catch (e) { setMsg(fmtErr(e)); } finally { setBusy(false); }
  }

  async function remove(code: string) {
    if (!window.confirm(t("Permanently delete product {code}? It cannot be deleted if it has rolls in inventory.", { code }))) return;
    setMsg("");
    try { await managementFetch(`products/${encodeURIComponent(code)}`, undefined, "DELETE"); setMsg(t("Product deleted.")); list.reload(); if (editing && form.code === code) { setEditing(false); setForm(empty); } }
    catch (e) { setMsg(fmtErr(e)); }
  }
  const sortProps = { sort: list.sort, onSort: list.toggleSort };
  return <section>
    <header className={s.panelHead}><div><span className={s.eyebrow}>{t("Product catalog")}</span><h1>{t("Products")}</h1></div></header>
    <p className={s.empty}>{t("Each product is identified by its model code and duplicates are not allowed; rolls belong under a model. Several models can share the same brand. Active products appear automatically on the website grouped by type and series. All fields except model are editable (type cannot change once rolls exist).")}</p>
    {canEdit && <form className={`${s.card} ${s.adminForm}`} onSubmit={save}>
      <h2>{editing ? t("Edit product") : t("Create product")}</h2>
      <div className={s.row2}>
        <label>{t("Model")}<input required maxLength={24} pattern="[A-Za-z0-9\-]+" title={t("Latin letters, digits and hyphen")} disabled={editing} value={form.code} placeholder="e.g. PC15 or 1015" onChange={e => setForm({ ...form, code: e.target.value.replace(/[۰-۹]/g, d => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/\s+/g, "-").replace(/[^A-Za-z0-9-]+/g, "").toUpperCase() })} dir="ltr" /></label>
        <label>{t("Brand")}<input required maxLength={120} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
        <label>{t("Product group")}<select required value={form.groupId ?? ""} onChange={e => { const g = groups.find(x => x.id === Number(e.target.value)); setForm({ ...form, groupId: g?.id ?? null, type: g?.type ?? form.type }); }}>
          <option value="">{groups.length ? t("Select a group") : t("Define a group in Product groups first")}</option>
          {groups.filter(g => !g.archived || g.id === form.groupId).map(g => <option key={g.id} value={g.id}>{g.name} ({g.type === "ppf" ? "PPF" : t("Window film")})</option>)}
        </select></label>
        <label>{t("Series")}<input maxLength={80} list="series-options" value={form.series} onChange={e => setForm({ ...form, series: e.target.value })} /></label>
      </div>
      <datalist id="series-options">{seriesList.map(x => <option key={x} value={x} />)}</datalist>
      <label>{t("Description")}<textarea maxLength={2000} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></label>
      <h3 style={{ marginTop: 8, fontWeight: 600 }}>{t("Technical specifications")}</h3>
      <div className={s.row2} style={{ marginTop: 8 }}>
        <label>{t("Thickness (Mil)")}<input type="number" step="0.1" min="0" max="20" placeholder="e.g. 2" value={form.thicknessMil ?? ""} onChange={e => setForm({ ...form, thicknessMil: e.target.value ? Number(e.target.value) : null })} dir="ltr" /></label>
        <label>VLT%<input type="number" min="0" max="100" placeholder={t("Visible light transmission")} value={form.vlt ?? ""} onChange={e => setForm({ ...form, vlt: e.target.value ? Number(e.target.value) : null })} dir="ltr" /></label>
        <label>IRR% (950nm)<input type="number" min="0" max="100" placeholder={t("Infrared rejection")} value={form.irr ?? ""} onChange={e => setForm({ ...form, irr: e.target.value ? Number(e.target.value) : null })} dir="ltr" /></label>
        <label>UV%<input type="number" min="0" max="100" placeholder={t("UV rejection")} value={form.uv ?? ""} onChange={e => setForm({ ...form, uv: e.target.value ? Number(e.target.value) : null })} dir="ltr" /></label>
        <label>TSER%<input type="number" min="0" max="100" placeholder={t("Total solar energy rejected")} value={form.tser ?? ""} onChange={e => setForm({ ...form, tser: e.target.value ? Number(e.target.value) : null })} dir="ltr" /></label>
        <label>{t("Warranty period")}<input type="number" min="1" max={360 / unit} step="1" placeholder={unit === 12 ? "e.g. 7" : "e.g. 30"} value={form.warrantyMonths != null ? form.warrantyMonths / unit : ""} onChange={e => setForm({ ...form, warrantyMonths: e.target.value ? Number(e.target.value) * unit : null })} dir="ltr" /></label>
        <label>{t("Warranty unit")}<select value={unit} onChange={e => { const next = Number(e.target.value) as 1 | 12; setForm({ ...form, warrantyMonths: form.warrantyMonths != null ? form.warrantyMonths / unit * next : null }); setUnit(next); }}><option value={12}>{t("Years")}</option><option value={1}>{t("Months")}</option></select></label>
        <label>{t("Warranty mode")}<select value={form.warrantyMode} onChange={e => setForm({ ...form, warrantyMode: e.target.value as WarrantyMode })}><option value="tracked">{t("Tracked warranty — buyers transfer rolls to each other")}</option><option value="serial">{t("Serial warranty — final buyer activates by serial")}</option></select></label>
      </div>
      <label>{t("Availability")}<select value={String(form.archived)} onChange={e => setForm({ ...form, archived: e.target.value === "true" })}><option value="false">{t("Active")}</option><option value="true">{t("Archived — unavailable for new inventory")}</option></select></label>
      <div className={s.filters}><button className={s.btnPrimary} disabled={busy}>{busy ? t("Saving…") : t("Save product")}</button>{editing && <button type="button" className={s.ghost} onClick={() => { setEditing(false); setForm(empty); }}>{t("Cancel edit")}</button>}</div>
      {msg && <p role="status">{msg}</p>}
    </form>}
    <FilterBar active={countActive(f)} onClear={() => setF(P_EMPTY)}>
      <label className={s.wide}>{t("Search product")}<input type="search" placeholder={t("Model, brand, series or description")} value={f.q} onChange={set("q")} /></label>
      <label>{t("Type")}<select value={f.type} onChange={set("type")}><option value="">{t("All types")}</option><option value="tint">{t("Window film")}</option><option value="ppf">PPF</option></select></label>
      <label>{t("Series filter")}<select value={f.series} onChange={set("series")}><option value="">{t("All series")}</option>{seriesList.map(x => <option key={x} value={x}>{x}</option>)}</select></label>
      <label>{t("Show")}<select value={f.availability} onChange={set("availability")}><option value="">{t("Active and archived")}</option><option value="active">{t("Active only")}</option><option value="archived">{t("Archived only")}</option></select></label>
    </FilterBar>
    {list.error && <p role="alert" className={s.errorText}>{list.error}</p>}
    <div className={s.card}><table className={`${s.table} ${list.loading ? s.tableBusy : ""}`}><thead><tr>
      <SortTh column="code" label={t("Model")} {...sortProps} /><SortTh column="name" label={t("Brand")} {...sortProps} /><SortTh column="type" label={t("Group / type")} {...sortProps} />
      <SortTh column="series" label={t("Series")} {...sortProps} /><th>VLT%</th><th>IRR%</th><th>TSER%</th><th>{t("Warranty")}</th><th>{t("Warranty mode")}</th><th>{t("Available rolls")}</th><th>{t("Status")}</th><SortTh column="updatedAt" label={t("Updated")} {...sortProps} />{canEdit && <th>{t("Actions")}</th>}</tr></thead><tbody>
      {list.items.map(p => <tr key={p.code}><td><code dir="ltr">{p.code}</code></td><td>{p.name}</td><td>{groupName(p.groupId) ?? (p.type === "ppf" ? "PPF" : t("Window film"))}</td><td>{p.series}</td>
        <td dir="ltr">{p.vlt != null ? p.vlt : "—"}</td><td dir="ltr">{p.irr != null ? p.irr : "—"}</td>
        <td dir="ltr">{p.tser != null ? p.tser : "—"}</td><td>{p.warrantyMonths != null ? term(p.warrantyMonths) : "—"}</td><td>{t(MODE[p.warrantyMode])}</td>
        <td><b>{n((rolls[p.code]?.active ?? 0) + (rolls[p.code]?.inactive ?? 0))}</b><small style={{ display: "block", opacity: .7 }}>{t("{active} active · {inactive} inactive", { active: n(rolls[p.code]?.active ?? 0), inactive: n(rolls[p.code]?.inactive ?? 0) })}</small></td>
        <td><span className={s.badge} data-tone={p.archived ? "muted" : "active"}>{p.archived ? t("Archived") : t("Active")}</span></td>
        <td>{date(p.updatedAt)}</td>
        {canEdit && <td>
          <button type="button" className={s.ghost} onClick={() => { setForm({ ...empty, ...p }); setUnit(p.warrantyMonths != null && p.warrantyMonths % 12 !== 0 ? 1 : 12); setEditing(true); setMsg(""); window.scrollTo({ top: 0, behavior: "smooth" }); }}>{t("Edit {code}", { code: p.code })}</button>
          <button type="button" className={s.danger} disabled={busy} onClick={() => remove(p.code)}>{t("Delete")}</button>
        </td>}</tr>)}
    </tbody></table>
      {!list.loading && list.items.length === 0 && <p className={s.empty}>{countActive(f) ? t("No products match these filters.") : t("No products defined yet.")}</p>}
      <Pager page={list.page} pageSize={list.pageSize} total={list.total} loading={list.loading} onPage={list.setPage} />
    </div>
  </section>;
}

type CustomerRecord = { code: string; owner: string; phone: string; make: string; model: string; vin: string; plate: string; type: string; installed: string; status: string; filmEnds: string | null;
  installer?: string; country?: string | null; filmSerial?: string; invoiceNumber?: string; createdAt?: string };
type CustomerPage = Paged<CustomerRecord> & { phones: string[] };
const C_EMPTY = { q: "", make: "", status: "", type: "", installer: "", country: "", installedFrom: "", installedTo: "", createdFrom: "", createdTo: "", expiringDays: "" };
const C_STATUS: Record<string, string> = { active: "Active", pending: "Pending", rejected: "Rejected" };
const C_TYPE: Record<string, string> = { tint: "Window film", ppf: "PPF" };

export function CustomersPanel() {
  const { t, lang, n, date, rtl, err: fmtErr } = useAdminFmt();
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
      downloadExcel("customers", rows.map(r => ({
        ...r,
        status: t(C_STATUS[r.status] ?? STATUS_LABELS[r.status] ?? r.status),
        type: t(C_TYPE[r.type] ?? r.type),
        country: r.country ? (countryFromText(r.country)?.names[lang] ?? r.country) : "",
        createdAt: r.createdAt ? date(r.createdAt) : "",
      })), [
        ["owner", t("Customer")], ["phone", t("Mobile")], ["make", t("Vehicle make")], ["model", t("Vehicle model")], ["vin", "VIN"], ["plate", t("Plate")],
        ["code", t("Warranty code")], ["type", t("Product type")], ["status", t("Status")], ["filmSerial", "ROLL NO"], ["invoiceNumber", t("Invoice number")],
        ["installer", t("Installer")], ["country", t("Country")], ["installed", t("Installed")], ["filmEnds", t("Film warranty ends")], ["createdAt", t("Registered")],
      ], rtl);
      setExportMsg(t("{n} rows saved to Excel file.", { n: n(rows.length) }));
    } catch (e) { setExportMsg(fmtErr(e)); } finally { setExporting(false); }
  }
  return <section><header className={s.panelHead}><div><span className={s.eyebrow}>{t("Customers")}</span><h1>{t("Customers & vehicles")}</h1></div>
    <button type="button" className={s.btnPrimary} onClick={exportExcel} disabled={exporting || !list.total}>{exporting ? t("Preparing…") : t("Export Excel ↓")}</button></header>
    <FilterBar active={countActive(f)} onClear={() => setF(C_EMPTY)}>
      <label className={s.wide}>{t("Search name, mobile or VIN")}<input type="search" placeholder={t("Name, mobile, VIN, plate or warranty code")} value={f.q} onChange={set("q")} /></label>
      <label>{t("Vehicle make / model")}<input value={f.make} onChange={set("make")} /></label>
      <label>{t("Warranty status")}<select value={f.status} onChange={set("status")}><option value="">{t("Any status")}</option><option value="pending">{t("Pending")}</option><option value="active">{t("Active")}</option><option value="rejected">{t("Rejected")}</option></select></label>
      <label>{t("Product type")}<select value={f.type} onChange={set("type")}><option value="">{t("All types")}</option><option value="tint">{t("Window film")}</option><option value="ppf">PPF</option></select></label>
      <label>{t("Installer")}<input value={f.installer} onChange={set("installer")} placeholder={t("Installer name or mobile")} /></label>
      <label>{t("Country")}<input value={f.country} onChange={set("country")} /></label>
      <label>{t("Installed from")}<input type="date" value={f.installedFrom} onChange={set("installedFrom")} /></label>
      <label>{t("Installed to")}<input type="date" value={f.installedTo} onChange={set("installedTo")} /></label>
      <label>{t("Registered from")}<input type="date" value={f.createdFrom} onChange={set("createdFrom")} /></label>
      <label>{t("Registered to")}<input type="date" value={f.createdTo} onChange={set("createdTo")} /></label>
      <label>{t("Film warranty expiring")}<select value={f.expiringDays} onChange={set("expiringDays")}><option value="">{t("Any time")}</option><option value="30">{t("Within 30 days")}</option><option value="90">{t("Within 90 days")}</option><option value="365">{t("Within 1 year")}</option></select></label>
    </FilterBar>
    {list.error && <p role="alert" className={s.errorText}>{list.error}</p>}
    {exportMsg && <p role="status" className={s.okText}>{exportMsg}</p>}
    <p className={s.empty}>{t("{n} customers match these filters", { n: n(list.total) })}</p>
    <p className={s.empty}>{t("Customer information comes from warranty registrations. Each customer shows their full history.")}</p>
    <div className={list.loading ? s.tableBusy : ""}>
      {phones.map(phone => {
        const records = list.items.filter(r => r.phone === phone);
        if (!records.length) return null;
        return <article className={s.card} key={phone}><h2>{records[0].owner} · <span dir="ltr">{formatPhone(phone)}</span></h2><table className={s.table}><thead><tr><th>{t("Warranty")}</th><th>{t("Vehicle")}</th><th>VIN</th><th>{t("Plate")}</th><th>{t("Type")}</th><th>{t("Installed")}</th><th>{t("Status")}</th><th>{t("Warranty ends")}</th></tr></thead><tbody>{records.map(r => <tr key={r.code}><td><button type="button" className={s.ghost} title={t("All warranty details and photos")} onClick={() => setOpenCode(r.code)}><code dir="ltr">{r.code}</code></button></td><td>{r.make} {r.model}</td><td dir="ltr">{r.vin}</td><td dir="ltr">{r.plate}</td><td>{t(C_TYPE[r.type] ?? r.type)}</td><td>{r.installed}</td><td><span className={s.badge} data-tone={r.status}>{t(STATUS_LABELS[r.status] ?? r.status)}</span></td><td>{r.filmEnds ?? "—"}</td></tr>)}</tbody></table></article>;
      })}
    </div>
    {!list.loading && phones.length === 0 && <p className={s.empty}>{t("No customers match these filters.")}</p>}
    {openCode && <CustomerWarrantyDialog code={openCode} onClose={() => setOpenCode(null)} />}
    <div className={s.card}><Pager page={list.page} pageSize={list.pageSize} total={list.total} loading={list.loading} onPage={list.setPage} /></div>
  </section>;
}

export function AccountPanel(_props: { role?: "superadmin" | "admin" | "counter" }) {
  const { t, err: fmtErr } = useAdminFmt();
  const [form, setForm] = useState({ username: "admin", currentPassword: "", newPassword: "", confirm: "" });
  const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => { adminSession().then(r => setForm(f => ({ ...f, username: r.username }))).catch(() => {}); }, []);
  async function save(e: FormEvent) {
    e.preventDefault(); setMsg("");
    if (form.newPassword !== form.confirm) { setMsg(t("New passwords do not match.")); return; }
    setBusy(true);
    try {
      await managementFetch("account/password", { username: form.username, currentPassword: form.currentPassword, newPassword: form.newPassword });
      setForm({ ...form, currentPassword: "", newPassword: "", confirm: "" });
      setMsg(t("Password changed. All sessions were signed out; sign in again with the new password."));
    }
    catch (e) { setMsg(fmtErr(e)); } finally { setBusy(false); }
  }
  return <section><header className={s.panelHead}><h1>{t("Account security")}</h1></header><form className={`${s.card} ${s.adminForm}`} onSubmit={save} style={{ maxWidth: 540 }}>
    <label>{t("Account username")}<input required autoComplete="username" readOnly value={form.username} dir="ltr" /></label>
    <label>{t("Current password")}<input required type="password" autoComplete="current-password" value={form.currentPassword} onChange={e => setForm({ ...form, currentPassword: e.target.value })} dir="ltr" /></label>
    <label>{t("New password")}<input required minLength={12} maxLength={72} type="password" autoComplete="new-password" value={form.newPassword} onChange={e => setForm({ ...form, newPassword: e.target.value })} dir="ltr" /></label>
    <label>{t("Confirm new password")}<input required type="password" autoComplete="new-password" value={form.confirm} onChange={e => setForm({ ...form, confirm: e.target.value })} dir="ltr" /></label>
    <p className={s.empty}>{t("Use at least 12 characters. Changing the password signs out every existing session. Sessions expire after 8 hours; repeated failed sign-ins lock the account for 15 minutes.")}</p>
    <button className={s.btnPrimary} disabled={busy}>{t("Change password")}</button>{msg && <p role="status">{msg}</p>}
  </form></section>;
}

// ── Users (super administrator only) ─────────────────────────────────────────

const U_EMPTY = { username: "", displayName: "", password: "", role: "counter" as AdminRole, active: true };

export function UsersPanel() {
  const { t, err: fmtErr } = useAdminFmt();
  const [rows, setRows] = useState<AdminUserRow[]>([]);
  const [form, setForm] = useState(U_EMPTY);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [resetFor, setResetFor] = useState<number | null>(null);
  const [newPassword, setNewPassword] = useState("");

  const load = useCallback(() => adminUsers().then(r => setRows(r.users)).catch(e => setMsg(fmtErr(e))), [fmtErr]);
  useEffect(() => { load(); }, [load]);

  async function create(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMsg("");
    try {
      await adminCreateUser({ username: form.username.trim(), password: form.password, role: form.role, displayName: form.displayName.trim() || undefined, active: form.active });
      setForm(U_EMPTY); setMsg(t("User created.")); await load();
    } catch (ex) { setMsg(fmtErr(ex)); } finally { setBusy(false); }
  }

  async function update(user: AdminUserRow, patch: { role?: AdminRole; active?: boolean }) {
    setMsg("");
    try { await adminUpdateUser(user.id, patch); setMsg(t("User updated.")); await load(); }
    catch (ex) { setMsg(fmtErr(ex)); }
  }

  async function resetPassword(id: number) {
    setMsg("");
    try { await adminResetPassword(id, newPassword); setNewPassword(""); setResetFor(null); setMsg(t("Password reset.")); }
    catch (ex) { setMsg(fmtErr(ex)); }
  }

  const roleName = (r: string) => (r === "superadmin" ? t("Super admin") : r === "admin" ? t("Manager") : t("Counter"));
  return <section>
    <header className={s.panelHead}><div><span className={s.eyebrow}>{t("Users")}</span><h1>{t("User management")}</h1></div></header>
    <form className={`${s.card} ${s.adminForm}`} onSubmit={create}>
      <h2>{t("Create user")}</h2>
      <p className={s.empty}>{t("Add a super administrator (full access and customer list), manager or counter operator.")}</p>
      <div className={s.row2}>
        <label>{t("Username")}<input required minLength={3} maxLength={50} pattern="[A-Za-z0-9._-]+" autoComplete="off" value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} dir="ltr" /></label>
        <label>{t("Name (optional)")}<input maxLength={100} value={form.displayName} onChange={e => setForm({ ...form, displayName: e.target.value })} /></label>
        <label>{t("Password")}<input required minLength={12} maxLength={72} type="password" autoComplete="new-password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} dir="ltr" /></label>
        <label>{t("Role")}<select value={form.role} onChange={e => setForm({ ...form, role: e.target.value as AdminRole })}>
          <option value="superadmin">{t("Super admin — everything + customer list")}</option>
          <option value="admin">{t("Manager — permissions per Role permissions")}</option>
          <option value="counter">{t("Counter — permissions per Role permissions")}</option>
        </select></label>
        <label>{t("Status")}<select value={String(form.active)} onChange={e => setForm({ ...form, active: e.target.value === "true" })}><option value="true">{t("Active")}</option><option value="false">{t("Inactive")}</option></select></label>
      </div>
      <button className={s.btnPrimary} disabled={busy}>{busy ? t("Creating…") : t("Create user")}</button>
      {msg && <p role="status">{msg}</p>}
    </form>
    <div className={s.card}>
      <table className={s.table}><thead><tr><th>{t("Username")}</th><th>{t("Name")}</th><th>{t("Role")}</th><th>{t("Status")}</th><th>{t("Actions")}</th></tr></thead>
        <tbody>{rows.map(u => <tr key={u.id}>
          <td><code dir="ltr">{u.username}</code></td>
          <td>{u.displayName ?? "—"}</td>
          <td><select value={u.role} onChange={e => update(u, { role: e.target.value as AdminRole })}>
            <option value="superadmin">{roleName("superadmin")}</option>
            <option value="admin">{roleName("admin")}</option>
            <option value="counter">{roleName("counter")}</option>
          </select></td>
          <td><span className={s.badge} data-tone={u.active ? "active" : "muted"}>{u.active ? t("Active") : t("Inactive")}</span></td>
          <td>
            <button type="button" className={s.ghost} onClick={() => update(u, { active: !u.active })}>{u.active ? t("Disable") : t("Enable")}</button>
            <button type="button" className={s.ghost} onClick={() => { setResetFor(u.id); setNewPassword(""); }}>{t("Reset password")}</button>
          </td>
        </tr>)}</tbody></table>
      {!rows.length && <p className={s.empty}>{t("No users yet.")}</p>}
      {resetFor !== null && <div className={s.adminForm} style={{ marginTop: 16 }}>
        <label>{t("New password")}<input type="password" minLength={12} maxLength={72} autoComplete="new-password" value={newPassword} onChange={e => setNewPassword(e.target.value)} dir="ltr" /></label>
        <div className={s.filters}>
          <button type="button" className={s.btnPrimary} disabled={newPassword.length < 12} onClick={() => resetPassword(resetFor)}>{t("Save password")}</button>
          <button type="button" className={s.ghost} onClick={() => setResetFor(null)}>{t("Close")}</button>
        </div>
      </div>}
    </div>
  </section>;
}
