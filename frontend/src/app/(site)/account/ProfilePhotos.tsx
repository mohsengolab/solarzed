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

export interface ProfilePhotosState {
  items: ProfilePhotoItem[];
  urls: Record<number, string>;
  avatar: ProfilePhotoItem | null;
  avatarUrl: string | null;
  shopPhotos: ProfilePhotoItem[];
  loading: boolean;
  busyKind: "avatar" | "shop" | null;
  error: string | null;
  upload: (kind: "avatar" | "shop", file: File | undefined) => Promise<void>;
  remove: (kind: "avatar" | "shop", id: number) => Promise<void>;
  reload: () => Promise<void>;
}

function revokeAll(map: Record<number, string>) {
  for (const url of Object.values(map)) {
    URL.revokeObjectURL(url);
  }
}

export function useProfilePhotos(enabled: boolean): ProfilePhotosState {
  const t = useT();
  const [items, setItems] = useState<ProfilePhotoItem[]>([]);
  const [urls, setUrls] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(enabled);
  const [busyKind, setBusyKind] = useState<"avatar" | "shop" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const urlsRef = useRef<Record<number, string>>({});
  const reqIdRef = useRef(0);
  const mountedRef = useRef(true);

  const errorMessage = useCallback(
    (err: unknown) =>
      err instanceof Error && err.message
        ? t(err.message)
        : t("Something went wrong. Try again."),
    [t],
  );

  const reload = useCallback(async () => {
    const reqId = ++reqIdRef.current;
    if (!enabled) {
      revokeAll(urlsRef.current);
      urlsRef.current = {};
      if (mountedRef.current) {
        setItems([]);
        setUrls({});
        setError(null);
        setLoading(false);
        setBusyKind(null);
      }
      return;
    }

    try {
      const { items: nextItems } = await portalProfilePhotos();
      if (!mountedRef.current || reqId !== reqIdRef.current) return;

      const nextIds = new Set(nextItems.map((item) => item.id));
      const prevUrls = urlsRef.current;
      const retained: Record<number, string> = {};
      const staleUrls: string[] = [];

      for (const [idStr, url] of Object.entries(prevUrls)) {
        const id = Number(idStr);
        if (nextIds.has(id)) {
          retained[id] = url;
        } else {
          staleUrls.push(url);
        }
      }

      const missing = nextItems.filter((item) => !retained[item.id]);
      const fetched =
        missing.length > 0
          ? await Promise.all(
              missing.map(async (item) => ({
                id: item.id,
                url: await portalProfilePhotoUrl(item.id),
              })),
            )
          : [];

      if (!mountedRef.current || reqId !== reqIdRef.current) {
        for (const entry of fetched) {
          URL.revokeObjectURL(entry.url);
        }
        return;
      }

      for (const url of staleUrls) {
        URL.revokeObjectURL(url);
      }
      const nextUrls: Record<number, string> = { ...retained };
      for (const entry of fetched) {
        nextUrls[entry.id] = entry.url;
      }

      urlsRef.current = nextUrls;
      setItems(nextItems);
      setUrls(nextUrls);
    } catch (err) {
      if (!mountedRef.current || reqId !== reqIdRef.current) return;
      setError(errorMessage(err));
    } finally {
      if (mountedRef.current && reqId === reqIdRef.current) {
        setLoading(false);
      }
    }
  }, [enabled, errorMessage]);

  useEffect(() => {
    mountedRef.current = true;
    const timer = window.setTimeout(() => {
      void reload();
    }, 0);
    return () => {
      window.clearTimeout(timer);
    };
  }, [reload]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      reqIdRef.current += 1;
      revokeAll(urlsRef.current);
      urlsRef.current = {};
    };
  }, []);

  const upload = useCallback(
    async (kind: "avatar" | "shop", file: File | undefined) => {
      if (!file || !enabled) return;
      setError(null);
      setBusyKind(kind);
      try {
        const blob = await compressPhoto(file);
        await portalAddProfilePhoto(kind, blob);
        await reload();
      } catch (err) {
        if (mountedRef.current) {
          setError(errorMessage(err));
        }
      } finally {
        if (mountedRef.current) {
          setBusyKind(null);
        }
      }
    },
    [enabled, errorMessage, reload],
  );

  const remove = useCallback(
    async (kind: "avatar" | "shop", id: number) => {
      if (!enabled) return;
      if (!window.confirm(t("Remove this photo?"))) return;
      setError(null);
      setBusyKind(kind);
      try {
        await portalDeleteProfilePhoto(id);
        await reload();
      } catch (err) {
        if (mountedRef.current) {
          setError(errorMessage(err));
        }
      } finally {
        if (mountedRef.current) {
          setBusyKind(null);
        }
      }
    },
    [enabled, errorMessage, reload, t],
  );

  const avatar = items.find((item) => item.kind === "avatar") ?? null;
  const avatarUrl = avatar ? urls[avatar.id] ?? null : null;
  const shopPhotos = items.filter((item) => item.kind === "shop").slice(0, 2);

  return {
    items,
    urls,
    avatar,
    avatarUrl,
    shopPhotos,
    loading,
    busyKind,
    error,
    upload,
    remove,
    reload,
  };
}

export function ProfileAvatarSection({
  photos,
  fallbackInitials,
}: {
  photos: ProfilePhotosState;
  fallbackInitials: string;
}) {
  const t = useT();
  const avatarInputRef = useRef<HTMLInputElement>(null);

  return (
    <div className={s.root}>
      {photos.error && (
        <p role="alert" className={s.error}>
          {photos.error}
        </p>
      )}

      {photos.loading && <p className={s.hint}>{t("Loading…")}</p>}

      <section
        className={`${s.group} ${photos.busyKind === "avatar" ? s.busy : ""}`}
      >
        <h3 className={s.title}>{t("Profile picture")}</h3>
        <p className={s.hint}>
          {t("Shown to the team when they review your account.")}
        </p>
        <div className={s.row}>
          <button
            type="button"
            className={s.avatarBox}
            disabled={photos.busyKind !== null}
            aria-label={t("Profile picture")}
            title={photos.avatar ? t("Change") : t("Add photo")}
            onClick={() => avatarInputRef.current?.click()}
          >
            {photos.avatarUrl ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photos.avatarUrl}
                  alt={t("Profile picture")}
                  className={s.img}
                />
              </>
            ) : (
              <span aria-hidden="true">{fallbackInitials}</span>
            )}
          </button>
          <div className={s.actions}>
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                const input = avatarInputRef.current;
                void photos.upload("avatar", file).finally(() => {
                  if (input) input.value = "";
                });
              }}
            />
            <button
              type="button"
              className={s.btn}
              disabled={photos.busyKind !== null}
              onClick={() => avatarInputRef.current?.click()}
            >
              {photos.busyKind === "avatar"
                ? t("Uploading…")
                : photos.avatar
                  ? t("Change")
                  : t("Add photo")}
            </button>
            {photos.avatar && (
              <button
                type="button"
                className={`${s.btn} ${s.btnDanger}`}
                disabled={photos.busyKind !== null}
                onClick={() => void photos.remove("avatar", photos.avatar!.id)}
              >
                {t("Remove")}
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

export function ShopPhotosSection({ photos }: { photos: ProfilePhotosState }) {
  const t = useT();
  const shopInputRef = useRef<HTMLInputElement>(null);

  return (
    <div
      className={`${s.group} ${photos.busyKind === "shop" ? s.busy : ""}`}
    >
      <h3 className={s.title}>{t("Shop photos (optional, up to 2)")}</h3>
      <div className={s.row}>
        {photos.shopPhotos.map((photo) => {
          const url = photos.urls[photo.id];
          return (
            <div key={photo.id} className={s.shopCard}>
              {url ? (
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={s.shopLink}
                >
                  <div className={s.shopBox}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={url}
                      alt={t("Shop photo")}
                      className={s.img}
                    />
                  </div>
                </a>
              ) : (
                <div className={s.shopBox} />
              )}
              <div className={s.actions}>
                <button
                  type="button"
                  className={`${s.btn} ${s.btnDanger}`}
                  disabled={photos.busyKind !== null}
                  onClick={() => void photos.remove("shop", photo.id)}
                >
                  {t("Remove")}
                </button>
              </div>
            </div>
          );
        })}

        {photos.shopPhotos.length < 2 && (
          <>
            <input
              ref={shopInputRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                const input = shopInputRef.current;
                void photos.upload("shop", file).finally(() => {
                  if (input) input.value = "";
                });
              }}
            />
            <button
              type="button"
              className={s.addTile}
              disabled={photos.busyKind !== null}
              aria-label={t("Add photo")}
              onClick={() => shopInputRef.current?.click()}
            >
              <span aria-hidden="true">+</span>
              <span>
                {photos.busyKind === "shop" ? t("Uploading…") : t("Add photo")}
              </span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}
