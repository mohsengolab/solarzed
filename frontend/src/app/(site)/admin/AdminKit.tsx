"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { qs, IRAN_TZ, type Paged } from "@/lib/api";
import { dirOf, LOCALES, type T } from "@/lib/i18n";
import { useLang, useT } from "@/lib/i18n/client";
import s from "./admin.module.css";
import { downloadXlsx, type Cell } from "@/lib/xlsx";
import { formatPhone } from "@/lib/countries";

export type Filters = Record<string, string | number | boolean | null | undefined>;

/** Raw API status codes mapped to English translation keys. */
export const STATUS_LABELS: Record<string, string> = {
  pending: "Pending",
  active: "Active",
  approved: "Approved",
  rejected: "Rejected",
  instock: "In stock",
  shipped: "Shipped",
  consumed: "Consumed",
  void: "Void",
  open: "Open",
  answered: "Answered",
  closed: "Closed",
  suspended: "Suspended",
  inactive: "Inactive",
  none: "None",
  unknown: "Unknown",
};

/** Raw API warranty flag codes mapped to English translation keys. */
export const FLAG_LABELS: Record<string, string> = {
  roll_unknown: "Unknown roll",
  roll_not_approved: "Unapproved roll",
  roll_not_distributed: "Undistributed roll",
  roll_void: "Void roll",
  type_mismatch: "Type mismatch",
  vin_repeat: "Duplicate VIN",
  roll_high_count: "High vehicle count on roll",
  roll_burst: "Burst registrations in 24h",
  roll_overuse: "Length exceeds roll",
};

/** Raw API SMS log purpose codes mapped to English translation keys. */
export const PURPOSE_LABELS: Record<string, string> = {
  "roll-transfer": "Roll transfer",
};

/** The few Persian messages returned directly by backend controllers, mapped to English keys. */
export const BACKEND_FA_TO_EN: Record<string, string> = {
  "رمز عبور جدید باید حداقل ۱۲ کاراکتر و حداکثر ۷۲ بایت باشد.": "New password must have at least 12 characters and at most 72 UTF-8 bytes.",
  "اطلاعات ورود فعلی درست نیست.": "Current credentials are incorrect.",
  "رمز عبور تغییر کرد. همه نشست‌ها خارج شدند؛ با رمز جدید وارد شوید.": "Password changed. All sessions were signed out; sign in again with the new password.",
  "تاریخ پایان معتبر نیست.": "End date is not valid.",
};

export function apiMessage(t: T, raw: string): string {
  const mapped = BACKEND_FA_TO_EN[raw] ?? STATUS_LABELS[raw] ?? FLAG_LABELS[raw] ?? PURPOSE_LABELS[raw] ?? raw;
  return t(mapped);
}

export const errorText = (e: unknown, fallback = "Request failed.") => e instanceof Error ? e.message : fallback;

/** Active-language formatting helpers for admin panels (always Iran time, Gregorian calendar). */
export function useAdminFmt() {
  const lang = useLang();
  const t = useT();
  const locale = LOCALES[lang];
  const dir = dirOf(lang);
  const rtl = dir === "rtl";
  const n = useCallback((v: number, opts?: Intl.NumberFormatOptions) => Number(v).toLocaleString(locale, opts), [locale]);
  const date = useCallback((v: string | null | undefined, opts?: Intl.DateTimeFormatOptions) => {
    if (!v) return "—";
    const parsed = v.length === 10 ? new Date(`${v}T12:00:00Z`) : new Date(v);
    return parsed.toLocaleDateString(locale, { ...IRAN_TZ, ...opts });
  }, [locale]);
  const dateTime = useCallback((v: string | null | undefined, opts?: Intl.DateTimeFormatOptions) =>
    v ? new Date(v).toLocaleString(locale, { ...IRAN_TZ, ...opts }) : "—", [locale]);
  const time = useCallback((v: string | null | undefined) =>
    v ? new Date(v).toLocaleTimeString(locale, IRAN_TZ) : "—", [locale]);
  const msg = useCallback((raw: string) => apiMessage(t, raw), [t]);
  const err = useCallback((e: unknown, fallback = "Request failed.") => apiMessage(t, errorText(e, fallback)), [t]);
  return { lang, t, locale, dir, rtl, n, date, dateTime, time, msg, err };
}

/**
 * Debounced, paged, sortable AJAX search. Changing a filter returns to page 1; stale responses
 * are discarded so fast typing never shows results for an older query.
 */
export function usePaged<T>(load: (query: string) => Promise<Paged<T>>, filters: Filters, init: { pageSize?: number; sort?: string; dir?: "asc" | "desc" } = {}) {
  const { err } = useAdminFmt();
  const [sort, setSortState] = useState({ sort: init.sort ?? "", dir: init.dir ?? "desc" as "asc" | "desc" });
  const filterKey = qs({ ...filters, sort: sort.sort, dir: sort.dir });
  const [paging, setPaging] = useState({ key: filterKey, page: 1 });
  const page = paging.key === filterKey ? paging.page : 1;
  const [data, setData] = useState<Paged<T> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [nonce, setNonce] = useState(0);
  const pageSize = init.pageSize ?? 25;
  const query = qs({ ...filters, sort: sort.sort, dir: sort.dir, page, pageSize });

  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      setLoading(true);
      load(query)
        .then(d => { if (current) { setData(d); setError(""); } })
        .catch(e => { if (current) setError(err(e, "Failed to load results.")); })
        .finally(() => { if (current) setLoading(false); });
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [load, query, nonce, err]);

  const setPage = useCallback((p: number) => setPaging({ key: filterKey, page: p }), [filterKey]);
  const toggleSort = useCallback((column: string) => setSortState(prev =>
    prev.sort === column ? { sort: column, dir: prev.dir === "asc" ? "desc" : "asc" } : { sort: column, dir: "asc" }), []);
  const setSort = useCallback((column: string, dir: "asc" | "desc") => setSortState({ sort: column, dir }), []);
  const reload = useCallback(() => setNonce(n => n + 1), []);

  return { data, items: data?.items ?? [], total: data?.total ?? 0, page, pageSize, loading, error, setPage, sort, toggleSort, setSort, reload,
    exportQuery: qs({ ...filters, sort: sort.sort, dir: sort.dir, page: 1, pageSize: 200 }) };
}

export function SortTh({ column, label, sort, onSort }: { column: string; label: string; sort: { sort: string; dir: string }; onSort: (c: string) => void }) {
  const active = sort.sort === column;
  return (
    <th aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" className={s.sortBtn} onClick={() => onSort(column)}>
        {label}<span aria-hidden="true">{active ? (sort.dir === "asc" ? " ▲" : " ▼") : " ↕"}</span>
      </button>
    </th>
  );
}

export function Pager({ page, pageSize, total, loading, onPage }: { page: number; pageSize: number; total: number; loading: boolean; onPage: (p: number) => void }) {
  const { t, n } = useAdminFmt();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  return (
    <div className={s.pager} aria-live="polite">
      <span>{loading ? t("Loading…") : t("{from}–{to} of {total}", { from: n(from), to: n(Math.min(page * pageSize, total)), total: n(total) })}</span>
      <div>
        <button type="button" className={s.ghost} disabled={page <= 1} onClick={() => onPage(1)} aria-label={t("First page")}>«</button>
        <button type="button" className={s.ghost} disabled={page <= 1} onClick={() => onPage(page - 1)}>{t("Previous")}</button>
        <span>{t("Page {page} / {pages}", { page: n(page), pages: n(pages) })}</span>
        <button type="button" className={s.ghost} disabled={page >= pages} onClick={() => onPage(page + 1)}>{t("Next")}</button>
        <button type="button" className={s.ghost} disabled={page >= pages} onClick={() => onPage(pages)} aria-label={t("Last page")}>»</button>
      </div>
    </div>
  );
}

export function FilterBar({ children, onClear, active }: { children: ReactNode; onClear: () => void; active: number }) {
  const { t, n } = useAdminFmt();
  return (
    <div className={`${s.card} ${s.filterBar}`} role="search">
      <div className={s.filterGrid}>{children}</div>
      <div className={s.filterFoot}>
        <span>{active ? t(active > 1 ? "{n} filters active" : "{n} filter active", { n: n(active) }) : t("No filters")}</span>
        <button type="button" className={s.ghost} onClick={onClear} disabled={!active}>{t("Clear filters")}</button>
      </div>
    </div>
  );
}

export const countActive = (f: Filters, defaults: Filters = {}) =>
  Object.entries(f).filter(([k, v]) => v !== "" && v !== undefined && v !== null && v !== defaults[k]).length;

/** Excel (.xlsx) export: one column per field, header in bold, sheet direction follows active language. */
export function downloadExcel(name: string, rows: Record<string, unknown>[], columns: [key: string, header: string][], rtl = false) {
  const value = (v: unknown): Cell => v === null || v === undefined ? "" : typeof v === "number" || typeof v === "boolean" ? v : String(v);
  // Mobiles go out with their country code (+98 912 …), the same as on screen.
  const cell = (r: Record<string, unknown>, key: string) => key === "phone" && typeof r[key] === "string" && r[key] ? formatPhone(r[key] as string) : value(r[key]);
  downloadXlsx(name, columns.map(c => c[1]), rows.map(r => columns.map(c => cell(r, c[0]))), { rtl });
}
