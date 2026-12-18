"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n/client";
import {
  compressPhoto,
  portalAddProfilePhoto,
  portalDeleteProfilePhoto,
  portalProfilePhotos,
  portalProfilePhotoUrl,
  type ProfilePhotoItem,
} from "@/lib/api";
import s from "./profilePhotos.module.css";

export default function ProfilePhotos() {
  const t = useT();
  const [items, setItems] = useState<ProfilePhotoItem[]>([]);
  const [urls, setUrls] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyKind, setBusyKind] = useState<"avatar" | "shop" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const shopInputRef = useRef<HTMLInputElement>(null);
  const urlsRef = useRef<Record<number, string>>({});
  const mountedRef = useRef(true);

  const load = useCallback(async () => {
    try {
      const { items: nextItems } = await portalProfilePhotos();
      if (!mountedRef.current) return;

      const nextIds = new Set(nextItems.map((item) => item.id));
      const prevUrls = urlsRef.current;
      const nextUrls: Record<number, string> = {};

      for (const [idStr, url] of Object.entries(prevUrls)) {
        const id = Number(idStr);
        if (nextIds.has(id)) {
          nextUrls[id] = url;
        } else {
          URL.revokeObjectURL(url);
        }
      }

      const missing = nextItems.filter((item) => !nextUrls[item.id]);
      if (missing.length > 0) {
        const fetched = await Promise.all(
          missing.map(async (item) => ({
            id: item.id,
            url: await portalProfilePhotoUrl(item.id),
          })),
        );
        if (!mountedRef.current) {
          for (const entry of fetched) {
            URL.revokeObjectURL(entry.url);
          }
          return;
        }
        for (const entry of fetched) {
          nextUrls[entry.id] = entry.url;
        }
      }

      urlsRef.current = nextUrls;
      setItems(nextItems);
      setUrls(nextUrls);
    } catch (err) {
      if (!mountedRef.current) return;
      setError(
        err instanceof Error && err.message
          ? err.message
          : t("Something went wrong. Try again."),
      );
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [t]);

  useEffect(() => {
    mountedRef.current = true;
    const timer = setTimeout(() => void load(), 0);
    return () => {
      clearTimeout(timer);
      mountedRef.current = false;
      for (const url of Object.values(urlsRef.current)) {
        URL.revokeObjectURL(url);
      }
      urlsRef.current = {};
    };
  }, [load]);

  const avatar = items.find((item) => item.kind === "avatar") ?? null;
  const shopPhotos = items.filter((item) => item.kind === "shop").slice(0, 2);

  async function handleFileSelect(
    kind: "avatar" | "shop",
    file: File | undefined,
    inputEl: HTMLInputElement | null,
  ) {
    if (!file) return;
    setError(null);
    setBusyKind(kind);
    try {
      const oldAvatarId = kind === "avatar" ? avatar?.id ?? null : null;
      const blob = await compressPhoto(file);
      await portalAddProfilePhoto(kind, blob);
      if (oldAvatarId !== null) {
        await portalDeleteProfilePhoto(oldAvatarId);
      }
      await load();
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : t("Something went wrong. Try again."),
      );
    } finally {
      if (inputEl) inputEl.value = "";
      if (mountedRef.current) setBusyKind(null);
    }
  }

  async function handleRemove(kind: "avatar" | "shop", id: number) {
    if (!window.confirm(t("Remove this photo?"))) return;
    setError(null);
    setBusyKind(kind);
    try {
      await portalDeleteProfilePhoto(id);
      await load();
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : t("Something went wrong. Try again."),
      );
    } finally {
      if (mountedRef.current) setBusyKind(null);
    }
  }

  return (
    <div className={s.root}>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}

      {loading && <p className={s.hint}>{t("Loading…")}</p>}

      <section
        className={`${s.group} ${busyKind === "avatar" ? s.busy : ""}`}
      >
        <h3 className={s.title}>{t("Profile picture")}</h3>
        <p className={s.hint}>
          {t("Shown to the team when they review your account.")}
        </p>
        <div className={s.row}>
          <div className={s.avatarBox}>
            {avatar && urls[avatar.id] && (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={urls[avatar.id]}
                  alt={t("Profile picture")}
                  className={s.img}
                />
              </>
            )}
          </div>
          <div className={s.actions}>
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                void handleFileSelect(
                  "avatar",
                  e.target.files?.[0],
                  avatarInputRef.current,
                );
              }}
            />
            <button
              type="button"
              className={s.btn}
              disabled={busyKind !== null}
              onClick={() => avatarInputRef.current?.click()}
            >
              {busyKind === "avatar"
                ? t("Uploading…")
                : avatar
                  ? t("Change")
                  : t("Add photo")}
            </button>
            {avatar && (
              <button
                type="button"
                className={`${s.btn} ${s.btnDanger}`}
                disabled={busyKind !== null}
                onClick={() => void handleRemove("avatar", avatar.id)}
              >
                {t("Remove")}
              </button>
            )}
          </div>
        </div>
      </section>

      <section className={`${s.group} ${busyKind === "shop" ? s.busy : ""}`}>
        <h3 className={s.title}>{t("Shop photos (optional, up to 2)")}</h3>
        <div className={s.row}>
          {shopPhotos.map((photo) => (
            <div key={photo.id} className={s.group}>
              <div className={s.shopBox}>
                {urls[photo.id] && (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={urls[photo.id]}
                      alt={t("Shop photo")}
                      className={s.img}
                    />
                  </>
                )}
              </div>
              <div className={s.actions}>
                <button
                  type="button"
                  className={`${s.btn} ${s.btnDanger}`}
                  disabled={busyKind !== null}
                  onClick={() => void handleRemove("shop", photo.id)}
                >
                  {t("Remove")}
                </button>
              </div>
            </div>
          ))}

          {shopPhotos.length < 2 && (
            <>
              <input
                ref={shopInputRef}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  void handleFileSelect(
                    "shop",
                    e.target.files?.[0],
                    shopInputRef.current,
                  );
                }}
              />
              <button
                type="button"
                className={s.addTile}
                disabled={busyKind !== null}
                aria-label={t("Add photo")}
                onClick={() => shopInputRef.current?.click()}
              >
                <span aria-hidden="true">+</span>
                <span>
                  {busyKind === "shop" ? t("Uploading…") : t("Add photo")}
                </span>
              </button>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
