"use client";

import { useCallback, useEffect, useState } from "react";
import { holderPage, holderDetail, HolderRow, HolderDetail } from "@/lib/api";
import { usePaged, SortTh, Pager, FilterBar, countActive, useAdminFmt } from "./AdminKit";
import { formatHolderName } from "./BoxTransfers";
import { backdropProps } from "@/components/backdrop";
import s from "./admin.module.css";
import { formatPhone } from "@/lib/countries";
import { WarehouseRollsDialog } from "./WarehouseRollsDialog";

const EMPTY = { q: "" };

/** Who the detail dialog is about: a mobile, a legacy name-only holder, or the central warehouse (both null). */
type Who = { phone: string | null; name: string | null; label: string };

/**
 * Roll holders: who holds not-yet-activated rolls, searchable by first/last name, shop, mobile or a ROLL NO they
 * hold, paged. Opening a holder shows the rolls in their hands and every transfer to or from them.
 */
export default function RollHolders() {
  const { t, n, dateTime } = useAdminFmt();
  const holderName = (holder: string | null, phone?: string | null) => formatHolderName(t, holder, phone);
  const [f, setF] = useState(EMPTY);
  const [warehouse, setWarehouse] = useState<number | null>(null);
  // Every warehouse with the rolls in stock there (all rolls, whether or not a card was issued).
  const [warehouses, setWarehouses] = useState<{ id: number; name: string; rolls: number }[]>([]);
  const [openWarehouse, setOpenWarehouse] = useState<{ id: number; name: string } | null>(null);
  const [who, setWho] = useState<Who | null>(null);
  const load = useCallback(async (query: string) => {
    const r = await holderPage(query);
    setWarehouse(r.warehouse);
    setWarehouses(r.warehouses ?? []);
    return r;
  }, []);
  const list = usePaged<HolderRow>(load, f, { pageSize: 20, sort: "boxes", dir: "desc" });
  const sortProps = { sort: list.sort, onSort: list.toggleSort };

  return (
    <section>
      <header className={s.panelHead}><div><span className={s.eyebrow}>{t("Roll holders")}</span><h2>{t("Who holds the rolls")}</h2></div></header>
      <FilterBar active={countActive(f)} onClear={() => setF(EMPTY)}>
        <label className={s.wide}>{t("Search")}
          <input type="search" placeholder={t("First name, last name, shop, mobile or ROLL NO")} value={f.q} onChange={e => setF({ q: e.target.value })} />
        </label>
      </FilterBar>
      {list.error && <p role="alert" className={s.errorText}>{list.error}</p>}
      {warehouse !== null && (
        <div className={s.card}>
          <h3 style={{ margin: "0 0 8px" }}>{t("Warehouses")}: <b>{n(warehouse)}</b> {t("rolls in stock")}</h3>
          <table className={s.table}>
            <thead><tr><th>{t("Warehouse")}</th><th>{t("Rolls in stock")}</th><th></th></tr></thead>
            <tbody>{warehouses.map(w => <tr key={w.id}>
              <td>{w.name}</td><td>{n(w.rolls)}</td>
              <td><div className={s.rowActions}>
                <button type="button" className={s.ghost} onClick={() => setOpenWarehouse(w)}>{t("Rolls & ROLL NO")}</button>
              </div></td>
            </tr>)}</tbody>
          </table>
          <div className={s.filters} style={{ marginTop: 8 }}>
            <button type="button" className={s.ghost} onClick={() => setWho({ phone: null, name: null, label: t("Central warehouse") })}>{t("Carton transfers from / to warehouse")}</button>
          </div>
        </div>
      )}
      <div className={s.card}>
        <table className={`${s.table} ${list.loading ? s.tableBusy : ""}`}>
          <thead><tr>
            <SortTh column="name" label={t("Full name")} {...sortProps} /><th>{t("Shop")}</th><th>{t("Mobile")}</th>
            <SortTh column="boxes" label={t("Roll count")} {...sortProps} /><SortTh column="lastAt" label={t("Last received")} {...sortProps} /><th></th>
          </tr></thead>
          <tbody>{list.items.map(h => {
            const label = holderName(h.name, h.phone);
            return <tr key={h.phone ?? `name:${h.name}`}>
              <td>{h.name ?? "—"}</td><td>{h.shopName ?? "—"}</td><td dir="ltr">{h.phone ? formatPhone(h.phone) : "—"}</td>
              <td>{n(h.boxes)}</td><td>{dateTime(h.lastAt)}</td>
              <td><button type="button" className={s.ghost} onClick={() => setWho({ phone: h.phone, name: h.phone ? null : h.name, label })}>{t("Rolls & transfers")}</button></td>
            </tr>;
          })}</tbody>
        </table>
        {!list.loading && list.items.length === 0 && <p className={s.empty}>{f.q ? t("No holders match this search.") : t("No one currently holds any rolls.")}</p>}
        <Pager page={list.page} pageSize={list.pageSize} total={list.total} loading={list.loading} onPage={list.setPage} />
      </div>
      {who && <HolderDialog who={who} onClose={() => setWho(null)} />}
      {openWarehouse && <WarehouseRollsDialog warehouse={openWarehouse} onClose={() => setOpenWarehouse(null)} />}
    </section>
  );
}

function HolderDialog({ who, onClose }: { who: Who; onClose: () => void }) {
  const { t, n, dateTime, err: fmtErr } = useAdminFmt();
  const holderName = (holder: string | null, phone?: string | null) => formatHolderName(t, holder, phone);
  const typeLabel = (type: string) => type === "ppf" ? "PPF" : t("Window film");
  const [detail, setDetail] = useState<HolderDetail | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"held" | "transfers">("held");
  const [filter, setFilter] = useState("");
  useEffect(() => {
    holderDetail(who.phone, who.name).then(setDetail).catch(e => setError(fmtErr(e)));
  }, [who.phone, who.name, fmtErr]);

  // Is this transfer row coming to the person, or leaving them?
  const incoming = (tr: HolderDetail["transfers"][number]) =>
    who.phone ? tr.toPhone === who.phone : who.name ? tr.toPhone === null && tr.toHolder === who.name : tr.toPhone === null && tr.toHolder === null;
  const term = filter.trim().toUpperCase();
  const held = detail?.held.filter(b => !term || b.id.includes(term) || (b.rollId ?? "").toUpperCase().includes(term) || b.product.toUpperCase().includes(term)) ?? [];
  const moves = detail?.transfers.filter(tr => !term || tr.labelId.includes(term) || tr.batchId.toUpperCase().includes(term)) ?? [];

  return (
    <div className={s.dialog} role="dialog" aria-modal="true" aria-label={who.label} {...backdropProps(onClose)}>
      <div className={s.dialogInner} style={{ maxWidth: 900, width: "100%" }}>
        <button type="button" className={s.dialogClose} aria-label={t("Close")} onClick={onClose}>×</button>
        <h2>{who.label}</h2>
        {error && <p role="alert" className={s.errorText}>{error}</p>}
        {!detail && !error && <p className={s.empty}>{t("Loading…")}</p>}
        {detail && <>
          <p className={s.empty} style={{ textAlign: "start" }}>
            {detail.shopName && <>{t("Shop")}: <b>{detail.shopName}</b> · </>}
            {detail.city && <>{t("City")}: <b>{detail.city}</b> · </>}
            {t("Rolls held")}: <b>{n(detail.boxes)}</b> · {t("Transfers")}: <b>{n(detail.transfers.length)}</b>
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
            <button type="button" className={tab === "held" ? s.btnPrimary : s.ghost} onClick={() => setTab("held")}>{t("Rolls held ({n})", { n: n(detail.boxes) })}</button>
            <button type="button" className={tab === "transfers" ? s.btnPrimary : s.ghost} onClick={() => setTab("transfers")}>{t("Transfers ({n})", { n: n(detail.transfers.length) })}</button>
            <input type="search" dir="ltr" placeholder="ROLL NO" value={filter} onChange={e => setFilter(e.target.value)} style={{
              flex: 1, minWidth: 140, padding: "10px 14px", borderRadius: 11, color: "var(--sz-fg)", font: "inherit",
              background: "rgb(var(--sz-tint) / 0.05)", border: "1.5px solid rgb(var(--sz-tint) / 0.12)" }} />
          </div>
          <div style={{ maxHeight: "60vh", overflow: "auto" }}>
            {tab === "held" ? (held.length ? <table className={s.table}>
              <thead><tr><th>ROLL NO</th><th>{t("Product")}</th><th>{t("Type")}</th><th>Serial Number</th><th>{t("Held since")}</th></tr></thead>
              <tbody>{held.map(b => <tr key={b.id}>
                <td><code dir="ltr">{b.id}</code></td><td>{b.product}</td><td>{typeLabel(b.type)}</td>
                <td><code dir="ltr">{b.rollId ?? "—"}</code></td><td>{dateTime(b.heldSince)}</td>
              </tr>)}</tbody>
            </table> : <p className={s.empty}>{term ? t("No roll matches this ROLL NO.") : t("No rolls held.")}</p>)
            : (moves.length ? <table className={s.table}>
              <thead><tr><th>{t("Date")}</th><th>{t("Direction")}</th><th>ROLL NO</th><th>{t("From")}</th><th>{t("To")}</th><th>{t("By")}</th><th>{t("Note (optional)")}</th></tr></thead>
              <tbody>{moves.map(tr => {
                const into = incoming(tr);
                return <tr key={tr.id}>
                  <td>{dateTime(tr.at)}<br /><small dir="ltr">{tr.batchId}</small></td>
                  <td><span className={s.badge} data-tone={into ? "active" : "muted"}>{into ? t("Received") : t("Sent")}</span></td>
                  <td><code dir="ltr">{tr.labelId}</code></td>
                  <td>{holderName(tr.fromHolder, tr.fromPhone)}</td><td>{holderName(tr.toHolder, tr.toPhone)}</td>
                  <td>{tr.actor}</td><td>{tr.note ?? "—"}</td>
                </tr>;
              })}</tbody>
            </table> : <p className={s.empty}>{term ? t("No transfer matches this ROLL NO.") : t("No transfers recorded.")}</p>)}
          </div>
          {(detail.boxes > detail.held.length || detail.transfers.length >= 1000) && <p className={s.empty}>{t("Showing only the latest 1,000 items.")}</p>}
        </>}
      </div>
    </div>
  );
}
