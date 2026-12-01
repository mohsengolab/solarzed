"use client";

import { useState, FormEvent } from "react";
import type { CountryCode } from "libphonenumber-js/mobile";
import { openWarrantyClaim, type PhotoSet } from "@/lib/api";
import { useT } from "@/lib/i18n/client";
import { isValidMobile, toE164 } from "@/lib/countries";
import PhoneInput from "./PhoneInput";
import PhotoPicker from "./PhotoPicker";
import css from "./ClaimRequest.module.css";

/**
 * "Use my warranty": the owner describes the problem and adds photos. The mobile the warranty is registered to proves
 * it is theirs. The Solarzed counter follows up the request and decides it.
 */
export default function ClaimRequest({ cardRef }: { cardRef: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [country, setCountry] = useState<CountryCode>("IR");
  const [phone, setPhone] = useState("");
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<PhotoSet>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault(); setError("");
    if (!isValidMobile(phone, country)) { setError(t("Enter the mobile number the warranty is registered to.")); return; }
    if (text.trim().length < 10) { setError(t("Describe the problem in 10–2000 characters.")); return; }
    if (!photos.length) { setError(t("Add at least one photo of the problem.")); return; }
    setBusy(true);
    try { setDone((await openWarrantyClaim(cardRef, toE164(phone, country), text.trim(), photos)).id); }
    catch (ex) { setError(ex instanceof Error ? t(ex.message) : t("The request could not be sent.")); }
    finally { setBusy(false); }
  }

  if (done) return <div className={css.box} role="status">
    <h3>{t("Your request was sent")}</h3>
    <p>{t("Tracking number")}: <b dir="ltr">{done}</b></p>
    <p>{t("The Solarzed counter reviews your photos and contacts you on this mobile number.")}</p>
  </div>;

  if (!open) return <button type="button" className={css.open} onClick={() => setOpen(true)}>{t("Request warranty service")}</button>;

  return <form className={css.box} onSubmit={submit} noValidate>
    <h3>{t("Request warranty service")}</h3>
    <p className={css.lead}>{t("Describe the problem and add photos. The Solarzed counter follows up your request and contacts you.")}</p>
    <PhoneInput label={t("Mobile the warranty is registered to")} country={country} onCountry={setCountry} value={phone} onChange={setPhone} />
    <label className={css.field}>{t("What is the problem?")}
      <textarea required minLength={10} maxLength={2000} rows={4} value={text} onChange={event => setText(event.target.value)}
        placeholder={t("e.g. bubbles appeared on the left rear window")} />
    </label>
    <PhotoPicker value={photos} onChange={setPhotos} disabled={busy} min={1} title={t("Photos of the problem")} />
    {error && <p role="alert" className={css.error}>{error}</p>}
    <div className={css.actions}>
      <button type="submit" className={css.send} disabled={busy}>{busy ? t("Sending…") : t("Send request")}</button>
      <button type="button" className={css.cancel} disabled={busy} onClick={() => { setOpen(false); setError(""); }}>{t("Cancel")}</button>
    </div>
  </form>;
}
