"use client";

import { useState, useEffect, useCallback, useRef, FormEvent, type JSX } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import {
  adminLogin, adminLogout, adminSession, adminOverview, adminWarranties, adminDecision,
  adminRollsSearch, adminCreateRolls, adminUpdateRoll, adminDeleteRoll, adminRollHistory, type RollHistoryEvent, adminGetSettings, adminSaveSettings,
  adminBoxLabels, managementFetch, ADMIN_UNAUTHORIZED,
} from "@/lib/api";
import styles from "./admin.module.css";
import { backdropProps } from "@/components/backdrop";
import labelsStyle from "./labels.module.css";
import BoxLabelsPanel from "./BoxLabelsPanel";
import BoxTransfers, { queueTransfer } from "./BoxTransfers";
import RollHolders from "./RollHolders";
import { printQrLabels, printQrImage } from "./qrPrint";
import { ProductsPanel, CustomersPanel, AccountPanel, UsersPanel } from "./ManagementPanels";
import { WarehousesPanel, WarehouseIcon, PersonIcon } from "./WarehousesPanel";
import { ProductGroupsPanel } from "./ProductGroupsPanel";
import { productGroups, type ProductGroup } from "@/lib/api";
import TicketsPanel from "./TicketsPanel";
import StatsPanel from "./StatsPanel";
import { PartnersPanel, ReviewPanel, WarrantyPhotos } from "./PartnersPanels";
import SerialInput from "@/components/SerialInput";
import SmsSettingsPanel from "./SmsSettingsPanel";
import { ClaimsPanel, HistoryPanel, WarrantyActivity } from "./ClaimsPanels";
import { RolesPanel, PermsProvider, useCan } from "./RolesPanel";
import { usePaged, SortTh, Pager, FilterBar, countActive, downloadExcel, useAdminFmt, STATUS_LABELS, FLAG_LABELS } from "./AdminKit";
import { ReportWarranties, ReportRolls } from "./Reports";
import { formatPhone } from "@/lib/countries";

type Role = "superadmin" | "admin" | "counter";
const VIEWS = ["overview", "stats", "reports", "warranties", "review", "partners", "claims", "rolls", "transfers", "holders", "warehouses", "groups", "products", "customers", "tickets", "labels", "history", "sms", "settings", "account", "users", "roles"] as const;
type View = typeof VIEWS[number];
const LABELS: Record<View, string> = {
  overview: "Overview", stats: "Statistics", reports: "Reports", warranties: "Warranties", review: "Photo review (counter)", partners: "Partners", claims: "Service requests", history: "Change log", rolls: "Rolls", transfers: "Transfer rolls", holders: "Roll holders", warehouses: "Warehouses", groups: "Product groups", products: "Products",
  labels: "Labels", customers: "Customers", tickets: "Tickets", sms: "SMS", settings: "Settings", account: "Account", users: "Users", roles: "Role permissions",
};
// Which pages a role sees is chosen by the super administrator; the API sends the role's permissions
// with the session. Users and role permissions belong to the super administrator alone; everyone has their own account.
type Session = { role: Role; perms: ReadonlySet<string> };
function allowedViews({ role, perms }: Session): View[] {
  return VIEWS.filter(v => {
    if (v === "account") return true;
    if (v === "users" || v === "roles") return role === "superadmin";
    // The super administrator decides warranties (with their photos) from Warranties.
    if (v === "review" && role === "superadmin") return false;
    // Sending rolls is its own page; the super administrator gives it to roles with rolls.transfer / labels.transfer.
    if (v === "transfers" || v === "holders") return perms.has("rolls.transfer") || perms.has("labels.transfer");
    if (v === "groups") return perms.has("products.view");
    return perms.has(`${v}.view`);
  });
}
const roleFromSession = (value: string): Role => value === "superadmin" || value === "counter" ? value : "admin";
const sessionFrom = (s: { role: string; permissions?: string[] }): Session => ({ role: roleFromSession(s.role), perms: new Set(s.permissions ?? []) });

// ── SVG Nav Icons ─────────────────────────────────────────────────────────────
const NavIcons: Record<View, JSX.Element> = {
  overview: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>,
  stats:    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3v18h18"/><path d="M7 15l4-5 3 3 5-7"/></svg>,
  reports:  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>,
  warranties:<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/></svg>,
  claims:   <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="12" x2="12" y2="15"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>,
  history:  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>,
  warehouses: <WarehouseIcon />,
  review:   <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M8 5l1.5-2h5L16 5"/></svg>,
  partners: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>,
  rolls:    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><ellipse cx="12" cy="12" rx="10" ry="4"/><path d="M2 12v6c0 2.2 4.5 4 10 4s10-1.8 10-4v-6"/><path d="M2 6v6c0 2.2 4.5 4 10 4s10-1.8 10-4V6"/></svg>,
  transfers:<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 3l4 4-4 4"/><path d="M21 7H9"/><path d="M7 21l-4-4 4-4"/><path d="M3 17h12"/></svg>,
  holders:  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="7" r="4"/><path d="M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2"/><ellipse cx="19" cy="15" rx="3" ry="1.5"/><path d="M16 15v4c0 .8 1.3 1.5 3 1.5s3-.7 3-1.5v-4"/></svg>,
  groups:   <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><path d="M17 13v8M13 17h8"/></svg>,
  products: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>,
  labels:   <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>,
  customers:<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>,
  tickets:  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 11.5a2.5 2.5 0 0 1 0 5v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2.5 2.5 0 0 0 0-5v-2a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><line x1="12" y1="6" x2="12" y2="18" strokeDasharray="2 3"/></svg>,
  sms:      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>,
  settings: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>,
  account:  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>,
  roles:    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><circle cx="12" cy="10" r="2"/><path d="M12 12v4"/></svg>,
  users:    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="7" r="4"/><path d="M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/><path d="M21 21v-2a4 4 0 0 0-3-3.87"/></svg>,
};
const viewFromHash = (): View => {
  const h = typeof window === "undefined" ? "" : window.location.hash.slice(1);
  return (VIEWS as readonly string[]).includes(h) ? h as View : "overview";
};

export default function AdminPage() {
  const { t } = useAdminFmt();
  const [state, setState] = useState<"checking" | "out" | "in">("checking");
  const [view, setView] = useState<View>("overview");
  const [session, setSession] = useState<Session>({ role: "admin", perms: new Set() });
  const allowed = allowedViews(session);
  const allowedKey = allowed.join(",");

  const enter = useCallback((next: Session) => {
    setSession(next);
    const views = allowedViews(next), wanted = viewFromHash();
    setView(views.includes(wanted) ? wanted : views[0]);
    setState("in");
  }, []);

  // Restore an existing HttpOnly-cookie session; any 401 later returns to the sign-in form.
  useEffect(() => {
    let live = true;
    adminSession()
      .then(s => { if (live) enter(sessionFrom(s)); })
      .catch(() => { if (live) setState("out"); });
    return () => { live = false; };
  }, [enter]);

  useEffect(() => {
    const out = () => setState("out");
    const views = allowedKey.split(",");
    const hash = () => setView(v => (views.includes(viewFromHash()) ? viewFromHash() : v));
    window.addEventListener(ADMIN_UNAUTHORIZED, out);
    window.addEventListener("hashchange", hash);
    return () => { window.removeEventListener(ADMIN_UNAUTHORIZED, out); window.removeEventListener("hashchange", hash); };
  }, [allowedKey]);

  // The super administrator may change this role's permissions at any time; pick them up when the tab comes back.
  useEffect(() => {
    if (state !== "in") return;
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      adminSession().then(s => {
        const next = sessionFrom(s);
        setSession(prev => prev.role === next.role && prev.perms.size === next.perms.size && [...next.perms].every(k => prev.perms.has(k)) ? prev : next);
      }).catch(() => {});
    };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [state]);

  const nav = useCallback((v: View) => {
    setView(v);
    if (window.location.hash.slice(1) !== v) window.history.pushState(null, "", `#${v}`);
  }, []);

  if (state === "checking") return <div className={styles.loginWrap}><p className={styles.loading}>{t("Loading…")}</p></div>;
  if (state === "out") return <LoginView onLogin={enter} />;
  return <PermsProvider value={session.perms}>
    <AdminApp view={view} role={session.role} allowed={allowed} onNav={nav} onLogout={() => { adminLogout().catch(() => {}).finally(() => setState("out")); }} />
  </PermsProvider>;
}

// ── Login ────────────────────────────────────────────────────────────────────

function LoginView({ onLogin }: { onLogin: (session: Session) => void }) {
  const { t, err: fmtErr } = useAdminFmt();
  const [username, setUsername] = useState("");
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErr("");
    try {
      const login = await adminLogin(username.trim(), pw);
      setPw("");
      // The session carries the role's current permissions; fall back to the role alone if it cannot be read.
      onLogin(await adminSession().then(sessionFrom).catch(() => sessionFrom(login)));
    } catch (ex: unknown) {
      setErr(fmtErr(ex, "Login failed"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={styles.loginWrap}>
      <form onSubmit={onSubmit} className={styles.loginCard}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={styles.loginLogo} src="/assets/solarzed-original.png" alt="SOLARZED" width={200} height={40} />
        <h1>{t("Warranty administration")}</h1>
        <p>{t("Sign in to review installations, manage rolls and set coverage.")}</p>
        <label htmlFor="username">{t("Username")}</label>
        <input id="username" autoComplete="username" required maxLength={100} value={username} onChange={e => setUsername(e.target.value)} />
        <label htmlFor="pw">{t("Admin password")}</label>
        <input id="pw" type="password" autoComplete="current-password" required maxLength={200} value={pw} onChange={e => setPw(e.target.value)} />
        <button type="submit" disabled={loading}>
          {loading ? t("Signing in…") : t("Sign in ↗")}
        </button>
        {err && <p className={styles.loginErr} role="alert">{err}</p>}
      </form>
    </div>
  );
}

// ── App shell ────────────────────────────────────────────────────────────────

const NAV_GROUPS: { label?: string; views: View[] }[] = [
  { views: ["overview", "stats", "reports"] },
  { label: "Management", views: ["warranties", "review", "partners", "claims", "tickets", "rolls", "transfers", "holders", "warehouses", "groups", "products", "customers", "labels", "history"] },
  { label: "Configuration", views: ["sms", "settings"] },
  { label: "Account", views: ["account", "users", "roles"] },
];

function AdminApp({ view: wanted, role, allowed, onNav, onLogout }: { view: View; role: Role; allowed: readonly View[]; onNav: (v: View) => void; onLogout: () => void }) {
  const { t } = useAdminFmt();
  // Never render a page the role is not allowed (e.g. right after the super administrator takes it away).
  const view = allowed.includes(wanted) ? wanted : allowed[0];
  return (
    <div className={styles.app}>
      <aside className={styles.side}>
        <Link href="/" className={styles.brand}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/solarzed-original.png" alt="SOLARZED" width={140} height={28} />
          <span className={styles.brandBadge}>{t("ADMIN")}</span>
        </Link>

        <nav aria-label={t("Administration")} className={styles.nav}>
          {NAV_GROUPS.map((group, gi) => {
            const items = group.views.filter(v => allowed.includes(v));
            if (!items.length) return null;
            return (
              <div key={gi} className={styles.navGroup}>
                {group.label && <span className={styles.navGroupLabel}>{t(group.label)}</span>}
                {items.map(v => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => onNav(v)}
                    aria-current={view === v ? "page" : undefined}
                    className={`${styles.navBtn} ${view === v ? styles.navActive : ""}`}
                  >
                    <span className={styles.navIconWrap} aria-hidden="true">{NavIcons[v]}</span>
                    <span className={styles.navLabel}>{t(LABELS[v])}</span>
                  </button>
                ))}
              </div>
            );
          })}
        </nav>

        <div className={styles.sideFooter}>
          <button type="button" className={styles.logout} onClick={onLogout}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>
            </svg>
            {t("Sign out")}
          </button>
        </div>
      </aside>
      <main className={styles.main}>
        {view === "overview"  && <OverviewPanel onNav={onNav} />}
        {view === "stats"     && <StatsPanel />}
        {view === "reports"   && <ReportsPanel />}
        {view === "products"  && <ProductsPanel />}
        {view === "groups"    && <ProductGroupsPanel />}
        {view === "customers" && <CustomersPanel />}
        {view === "account"   && <AccountPanel role={role} />}
        {view === "users"     && <UsersPanel />}
        {view === "roles"     && <RolesPanel />}
        {view === "warranties"&& <WarrantiesPanel />}
        {view === "review"    && <ReviewPanel />}
        {view === "partners"  && <PartnersPanel onReview={() => onNav("warranties")} />}
        {view === "claims"    && <ClaimsPanel />}
        {view === "tickets"   && <TicketsPanel />}
        {view === "history"   && <HistoryPanel />}
        {view === "rolls"     && <RollsPanel />}
        {view === "transfers" && <BoxTransfers />}
        {view === "holders"   && <RollHolders />}
        {view === "warehouses"&& <WarehousesPanel />}
        {view === "labels"    && <BoxLabelsPanel onSettings={() => onNav("settings")} />}
        {view === "sms"       && <SmsSettingsPanel />}
        {view === "settings"  && <SettingsPanel />}
      </main>
    </div>
  );
}

const Badge = ({ value }: { value: string }) => {
  const { t } = useAdminFmt();
  return <span className={styles.badge} data-tone={value}>{t(STATUS_LABELS[value] ?? value)}</span>;
};

// ── Overview ─────────────────────────────────────────────────────────────────

type OverviewData = { total: number; pending: number; active: number; rejected: number; rollCount: number; openClaims: number; overdueClaims: number;
  queue: { code: string; make: string; model: string; installed: string; flagsJson: string }[] };

function OverviewPanel({ onNav }: { onNav: (v: View) => void }) {
  const { t, n, err } = useAdminFmt();
  const [data, setData] = useState<OverviewData | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => adminOverview().then(d => { setData(d as OverviewData); setError(""); }).catch(e => setError(err(e))), [err]);
  useEffect(() => { load(); }, [load]);

  if (error && !data) return <p role="alert" className={styles.errorText}>{error}</p>;
  if (!data) return <p className={styles.loading}>{t("Loading…")}</p>;
  const d = data;

  return (
    <section>
      <header className={styles.panelHead}>
        <div><span className={styles.eyebrow}>{t("Overview")}</span><h1>{t("Warranty operations")}</h1></div>
        <button type="button" className={styles.ghost} onClick={load}>{t("Refresh")}</button>
      </header>
      <div className={styles.kpis}>
        {[["Total", d.total], ["Pending", d.pending], ["Active", d.active], ["Rejected", d.rejected], ["Rolls", d.rollCount]].map(([k, v]) => (
          <div key={String(k)} className={styles.kpi}><span>{t(String(k))}</span><b>{n(Number(v))}</b></div>
        ))}
        <button type="button" className={styles.kpi} onClick={() => onNav("claims")} style={{ textAlign: "inherit", cursor: "pointer" }}>
          <span>{t("Open service requests")}</span><b>{n(Number(d.openClaims ?? 0))}</b>
        </button>
        <button type="button" className={styles.kpi} onClick={() => onNav("claims")} style={{ textAlign: "inherit", cursor: "pointer" }}>
          <span>{t("Overdue service requests")}</span><b style={d.overdueClaims ? { color: "var(--sz-red)" } : undefined}>{n(Number(d.overdueClaims ?? 0))}</b>
        </button>
      </div>
      <div className={styles.card}>
        <h2>{t("Review queue")}</h2>
        {d.queue.length === 0
          ? <p className={styles.empty}>{t("Queue is empty.")}</p>
          : <table className={styles.table}>
              <thead><tr><th>{t("Code")}</th><th>{t("Vehicle")}</th><th>{t("Installed")}</th><th>{t("Flags")}</th></tr></thead>
              <tbody>
                {d.queue.map(w => (
                  <tr key={w.code} onClick={() => onNav("warranties")} style={{ cursor: "pointer" }}>
                    <td><code dir="ltr">{w.code}</code></td>
                    <td>{w.make} {w.model}</td>
                    <td>{w.installed}</td>
                    <td>{(JSON.parse(w.flagsJson || "[]") as string[]).map(x => t(FLAG_LABELS[x] ?? x)).join(", ") || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
        }
      </div>
    </section>
  );
}

// ── Reports ───────────────────────────────────────────────────────────────────

type ReportTab = "warranties" | "rolls" | "summary";

function ReportsPanel() {
  const { t } = useAdminFmt();
  const [tab, setTab] = useState<ReportTab>("summary");
  return (
    <section>
      <header className={styles.panelHead}>
        <div><span className={styles.eyebrow}>{t("Reports")}</span><h1>{t("Comprehensive reporting")}</h1></div>
      </header>
      <div className={styles.reportTabs}>
        {([["summary", "Summary"], ["warranties", "Warranties report"], ["rolls", "Rolls report"]] as [ReportTab, string][]).map(([key, label]) => (
          <button key={key} type="button" onClick={() => setTab(key)} className={tab === key ? styles.reportTabActive : styles.reportTab}>{t(label)}</button>
        ))}
      </div>
      {tab === "summary"    && <ReportSummary />}
      {tab === "warranties" && <ReportWarranties />}
      {tab === "rolls"      && <ReportRolls />}
    </section>
  );
}

function ReportSummary() {
  const { t, n, err: fmtErr } = useAdminFmt();
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  useEffect(() => {
    let live = true;
    adminOverview()
      .then(d => { if (live) { setData(d as OverviewData); setLoading(false); } })
      .catch(e => { if (live) { setErr(fmtErr(e)); setLoading(false); } });
    return () => { live = false; };
  }, [fmtErr]);

  if (loading) return <p className={styles.loading}>{t("Loading…")}</p>;
  if (err) return <p className={styles.errorText}>{err}</p>;
  if (!data) return null;

  const pctActive   = data.total ? Math.round((data.active   / data.total) * 100) : 0;
  const pctPending  = data.total ? Math.round((data.pending  / data.total) * 100) : 0;
  const pctRejected = data.total ? Math.round((data.rejected / data.total) * 100) : 0;

  return (
    <>
      <div className={styles.kpiGrid}>
        <div className={styles.kpiCard} data-accent="teal">
          <span className={styles.kpiLabel}>{t("Total warranties")}</span>
          <span className={styles.kpiValue}>{n(data.total)}</span>
          <span className={styles.kpiSub}>{t("All registrations")}</span>
        </div>
        <div className={styles.kpiCard} data-accent="green">
          <span className={styles.kpiLabel}>{t("Active")}</span>
          <span className={styles.kpiValue}>{n(data.active)}</span>
          <span className={styles.kpiSub}>{t("{n}% of total", { n: n(pctActive) })}</span>
        </div>
        <div className={styles.kpiCard} data-accent="yellow">
          <span className={styles.kpiLabel}>{t("Pending review")}</span>
          <span className={styles.kpiValue}>{n(data.pending)}</span>
          <span className={styles.kpiSub}>{t("{n}% of total", { n: n(pctPending) })}</span>
        </div>
        <div className={styles.kpiCard} data-accent="red">
          <span className={styles.kpiLabel}>{t("Rejected")}</span>
          <span className={styles.kpiValue}>{n(data.rejected)}</span>
          <span className={styles.kpiSub}>{t("{n}% of total", { n: n(pctRejected) })}</span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>{t("Available rolls")}</span>
          <span className={styles.kpiValue}>{n(data.rollCount)}</span>
          <span className={styles.kpiSub}>{t("In system")}</span>
        </div>
      </div>

      {data.queue.length > 0 && (
        <div className={styles.card}>
          <h2>{t("Review queue ({n} items)", { n: n(data.queue.length) })}</h2>
          <table className={styles.table}>
            <thead><tr><th>{t("Code")}</th><th>{t("Vehicle")}</th><th>{t("Installed")}</th><th>{t("Flags")}</th></tr></thead>
            <tbody>
              {data.queue.map(w => (
                <tr key={w.code}>
                  <td><code dir="ltr">{w.code}</code></td>
                  <td>{w.make} {w.model}</td>
                  <td>{w.installed}</td>
                  <td>{(JSON.parse(w.flagsJson || "[]") as string[]).map(x => t(FLAG_LABELS[x] ?? x)).join(", ") || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

// ── Warranties ───────────────────────────────────────────────────────────────

type WRow = { code: string; cardKey?: string | null; owner: string; phone: string; make: string; model: string; vin: string; plate: string; type: string; installer: string;
  installed: string; status: string; flagsJson: string; filmEnds: string | null; createdAt: string; filmSerial: string; invoiceNumber: string } & Record<string, unknown>;

const FLAGS = ["roll_unknown", "roll_not_approved", "roll_not_distributed", "roll_void", "type_mismatch", "vin_repeat", "roll_high_count", "roll_burst", "roll_overuse"];
// The printed warranty QR opens the owner's gold card by its key; the warranty number is never printed for the customer.
const cardUrl = (site: string, key?: string | null) => `${site.replace(/\/+$/, "")}/card#${key ?? ""}`;
const W_EMPTY = { q: "", type: "", flagged: "", flag: "", make: "", installer: "", installedFrom: "", installedTo: "", createdFrom: "", createdTo: "", expiringDays: "" };

// Rows carry `ref`, an opaque handle for decisions; managers see the code masked (last four characters).
const loadWarranties = (q: string) => adminWarranties<WRow>(q).then(r => {
  const refs = (r as unknown as { refs?: string[] }).refs ?? [];
  return { ...r, items: r.items.map((w, i) => ({ ...w, ref: refs[i] ?? w.code })) };
});

function WarrantiesPanel() {
  const { t, n, rtl, msg: apiMsg, err: fmtErr } = useAdminFmt();
  const can = useCan();
  const seesCodes = can("codes.view");
  const [status, setStatus] = useState("");
  const [f, setF] = useState(W_EMPTY);
  const [selected, setSelected] = useState<WRow | null>(null);
  const [decStatus, setDecStatus] = useState("active");
  const [decNote, setDecNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [checked, setChecked] = useState<Record<string, WRow>>({});
  const [site, setSite] = useState("");
  const [qrs, setQrs] = useState<Record<string, string>>({});
  const [qrError, setQrError] = useState("");
  const [width, setWidth] = useState(80);
  const [height, setHeight] = useState(50);

  const list = usePaged<WRow>(loadWarranties, { ...f, status }, { sort: "createdAt" });
  const set = (k: keyof typeof W_EMPTY) => (e: { target: { value: string } }) => setF(p => ({ ...p, [k]: e.target.value }));

  useEffect(() => {
    adminBoxLabels().then(r => setSite(r.siteUrl)).catch(() => setQrError(t("Failed to load public website URL. Set it under Labels → Print setup.")));
  }, [t]);

  const printable = Object.values(checked).filter(w => w.status !== "rejected");
  const printableKey = printable.map(w => `${w.code}=${w.cardKey ?? ""}`).join("|");

  useEffect(() => {
    if (!site) return;
    let cancelled = false;
    Promise.all(printableKey.split("|").filter(Boolean).map(entry => entry.split("=")).map(async ([code, key]) =>
      [code, await QRCode.toDataURL(cardUrl(site, key), { errorCorrectionLevel: "M", margin: 4, scale: 8 })] as const,
    )).then(entries => { if (!cancelled) setQrs(Object.fromEntries(entries)); })
      .catch(ex => { if (!cancelled) setQrError(fmtErr(ex, "Failed to generate QR.")); });
    return () => { cancelled = true; };
  }, [printableKey, site, fmtErr]);

  async function decide() {
    if (!selected) return;
    setSaving(true);
    setMsg("");
    try {
      const r = await adminDecision(String(selected.ref ?? selected.code), decStatus, decNote);
      list.reload();
      // Activation also texts the owner the gold card; if that failed, stay open so the reason is seen.
      if (r?.smsError) { setMsg(t("Saved, but the gold card SMS was not sent: {error}", { error: apiMsg(r.smsError) })); return; }
      setMsg(t("Saved."));
      setSelected(null);
    } catch (e: unknown) {
      setMsg(fmtErr(e, "Error"));
    } finally {
      setSaving(false);
    }
  }

  async function printQr() {
    setQrError("");
    if (width < 60 || width > 150 || height < 40 || height > 150 || !Number.isFinite(width + height)) {
      setQrError(t("Label size must be 60–150 mm wide and 40–150 mm high.")); return;
    }
    if (!site || !printable.length || printable.some(w => !qrs[w.code])) {
      setQrError(t("Select warranties and wait for their QR previews.")); return;
    }
    await printQrLabels("Solarzed warranty QR", width, height, printable.map(w => ({
      qr: qrs[w.code],
      alt: t("Verify warranty {code}", { code: w.code }),
      title: t("Scan to verify warranty"),
      lines: [`${w.make} ${w.model} · ${w.type === "ppf" ? "PPF" : t("Window film")}`, t("Installed {date}", { date: w.installed }),
        ...(w.status === "active" && w.filmEnds ? [t("Film warranty until {date}", { date: w.filmEnds })] : [t("Status: {status}", { status: t(STATUS_LABELS[w.status] ?? w.status) })])],
      footer: new URL(site).host,
    })));
  }

  async function exportCsv() {
    try {
      const all = await adminWarranties<WRow>(list.exportQuery);
      downloadExcel("warranties", all.items, [["code", t("Code")], ["status", t("Status")], ["type", t("Type")], ["owner", t("Owner")], ["phone", t("Mobile")],
        ["make", t("Make")], ["model", t("Model")], ["vin", "VIN"], ["plate", t("Plate")], ["filmSerial", "ROLL NO"], ["usedLengthM", t("Used (m)")], ["invoiceNumber", t("Invoice")],
        ["installer", t("Installer")], ["installed", t("Installed")], ["filmEnds", t("Film ends")], ["reviewedBy", t("Reviewed by")], ["createdAt", t("Registered")]], rtl);
    } catch (e) { setQrError(fmtErr(e, "Export failed.")); }
  }

  const sortProps = { sort: list.sort, onSort: list.toggleSort };
  return (
    <section>
      <header className={styles.panelHead}>
        <div><span className={styles.eyebrow}>{t("Warranties")}</span><h1>{t("Registrations")}</h1></div>
        <button type="button" className={styles.ghost} onClick={exportCsv} disabled={!list.total}>{t("Export Excel (max 200)")}</button>
      </header>
      <div className={styles.filters} role="group" aria-label={t("Status")}>
        {["pending", "active", "rejected", ""].map(st => (
          <button key={st} type="button" onClick={() => setStatus(st)} className={status === st ? styles.segActive : styles.seg} aria-pressed={status === st}>
            {st ? t(STATUS_LABELS[st] ?? st) : t("All")}
          </button>
        ))}
      </div>
      <FilterBar active={countActive(f)} onClear={() => setF(W_EMPTY)}>
        <label className={styles.wide}>{t("Search warranties")}<input type="search" placeholder={t("Code, owner, mobile, VIN, plate, ROLL NO, invoice")} value={f.q} onChange={set("q")} /></label>
        <label>{t("Product type")}<select value={f.type} onChange={set("type")}><option value="">{t("All types")}</option><option value="tint">{t("Window film")}</option><option value="ppf">PPF</option></select></label>
        <label>{t("Flags")}<select value={f.flagged} onChange={set("flagged")}><option value="">{t("Any")}</option><option value="true">{t("Flagged only")}</option><option value="false">{t("Not flagged")}</option></select></label>
        <label>{t("Specific flag")}<select value={f.flag} onChange={set("flag")}><option value="">{t("Any flag")}</option>{FLAGS.map(x => <option key={x} value={x}>{t(FLAG_LABELS[x] ?? x)}</option>)}</select></label>
        <label>{t("Vehicle make / model")}<input value={f.make} onChange={set("make")} /></label>
        <label>{t("Installer / seller")}<input value={f.installer} onChange={set("installer")} /></label>
        <label>{t("Installed from")}<input type="date" value={f.installedFrom} onChange={set("installedFrom")} /></label>
        <label>{t("Installed to")}<input type="date" value={f.installedTo} onChange={set("installedTo")} /></label>
        <label>{t("Registered from")}<input type="date" value={f.createdFrom} onChange={set("createdFrom")} /></label>
        <label>{t("Registered to")}<input type="date" value={f.createdTo} onChange={set("createdTo")} /></label>
        <label>{t("Film warranty expiring")}<select value={f.expiringDays} onChange={set("expiringDays")}><option value="">{t("Any time")}</option><option value="30">{t("Within 30 days")}</option><option value="90">{t("Within 90 days")}</option><option value="365">{t("Within 1 year")}</option></select></label>
      </FilterBar>
      {list.error && <p role="alert" className={styles.errorText}>{list.error}</p>}
      <div className={styles.card}>
        <table className={`${styles.table} ${list.loading ? styles.tableBusy : ""}`}>
          <thead><tr><th title={t("Row number; tick to print warranty QR")}>{t("#")}</th><SortTh column="code" label={t("Code")} {...sortProps} /><SortTh column="owner" label={t("Owner")} {...sortProps} /><SortTh column="make" label={t("Vehicle")} {...sortProps} />
            <SortTh column="type" label={t("Type")} {...sortProps} /><SortTh column="installer" label={t("Installer")} {...sortProps} /><SortTh column="installed" label={t("Installed")} {...sortProps} />
            <SortTh column="filmEnds" label={t("Warranty ends")} {...sortProps} /><SortTh column="status" label={t("Status")} {...sortProps} /><th>{t("Reviewed by (counter)")}</th><th>{t("Flags")}</th></tr></thead>
          <tbody>
            {list.items.map((w, i) => (
              <tr key={String(w.ref ?? w.code)} onClick={() => { setSelected(w); setDecStatus("active"); setDecNote(""); setMsg(""); }} style={{ cursor: "pointer" }}>
                <td onClick={e => e.stopPropagation()} style={{ whiteSpace: "nowrap" }}>
                  <small style={{ opacity: .7, marginInlineEnd: 6 }}>{n((list.page - 1) * list.pageSize + i + 1)}</small>
                  <input type="checkbox" aria-label={t("Select {code} for QR printing", { code: w.code })} disabled={!seesCodes || w.status === "rejected"}
                    checked={!!checked[w.code]}
                    onChange={e => setChecked(c => { const next = { ...c }; if (e.target.checked) next[w.code] = w; else delete next[w.code]; return next; })} />
                </td>
                <td><code dir="ltr">{w.code}</code></td>
                <td>{w.owner}</td>
                <td>{w.make} {w.model}</td>
                <td>{w.type}</td>
                <td>{w.installer}</td>
                <td>{w.installed}</td>
                <td>{w.filmEnds ?? "—"}</td>
                <td><Badge value={w.status} /></td>
                <td>{w.reviewedBy ? String(w.reviewedBy) : "—"}</td>
                <td>{(JSON.parse(w.flagsJson || "[]") as string[]).length || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.loading && !list.items.length && <p className={styles.empty}>{t("No warranties match these filters.")}</p>}
        <Pager page={list.page} pageSize={list.pageSize} total={list.total} loading={list.loading} onPage={list.setPage} />
      </div>

      {seesCodes && <div className={`${styles.card} ${styles.adminForm}`} style={{ marginBottom: 20 }}>
        <h2>{t("Warranty QR codes")}</h2>
        <p className={labelsStyle.help}>{t("Select warranties above to print QR labels (selection persists across pages and filters). Scanning opens the public verification page on {host}. Rejected warranties cannot be printed.", { host: site ? new URL(site).host : t("public website") })}</p>
        {qrError && <p role="alert" className={labelsStyle.error}>{qrError}</p>}
        <div className={labelsStyle.sizes}>
          <label>{t("Width (mm)")}<input type="number" min={60} max={150} value={width} onChange={e => setWidth(Number(e.target.value))} /></label>
          <label>{t("Height (mm)")}<input type="number" min={40} max={150} value={height} onChange={e => setHeight(Number(e.target.value))} /></label>
        </div>
        <div className={styles.filters}>
          <button type="button" className={styles.btnPrimary} onClick={() => { printQr().catch(ex => setQrError(fmtErr(ex, "Print failed."))); }}
            disabled={!site || !printable.length || printable.some(w => !qrs[w.code])}>
            {t("Print warranty QR ({n})", { n: n(printable.length) })}
          </button>
          {printable.length > 0 && <button type="button" className={styles.ghost} onClick={() => setChecked({})}>{t("Clear selection")}</button>}
        </div>
      </div>}

      <div className={labelsStyle.previews}>{printable.map(w => (
        <article key={w.code} className={labelsStyle.preview}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {qrs[w.code] && <img src={qrs[w.code]} alt={`QR ${w.code}`} width={150} height={150} />}
          <div>
            <b>SOLARZED</b>
            <p>{w.make} {w.model} · {w.type === "ppf" ? "PPF" : t("Window film")}</p>
            <p>{w.status === "active" && w.filmEnds ? t("Film warranty until {date}", { date: w.filmEnds }) : t("Status: {status}", { status: t(STATUS_LABELS[w.status] ?? w.status) })}</p>
            {w.cardKey && <a href={`/card#${w.cardKey}`} target="_blank" rel="noreferrer">{t("Gold card preview ↗")}</a>}
          </div>
        </article>
      ))}</div>

      {selected && (
        <div className={styles.dialog} role="dialog" aria-modal="true" aria-label={t("Warranty decision")} {...backdropProps(() => setSelected(null))}>
          <div className={styles.dialogInner}>
            <button type="button" onClick={() => setSelected(null)} className={styles.dialogClose} aria-label={t("Close")}>×</button>
            <header className={styles.wHead}>
              <span className={styles.eyebrow}>{t("Warranty decision")}</span>
              <h2><code dir="ltr">{selected.code}</code></h2>
              <div className={styles.wMeta}>
                <span className={styles.badge} data-tone={selected.status}>{t(STATUS_LABELS[selected.status] ?? selected.status)}</span>
                <span className={styles.wChip}>{selected.type === "ppf" ? "PPF" : t("Window film")}</span>
                {selected.filmEnds && <span className={styles.wChip}>{t("Warranty until {date}", { date: selected.filmEnds })}</span>}
              </div>
            </header>
            {(() => {
              const flags = JSON.parse(String(selected.flagsJson || "[]")) as string[];
              const groups: [string, [string, string, boolean?][]][] = [
                [t("Owner"), [["owner", t("Name")], ["phone", t("Mobile"), true]]],
                [t("Vehicle"), [["make", t("Make")], ["model", t("Model")], ["plate", t("Plate"), true], ["vin", "VIN", true]]],
                [t("Installation"), [["installer", t("Installer")], ["installed", t("Installed"), true], ["sellerName", t("Seller")], ["sellerPhone", t("Seller mobile"), true]]],
                [t("Warranty approval"), [["reviewedBy", t("Reviewed by (counter)")]]],
                [t("Film & invoice"), [["filmSerial", "ROLL NO", true], ["invoiceNumber", t("Invoice number"), true], ...(seesCodes ? [["rollId", "Serial Number", true] as [string, string, boolean]] : [])]],
              ];
              return <>
                {flags.length > 0 && <div className={styles.wFlags} role="note">
                  <b>{t("Flags")}</b>{flags.map(x => <span key={x} className={styles.wFlag}>{t(FLAG_LABELS[x] ?? x)}</span>)}
                </div>}
                <div className={styles.wGroups}>
                  {groups.map(([title, rows]) => {
                    const shown = rows.filter(([k]) => selected[k] != null && selected[k] !== "");
                    if (!shown.length) return null;
                    return <section key={title} className={styles.wGroup}>
                      <h3>{title}</h3>
                      <dl>{shown.map(([k, label, ltr]) => <div key={k}><dt>{label}</dt><dd dir={ltr ? "ltr" : undefined}>{String(selected[k])}</dd></div>)}</dl>
                    </section>;
                  })}
                </div>
                <section className={styles.wGroup}>
                  <h3>{t("Installation photos")}</h3>
                  <WarrantyPhotos refId={String(selected.ref ?? selected.code)} />
                </section>
                {selected.reviewNote ? <p className={styles.wNote}><b>{t("Review note")}</b>{apiMsg(String(selected.reviewNote))}</p> : null}
              </>;
            })()}
            {can("warranties.edit") && <div className={`${styles.wDecide} ${styles.adminForm}`}>
              <h3>{t("Decision")}</h3>
              <div className={styles.wSeg} role="radiogroup" aria-label={t("Status")}>
                {([["active", "Activate"], ["rejected", "Reject"], ["pending", "Keep pending"]] as const).map(([v, l]) => (
                  <button key={v} type="button" role="radio" aria-checked={decStatus === v} data-tone={v}
                    className={decStatus === v ? styles.wSegOn : undefined} onClick={() => setDecStatus(v)}>{t(l)}</button>
                ))}
              </div>
              <label>{t("Note")} {decStatus === "rejected" && <span style={{ color: "var(--sz-red)" }}>{t("(required)")}</span>}
                <textarea value={decNote} maxLength={500} onChange={e => setDecNote(e.target.value)} rows={3} placeholder={t("Optional — write a reason when rejecting")} />
              </label>
              <button type="button" className={styles.btnPrimary} onClick={decide} disabled={saving}>
                {saving ? t("Saving…") : t("Save decision")}
              </button>
              {msg && <p>{msg}</p>}
            </div>}
            <WarrantyActivity key={String(selected.ref ?? selected.code)} code={String(selected.ref ?? selected.code)} />
          </div>
        </div>
      )}
    </section>
  );
}

// ── Rolls ─────────────────────────────────────────────────────────────────────

type RollLocation = { kind: "warehouse" | "user" | "person"; id: number; name: string; phone?: string | null };
type RollTransferBrief = { from: string; to: string; info?: string | null; deliveredAt?: string | null; at: string };
/** Meters used out of a roll's full length, with a usage bar and what is left. */
function RollUsage({ r }: { r: { remainingM?: number | null; usedM?: number; lengthM?: number | null } }) {
  const { t, n } = useAdminFmt();
  const total = r.lengthM ?? null;
  // Installs record their meters; fall back to length − remaining when a card tracked usage without a figure.
  const used = r.usedM ? r.usedM : total != null && r.remainingM != null ? Math.max(0, +(total - r.remainingM).toFixed(2)) : (r.usedM ?? 0);
  if (total == null && r.remainingM == null && !used) return <>—</>;
  const pct = total ? Math.max(0, Math.min(100, (used / total) * 100)) : null;
  const remaining = r.remainingM ?? (total != null ? Math.max(0, total - used) : null);
  const low = total != null && remaining != null && remaining / total < 0.15;
  return (
    <span title={remaining != null ? t("Remaining: {n} m", { n: n(remaining) }) : undefined}>
      <b style={low ? { color: "var(--sz-red)" } : undefined}>{n(used)}</b>
      {total != null ? <small style={{ opacity: .7 }}> {t("of {n} m", { n: n(total) })}</small> : <small style={{ opacity: .7 }}> {t("m")}</small>}
      {pct != null && <span aria-hidden="true" style={{ display: "block", height: 4, marginTop: 3, borderRadius: 2, background: "rgb(128 128 128 / .2)" }}>
        <span style={{ display: "block", height: "100%", width: `${pct}%`, borderRadius: 2, background: low ? "var(--sz-red)" : "var(--sz-accent-fg)" }} />
      </span>}
      {remaining != null && <small style={{ display: "block", opacity: .7 }}>{t("Left {n} m", { n: n(remaining) })}</small>}
    </span>
  );
}

type RollRow = { id: string; number: number; lastTransfer?: RollTransferBrief | null; warehouseId?: number | null; holderUserId?: number | null; location?: RollLocation | null; rollNo?: string | null; cards: number; modelCode: string; type: string; batch: string; supplier: string; qc: string; status: string; installs: number; historyJson: string; receivedAt: string; widthCm?: number | null; lengthM?: number | null; remainingM?: number | null; usedM?: number; maxInstalls?: number | null; finished?: boolean };
type SpecKey = "thicknessMil" | "vlt" | "irr" | "uv" | "tser" | "warrantyMonths";
const SPEC_FIELDS: { key: SpecKey; label: string; min: number; max: number; step: number; placeholder: string }[] = [
  { key: "thicknessMil", label: "Thickness (Mil)", min: 0.1, max: 20, step: 0.1, placeholder: "e.g. 2" },
  { key: "vlt", label: "VLT%", min: 0, max: 100, step: 1, placeholder: "Visible light transmission" },
  { key: "irr", label: "IRR% (950nm)", min: 0, max: 100, step: 1, placeholder: "Infrared rejection" },
  { key: "uv", label: "UV%", min: 0, max: 100, step: 1, placeholder: "UV rejection" },
  { key: "tser", label: "TSER%", min: 0, max: 100, step: 1, placeholder: "Total solar energy rejected" },
  { key: "warrantyMonths", label: "Warranty (months)", min: 1, max: 360, step: 1, placeholder: "e.g. 30" },
];
const R_EMPTY = { location: "", q: "", model: "", type: "", qc: "", status: "", supplier: "", batch: "", receivedFrom: "", receivedTo: "", hasInstalls: "" };

/** Where a roll is: warehouse icon + name, or person icon + the user / carton holder. */
function LocationCell({ loc }: { loc?: RollLocation | null }) {
  const { t } = useAdminFmt();
  if (!loc) return <span style={{ opacity: .6 }}>{t("Unknown")}</span>;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }} title={loc.kind === "warehouse" ? t("In warehouse") : t("With person")}>
      <span style={{ color: loc.kind === "warehouse" ? "var(--sz-teal)" : "var(--sz-amber)", display: "inline-flex" }}>{loc.kind === "warehouse" ? <WarehouseIcon /> : <PersonIcon />}</span>
      <span>{loc.name}{loc.phone && <small dir="ltr" style={{ display: "block", opacity: .7 }}>{formatPhone(loc.phone)}</small>}</span>
    </span>
  );
}

/** QC as a single mark: OK (approved), waiting, or rejected. */
function QcMark({ qc }: { qc: string }) {
  const { t } = useAdminFmt();
  const [label, color, icon] = qc === "approved" ? ["OK", "var(--sz-green)", "M5 12l5 5 9-10"]
    : qc === "rejected" ? [t("Rejected"), "var(--sz-red)", "M6 6l12 12M18 6L6 18"]
    : [t("Pending"), "var(--sz-amber)", "M12 7v5l3 2"];
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color, fontWeight: 700 }} title={t(STATUS_LABELS[qc] ?? qc)}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {qc === "pending" && <circle cx="12" cy="12" r="9" />}<path d={icon} />
      </svg>{label}
    </span>
  );
}

const ROLL_EVENT: Record<RollHistoryEvent["kind"], string> = {
  received: "Received in warehouse", moved: "Moved", card: "Warranty card issued", handover: "Carton handed over", install: "Installed on vehicle", note: "Note",
};

/** One step of a roll's journey: what happened, from where to where, and when. */
function RollHistoryItem({ h }: { h: RollHistoryEvent }) {
  const { t, date, dateTime, rtl } = useAdminFmt();
  const place = (v?: string | null) => h.kind === "handover" ? (v || t("Warehouse")) : (v || t("Unknown"));
  const arrow = rtl ? " ← " : " → ";
  const route = h.kind === "moved" || h.kind === "handover" ? `${place(h.from)}${arrow}${place(h.to)}`
    : h.kind === "install" ? [h.to && t("Installer: {name}", { name: h.to }), h.from && t("Customer: {name}", { name: h.from })].filter(Boolean).join(" · ")
    : h.kind === "received" && h.to ? t("At {place}", { place: h.to }) : "";
  return <li className={styles.timelineItem} data-kind={h.kind}>
    <div className={styles.timelineHead}><b>{t(ROLL_EVENT[h.kind] ?? h.kind)}</b><time dateTime={h.at}>{dateTime(h.at, { dateStyle: "medium", timeStyle: "short" })}</time></div>
    {route && <p>{route}</p>}
    {h.detail && <p className={styles.timelineDetail}>{h.kind === "received" && `${t("Batch")}: `}<bdi>{h.detail}</bdi></p>}
    {h.installed && <p className={styles.timelineDetail}>{t("Installed")}: {date(h.installed)}{h.status && <> · {t(STATUS_LABELS[h.status] ?? h.status)}</>}</p>}
    {h.kind === "install" && <p className={styles.timelineDetail}>{h.status === "rejected" ? t("Warranty rejected") : t("Warranty approval")}: {h.approvedBy ? <>{t("Operator")} <bdi>{h.approvedBy}</bdi></> : h.status === "pending" ? t("Pending review") : "—"}</p>}
    {h.deliveredAt && <p className={styles.timelineDetail}>{t("Delivered at")}: {dateTime(h.deliveredAt, { dateStyle: "medium", timeStyle: "short" })}</p>}
    {h.by && <p className={styles.timelineDetail}>{t("Recorded by")} <bdi>{h.by}</bdi></p>}
  </li>;
}

function RollsPanel() {
  const { t, n, date, dateTime, rtl, err: fmtErr } = useAdminFmt();
  const can = useCan();
  const seesCodes = can("codes.view");
  const [form, setForm] = useState({ groupId: "", modelCode: "", type: "tint", batch: "", supplier: "", qc: "pending", widthCm: "", lengthM: "", maxInstalls: "", warehouseId: "" });
  // Location choices: warehouses (for receipt and moves) and system users (who can hold a roll).
  const [locations, setLocations] = useState<{ warehouses: { id: number; name: string }[]; users: { id: number; name: string }[] }>({ warehouses: [], users: [] });
  const [editLocation, setEditLocation] = useState("");
  // Carton Roll Nos scanned at receipt, one per line: each becomes one roll.
  const [rollNos, setRollNos] = useState<string[]>([]);
  const [msg, setMsg] = useState("");
  const [saving, setSaving] = useState(false);
  const [products, setProducts] = useState<({ code: string; name: string; type: string; archived: boolean; groupId?: number | null } & Partial<Record<SpecKey, number | null>>)[]>([]);
  // Product group (window film / PPF) first, then the film model printed on the carton (e.g. PC15).
  // A group with a single model selects it automatically.
  const [groups, setGroups] = useState<ProductGroup[]>([]);
  useEffect(() => { productGroups().then(r => setGroups(r.items.filter(g => !g.archived))).catch(() => {}); }, []);
  const group = groups.find(g => String(g.id) === form.groupId) ?? groups[0];
  const models = products.filter(p => !p.archived && (group ? p.groupId === group.id || (p.groupId == null && p.type === group.type) : p.type === form.type));
  const selectedProduct = models.find(p => p.code === form.modelCode) ?? (models.length === 1 ? models[0] : undefined);
  const [f, setF] = useState(R_EMPTY);
  const [edit, setEdit] = useState<RollRow | null>(null);
  const [note, setNote] = useState("");
  // Rolls just received: highlighted in the inventory, which scrolls into view after saving.
  const [created, setCreated] = useState<string[]>([]);
  const inventoryRef = useRef<HTMLDivElement>(null);
  const list = usePaged<RollRow>(adminRollsSearch<RollRow>, f, { sort: "receivedAt" });
  // ROLL NOs queued for transfer to a seller's / installer's mobile (company → seller → installer).
  const canTransfer = can("rolls.transfer");
  const set = (k: keyof typeof R_EMPTY) => (e: { target: { value: string } }) => setF(p => ({ ...p, [k]: e.target.value }));
  // A QR of the roll ID for every listed roll, drawn right in the registry.
  const [qrs, setQrs] = useState<Record<string, string>>({});
  const rowKey = list.items.map(r => r.id).filter(Boolean).join("|");
  useEffect(() => {
    let cancelled = false;
    Promise.all(rowKey.split("|").filter(Boolean).map(async id =>
      [id, await QRCode.toDataURL(id, { errorCorrectionLevel: "M", margin: 4, scale: 6 })] as const,
    )).then(entries => { if (!cancelled) setQrs(Object.fromEntries(entries)); }).catch(() => {});
    return () => { cancelled = true; };
  }, [rowKey]);
  // Clicked QR: shown large in a dialog, drawn at high resolution so it prints sharply.
  const [qrView, setQrView] = useState<{ roll: RollRow; src: string } | null>(null);
  const [qrViewError, setQrViewError] = useState("");
  async function openQr(roll: RollRow) {
    setQrViewError("");
    try { setQrView({ roll, src: await QRCode.toDataURL(roll.id, { errorCorrectionLevel: "M", margin: 4, scale: 16 }) }); }
    catch (e) { setMsg(fmtErr(e, "Failed to generate QR.")); }
  }

  useEffect(() => {
    managementFetch<typeof locations>("locations").then(setLocations).catch(() => {});
  }, []);
  const receiveWarehouse = form.warehouseId || String(locations.warehouses[0]?.id ?? "");

  useEffect(() => {
    managementFetch<{ items: typeof products }>("products?pageSize=200").then(r => setProducts(r.items)).catch(e => setMsg(fmtErr(e, "Failed to load products.")));
  }, [fmtErr]);

  // A location change is a transfer: how it travelled (carrier, driver, waybill…) and when it was delivered.
  const currentLocation = (r: RollRow) => r.holderUserId ? `user:${r.holderUserId}` : r.warehouseId ? `warehouse:${r.warehouseId}` : "";
  const [transferInfo, setTransferInfo] = useState("");
  const [deliveredAt, setDeliveredAt] = useState("");
  const [historyOf, setHistoryOf] = useState<RollRow | null>(null);
  const [historyItems, setHistoryItems] = useState<RollHistoryEvent[] | null>(null);
  const [historyError, setHistoryError] = useState("");
  function openHistory(r: RollRow) {
    setHistoryOf(r); setHistoryItems(null); setHistoryError("");
    adminRollHistory(r.id || String(r.number)).then(x => setHistoryItems(x.items))
      .catch(ex => { setHistoryItems([]); setHistoryError(fmtErr(ex, "Could not load history.")); });
  }
  const moving = !!edit && editLocation !== currentLocation(edit);
  function openEdit(r: RollRow) {
    setEdit(r); setEditLocation(currentLocation(r)); setNote(""); setMsg(""); setTransferInfo(""); setDeliveredAt("");
  }

  async function updateRoll(e: FormEvent) {
    e.preventDefault(); if (!edit) return; setSaving(true); setMsg("");
    try {
      await adminUpdateRoll(edit.id || String(edit.number), {
        qc: edit.qc, status: edit.status, note,
        modelCode: edit.modelCode, batch: edit.batch, supplier: edit.supplier, widthCm: edit.widthCm ?? null, lengthM: edit.lengthM ?? null, maxInstalls: edit.maxInstalls ?? null, rollNo: edit.rollNo ?? "", location: editLocation,
        ...(moving ? { transferInfo, deliveredAt: deliveredAt ? new Date(`${deliveredAt}+03:30`).toISOString() : null } : {}),
      });
      list.reload(); setEdit(null); setMsg(t("Inventory updated."));
    }
    catch (e) { setMsg(fmtErr(e, "Update failed.")); } finally { setSaving(false); }
  }

  async function deleteRoll(id: string) {
    if (!window.confirm(t("Delete roll {id}? Unactivated cartons will be removed. Activated cartons and their warranties remain and the customer card keeps working, but they will be detached from the roll. This cannot be undone.", { id }))) return;
    setMsg("");
    try { await adminDeleteRoll(id); setMsg(t("Roll deleted.")); list.reload(); }
    catch (e) { setMsg(fmtErr(e, "Delete failed.")); }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true); setMsg("");
    try {
      const num = (v: string) => (v.trim() === "" ? null : Number(v));
      if (!selectedProduct) { setMsg(t("Select a film model.")); return; }
      const missing = [
        !form.batch.trim() && t("Batch"), !/^[A-Za-z]{3}$/.test(form.supplier) && t("Supplier code (3 Latin letters)"),
        !form.widthCm.trim() && t("Roll width"), !form.lengthM.trim() && t("Roll length"), !form.maxInstalls.trim() && t("Allowed installations"),
        !receiveWarehouse && t("Warehouse"), !rollNos.length && "ROLL NO",
      ].filter(Boolean);
      if (missing.length) { setMsg(t("Enter these fields: {fields}. Serial Number cannot be created without all details.", { fields: missing.join(", ") })); return; }
      const made = await adminCreateRolls({ ...form, type: selectedProduct.type, modelCode: selectedProduct.code, quantity: rollNos.length, rollNos, widthCm: num(form.widthCm), lengthM: num(form.lengthM), maxInstalls: num(form.maxInstalls), warehouseId: receiveWarehouse ? Number(receiveWarehouse) : null }) as { id: string | null; number: number }[];
      const ids = made.map(r => r.id ?? `#${r.number}`);
      setRollNos([]);
      setMsg(t("{n} rolls created: {ids}", { n: n(ids.length), ids: ids.join(", ") }));
      // Show the new rolls: clear filters, newest first, first page, then scroll down to them.
      setCreated(ids);
      setF(R_EMPTY);
      list.setSort("receivedAt", "desc");
      list.setPage(1);
      list.reload();
      setTimeout(() => inventoryRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 300);
    } catch (ex: unknown) {
      setMsg(fmtErr(ex, "Error"));
    } finally {
      setSaving(false);
    }
  }

  async function exportCsv() {
    try {
      const all = await adminRollsSearch<RollRow>(list.exportQuery);
      downloadExcel("rolls", all.items, [["number", "#"], ["id", "Serial Number"], ["rollNo", "ROLL NO"], ["modelCode", t("Model")], ["type", t("Type")], ["batch", t("Batch")], ["supplier", t("Supplier")],
        ["widthCm", t("Width (cm)")], ["lengthM", t("Length (m)")], ["remainingM", t("Remaining (m)")], ["usedM", t("Used (m)")], ["qc", "QC"], ["status", t("Status")], ["installs", t("Installations")], ["maxInstalls", t("Allowed installations")], ["receivedAt", t("Received")]], rtl);
    } catch (e) { setMsg(fmtErr(e, "Export failed.")); }
  }

  const sortProps = { sort: list.sort, onSort: list.toggleSort };
  return (
    <section>
      <header className={styles.panelHead}><div><span className={styles.eyebrow}>{t("Roll registry")}</span><h1>{t("Rolls & batches")}</h1></div></header>
      {can("rolls.create") && <div className={styles.card}>
        <h2>{t("Receive rolls")}</h2>
        <form onSubmit={onSubmit} className={styles.adminForm}>
          <div className={styles.row2}>
            <label>{t("Product group")}
              <select required value={group ? String(group.id) : ""} onChange={e => { const g = groups.find(x => String(x.id) === e.target.value); setForm(p => ({ ...p, groupId: e.target.value, type: g?.type ?? p.type, modelCode: "" })); }}>
                {!groups.length && <option value="">{t("Define a group in Product groups first")}</option>}
                {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </label>
            <label>{t("Film model (on carton)")}
              <select required value={selectedProduct?.code ?? ""} onChange={e => setForm(p => ({ ...p, modelCode: e.target.value }))}>
                <option value="">{models.length ? t("Select a model") : t("No model defined for this group")}</option>
                {models.map(p => <option key={p.code} value={p.code}>{p.code} · {p.name}</option>)}
              </select>
            </label>
          </div>
          {selectedProduct
            ? <p style={{ margin: 0, fontSize: 13, opacity: .8 }} dir="auto">{t("Specs for {code}: {specs} — edit under Products to change.", { code: selectedProduct.code, specs: SPEC_FIELDS.filter(s => selectedProduct[s.key] != null).map(s => `${t(s.label)} ${selectedProduct[s.key]}`).join(" · ") || t("Not recorded") })}</p>
            : !models.length && products.length > 0 && <p style={{ margin: 0, fontSize: 13 }}>{t("First define this group's model under Products using the carton code (e.g. PC15).")}</p>}
          <div className={styles.row2}>
            {[
              { label: "Batch", name: "batch", placeholder: "e.g. LOT-2608-B17", max: 32 },
              { label: "Supplier code", name: "supplier", placeholder: "e.g. ABC", max: 3 },
            ].map(x => (
              <label key={x.name}>{t(x.label)}
                <input required maxLength={x.max} pattern={x.name === "supplier" ? "[A-Za-z]{3}" : undefined} value={(form as Record<string, string>)[x.name]} placeholder={t(x.placeholder)} dir="ltr"
                  onChange={e => setForm(p => ({ ...p, [x.name]: x.name === "supplier" ? e.target.value.toUpperCase() : e.target.value }))} />
              </label>
            ))}
            <label>{t("Quality control")}
              <select value={form.qc} onChange={e => setForm(p => ({ ...p, qc: e.target.value }))}>
                <option value="pending">{t("Pending")}</option>
                <option value="approved">{t("Approved")}</option>
                <option value="rejected">{t("Rejected")}</option>
              </select>
            </label>
            <label>{t("Roll width (cm)")}
              <input type="number" required min="1" max="1000" step="0.1" placeholder="e.g. 152" value={form.widthCm} dir="ltr"
                onChange={e => setForm(p => ({ ...p, widthCm: e.target.value }))} />
            </label>
            <label>{t("Warehouse")}
              <select required value={receiveWarehouse} onChange={e => setForm(p => ({ ...p, warehouseId: e.target.value }))}>
                {!locations.warehouses.length && <option value="">{t("Define a warehouse under Warehouses first")}</option>}
                {locations.warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </label>
            <label>{t("Roll length (m)")}
              <input type="number" required min="1" max="10000" step="0.1" placeholder="e.g. 30" value={form.lengthM} dir="ltr"
                onChange={e => setForm(p => ({ ...p, lengthM: e.target.value }))} />
            </label>
            <label>{t("Allowed installations")}
              <input type="number" required min="1" max="1000" step="1" inputMode="numeric" placeholder="e.g. 8" value={form.maxInstalls} dir="ltr"
                onChange={e => setForm(p => ({ ...p, maxInstalls: e.target.value }))} />
            </label>
          </div>
          <div>
            <SerialInput label={t("ROLL NO (factory barcode on carton; scanner, typing or Excel file)")} value={rollNos} onChange={setRollNos} />
            <small style={{ opacity: .75 }}>{t("Each carton is one roll: a roll is created for each ROLL NO. ROLL NO is required; Serial Number is not created without it.")}</small>
          </div>
          <button type="submit" className={styles.btnPrimary} disabled={saving}>
            {saving ? t("Creating…") : t("Create Serial Numbers ↗")}
          </button>
          {msg && <p>{msg}</p>}
        </form>
      </div>}

      <div ref={inventoryRef} className={styles.panelHead} style={{ marginTop: 24, marginBottom: 12, scrollMarginTop: 16 }}>
        <h2>{t("Inventory")}</h2>
        <div className={styles.filters}>
          <button type="button" className={styles.ghost} onClick={exportCsv} disabled={!list.total}>{t("Export Excel (max 200)")}</button>
        </div>
      </div>
      <FilterBar active={countActive(f)} onClear={() => setF(R_EMPTY)}>
        <label className={styles.wide}>{t("Search inventory")}<input type="search" placeholder={seesCodes ? t("Number, Serial Number, ROLL NO, model, Batch, supplier or partner (name, shop, mobile)") : t("Number, ROLL NO, model, Batch, supplier or partner (name, shop, mobile)")} value={f.q} onChange={set("q")} /></label>
        <label>{t("Product")}<select value={f.model} onChange={set("model")}><option value="">{t("All products")}</option>{products.map(p => <option key={p.code} value={p.code}>{p.code}</option>)}</select></label>
        <label>{t("Type")}<select value={f.type} onChange={set("type")}><option value="">{t("All types")}</option><option value="tint">{t("Window film")}</option><option value="ppf">PPF</option></select></label>
        <label>{t("QC filter")}<select value={f.qc} onChange={set("qc")}><option value="">{t("Any QC")}</option><option value="pending">{t("Pending")}</option><option value="approved">{t("Approved")}</option><option value="rejected">{t("Rejected")}</option></select></label>
        <label>{t("Location")}<select value={f.location} onChange={set("location")}><option value="">{t("Anywhere")}</option>
          <optgroup label={t("Warehouses")}>{locations.warehouses.map(w => <option key={w.id} value={`warehouse:${w.id}`}>{w.name}</option>)}</optgroup>
          <optgroup label={t("With user")}>{locations.users.map(u => <option key={u.id} value={`user:${u.id}`}>{u.name}</option>)}</optgroup>
        </select></label>
        <label>{t("Stock status filter")}<select value={f.status} onChange={set("status")}><option value="">{t("Any status")}</option><option value="instock">{t("In stock")}</option><option value="shipped">{t("Shipped")}</option><option value="consumed">{t("Finished")}</option><option value="void">{t("Void")}</option></select></label>
        <label>{t("Batch contains")}<input value={f.batch} onChange={set("batch")} /></label>
        <label>{t("Supplier contains")}<input value={f.supplier} onChange={set("supplier")} /></label>
        <label>{t("Received from")}<input type="date" value={f.receivedFrom} onChange={set("receivedFrom")} /></label>
        <label>{t("Received to")}<input type="date" value={f.receivedTo} onChange={set("receivedTo")} /></label>
        <label>{t("Installations")}<select value={f.hasInstalls} onChange={set("hasInstalls")}><option value="">{t("Any")}</option><option value="true">{t("Has installations")}</option><option value="false">{t("No installations")}</option></select></label>
      </FilterBar>
      {list.error && <p role="alert" className={styles.errorText}>{list.error}</p>}
      <div className={`${styles.card} ${styles.rollsCard}`}>
        <table className={`${styles.table} ${styles.tableCompact} ${seesCodes ? "" : styles.noCodes} ${list.loading ? styles.tableBusy : ""}`}>
          <thead><tr><SortTh column="number" label="#" {...sortProps} /><th>{t("Item")}</th><SortTh column="id" label="Serial Number" {...sortProps} /><SortTh column="rollNo" label="ROLL NO" {...sortProps} /><SortTh column="modelCode" label={t("Model / type")} {...sortProps} />
            <SortTh column="batch" label={t("Batch / size")} {...sortProps} /><th>{t("Used / installs")}</th><SortTh column="qc" label="QC" {...sortProps} />
            <th>{t("Location")}</th><SortTh column="receivedAt" label={t("Received")} {...sortProps} /><th>{t("Actions")}</th></tr></thead>
          <tbody>
            {list.items.map(r => (
              <tr key={r.id || r.number} style={created.includes(r.id) ? { background: "rgb(var(--sz-tint) / 0.08)" } : undefined}>
                <td><b>{n(r.number)}</b></td>
                <td>{qrs[r.id] && <button type="button" onClick={() => openQr(r)} title={t("Enlarge and print QR")} aria-label={t("Enlarge QR for roll {id}", { id: r.id })}
                  style={{ display: "block", padding: 0, border: 0, background: "none", cursor: "zoom-in" }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={qrs[r.id]} alt={t("QR roll {id}", { id: r.id })} width={44} height={44} style={{ display: "block", background: "#fff", borderRadius: 4, padding: 2 }} />
                </button>}</td>
                <td><code dir="ltr">{r.id}</code></td>
                <td>{r.rollNo ? <code dir="ltr">{r.rollNo}</code> : "—"}{r.cards > 0 && <small style={{ display: "block", opacity: .7 }}>{t("Card issued")}</small>}</td>
                <td>{r.modelCode}<small style={{ display: "block", opacity: .7 }}>{r.type === "ppf" ? "PPF" : t("Window film")}</small></td>
                <td>{r.batch}<small dir="ltr" style={{ display: "block", opacity: .7, whiteSpace: "nowrap" }}>{r.widthCm != null && r.lengthM != null ? `${r.widthCm}×${r.lengthM}` : "—"}</small></td>
                <td style={{ whiteSpace: "nowrap" }}><RollUsage r={r} /><small style={{ display: "block", opacity: .7 }}>{r.maxInstalls != null ? t("Installs {used} of {max}", { used: n(r.installs), max: n(r.maxInstalls) }) : t("Installs {used}", { used: n(r.installs) })}</small></td>
                <td><QcMark qc={r.qc} /></td>
                <td><LocationCell loc={r.location} />{r.lastTransfer?.deliveredAt && <small style={{ display: "block", opacity: .7 }} title={`${r.lastTransfer.from || t("Unknown")} → ${r.lastTransfer.to || t("Unknown")}${r.lastTransfer.info ? ` · ${r.lastTransfer.info}` : ""}`}>
                  {t("Delivered {date}", { date: dateTime(r.lastTransfer.deliveredAt, { dateStyle: "short", timeStyle: "short" }) })}</small>}{r.finished && r.status !== "void" ? <small style={{ display: "block", color: "var(--sz-red)" }}>{t("Finished")}</small> : r.status !== "instock" && <small style={{ display: "block", opacity: .7 }}>{t(STATUS_LABELS[r.status] ?? r.status)}</small>}</td>
                <td>{date(r.receivedAt)}</td>
                <td><div className={styles.rowActions}>
                  <button type="button" className={`${styles.ghost} ${styles.iconBtn}`} title={t("History")} aria-label={t("History of roll {n}", { n: r.number })} onClick={() => openHistory(r)}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>
                  </button>
                  {canTransfer && r.rollNo && r.qc === "approved" && r.status !== "void" && r.status !== "consumed" &&
                    <button type="button" className={`${styles.ghost} ${styles.iconBtn}`} title={t("Transfer to seller / installer")} aria-label={t("Transfer ROLL NO {rollNo}", { rollNo: r.rollNo })} onClick={() => queueTransfer([r.rollNo!])}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M13 6l6 6-6 6"/></svg>
                    </button>}
                  {can("rolls.edit") && <button type="button" className={`${styles.ghost} ${styles.iconBtn}`} title={t("Manage")} aria-label={t("Manage roll {n}", { n: r.number })} onClick={() => openEdit(r)}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>
                  </button>}
                  {can("rolls.delete") && <button type="button" className={`${styles.danger} ${styles.iconBtn}`} title={t("Delete")} aria-label={t("Delete roll {id}", { id: r.id || r.number })} onClick={() => deleteRoll(r.id || String(r.number))}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
                  </button>}
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.loading && !list.items.length && <p className={styles.empty}>{t("No rolls match these filters.")}</p>}
        <Pager page={list.page} pageSize={list.pageSize} total={list.total} loading={list.loading} onPage={list.setPage} />
      </div>
      {edit && <div className={styles.dialog} role="dialog" aria-modal="true" aria-label={t("Manage inventory")} {...backdropProps(() => setEdit(null))}><form className={`${styles.dialogInner} ${styles.adminForm}`} onSubmit={updateRoll}>
        <h2 dir="ltr">#{edit.number}{seesCodes && ` · ${edit.id}`}</h2><button type="button" className={styles.dialogClose} aria-label={t("Close inventory")} onClick={() => setEdit(null)}>×</button>
        <label>{t("Quality control")}<select disabled={!seesCodes} value={edit.qc} onChange={e => setEdit({ ...edit, qc: e.target.value })}>{["pending", "approved", "rejected"].map(v => <option key={v} value={v}>{t(STATUS_LABELS[v] ?? v)}</option>)}</select></label>
        <label>{t("Location (where is it)")}<select value={editLocation} onChange={e => setEditLocation(e.target.value)}>
          <option value="">{t("Unknown")}</option>
          <optgroup label={t("Warehouses")}>{locations.warehouses.map(w => <option key={w.id} value={`warehouse:${w.id}`}>{w.name}</option>)}</optgroup>
          <optgroup label={t("With user")}>{locations.users.map(u => <option key={u.id} value={`user:${u.id}`}>{u.name}</option>)}</optgroup>
        </select></label>
        {moving && <fieldset className={styles.row2} style={{ border: "1px dashed var(--sz-teal)", borderRadius: 8, padding: 10, margin: 0, minWidth: 0 }}>
          <legend style={{ padding: "0 6px", fontSize: 13 }}>{t("Transfer details")}</legend>
          <label>{t("Shipping method (carrier, driver, waybill…)")}<input maxLength={500} value={transferInfo} onChange={e => setTransferInfo(e.target.value)} placeholder={t("e.g. Alborz Carrier, waybill 1234")} /></label>
          <label>{t("Delivery time (Iran time)")}<input type="datetime-local" dir="ltr" value={deliveredAt} onChange={e => setDeliveredAt(e.target.value)} /></label>
        </fieldset>}
        <label>{t("Stock status")}<select value={edit.status} onChange={e => setEdit({ ...edit, status: e.target.value })}>{["instock", "shipped", "consumed", "void"].map(v => <option key={v} value={v}>{t(STATUS_LABELS[v] ?? v)}</option>)}</select></label>
        {!seesCodes && <p style={{ margin: 0, fontSize: 13, opacity: .75 }}>{t("You can only change the location and status.")}</p>}
        <fieldset disabled={!seesCodes} className={styles.row2} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <label>{t("ROLL NO (factory barcode)")}<input maxLength={32} value={edit.rollNo ?? ""} dir="ltr" disabled={edit.cards > 0} placeholder="e.g. CPT30614374"
            title={edit.cards > 0 ? t("Card issued, cannot be changed") : undefined}
            onChange={e => setEdit({ ...edit, rollNo: e.target.value.replace(/\s+/g, "").toUpperCase() })} />
            {edit.cards > 0 && <small style={{ fontSize: 12, fontWeight: 400, opacity: .7 }}>{t("Card issued, cannot be changed")}</small>}</label>
          <label>{t("Film model")}<select value={edit.modelCode} disabled={edit.installs > 0} title={edit.installs > 0 ? t("Warranties exist on this roll; model cannot be changed") : undefined}
            onChange={e => setEdit({ ...edit, modelCode: e.target.value })}>
            {!products.some(p => p.code === edit.modelCode) && <option value={edit.modelCode}>{edit.modelCode}</option>}
            {products.filter(p => p.type === edit.type && (!p.archived || p.code === edit.modelCode)).map(p => <option key={p.code} value={p.code}>{p.code} · {p.name}</option>)}
          </select>{edit.installs > 0 && <small style={{ fontSize: 12, fontWeight: 400, opacity: .7 }}>{t("Warranties exist on this roll; model cannot be changed")}</small>}</label>
          <label>{t("Batch")}<input maxLength={32} value={edit.batch} dir="ltr" onChange={e => setEdit({ ...edit, batch: e.target.value })} /></label>
          <label>{t("Supplier code")}<input maxLength={Math.max(3, edit.supplier.length)} value={edit.supplier} dir="ltr" onChange={e => setEdit({ ...edit, supplier: e.target.value.toUpperCase() })} /></label>
          <label>{t("Width (cm)")}<input type="number" min={1} max={1000} step="0.1" value={edit.widthCm ?? ""} dir="ltr"
            onChange={e => setEdit({ ...edit, widthCm: e.target.value === "" ? null : Number(e.target.value) })} /></label>
          <label>{t("Length (m)")}<input type="number" min={1} max={10000} step="0.1" value={edit.lengthM ?? ""} dir="ltr"
            onChange={e => setEdit({ ...edit, lengthM: e.target.value === "" ? null : Number(e.target.value) })} /></label>
          <label>{t("Allowed installations")}<input type="number" min={1} max={1000} step={1} required={edit.maxInstalls != null && seesCodes} value={edit.maxInstalls ?? ""} placeholder={t("Unlimited")} dir="ltr"
            onChange={e => setEdit({ ...edit, maxInstalls: e.target.value === "" ? null : Number(e.target.value) })} /></label>
        </fieldset>
        <label>{t("Change note")}<textarea maxLength={1000} value={note} onChange={e => setNote(e.target.value)} /></label>
        <div className={styles.filters}>
          <button className={styles.btnPrimary} disabled={saving}>{saving ? t("Saving…") : t("Save inventory")}</button>
          {can("rolls.delete") && <button type="button" className={styles.danger} disabled={saving} onClick={() => { deleteRoll(edit.id || String(edit.number)); setEdit(null); }}>{t("Delete roll")}</button>}
        </div>
        {msg && <p role="alert">{msg}</p>}
      </form></div>}
      {historyOf && <div className={styles.dialog} role="dialog" aria-modal="true" aria-label={t("Roll {n} history", { n: n(historyOf.number) })} {...backdropProps(() => setHistoryOf(null))}>
        <div className={styles.dialogInner}>
          <h2>{t("Roll {n} history", { n: n(historyOf.number) })}</h2>
          <button type="button" className={styles.dialogClose} aria-label={t("Close history")} onClick={() => setHistoryOf(null)} autoFocus>×</button>
          <p style={{ margin: "0 0 12px", opacity: .75 }}><span dir="ltr">{historyOf.rollNo || historyOf.modelCode}</span> · {historyOf.batch}</p>
          {historyError && <p role="alert" className={styles.errorText}>{historyError}</p>}
          {historyItems === null ? <p className={styles.empty}>{t("Loading…")}</p> : !historyItems.length ? (!historyError && <p className={styles.empty}>{t("No events recorded.")}</p>) :
            <ol className={styles.timeline}>{historyItems.map((h, i) => <RollHistoryItem key={i} h={h} />)}</ol>}
        </div>
      </div>}
      {qrView && <div className={styles.dialog} role="dialog" aria-modal="true" aria-label={t("QR roll {id}", { id: qrView.roll.id })} {...backdropProps(() => setQrView(null))}>
        <div className={`${styles.dialogInner} ${styles.qrDialog}`} style={{ textAlign: "center" }}>
          <button type="button" className={styles.dialogClose} aria-label={t("Close QR")} onClick={() => setQrView(null)}>×</button>
          <p dir="ltr" style={{ margin: "0 0 8px", fontWeight: 700, fontSize: "1.25rem", fontFamily: "monospace", letterSpacing: ".05em" }}>ROLL NO: {qrView.roll.rollNo || "—"}</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qrView.src} alt={t("QR roll {id}", { id: qrView.roll.id })}
            style={{ display: "block", width: "max(140px, min(360px, 100%, calc(90vh - 260px)))", height: "auto", margin: "4px auto", background: "#fff", borderRadius: 8, imageRendering: "pixelated" }} />
          <p dir="ltr" style={{ margin: "0 0 12px", opacity: .75 }}>S/N: {qrView.roll.id}</p>
          {qrViewError && <p role="alert" className={styles.errorText}>{qrViewError}</p>}
          <div className={styles.filters} style={{ justifyContent: "center" }}>
            <button type="button" className={styles.btnPrimary} autoFocus
              onClick={() => { printQrImage(`QR ${qrView.roll.id}`, qrView.src, `S/N: ${qrView.roll.id}`, qrView.roll.rollNo ? `ROLL NO: ${qrView.roll.rollNo}` : undefined).catch(ex => setQrViewError(fmtErr(ex, "Print failed."))); }}>{t("Print QR")}</button>
            <button type="button" className={styles.ghost} onClick={() => setQrView(null)}>{t("Close")}</button>
          </div>
        </div>
      </div>}
    </section>
  );
}

// ── Settings ──────────────────────────────────────────────────────────────────

function SettingsPanel() {
  const { t, n, err: fmtErr } = useAdminFmt();
  const canEdit = useCan()("settings.edit");
  const [vals, setVals] = useState({ tintFilm: null as number | null, ppfFilm: null as number | null });
  const [codeLength, setCodeLength] = useState(16);
  const [msg, setMsg] = useState("");
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    adminGetSettings().then((d: unknown) => {
      const dd = d as { durations: { tint: { film: number | null }; ppf: { film: number | null } }; warrantyCodeLength: number };
      setVals({ tintFilm: dd.durations.tint.film, ppfFilm: dd.durations.ppf.film });
      setCodeLength(dd.warrantyCodeLength ?? 16);
      setLoaded(true);
    }).catch((ex: unknown) => setMsg(fmtErr(ex, "Could not load coverage periods.")));
  }, [fmtErr]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true); setMsg("");
    try {
      await adminSaveSettings({ durations: { tint: { film: vals.tintFilm }, ppf: { film: vals.ppfFilm } }, warrantyCodeLength: codeLength });
      setMsg(t("Saved."));
    } catch (ex: unknown) {
      setMsg(fmtErr(ex, "Error"));
    } finally {
      setSaving(false);
    }
  }

  function sel(key: keyof typeof vals, v: string) {
    setVals(p => ({ ...p, [key]: v === "null" ? null : Number(v) }));
  }

  return (
    <section>
      <header className={styles.panelHead}><div><span className={styles.eyebrow}>{t("Settings")}</span><h1>{t("Coverage periods")}</h1></div></header>
      <div className={styles.card} style={{ maxWidth: 540 }}>
        <form onSubmit={onSubmit} className={styles.adminForm}><fieldset disabled={!canEdit} style={{ display: "contents" }}>
          {[
            { label: "Tint – film warranty", key: "tintFilm" as const },
            { label: "PPF – film warranty", key: "ppfFilm" as const },
          ].map(x => (
            <label key={x.key}>{t(x.label)}
              <select value={String(vals[x.key])} onChange={e => sel(x.key, e.target.value)}>
                <option value="null">{t("Not set")}</option>
                {[3, 5, 7, 10].map(years => <option key={years} value={years}>{t("{n} years", { n: n(years) })}</option>)}
              </select>
            </label>
          ))}
          <label>{t("Warranty code length (characters)")}
            <input type="number" min={6} max={29} required value={codeLength}
              onChange={e => setCodeLength(Number(e.target.value))} dir="ltr" />
          </label>
          <p className={styles.empty}>{t("Characters after the SZ- prefix. Existing warranties keep their code.")}</p>
          <button type="submit" className={styles.btnPrimary} disabled={saving || !loaded}>
            {saving ? t("Saving…") : t("Save periods ↗")}
          </button>
          {msg && <p>{msg}</p>}
        </fieldset></form>
      </div>
      <p className={styles.empty}>{t("SMS connection and verification rules have moved to the SMS section.")}</p>
    </section>
  );
}
