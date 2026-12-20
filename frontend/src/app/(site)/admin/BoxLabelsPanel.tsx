"use client";

import { useEffect, useState, FormEvent } from "react";
import QRCode from "qrcode";
import { adminBoxLabels, adminRolls, adminGetSettings, issueBoxLabels, releaseRoll, saveLabelSite, BoxLabel } from "@/lib/api";
import styles from "./admin.module.css";
import labelsStyle from "./labels.module.css";
import { formatHolderName, queueTransfer } from "./BoxTransfers";
import { useCan } from "./RolesPanel";
import { printQrLabels } from "./qrPrint";
import { printBarcodeLabels } from "./barcode";
import SerialInput from "@/components/SerialInput";
import { useAdminFmt } from "./AdminKit";

type Roll = { id: string; rollNo?: string | null; modelCode: string; type: "tint" | "ppf"; qc: string; status: string; supplier: string; lengthM: number | null };
type CoverageSettings = { durations: Record<"tint" | "ppf", { film: number | null }> };

export default function BoxLabelsPanel({ onSettings }: { onSettings: () => void }) {
  const { t, n, rtl, err: fmtErr } = useAdminFmt();
  const can = useCan();
  // Issuing cards (and the full carton details) is its own permission; moving cartons is another.
  const canManage = can("labels.edit");
  const canTransfer = can("labels.transfer");
  const [labels, setLabels] = useState<BoxLabel[]>([]);
  const [rolls, setRolls] = useState<Roll[]>([]);
  const [rollId, setRollId] = useState("");
  const [serials, setSerials] = useState<string[]>([]);
  const [site, setSite] = useState("https://solarzed.com");
  const [smsReady, setSmsReady] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [width, setWidth] = useState(80);
  const [height, setHeight] = useState(50);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [coverage, setCoverage] = useState<CoverageSettings | null>(null);

  const holderName = (holder: string | null, phone?: string | null) => formatHolderName(t, holder, phone);

  async function load() {
    const result = await adminBoxLabels();
    setLabels(result.labels); setSite(result.siteUrl); setSmsReady(result.smsConfigured);
    if (canManage) {
      const [inventory, settings] = await Promise.all([adminRolls(), adminGetSettings()]);
      setCoverage(settings as CoverageSettings);
      setRolls(inventory as Roll[]);
    }
    setLoaded(true);
  }
  useEffect(() => {
    Promise.resolve().then(load).catch(ex => { setError(fmtErr(ex, "The request failed.")); setLoaded(true); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!canManage) return;
    let cancelled = false;
    // The card QR holds only the roll's Serial Number (SZ-…); the installer scans or types it to register the warranty.
    // The ROLL NO stays on the carton barcode for the authenticity check and transfers.
    Promise.all(labels.filter(label => selected.includes(label.id) && label.rollId).map(async label =>
      [label.id, await QRCode.toDataURL(label.rollId!, { errorCorrectionLevel: "M", margin: 4, scale: 8 })] as const
    )).then(entries => { if (!cancelled) setPreviews(Object.fromEntries(entries)); }).catch(ex => { if (!cancelled) setError(fmtErr(ex)); });
    return () => { cancelled = true; };
  }, [labels, selected, canManage, fmtErr]);

  async function create(event: FormEvent) {
    event.preventDefault(); setError(""); setBusy(true);
    try {
      const result = await issueBoxLabels(rollId, serials);
      setSerials([]);
      await load(); setSelected(result.labels.map(label => label.id));
    } catch (ex) { setError(fmtErr(ex)); } finally { setBusy(false); }
  }

  const sizeOk = () => {
    if (width < 60 || width > 150 || height < 40 || height > 150 || !Number.isFinite(width + height)) {
      setError(t("Label size must be 60–150 mm wide and 40–150 mm high.")); return false;
    }
    return true;
  };
  const validSelection = labels.filter(label => selected.includes(label.id) && !label.activatedAt);

  // Outside of the carton: barcode of the box serial only, used for every hand-over.
  async function printBarcodes() {
    setError("");
    if (!sizeOk()) return;
    if (!validSelection.length) { setError(t("Select the ROLL NOs to print.")); return; }
    await printBarcodeLabels(width, height, validSelection.map(label => ({ serial: label.id, lines: [`${label.product} · ${label.type.toUpperCase()}`] })));
  }

  // Inside the carton: warranty card whose QR holds only the Serial Number, for the installer to register the warranty.
  async function printCards() {
    setError("");
    if (!sizeOk()) return;
    const chosen = validSelection;
    if (!chosen.length || chosen.some(label => !previews[label.id])) { setError(t("Select unused labels and wait for their QR previews.")); return; }
    await printQrLabels("Solarzed warranty cards", width, height, chosen.map(label => ({
      qr: previews[label.id], alt: `Serial Number ${label.rollId}`, title: "SERIAL NUMBER",
      lines: [`S/N: ${label.rollId!}`, `${label.product} · ${label.type.toUpperCase()}`],
      footer: t("Your installer registers this warranty"),
    })));
  }

  const roll = rolls.find(item => item.id === rollId);
  const validSupplier = !!roll && /^[A-Za-z]{3}$/.test(roll.supplier.trim());
  const period = roll && coverage?.durations[roll.type];
  const selectBox = (label: BoxLabel) => <input aria-label={`${t("Select")} ${label.id}`} type="checkbox" disabled={!!label.activatedAt} checked={selected.includes(label.id)} onChange={event => setSelected(items => event.target.checked ? [...items, label.id] : items.filter(id => id !== label.id))} />;
  const sizeFields = <div className={labelsStyle.sizes}><label>{t("Width (mm)")}<input type="number" min={60} max={150} value={width} onChange={event => setWidth(Number(event.target.value))} /></label><label>{t("Height (mm)")}<input type="number" min={40} max={150} value={height} onChange={event => setHeight(Number(event.target.value))} /></label></div>;
  const barcodeButton = <button type="button" className={styles.btnPrimary} onClick={() => { printBarcodes().catch(ex => setError(fmtErr(ex))); }} disabled={busy || !validSelection.length}>{t("Print carton barcode ({n})", { n: n(validSelection.length) })}</button>;
  const transferArrow = rtl ? " ←" : " →";

  // Carton operators see the box serial only: they can print the outside barcode but never the warranty card.
  if (!canManage) {
    return (
      <section>
        <header className={styles.panelHead}><div><span className={styles.eyebrow}>{t("ROLL NO barcode")}</span><h1>{t("Box serials")}</h1></div>
          <button type="button" className={styles.ghost} onClick={() => load().catch(ex => setError(fmtErr(ex)))}>{t("Refresh")}</button>
        </header>
        {error && <p role="alert" className={labelsStyle.error}>{error}</p>}
        <div className={`${styles.card} ${styles.adminForm}`}>
          <h2>{t("Print carton ROLL NO barcode")}</h2>
          {sizeFields}
          {barcodeButton}
        </div>
        <div className={`${styles.card} ${labelsStyle.list}`}>
          <h2>{t("ROLL NO only (no warranty card or code)")}</h2>
          <div className={labelsStyle.scroll}><table className={styles.table}>
            <thead><tr><th>{t("Select")}</th><th>{t("Box serial")}</th><th>{t("Status")}</th><th>{t("Holder")}</th></tr></thead>
            <tbody>{labels.map(label => <tr key={label.id}>
              <td>{selectBox(label)}</td>
              <td><code dir="ltr">{label.id}</code></td>
              <td>{label.activatedAt ? t("Activated") : t("Issued")}</td>
              <td>{holderName(label.holder, label.holderPhone)}</td>
            </tr>)}</tbody>
          </table></div>
          {loaded && !labels.length && <p className={styles.empty}>{t("No box labels issued yet.")}</p>}
        </div>
        {canTransfer && <div style={{ marginTop: 16 }}><button type="button" className={styles.btnPrimary} disabled={!validSelection.length} onClick={() => queueTransfer(validSelection.map(label => label.id))}>{t("Transfer selected rolls ({n})", { n: n(validSelection.length) })}{transferArrow}</button></div>}
      </section>
    );
  }

  return (
    <section>
      <header className={styles.panelHead}><div><span className={styles.eyebrow}>{t("ROLL NO barcode & warranty card")}</span><h1>{t("Carton labels & warranty cards")}</h1></div></header>
      {error && <p role="alert" className={labelsStyle.error}>{error}</p>}
      {loaded && !smsReady && <p role="status" className={labelsStyle.notice}>{t("SMS is not connected yet. Labels and cards can be prepared, but dealers and customers cannot sign in until SMS is connected.")}</p>}
      <div className={labelsStyle.columns}>
        <form className={`${styles.card} ${styles.adminForm}`} onSubmit={create}>
          <h2>{t("Create labels for cartons")}</h2>
          <p className={labelsStyle.help}>{t("Scan the ROLL NO barcode on each carton (e.g. CPT30614374). A warranty card with a 7-digit code is created for each carton to place inside. Coverage periods are copied from Settings.")}</p>
          <label>{t("Product roll")}<select required value={rollId} onChange={event => { setRollId(event.target.value); const picked = rolls.find(item => item.id === event.target.value); if (picked?.rollNo) setSerials([picked.rollNo]); }}><option value="">{t("Select a roll")}</option>{rolls.map(item => <option key={item.id} value={item.id}>{item.id}{item.rollNo ? ` · ${item.rollNo}` : ""} · {item.qc} · {item.status}</option>)}</select></label>
          {roll && !period?.film && <div className={labelsStyle.notice}>{t("Set the approved warranty period for {type} before generating labels.", { type: roll.type === "tint" ? t("Window film") : "PPF" })} <button type="button" className={styles.ghost} onClick={onSettings}>{t("Open coverage settings")}</button></div>}
          {roll?.qc === "approved" && roll.status === "instock" && <><p className={labelsStyle.help}>{t("You can generate and print QR labels now. Mark the roll as shipped when it is ready for customers to activate.")}</p><button type="button" className={styles.ghost} disabled={busy} onClick={async () => { setBusy(true); setError(""); try { await releaseRoll(roll.id); await load(); } catch (ex) { setError(fmtErr(ex)); } finally { setBusy(false); } }}>{t("Mark roll as shipped — enable customer activation")}</button></>}
          {roll && <p className={labelsStyle.help}>{validSupplier ? <>{t("Factory code (from roll supplier):")} <code dir="ltr">{roll.supplier.trim().toUpperCase()}</code> — {t("appended to the end of the warranty card QR.")}</> : t("Fix the 3-letter supplier code in roll inventory.")} {(roll.lengthM ?? 0) > 0 ? t("Roll length: {n} m.", { n: roll.lengthM }) : t("Set the roll length in inventory.")}</p>}
          <SerialInput label={t("ROLL NO (scanner, typing or Excel file)")} value={serials} onChange={setSerials} />
          <button className={styles.btnPrimary} disabled={busy || !loaded || !roll || !period?.film || roll.qc !== "approved" || roll.status === "void" || !validSupplier || !(roll.lengthM && roll.lengthM > 0) || !serials.length || serials.length > 200}>{busy ? t("Working…") : t("Create labels & warranty cards")}</button>
        </form>
        <div className={`${styles.card} ${styles.adminForm}`}>
          <h2>{t("Print setup")}</h2>
          <label>{t("Public website")}<input type="url" dir="ltr" value={site} onChange={event => setSite(event.target.value)} /></label>
          <button type="button" className={styles.ghost} disabled={busy || !loaded} onClick={async () => { setBusy(true); setError(""); try { await saveLabelSite(site); await load(); } catch (ex) { setError(fmtErr(ex)); } finally { setBusy(false); } }}>{t("Save QR website")}</button>
          {sizeFields}
          <p className={labelsStyle.help}>{t("The ROLL NO barcode printed on the carton is used for seller and installer transfers; you can print barcodes for cartons without one. The warranty card goes inside the carton; its QR holds only the roll Serial Number (e.g. SZ-CPT30614374-2611-4827153-ABC) and the installer scans it to activate the warranty. Print with matching paper size, 100% scale and no browser headers/footers.")}</p>
          {barcodeButton}
          <button type="button" className={styles.btnPrimary} onClick={() => { printCards().catch(ex => setError(fmtErr(ex))); }} disabled={busy || !validSelection.length || validSelection.some(label => !previews[label.id])}>{t("Print inside-carton warranty cards ({n})", { n: n(validSelection.length) })}</button>
        </div>
      </div>
      <div className={`${styles.card} ${labelsStyle.list}`}>
        <h2>{t("Issued labels")}</h2>
        <div className={labelsStyle.scroll}><table className={styles.table}><thead><tr><th>{t("Select")}</th><th>{t("Box serial")}</th><th>{t("Warranty card code")}</th><th>{t("Product / roll")}</th><th>{t("Left (m)")}</th><th>{t("Status")}</th><th>{t("Holder")}</th><th>{t("Warranty")}</th></tr></thead><tbody>{labels.map(label => <tr key={label.id}>
          <td>{selectBox(label)}</td><td><code dir="ltr">{label.id}</code></td><td><code dir="ltr">{label.fullCode ?? "—"}</code></td><td>{label.product}<br /><small>{label.rollId}</small></td><td>{label.remainingLengthM ?? "—"}</td><td>{label.activatedAt ? t("Activated") : rolls.find(item => item.id === label.rollId)?.status === "instock" ? t("Awaiting shipment") : t("Unused")}</td><td>{holderName(label.holder, label.holderPhone)}</td><td><code dir="ltr">{label.warrantyCode ?? "—"}</code></td>
        </tr>)}</tbody></table></div>
        {loaded && !labels.length && <p className={styles.empty}>{t("No box labels issued yet.")}</p>}
      </div>
      {canTransfer && <div style={{ marginTop: 16 }}><button type="button" className={styles.btnPrimary} disabled={!validSelection.length} onClick={() => queueTransfer(validSelection.map(label => label.id))}>{t("Transfer selected rolls ({n})", { n: n(validSelection.length) })}{transferArrow}</button></div>}
      <div className={labelsStyle.previews}>{validSelection.map(label => <article key={label.id} className={labelsStyle.preview}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {previews[label.id] && <img src={previews[label.id]} alt={`QR ${label.id}`} width={150} height={150} />}
        <div><b>SOLARZED · {t("Warranty card")}</b><p>{label.product} · {label.type.toUpperCase()}</p><p>Serial Number</p><code dir="ltr">{label.rollId}</code><p>{t("Installer scans or types Serial Number → registers warranty to customer mobile")}</p></div>
      </article>)}</div>
    </section>
  );
}
