"use client";

import { useEffect, useState } from "react";
import { adminPartnerDetail, adminPartnerPhoto, type PartnerDetail } from "@/lib/api";
import { useAdminFmt } from "./AdminKit";
import { countryFromText, formatPhone } from "@/lib/countries";
import { backdropProps } from "@/components/backdrop";
import s from "./admin.module.css";

function statusMeta(status: PartnerDetail["status"]): { label: string; tone: "active" | "pending" | "rejected" } {
  switch (status) {
    case "approved":
      return { label: "Approved", tone: "active" };
    case "pending":
      return { label: "Pending", tone: "pending" };
    case "suspended":
      return { label: "Suspended", tone: "rejected" };
  }
}

export function PartnerDetailDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const { t, lang, n, date, dateTime, err: fmtErr } = useAdminFmt();
  const [detail, setDetail] = useState<PartnerDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [photoUrls, setPhotoUrls] = useState<Record<number, string>>({});

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const data = await adminPartnerDetail(id);
        if (!cancelled) {
          setDetail(data);
          setError(null);
        }
      } catch (e: unknown) {
        if (!cancelled) {
          setError(fmtErr(e, "Failed to load partner details."));
          setDetail(null);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [id, fmtErr]);

  useEffect(() => {
    if (!detail || detail.photos.length === 0) {
      return;
    }
    let cancelled = false;
    const created: string[] = [];

    async function loadPhotos(photos: PartnerDetail["photos"]) {
      const next: Record<number, string> = {};
      for (const photo of photos) {
        try {
          const url = await adminPartnerPhoto(photo.id);
          if (cancelled) {
            URL.revokeObjectURL(url);
            return;
          }
          created.push(url);
          next[photo.id] = url;
        } catch {
          // Ignore individual photo load failures
        }
      }
      if (!cancelled) {
        setPhotoUrls(next);
      }
    }

    void loadPhotos(detail.photos);

    return () => {
      cancelled = true;
      for (const url of created) {
        URL.revokeObjectURL(url);
      }
    };
  }, [detail]);

  const avatarPhoto = detail?.photos.find((p) => p.kind === "avatar");
  const avatarUrl = avatarPhoto ? photoUrls[avatarPhoto.id] : undefined;
  const shopPhotos = (detail?.photos ?? []).filter((p) => p.kind === "shop").slice(0, 2);

  const fullName = detail
    ? detail.name ?? ([detail.firstName, detail.lastName].filter(Boolean).join(" ") || "—")
    : "—";
  const displayShopName = detail ? detail.shopName || detail.name || "—" : "—";
  const initialsSource = detail?.shopName || detail?.name || detail?.firstName || "?";
  const initial = initialsSource.trim().charAt(0) || "?";
  const emailValue = detail?.contactEmail ?? detail?.email ?? null;
  const countryDisplay = detail?.country ? (countryFromText(detail.country)?.names[lang] ?? detail.country) : "—";
  const mapUrl =
    detail && detail.latitude !== null && detail.longitude !== null
      ? "https://www.openstreetmap.org/?mlat=" +
        String(detail.latitude) +
        "&mlon=" +
        String(detail.longitude) +
        "#map=16/" +
        String(detail.latitude) +
        "/" +
        String(detail.longitude)
      : null;

  const badge = detail ? statusMeta(detail.status) : null;

  return (
    <div className={s.dialog} role="dialog" aria-modal="true" aria-label={t("Partner details")} {...backdropProps(onClose)}>
      <div className={s.dialogInner} style={{ maxWidth: 900, width: "100%" }}>
        <button type="button" className={s.dialogClose} aria-label={t("Close")} onClick={onClose}>
          ×
        </button>

        {loading && <p className={s.empty}>{t("Loading…")}</p>}

        {!loading && error && (
          <p role="alert" className={s.errorText}>
            {error}
          </p>
        )}

        {!loading && !error && detail && badge && (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
              {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarUrl}
                  alt={displayShopName}
                  style={{
                    width: 96,
                    height: 96,
                    borderRadius: "50%",
                    objectFit: "cover",
                    flexShrink: 0,
                  }}
                />
              ) : (
                <div
                  aria-hidden="true"
                  style={{
                    width: 96,
                    height: 96,
                    borderRadius: "50%",
                    background: "rgba(128, 128, 128, 0.2)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 36,
                    fontWeight: 700,
                    flexShrink: 0,
                  }}
                >
                  {initial}
                </div>
              )}
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <h2 style={{ margin: 0 }}>{displayShopName}</h2>
                <div>{fullName}</div>
                <div>
                  <span className={s.badge} data-tone={badge.tone}>
                    {t(badge.label)}
                  </span>
                </div>
              </div>
            </div>

            <div className={s.wGroups}>
              <section className={s.wGroup}>
                <h3>{t("Contact & identity")}</h3>
                <dl>
                  <div>
                    <dt>{t("Mobile")}</dt>
                    <dd>
                      <span dir="ltr">{formatPhone(detail.phone)}</span>
                    </dd>
                  </div>
                  <div>
                    <dt>{t("Email")}</dt>
                    <dd>{emailValue ? <span dir="ltr">{emailValue}</span> : "—"}</dd>
                  </div>
                  <div>
                    <dt>{t("Country")}</dt>
                    <dd>{countryDisplay}</dd>
                  </div>
                  <div>
                    <dt>{t("City")}</dt>
                    <dd>{detail.city || "—"}</dd>
                  </div>
                  <div>
                    <dt>{t("Address")}</dt>
                    <dd>{detail.address || "—"}</dd>
                  </div>
                  <div>
                    <dt>{t("Job")}</dt>
                    <dd>{detail.job || "—"}</dd>
                  </div>
                  <div>
                    <dt>{t("Joined date")}</dt>
                    <dd>{date(detail.appliedAt ?? detail.createdAt)}</dd>
                  </div>
                  <div>
                    <dt>{t("Last login")}</dt>
                    <dd>{dateTime(detail.lastLoginAt)}</dd>
                  </div>
                  <div>
                    <dt>{t("Location")}</dt>
                    <dd>
                      {mapUrl ? (
                        <a href={mapUrl} target="_blank" rel="noopener noreferrer">
                          {t("Show on map")}
                        </a>
                      ) : (
                        "—"
                      )}
                    </dd>
                  </div>
                </dl>
              </section>
            </div>

            <section>
              <h3>{t("Shop photos")}</h3>
              {shopPhotos.length === 0 ? (
                <p className={s.empty}>{t("No photos uploaded.")}</p>
              ) : (
                <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                  {shopPhotos.map((photo) => {
                    const url = photoUrls[photo.id];
                    if (!url) return null;
                    return (
                      <a key={photo.id} href={url} target="_blank" rel="noopener noreferrer">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={url}
                          alt={t("Shop photo")}
                          style={{
                            maxWidth: 180,
                            borderRadius: 8,
                            display: "block",
                          }}
                        />
                      </a>
                    );
                  })}
                </div>
              )}
            </section>

            <div className={s.kpiGrid}>
              <div className={s.kpiCard}>
                <div className={s.kpiLabel}>{t("Rolls bought")}</div>
                <div className={s.kpiValue}>{n(detail.rolls.bought)}</div>
              </div>
              <div className={s.kpiCard}>
                <div className={s.kpiLabel}>{t("Rolls used")}</div>
                <div className={s.kpiValue}>{n(detail.rolls.used)}</div>
              </div>
              <div className={s.kpiCard}>
                <div className={s.kpiLabel}>{t("Uninstalled rolls")}</div>
                <div className={s.kpiValue}>{n(detail.rolls.notInstalled)}</div>
              </div>
            </div>

            <section>
              <h3>{t("Uninstalled rolls")}</h3>
              {detail.rolls.notInstalledRolls.length > 0 ? (
                <table className={s.table}>
                  <thead>
                    <tr>
                      <th>ROLL NO</th>
                      <th>{t("Model")}</th>
                      <th>{t("Since")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.rolls.notInstalledRolls.map((roll) => (
                      <tr key={roll.rollNo}>
                        <td>
                          <code dir="ltr">{roll.rollNo}</code>
                        </td>
                        <td>{roll.product}</td>
                        <td>{date(roll.heldSince)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className={s.empty}>{t("No uninstalled rolls recorded.")}</p>
              )}
            </section>

            <section>
              <h3>{t("Used rolls")}</h3>
              {detail.rolls.usedRollNos.length > 0 ? (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {detail.rolls.usedRollNos.map((rollNo) => (
                    <span key={rollNo} className={s.wChip} dir="ltr">
                      {rollNo}
                    </span>
                  ))}
                </div>
              ) : (
                <p className={s.empty}>{t("No used rolls recorded.")}</p>
              )}
            </section>

            <section>
              <h3>{t("Warranties")}</h3>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <span className={s.wChip}>{t("Approved")}: {n(detail.warranties.active ?? 0)}</span>
                <span className={s.wChip}>{t("Pending")}: {n(detail.warranties.pending ?? 0)}</span>
                <span className={s.wChip}>{t("Sent back")}: {n(detail.warranties.rejected ?? 0)}</span>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
