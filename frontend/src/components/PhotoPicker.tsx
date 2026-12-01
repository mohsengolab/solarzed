"use client";

import { useEffect, useMemo, useState } from "react";
import { compressPhoto, MAX_PHOTOS, MIN_PHOTOS, PhotoSet } from "@/lib/api";
import { useT } from "@/lib/i18n/client";
import styles from "./PhotoPicker.module.css";

/**
 * After-installation photos only: two slots to start with (both required) and "Add another photo" up to the limit.
 * On a phone a slot opens the rear camera; each picture is shrunk before upload.
 */
export default function PhotoPicker({ value, onChange, disabled, title, min = MIN_PHOTOS }: { value: PhotoSet; onChange: (next: PhotoSet) => void; disabled?: boolean;
  /** Legend; defaults to the after-installation photos. */ title?: string; /** Required photos. */ min?: number }) {
  const t = useT();
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState("");
  // Empty slots shown beyond the filled ones; "Add another photo" adds one.
  const [extra, setExtra] = useState(0);
  const slots = Math.min(MAX_PHOTOS, Math.max(min, value.length + extra));

  // Object URLs follow the chosen blobs and are released when replaced.
  const previews = useMemo(() => value.map(blob => URL.createObjectURL(blob)), [value]);
  useEffect(() => () => previews.forEach(url => URL.revokeObjectURL(url)), [previews]);

  async function pick(index: number, file: File | undefined) {
    if (!file) return;
    setError(""); setBusy(index);
    try {
      const blob = await compressPhoto(file);
      const next = [...value];
      if (index < next.length) next[index] = blob; else { next.push(blob); setExtra(e => Math.max(0, e - 1)); }
      onChange(next);
    }
    catch (ex) { setError(ex instanceof Error ? t(ex.message) : t("Could not read this photo.")); }
    finally { setBusy(null); }
  }

  return <fieldset className={styles.box}>
    <legend>{title ?? t("Photos after installation")} <small>{min === 1 ? t("(at least 1 photo)") : t("(at least {n} photos)", { n: min })}</small></legend>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    <div className={styles.grid}>
      {Array.from({ length: slots }, (_, i) => { const label = t("Photo {n}", { n: i + 1 }); const filled = i < value.length; return <div key={i} className={styles.slot} data-filled={filled ? "" : undefined}>
        <label>
          {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview, not a remote image */}
          {filled ? <img src={previews[i]} alt={label} /> : <span className={styles.plus} aria-hidden>{busy === i ? "…" : "+"}</span>}
          <span className={styles.caption}>{label}{i < min && <b> *</b>}</span>
          <input type="file" accept="image/*" capture="environment" disabled={disabled || busy !== null}
            aria-label={label} onChange={event => { void pick(i, event.target.files?.[0]); event.target.value = ""; }} />
        </label>
        {filled && !disabled && <button type="button" className={styles.remove} aria-label={t("Remove {name}", { name: label })}
          onClick={() => onChange(value.filter((_, j) => j !== i))}>×</button>}
      </div>; })}
    </div>
    {slots < MAX_PHOTOS && <button type="button" className={styles.more} disabled={disabled}
      onClick={() => setExtra(e => e + 1)}>+ {t("Add another photo")}</button>}
  </fieldset>;
}

export const photosComplete = (photos: PhotoSet) => photos.length >= MIN_PHOTOS;
