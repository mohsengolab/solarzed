"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { adminPermissions, adminSavePermissions, type EditableRole, type PermissionPage, type RolePermissions } from "@/lib/api";
import { useAdminFmt } from "./AdminKit";
import s from "./admin.module.css";
import r from "./roles.module.css";

// ── What the signed-in staff member may do ────────────────────────────────────
// The API enforces every permission; the UI uses the same list only to hide what would be refused.

const PermsContext = createContext<ReadonlySet<string>>(new Set());
export const PermsProvider = PermsContext.Provider;

/** `can("rolls.edit")` — true when the signed-in role has that permission. */
export function useCan() {
  const perms = useContext(PermsContext);
  return useCallback((key: string) => perms.has(key), [perms]);
}

// ── Super administrator: choose each role's pages and actions ─────────────────

const ROLE_NAMES: Record<EditableRole, { name: string; hint: string }> = {
  admin: { name: "Manager", hint: "users with the Manager role" },
  counter: { name: "Counter", hint: "users with the Counter role" },
};

// Backend permission catalog sends Persian labels; map page IDs and permission keys to English keys for i18n.
const PERM_PAGES: Record<string, string> = {
  overview: "Overview",
  reports: "Reports",
  stats: "Statistics",
  warranties: "Warranties",
  review: "Photo review",
  partners: "Partners",
  claims: "Service requests",
  tickets: "Tickets",
  rolls: "Rolls",
  warehouses: "Warehouses",
  products: "Products",
  customers: "Customers (confidential)",
  labels: "Labels & cartons",
  history: "Change log",
  sms: "SMS",
  settings: "Settings",
  confidential: "Confidential information",
};

const PERM_ITEMS: Record<string, string> = {
  "overview.view": "View page",
  "reports.view": "View reports and Excel export",
  "stats.view": "View sales, installation, installer and geography statistics",
  "warranties.view": "View warranties list and photos",
  "warranties.edit": "Approve / reject warranties and resend gold card",
  "review.view": "View installer registrations and photos",
  "review.edit": "Approve / reject installation photos",
  "partners.view": "View partners",
  "partners.edit": "Add partner and change status",
  "claims.view": "View service requests",
  "claims.edit": "Create and manage service requests",
  "tickets.view": "View tickets",
  "tickets.edit": "Reply, close and reopen tickets",
  "rolls.view": "View rolls list and history",
  "rolls.edit": "Edit stock, status and move between warehouses",
  "rolls.transfer": "Transfer rolls to seller / installer by mobile and ROLL NO",
  "rolls.create": "Receive (create) new rolls",
  "rolls.delete": "Delete rolls",
  "warehouses.view": "View warehouses",
  "warehouses.edit": "Add, edit and delete warehouses",
  "products.view": "View products",
  "products.edit": "Add, edit and delete products",
  "customers.view": "View customer list",
  "labels.view": "View carton ROLL NOs",
  "labels.edit": "Issue warranty cards and view full details",
  "labels.transfer": "Transfer cartons to seller / installer by ROLL NO",
  "history.view": "View change log",
  "sms.view": "View SMS settings and log",
  "sms.edit": "Change settings and send SMS",
  "settings.view": "View settings",
  "settings.edit": "Change warranty coverage settings",
  "codes.view": "View full warranty code & Serial Number (edit Batch, supplier, size)",
};

const viewKey = (page: PermissionPage) => page.items.find(i => i.key.endsWith(".view"))?.key;
const same = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every(k => b.has(k));

export function RolesPanel() {
  const { t, n, err: fmtErr } = useAdminFmt();
  const [data, setData] = useState<RolePermissions | null>(null);
  const [role, setRole] = useState<EditableRole>("admin");
  const [draft, setDraft] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    adminPermissions().then(d => { setData(d); setDraft(new Set(d.roles.admin)); })
      .catch(e => setMsg({ ok: false, text: fmtErr(e) }));
  }, [fmtErr]);

  const saved = useMemo(() => new Set(data?.roles[role] ?? []), [data, role]);
  const dirty = data != null && !same(draft, saved);

  function pickRole(next: EditableRole) {
    if (next === role || !data) return;
    if (dirty && !window.confirm(t("Changes for this role have not been saved. Continue without saving?"))) return;
    setRole(next); setDraft(new Set(data.roles[next])); setMsg(null);
  }

  function toggle(page: PermissionPage, key: string) {
    const next = new Set(draft);
    const view = viewKey(page);
    if (next.has(key)) {
      next.delete(key);
      // Without the page, none of its actions make sense.
      if (key === view) page.items.forEach(i => next.delete(i.key));
    } else {
      next.add(key);
      if (view) next.add(view);
    }
    setDraft(next); setMsg(null);
  }

  function togglePage(page: PermissionPage) {
    const next = new Set(draft);
    const anyOn = page.items.some(i => next.has(i.key));
    page.items.forEach(i => (anyOn ? next.delete(i.key) : next.add(i.key)));
    setDraft(next); setMsg(null);
  }

  async function save() {
    setBusy(true); setMsg(null);
    try {
      const res = await adminSavePermissions(role, [...draft]);
      setData(d => d && { ...d, roles: { ...d.roles, [role]: res.permissions } });
      setDraft(new Set(res.permissions));
      setMsg({ ok: true, text: t("Permissions for role “{role}” saved. They take effect on users' next request.", { role: t(ROLE_NAMES[role].name) }) });
    } catch (e) { setMsg({ ok: false, text: fmtErr(e) }); } finally { setBusy(false); }
  }

  const pagesOn = data ? data.catalog.filter(p => p.items.some(i => draft.has(i.key))).length : 0;

  return <section>
    <header className={s.panelHead}><div><span className={s.eyebrow}>{t("Users")}</span><h1>{t("Role permissions")}</h1></div></header>

    <div className={s.reportTabs} role="tablist" aria-label={t("Role")}>
      {(Object.keys(ROLE_NAMES) as EditableRole[]).map(k => (
        <button key={k} type="button" role="tab" aria-selected={role === k} onClick={() => pickRole(k)}
          className={role === k ? s.reportTabActive : s.reportTab}>{t(ROLE_NAMES[k].name)}</button>
      ))}
    </div>

    <div className={s.card}>
      <p className={r.summary}>
        {t("Choose which pages {role} see and what they can do on each page. The Super Admin always has full access. Currently {n} pages are enabled for this role.", { role: t(ROLE_NAMES[role].hint), n: n(pagesOn) })}
      </p>
      {!data && !msg && <p className={s.empty}>{t("Loading…")}</p>}
      {data && <div className={r.grid}>
        {data.catalog.map(page => {
          const on = page.items.some(i => draft.has(i.key));
          const pageLabel = t(PERM_PAGES[page.page] ?? page.label);
          return <div key={page.page} className={r.page} data-off={!on}>
            <label className={r.pageName}>
              <input type="checkbox" checked={on} onChange={() => togglePage(page)} aria-label={t("All permissions for {page}", { page: pageLabel })} />
              <span>{pageLabel}<small>{on ? t("{on} of {total} enabled", { on: n(page.items.filter(i => draft.has(i.key)).length), total: n(page.items.length) }) : t("Hidden")}</small></span>
            </label>
            <div className={r.items}>
              {page.items.map(item => (
                <label key={item.key} className={r.chip} data-on={draft.has(item.key)} data-kind={item.key.endsWith(".view") ? "view" : "action"}>
                  <input type="checkbox" checked={draft.has(item.key)} onChange={() => toggle(page, item.key)} />
                  {t(PERM_ITEMS[item.key] ?? item.label)}
                </label>
              ))}
            </div>
          </div>;
        })}
      </div>}

      {data && <div className={r.bar}>
        <button type="button" className={s.btnPrimary} disabled={busy || !dirty} onClick={save}>{busy ? t("Saving…") : t("Save permissions")}</button>
        <button type="button" className={s.ghost} disabled={busy || !dirty} onClick={() => { setDraft(new Set(saved)); setMsg(null); }}>{t("Revert changes")}</button>
        <button type="button" className={s.ghost} disabled={busy} onClick={() => { setDraft(new Set(data.defaults[role])); setMsg(null); }}>{t("Reset to defaults")}</button>
        {dirty && <span className={r.dirty}>{t("Unsaved changes")}</span>}
      </div>}
      {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? undefined : s.errorText}>{msg.text}</p>}
    </div>
  </section>;
}
