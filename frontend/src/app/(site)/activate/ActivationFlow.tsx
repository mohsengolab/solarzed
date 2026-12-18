"use client";

import { useCallback, useEffect, useRef, useState, FormEvent } from "react";
import Link from "next/link";
import { inspectBox, completeActivation, installerActivation, ActivationInfo, PortalUser, ActivationResult, PhotoSet, MIN_PHOTOS } from "@/lib/api";
import PhotoPicker, { photosComplete } from "@/components/PhotoPicker";
import PortalSignIn from "@/components/PortalSignIn";
import ScanButton from "@/components/ScanButton";
import { warrantyTerm, makeT, dirOf, type T } from "@/lib/i18n";
import { useLang, useT } from "@/lib/i18n/client";
import CarWindows, { DEFAULT_WINDOWS, PANEL_LABELS, filmLengthProblem } from "./CarWindows";
import styles from "./activate.module.css";
import { countryFromText, countryOfPhone, findCountry, formatPhone, isValidMobile, toE164 } from "@/lib/countries";
import PhoneInput from "@/components/PhoneInput";
import CountrySelect from "@/components/CountrySelect";
import type { CountryCode } from "libphonenumber-js/mobile";

const panels = ["hood", "front-bumper", "roof", "trunk", "rear-bumper", "left-front-fender", "right-front-fender", "left-doors", "right-doors", "left-rear-quarter", "right-rear-quarter", "mirrors"];
const fields = [
  ["owner", "Full name", 200], ["make", "Vehicle make", 100], ["model", "Vehicle model", 100],
  ["vin", "VIN (17 characters)", 20], ["plate", "Licence plate", 20], ["installed", "Installation date", 10],
  ["invoiceNumber", "Invoice number", 60], ["installer", "Installer / shop", 200],
] as const;
const initial = { owner: "", make: "", model: "", vin: "", plate: "", installed: "", invoiceNumber: "", installer: "" };
// Activation goes by the roll's Serial Number only (SZ-{ROLL NO}-{YYMM}-{7 digits}-{factory}), the QR on the warranty card.
// The ROLL NO is for the authenticity check and carton transfers; it never opens activation.
const SERIAL = /^SZ-[A-Z0-9][A-Z0-9-]{2,55}[A-Z0-9]$/;
export const validSerial = (value: string) => SERIAL.test(value.toUpperCase());
/** The Serial Number inside whatever was scanned: the bare serial, or a site link ending in #serial. */
export function serialFrom(raw: string) {
  let text = raw.trim();
  const hash = text.indexOf("#");
  if (/^https?:\/\//i.test(text) && hash >= 0) text = decodeURIComponent(text.slice(hash + 1));
  return text.replace(/\s+/g, "").toUpperCase();
}
/** Why a typed or scanned value can't open activation, or null when it is a Serial Number. */
export function serialProblem(value: string, t: T = makeT("en")) {
  const v = value.trim().toUpperCase();
  if (!v) return t("Enter the Serial Number printed under the QR on the warranty card.");
  if (validSerial(v)) return null;
  if (/^[A-Z0-9][A-Z0-9-]{2,31}$/.test(v) && !v.startsWith("SZ-"))
    return t("{v} looks like a ROLL NO. Activation needs the Serial Number (SZ-…) printed under the QR on the warranty card inside the carton.", { v });
  return t("{v} is not a valid Serial Number. It starts with SZ- and is printed under the QR on the warranty card.", { v });
}

/**
 * Scan / type the Serial Number from the warranty card, then register the installation.
 * Used by the public /activate page and embedded in the account dashboard, so installers never leave their account.
 */
export default function ActivationFlow({ user, checked, onUser, initialCode, embedded, onDone }: {
  user: PortalUser | null;
  checked: boolean;
  onUser: (user: PortalUser) => void;
  initialCode?: string;
  /** Inside the account dashboard: no sign-in form, "done" returns to the dashboard instead of linking away. */
  embedded?: boolean;
  onDone?: () => void;
}) {
  const t = useT();
  const lang = useLang();
  const [token, setToken] = useState("");
  const [typed, setTyped] = useState("");
  const [info, setInfo] = useState<ActivationInfo | null>(null);
  const [form, setForm] = useState(initial);
  const [areas, setAreas] = useState<string[]>([]);
  const [usedLength, setUsedLength] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Problems with the selected windows / panels or the film used show right at the area picker, where the user looks.
  const [areaError, setAreaError] = useState("");
  const areaRef = useRef<HTMLFieldSetElement>(null);
  const showAreaError = (message: string) => {
    setAreaError(message); setError("");
    requestAnimationFrame(() => areaRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }));
  };
  const [result, setResult] = useState<ActivationResult | null>(null);
  // Approved installer partners register for the customer's mobile, with photos; the counter then reviews them.
  const installer = user?.partner === "approved";
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [phoneCountry, setPhoneCountry] = useState<CountryCode | null>(null);
  // The customer usually lives where the installer works: start from the installer's own country.
  const customerCountry: CountryCode = phoneCountry ?? countryFromText(user?.country)?.code ?? countryOfPhone(user?.phone) ?? "IR";
  const customerMobile = toE164(customerPhone, customerCountry);
  // Where the vehicle was fitted; the installer's own country until another is picked.
  const [country, setCountry] = useState<CountryCode | null>(null);
  const installCountry: CountryCode = country ?? countryFromText(user?.country)?.code ?? countryOfPhone(user?.phone) ?? "IR";
  const [photos, setPhotos] = useState<PhotoSet>([]);

  const open = useCallback(async (code: string) => {
    setError(""); setInfo(null);
    try { const data = await inspectBox(code); setToken(code); setInfo(data); setTyped(code.toUpperCase()); setAreas(data.type === "tint" ? DEFAULT_WINDOWS : []); setUsedLength(""); }
    catch (ex) { setError(ex instanceof Error ? t(ex.message) : t("Could not read this Serial Number.")); }
  }, [t]);

  useEffect(() => {
    // Wait for the sign-in check: only a signed-in installer may open a Serial Number.
    if (checked && initialCode && validSerial(initialCode)) void Promise.resolve().then(() => open(initialCode));
  }, [checked, initialCode, open]);

  function reset(keepRoll: boolean) {
    setResult(null); setForm(initial); setAreas(info?.type === "tint" ? DEFAULT_WINDOWS : []); setUsedLength(""); setCustomerPhone(""); setCustomerEmail(""); setPhotos([]); setError(""); setAreaError("");
    if (!keepRoll) { setInfo(null); setToken(""); setTyped(""); }
  }

  async function activate(event: FormEvent) {
    event.preventDefault(); if (!info || !user) return;
    if (!areas.length) { showAreaError(t("Select the installed windows or protected panels.")); return; }
    if (info.type === "tint") { const problem = filmLengthProblem(areas, usedLength, info.widthCm, t); if (problem) { showAreaError(problem); return; } }
    setAreaError("");
    if (installer && !isValidMobile(customerPhone, customerCountry)) { setError(t("Enter the customer's mobile number.")); return; }
    if (installer && customerEmail.trim() && !/^[^@\s]+@[^@\s]+\.[A-Za-z]{2,63}$/.test(customerEmail.trim())) { setError(t("Enter a valid email address.")); return; }
    if (installer && !photosComplete(photos)) { setError(t("Add at least {n} photos taken after the installation.", { n: MIN_PHOTOS })); return; }
    setBusy(true); setError("");
    try {
      // Window film needs the meters used (checked above against the selected glass); for PPF they stay optional.
      const used = usedLength.trim() ? Number(usedLength) : null;
      const registration = { ...form, installer: installer ? (user.shopName ?? "") : form.installer, phone: installer ? customerMobile : user.phone, type: info.type, filmSerial: info.id, windows: info.type === "tint" ? areas : undefined,
        panels: info.type === "ppf" ? areas : undefined };
      const completed = installer
        ? await installerActivation(token, registration, used, customerMobile, findCountry(installCountry)?.names.en ?? installCountry, photos, customerEmail.trim())
        : await completeActivation(token, registration, used);
      setResult(completed);
      // The roll may just have reached its allowed number of installations.
      setInfo(await inspectBox(token).catch(() => ({ ...info, activated: true, canRegister: true, remainingLengthM: completed.remainingLengthM })));
      onDone?.();
    } catch (ex) { setError(ex instanceof Error ? t(ex.message) : t("Activation failed.")); }
    finally { setBusy(false); }
  }

  const card = info && <div className={styles.product}>
    <b>{info.product} · {info.type === "tint" ? t("Window film") : t("Paint protection film")}</b>
    <dl>
      <dt>{t("Serial Number")}</dt><dd><code dir="ltr">{info.id}</code></dd>
      {info.remainingLengthM != null && <><dt>{t("Remaining roll length")}</dt><dd>{t("{n} m", { n: info.remainingLengthM })}</dd></>}
    </dl>
    <span>{t("Film warranty")}: {warrantyTerm(t, info.filmMonths)}</span>
  </div>;

  if (result) return <section aria-live="polite">
    <span className={styles.eyebrow}>{t("WARRANTY REGISTERED")}</span>
    {result.warranty.status === "pending"
      ? <><h2>{t("Sent for review")}</h2><p>{t("The installation and its photos were sent to the Solarzed counter. Once the photos are approved the warranty becomes active and the customer gets an SMS with their gold warranty card. You can follow it under Installations.")}</p></>
      : <><h2>{t("Your warranty is active")}</h2><p>{t("You can see it any time under Warranties in your account.")}</p></>}
    <dl><dt>{t("Serial Number")}</dt><dd dir="ltr">{info?.id}</dd><dt>{t("Vehicle")}</dt><dd>{result.warranty.make} {result.warranty.model}</dd>{result.warranty.usedLengthM != null && <><dt>{t("Film used")}</dt><dd>{t("{n} m", { n: result.warranty.usedLengthM })}</dd><dt>{t("Remaining roll length")}</dt><dd>{t("{n} m", { n: result.remainingLengthM })}</dd></>}{result.warranty.coverage?.filmEnds && <><dt>{t("Film warranty ends")}</dt><dd>{result.warranty.coverage.filmEnds}</dd></>}</dl>
    <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
      {info?.canRegister && <button className={styles.button} type="button" onClick={() => reset(true)}>{t("Another vehicle from this roll")}</button>}
      {embedded
        ? <button className={styles.button} type="button" onClick={() => reset(false)}>{t("Scan another Serial Number")}</button>
        : <Link className={styles.button} href="/account">{t("My account")}</Link>}
    </div>
  </section>;

  return <>
    {error && !(info && user?.phone && info.canRegister) && <p role="alert" className={styles.error}>{error}</p>}

    {!info && <form noValidate onSubmit={event => { event.preventDefault(); const problem = serialProblem(typed, t); if (problem) setError(problem); else void open(typed.trim()); }}>
      {installer
        ? <p>{t("Scan the QR on the warranty card inside the carton, or type the Serial Number printed under it.")}</p>
        : <p>{t("Your Solarzed installer registers the warranty for your mobile and you receive your gold warranty card by SMS.")} {t("For products with a serial warranty, enter the Serial Number and activate it yourself.")}</p>}
      <label>{t("Serial Number")}
        <span style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input dir="ltr" required style={{ flex: "1 1 200px" }} placeholder={t("e.g. {example}", { example: "SZ-CPT30614374-2611-4827153-ABC" })} autoComplete="off" spellCheck={false} autoCapitalize="characters"
            value={typed} onChange={event => { setTyped(event.target.value.replace(/\s+/g, "").toUpperCase()); setError(""); }} />
          <ScanButton label={t("Scan")} onScan={text => { const sn = serialFrom(text); setTyped(sn); const problem = serialProblem(sn, t); if (problem) setError(problem); else void open(sn); }} />
        </span>
      </label>
      <p />
      <button className={styles.button} disabled={!typed.trim()}>{t("Check Serial Number")}</button>
    </form>}

    {info && <>{card}
      {embedded && <p><button type="button" className={styles.linkButton} onClick={() => reset(false)}>{dirOf(lang) === "ltr" ? "←" : "→"} {t("Use a different Serial Number")}</button></p>}
      {!info.released && <p role="status" className={styles.error}>{t("This product has not been released for customer activation yet. Please contact your seller. Your warranty card has not been used.")}</p>}
      {checked && !user && <PortalSignIn smsAvailable={info.smsAvailable} onSignedIn={signedIn => { onUser(signedIn); void open(token); }}
        intro={info.activated ? t("Sign in with the mobile used for the first vehicle to see whether this roll has film left.") : t("Sign in with your mobile number. We send you a code by SMS; the warranty is registered to this mobile.")} />}
      {user && !user.phone && <p role="status" className={styles.error}>{t("Your account has no verified mobile number yet. Add one in your profile first — warranty cards are registered to a mobile number.")} <Link href="/account#profile">{t("Go to profile")}</Link></p>}
      {info.limitReached && <p role="status" className={styles.error}>{t("This roll has reached its allowed number of installations.")}</p>}
      {!info.limitReached && !info.activated && !info.canRegister && <p role="status">{t("This roll is not in your account yet. Ask your seller to transfer its ROLL NO to your mobile; then you can register the warranty.")}</p>}
      {!info.limitReached && user?.phone && info.activated && !info.canRegister && <p role="status">{t("This roll is registered to another installer account.")} <Link href="/account#warranty">{t("View my warranties")}</Link></p>}
      {user?.phone && info.canRegister && <form onSubmit={activate}>
        {installer
          ? <p>{t("Installer")}: <b>{user.shopName}</b> (<span dir="ltr">{formatPhone(user.phone)}</span>). {t("Enter the customer's details and the installation photos. The warranty is registered to the customer's mobile and becomes active after the counter approves the photos.")}</p>
          : <p>{t("Signed in as")} <b dir="ltr">{formatPhone(user.phone)}</b>. {t("Enter the installation details. Coverage starts from the installation date under the approved product terms.")}</p>}
        {user.partner === "pending" && <p role="status">{t("Your installer application is waiting for approval. Until then, this card registers as your own warranty.")}</p>}
        {installer && <div className={styles.grid}>
          <PhoneInput label={t("Customer mobile")} country={customerCountry} onCountry={setPhoneCountry} value={customerPhone} onChange={setCustomerPhone} />
          <div style={{ display: "grid", gap: 8, alignContent: "start" }}><span>{t("Country of installation")}</span><CountrySelect value={installCountry} onChange={setCountry} label={t("Country of installation")} /></div>
        </div>}
        {installer && <p />}
        <div className={styles.grid}>{fields.filter(([key]) => !(installer && key === "installer")).map(([key, label, max]) => <label key={key}>{installer && key === "owner" ? t("Customer full name") : key === "invoiceNumber" ? t("Invoice number (optional)") : t(label)}<input required={key !== "invoiceNumber"} maxLength={max} value={form[key]} type={key === "installed" ? "date" : "text"} autoComplete={key === "owner" ? "name" : "off"} onChange={event => setForm(value => ({ ...value, [key]: event.target.value }))} /></label>)}
          {installer && <label>{t("Customer email (optional)")}<input type="email" dir="ltr" maxLength={254} autoComplete="off" spellCheck={false} value={customerEmail} onChange={event => setCustomerEmail(event.target.value)} /></label>}</div>
        <label className={styles.meters}>{info.type === "tint" ? t("Film used (m)") : t("Film used (m, optional)")}<input required={info.type === "tint"} type="number" inputMode="decimal" min={0.01} step="0.01" value={usedLength} onChange={event => { setUsedLength(event.target.value); setAreaError(""); }} /></label>
        <fieldset ref={areaRef} style={{ scrollMarginTop: 90 }}><legend>{info.type === "tint" ? t("Installed windows") : t("Protected panels")}</legend>
          {areaError && <p role="alert" className={styles.error} style={{ marginTop: 0 }}>{areaError}</p>}
          {info.type === "tint" ? <CarWindows value={areas} onChange={next => { setAreas(next); setError(""); setAreaError(""); }} rollWidthCm={info.widthCm} /> : <div className={styles.areas}>{panels.map(area => <label key={area}><input type="checkbox" checked={areas.includes(area)} onChange={event => { setAreaError(""); setAreas(current => event.target.checked ? [...current, area] : current.filter(item => item !== area)); }} />{t(PANEL_LABELS[area] ?? area.replaceAll("-", " "))}</label>)}</div>}</fieldset>
        {installer && <PhotoPicker value={photos} onChange={setPhotos} disabled={busy} />}
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <button className={styles.button} type="submit" disabled={busy || !info.released}>{busy ? (installer ? t("Uploading…") : t("Checking…")) : installer ? t("Send for review") : t("Check & register warranty")}</button>
      </form>}
    </>}
  </>;
}
