"use client";

import { useState } from "react";
import { portalRate, type WarrantyPublic } from "@/lib/api";
import { useT } from "@/lib/i18n/client";

/** The owner's 1–5 star rating of the installer; it counts in the installer's score. */
export default function RateInstaller({ warranty }: { warranty: WarrantyPublic }) {
  const t = useT();
  const [stars, setStars] = useState(warranty.rating ?? 0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  async function rate(next: number) {
    setBusy(true); setNote("");
    try { setStars((await portalRate(warranty.ref, next)).rating); setNote(t("Thank you. Your rating was saved.")); }
    catch (ex) { setNote(ex instanceof Error ? t(ex.message) : t("Could not save your rating.")); }
    finally { setBusy(false); }
  }

  return <div role="group" aria-label={t("Rate the installer")} style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
    <small>{t("Rate the installer")}:</small>
    {[1, 2, 3, 4, 5].map(n => <button key={n} type="button" disabled={busy} onClick={() => void rate(n)} aria-pressed={n === stars} aria-label={t("{n} of 5 stars", { n })}
      style={{ border: 0, background: "none", padding: 4, fontSize: 22, lineHeight: 1, cursor: "pointer", color: n <= stars ? "#f5b301" : "var(--sz-fg-3)" }}>{n <= stars ? "★" : "☆"}</button>)}
    {note && <small role="status">{note}</small>}
  </div>;
}
