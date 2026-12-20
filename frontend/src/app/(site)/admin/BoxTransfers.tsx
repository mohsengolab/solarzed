"use client";

import { useEffect, useState, FormEvent } from "react";
import { adminRecipient, boxHistory, boxHolders, transferBoxes, managementFetch, BoxHistory, HolderSummary } from "@/lib/api";
import type { T } from "@/lib/i18n";
import styles from "./admin.module.css";
import labelsStyle from "./labels.module.css";
import SerialInput from "@/components/SerialInput";
import { backdropProps } from "@/components/backdrop";
import { digits, formatPhone } from "@/lib/countries";
import { useAdminFmt } from "./AdminKit";

// Server messages for a rejected batch embed serials and names, so translate the fixed fragments only.
const FRAGMENT_KEYS = [
  "Transfer rejected.",
  "already activated on a vehicle",
  "product is void",
  "held by",
  "already with",
  "central warehouse",
  "not in your account",
  "Enter the receiver's mobile number.",
  "Enter a valid mobile number.",
  "Invalid ROLL NO:",
  "ROLL NO not found:",
];

// A holder is a mobile (representative/shop account) with an optional display name; none = central warehouse.
export const formatHolderName = (t: T, holder: string | null, phone?: string | null) =>
  holder && phone && holder !== phone ? `${holder} (${formatPhone(phone)})` : holder ?? (phone && formatPhone(phone)) ?? t("Central warehouse");

/** ROLL NOs queued from the roll list for the transfer page. */
export const TRANSFER_QUEUE = "sz-transfer-queue";

/** Adds ROLL NOs to the transfer page's list and opens it. */
export function queueTransfer(rollNos: string[]) {
  try {
    const queued: string[] = JSON.parse(sessionStorage.getItem(TRANSFER_QUEUE) ?? "[]");
    sessionStorage.setItem(TRANSFER_QUEUE, JSON.stringify([...new Set([...queued, ...rollNos])]));
  } catch { /* storage unavailable */ }
  window.location.hash = "transfers";
}

/**
 * Sends rolls by ROLL NO to a seller's or installer's mobile (company → seller → installer). Rolls that come back
 * are returned with a separate action that asks which warehouse they go to.
 */
export default function BoxTransfers({ onChanged }: { onChanged?: () => void }) {
  const { t, n, dateTime, msg: apiMsg, err: fmtErr } = useAdminFmt();
  const holderName = (holder: string | null, phone?: string | null) => formatHolderName(t, holder, phone);
  const message = (error: unknown) => {
    const text = error instanceof Error ? error.message : "The request failed.";
    const direct = apiMsg(text);
    if (direct !== text) return direct;
    return FRAGMENT_KEYS.reduce((acc, key) => acc.split(key).join(t(key)), text);
  };

  // Rolls picked with Transfer in the roll list or the label page.
  const [list, setList] = useState<string[]>(() => {
    try { return typeof window === "undefined" ? [] : JSON.parse(sessionStorage.getItem(TRANSFER_QUEUE) ?? "[]"); } catch { return []; }
  });
  const [to, setTo] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [holders, setHolders] = useState<HolderSummary[]>([]);
  const [warehouses, setWarehouses] = useState<{ id: number; name: string }[]>([]);
  const [returning, setReturning] = useState(false);
  const [warehouseId, setWarehouseId] = useState("");
  const [lookup, setLookup] = useState("");
  const [history, setHistory] = useState<BoxHistory | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  // The receiver's account name fills in once a full mobile is typed (as in the installer's transfer form).
  const [found, setFound] = useState<{ phone: string; name: string | null; registered: boolean } | null>(null);
  // Persian/Arabic digits from a phone keyboard become Latin ones, so the lookup runs however the mobile is typed.
  const phoneKey = (phone.trim().startsWith("+") ? "+" : "") + digits(phone);
  useEffect(() => {
    const value = phoneKey;
    if (!/^(?:0|\+?98)?9\d{9}$|^\+\d{8,15}$/.test(value)) return;
    let live = true;
    const timer = window.setTimeout(() => {
      adminRecipient(value).then(r => {
        if (!live) return;
        const name = r.name ?? r.shopName ?? null;
        setFound({ phone: value, name, registered: r.registered });
        if (name) setTo(name);
      }).catch(() => { if (live) setFound(null); });
    }, 400);
    return () => { live = false; window.clearTimeout(timer); };
  }, [phoneKey]);
  const recipient = found && found.phone === phoneKey ? found : null;

  const loadHolders = () => boxHolders().then(result => setHolders(result.holders)).catch(ex => setError(fmtErr(ex)));
  useEffect(() => {
    loadHolders();
    managementFetch<{ warehouses: { id: number; name: string }[] }>("locations").then(r => setWarehouses(r.warehouses)).catch(() => {});
    try { sessionStorage.removeItem(TRANSFER_QUEUE); } catch { /* storage unavailable */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function run(toWarehouse: boolean) {
    setError(""); setDone(""); setBusy(true);
    try {
      const result = await transferBoxes({
        serials: list, toWarehouse, toHolder: toWarehouse ? null : to || null, toPhone: toWarehouse ? null : phone, note: note || null,
        warehouseId: toWarehouse && warehouseId ? Number(warehouseId) : null,
      });
      const sms = result.sms === "sent" ? t("SMS sent to recipient.")
        : result.sms === "off" ? t("SMS not sent: the roll transfer SMS pattern is not configured or sending is paused.")
        : result.sms ? t("SMS not sent: {error}", { error: apiMsg(result.sms) }) : "";
      const summary = toWarehouse
        ? t("{n} rolls returned to warehouse → {to} · {ref}: {batch}", { n: n(result.transfers.length), to: holderName(result.toHolder, result.toPhone), ref: t("Transfer number"), batch: result.batchId })
        : t("{n} rolls transferred → {to} · {ref}: {batch}", { n: n(result.transfers.length), to: holderName(result.toHolder, result.toPhone), ref: t("Transfer number"), batch: result.batchId });
      setDone(`${summary}${sms ? ` · ${sms}` : ""}`);
      setList([]); setNote(""); setTo(""); setPhone(""); setReturning(false);
      await loadHolders(); onChanged?.();
      if (history && result.transfers.some(tr => tr.labelId === history.id)) setHistory(await boxHistory(history.id));
    } catch (ex) { setError(message(ex)); setReturning(false); } finally { setBusy(false); }
  }

  // The send button only asks for confirmation; the transfer runs once the modal is confirmed.
  const [confirming, setConfirming] = useState(false);
  function send(event: FormEvent) { event.preventDefault(); setError(""); setDone(""); setConfirming(true); }
  async function confirmSend() { await run(false); setConfirming(false); }

  function openReturn() {
    setError(""); setWarehouseId(String(warehouses[0]?.id ?? "")); setReturning(true);
  }

  async function showHistory(serial: string) {
    setError(""); setLookup(serial);
    try { setHistory(await boxHistory(serial)); } catch (ex) { setHistory(null); setError(message(ex)); }
  }

  const named = holders.filter(h => h.holder !== null || h.phone !== null);

  return (
    <div>
      <header className={styles.panelHead}><div><span className={styles.eyebrow}>{t("Transfer rolls")}</span><h2>{t("Send rolls to seller / installer")}</h2></div></header>
      <p className={labelsStyle.help} style={{ marginTop: 0 }}>{t("Rolls are transferred by ROLL NO and recipient mobile: company → seller → installer (or directly to the installer). Only the installer holding the roll can activate its warranty. Returned rolls become available again via Return to warehouse.")}</p>
      {error && <p role="alert" className={labelsStyle.error}>{error}</p>}
      {done && <p role="status" className={labelsStyle.notice}>{done}</p>}
      <form className={`${styles.card} ${styles.adminForm}`} onSubmit={send}>
          <SerialInput label={t("Rolls")} value={list} onChange={setList} />
          <div className={styles.row2}>
            <label>{t("Recipient mobile")}<input dir="ltr" required inputMode="tel" maxLength={20} list="box-holder-phones" value={phone} onChange={e => { setPhone(e.target.value); if (recipient?.name) setTo(""); }} placeholder="+98 912 345 6789" title={t("Number with country code, e.g. +98 or +971")} /></label>
            <label>{t("Recipient name (optional)")}<input maxLength={200} value={to} readOnly={!!recipient?.name} onChange={e => setTo(e.target.value)} /></label>
          </div>
          {recipient && <small style={{ marginTop: -6 }}>{recipient.registered ? <>{t("Recipient")}: <b>{recipient.name ?? t("Unnamed")}</b></> : t("This mobile has no account yet; one will be created with the transfer.")}</small>}
          <datalist id="box-holder-phones">{named.filter(h => h.phone).map(h => <option key={h.phone!} value={h.phone!}>{h.holder ?? ""}</option>)}</datalist>
          <small style={{ opacity: .7, marginTop: -6 }}>{t("The recipient signs in with this mobile and sees the rolls in their account.")}</small>
          <label>{t("Note (optional)")}<input maxLength={500} value={note} onChange={e => setNote(e.target.value)} /></label>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button className={styles.btnPrimary} style={{ flex: 1 }} disabled={busy || !list.length || !phone.trim()}>
              {busy && !returning ? t("Working…") : list.length ? t("Send {n} rolls", { n: n(list.length) }) : t("Send")}
            </button>
            <button type="button" className={styles.ghost} disabled={busy || !list.length} onClick={openReturn}>{t("Return to warehouse…")}</button>
          </div>
        </form>
      <div className={`${styles.card} ${labelsStyle.list}`}>
        <h2>{t("History of a roll")}</h2>
        <form className={labelsStyle.sizes} onSubmit={e => { e.preventDefault(); showHistory(lookup); }}>
          <input dir="ltr" required placeholder="ROLL NO" value={lookup} onChange={e => setLookup(e.target.value)} />
          <button className={styles.ghost}>{t("Show history")}</button>
        </form>
        {history && <>
          <p className={labelsStyle.help}><code dir="ltr">{history.id}</code> · {history.product} · {t("Holder")}: <b>{holderName(history.holder, history.holderPhone)}</b>{history.activated && <> · {t("Activated on a vehicle")}</>}</p>
          {history.transfers.length ? <div className={labelsStyle.scroll}><table className={styles.table}>
            <thead><tr><th>{t("Date")}</th><th>{t("From")}</th><th>{t("To")}</th><th>{t("By")}</th><th>{t("Note (optional)")}</th></tr></thead>
            <tbody>{history.transfers.map(tr => <tr key={tr.id}>
              <td>{dateTime(tr.at)}<br /><small dir="ltr">{tr.batchId}</small></td><td>{holderName(tr.fromHolder, tr.fromPhone)}</td>
              <td>{holderName(tr.toHolder, tr.toPhone)}</td><td>{tr.actor}</td><td>{tr.note ?? "—"}</td>
            </tr>)}</tbody>
          </table></div> : <p className={styles.empty}>{t("No transfers recorded for this box.")}</p>}
        </>}
      </div>
      {confirming && <div className={styles.dialog} role="dialog" aria-modal="true" aria-label={t("Confirm transfer")} {...backdropProps(() => !busy && setConfirming(false))}>
        <div className={`${styles.dialogInner} ${styles.adminForm}`} style={{ maxWidth: 480 }}>
          <h2>{t("Are you sure you want to transfer?")}</h2>
          <button type="button" className={styles.dialogClose} aria-label={t("Close")} disabled={busy} onClick={() => setConfirming(false)}>×</button>
          <p style={{ margin: 0 }}>{t("{n} rolls will be transferred to", { n: n(list.length) })} <b>{to.trim() ? `${to.trim()} (` : ""}<span dir="ltr">{phone.trim()}</span>{to.trim() ? ")" : ""}</b></p>
          <div className={labelsStyle.scroll} style={{ maxHeight: 220 }}>
            <p style={{ margin: 0, lineHeight: 1.9 }} dir="ltr">{list.map(id => <code key={id} style={{ marginInlineEnd: 8 }}>{id}</code>)}</p>
          </div>
          {note && <p style={{ margin: 0 }}>{t("Note (optional)")}: {note}</p>}
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button type="button" className={styles.btnPrimary} style={{ flex: 1 }} disabled={busy} onClick={confirmSend}>{busy ? t("Working…") : t("Yes, transfer {n} rolls", { n: n(list.length) })}</button>
            <button type="button" className={styles.ghost} disabled={busy} onClick={() => setConfirming(false)}>{t("Cancel")}</button>
          </div>
        </div>
      </div>}
      {returning && <div className={styles.dialog} role="dialog" aria-modal="true" aria-label={t("Return to warehouse")} {...backdropProps(() => !busy && setReturning(false))}>
        <form className={`${styles.dialogInner} ${styles.adminForm}`} style={{ maxWidth: 440 }} onSubmit={e => { e.preventDefault(); run(true); }}>
          <h2>{t("Return {n} rolls to warehouse", { n: n(list.length) })}</h2>
          <button type="button" className={styles.dialogClose} aria-label={t("Close")} onClick={() => setReturning(false)}>×</button>
          <label>{t("Which warehouse should they return to?")}
            {warehouses.length
              ? <select required value={warehouseId} onChange={e => setWarehouseId(e.target.value)}>
                  {warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              : <input disabled value={t("Central warehouse")} />}
          </label>
          <label>{t("Note (optional)")}<input maxLength={500} value={note} onChange={e => setNote(e.target.value)} placeholder={t("e.g. seller return")} /></label>
          <button className={styles.btnPrimary} disabled={busy}>{busy ? t("Working…") : t("Record return to warehouse")}</button>
        </form>
      </div>}
    </div>
  );
}
