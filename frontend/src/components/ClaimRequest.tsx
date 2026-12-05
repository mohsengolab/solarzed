"use client";

import { useEffect, useState, FormEvent } from "react";
import Link from "next/link";
import { openWarrantyClaim, portalClaims, portalLogout, portalMe, type MyClaim, type PhotoSet, type PortalUser } from "@/lib/api";
import { useT } from "@/lib/i18n/client";
import { formatPhone } from "@/lib/countries";
import ClaimList from "./ClaimList";
import PhotoPicker from "./PhotoPicker";
import PortalSignIn from "./PortalSignIn";
import css from "./ClaimRequest.module.css";

/**
 * "Use my warranty": the owner first proves the warranty is theirs with an SMS code sent to the mobile it is registered
 * to (the same sign-in as their Solarzed account), then describes the problem and adds photos. The Solarzed counter
 * follows up the request and decides it. Once verified, the owner also sees their earlier requests on this warranty
 * with the counter's decision, here and in their account.
 */
export default function ClaimRequest({ cardRef, onSent, showHistory = true }: {
  cardRef: string; onSent?: (id: string) => void;
  /** Off where the owner's full list is already shown (their account). */
  showHistory?: boolean;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  // undefined: not checked yet; null: not signed in.
  const [user, setUser] = useState<PortalUser | null | undefined>(undefined);
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<PhotoSet>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<string | null>(null);
  // The owner's requests on this warranty; undefined while loading.
  const [history, setHistory] = useState<MyClaim[] | undefined>(undefined);
  const phone = user?.phone;

  useEffect(() => {
    if (!phone) return;
    let live = true;
    portalClaims(cardRef).then(r => { if (live) setHistory(r.claims); }).catch(() => { if (live) setHistory([]); });
    return () => { live = false; };
  }, [phone, cardRef]);

  async function start() {
    setOpen(true); setError("");
    if (user === undefined) {
      try { setUser((await portalMe()).user); }
      catch { setUser(null); }
    }
  }

  async function switchMobile() {
    await portalLogout().catch(() => undefined);
    setUser(null); setHistory(undefined); setError("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault(); setError("");
    if (text.trim().length < 10) { setError(t("Describe the problem in 10–2000 characters.")); return; }
    if (!photos.length) { setError(t("Add at least one photo of the problem.")); return; }
    setBusy(true);
    try {
      const { id } = await openWarrantyClaim(cardRef, text.trim(), photos);
      setDone(id); onSent?.(id);
    }
    catch (ex) { setError(ex instanceof Error ? t(ex.message) : t("The request could not be sent.")); }
    finally { setBusy(false); }
  }

  if (done) return <div className={css.box} role="status">
    <h3>{t("Your request was sent")}</h3>
    <p>{t("Tracking number")}: <b dir="ltr">{done}</b></p>
    <p>{t("The Solarzed counter reviews your photos and contacts you on this mobile number.")}</p>
    <p><Link href="/account#claims">{t("Follow your request in your account")}</Link></p>
  </div>;

  if (!open) return <button type="button" className={css.open} onClick={() => void start()}>{t("Request warranty service")}</button>;

  const cancel = <button type="button" className={css.cancel} disabled={busy} onClick={() => { setOpen(false); setError(""); }}>{t("Cancel")}</button>;

  if (user === undefined) return <div className={css.box} role="status"><p>{t("Loading…")}</p></div>;

  // Step 1: verify the warranty's mobile by SMS code.
  if (!user?.phone) return <div className={css.box}>
    <h3>{t("Request warranty service")}</h3>
    <p className={css.lead}>{t("To request warranty service, first verify the mobile number the warranty is registered to. We send you a 6-digit code by SMS.")}</p>
    <PortalSignIn onSignedIn={setUser} />
    <div className={css.actions}>{cancel}</div>
  </div>;

  if (history === undefined) return <div className={css.box} role="status"><p>{t("Loading…")}</p></div>;

  const verified = <p className={css.lead}>{t("Verified mobile")}: <b dir="ltr">{formatPhone(user.phone)}</b>{" "}
    <button type="button" className={css.link} onClick={() => void switchMobile()}>{t("Use another mobile")}</button></p>;
  const earlier = showHistory && history.length > 0 && <div className={css.history}>
    <h4>{t("Your requests for this warranty")}</h4>
    <ClaimList claims={history} />
  </div>;

  // Only one open request per warranty: the counter is already following it up.
  if (history.some(c => c.stage !== "Closed")) return <div className={css.box}>
    <h3>{t("Request warranty service")}</h3>
    {verified}
    <p role="status" className={css.lead}>{t("A request for this warranty is already being followed up. Solarzed will contact you.")}</p>
    {earlier}
    <div className={css.actions}>{cancel}</div>
  </div>;

  // Step 2: describe the problem.
  return <form className={css.box} onSubmit={submit} noValidate>
    <h3>{t("Request warranty service")}</h3>
    {verified}
    {earlier}
    <p className={css.lead}>{t("Describe the problem and add photos. The Solarzed counter follows up your request and contacts you.")}</p>
    <label className={css.field}>{t("What is the problem?")}
      <textarea required minLength={10} maxLength={2000} rows={4} value={text} onChange={event => setText(event.target.value)}
        placeholder={t("e.g. bubbles appeared on the left rear window")} />
    </label>
    <PhotoPicker value={photos} onChange={setPhotos} disabled={busy} min={1} title={t("Photos of the problem")} />
    {error && <p role="alert" className={css.error}>{error}</p>}
    <div className={css.actions}>
      <button type="submit" className={css.send} disabled={busy}>{busy ? t("Sending…") : t("Send request")}</button>
      {cancel}
    </div>
  </form>;
}
