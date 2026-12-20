"use client";

import { useEffect, useState } from "react";
import { adminWarranties, warrantyCard, qs, type WarrantyCard } from "@/lib/api";
import { useAdminFmt, STATUS_LABELS, FLAG_LABELS } from "./AdminKit";
import { WarrantyPhotos } from "./PartnersPanels";
import { countryFromText, formatPhone } from "@/lib/countries";
import { backdropProps } from "@/components/backdrop";
import s from "./admin.module.css";

type WRow = {
  code: string;
  cardKey?: string | null;
  owner: string;
  phone: string;
  make: string;
  model: string;
  vin: string;
  plate: string;
  type: string;
  installer: string;
  installed: string;
  status: string;
  flagsJson: string;
  filmEnds: string | null;
  createdAt: string;
  filmSerial: string;
  invoiceNumber: string;
} & Record<string, unknown>;

type LoadedData = {
  row: WRow;
  ref: string;
  card: WarrantyCard | null;
};

type GroupItem = {
  label: string;
  value: string;
  ltr?: boolean;
};

type GroupDef = {
  title: string;
  items: GroupItem[];
};

function strVal(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const t = String(v).trim();
  return t.length > 0 ? t : null;
}

function parseFlags(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => (typeof item === "string" ? item.trim() : ""))
      .filter((item) => item.length > 0);
  } catch {
    return [];
  }
}

export function CustomerWarrantyDialog({
  code,
  onClose,
}: {
  code: string;
  onClose: () => void;
}) {
  const { t, lang, date, err: fmtErr } = useAdminFmt();
  const [data, setData] = useState<LoadedData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const r = await adminWarranties<WRow>(qs({ q: code, pageSize: 5 }));
        const refs = (r as unknown as { refs?: string[] }).refs ?? [];
        let idx = r.items.findIndex((item) => item.code === code);
        if (idx === -1) {
          if (r.items.length === 1) {
            idx = 0;
          } else {
            throw new Error("Warranty not found.");
          }
        }
        const row = r.items[idx];
        const ref = refs[idx] ?? row.code;

        let card: WarrantyCard | null = null;
        if (row.cardKey) {
          try {
            card = await warrantyCard(row.cardKey);
          } catch {
            card = null;
          }
        }

        if (!cancelled) {
          setData({ row, ref, card });
          setError(null);
          setLoading(false);
        }
      } catch (e: unknown) {
        if (!cancelled) {
          setData(null);
          setError(fmtErr(e, "Failed to load warranty details."));
          setLoading(false);
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [code, fmtErr]);

  const groups: GroupDef[] = [];
  let flags: string[] = [];
  let reviewNote: string | null = null;

  if (data) {
    const { row, card } = data;
    flags = parseFlags(row.flagsJson);
    reviewNote = strVal(row.reviewNote);

    const addItem = (list: GroupItem[], label: string, value: string | null, ltr?: boolean) => {
      if (value !== null && value.length > 0) {
        list.push({ label, value, ltr });
      }
    };

    const ownerItems: GroupItem[] = [];
    addItem(ownerItems, t("Name"), strVal(row.owner));
    const phone = strVal(row.phone);
    addItem(ownerItems, t("Mobile"), phone ? formatPhone(phone) : null, true);

    const carItems: GroupItem[] = [];
    addItem(carItems, t("Make"), strVal(row.make));
    addItem(carItems, t("Model"), strVal(row.model));
    addItem(carItems, t("Plate"), strVal(row.plate), true);
    addItem(carItems, "VIN", strVal(row.vin), true);

    const installItems: GroupItem[] = [];
    addItem(installItems, t("Installer"), strVal(row.installer));
    addItem(installItems, t("Installed"), strVal(row.installed), true);
    const rawCountry = strVal(row.country) ?? strVal(card?.country);
    addItem(installItems, t("Country"), rawCountry ? (countryFromText(rawCountry)?.names[lang] ?? rawCountry) : null);
    addItem(installItems, t("Seller"), strVal(row.sellerName));
    const sellerPhone = strVal(row.sellerPhone);
    addItem(installItems, t("Seller mobile"), sellerPhone ? formatPhone(sellerPhone) : null, true);
    const usedLengthM = strVal(row.usedLengthM);
    addItem(installItems, t("Used length"), usedLengthM ? t("{n} m", { n: usedLengthM }) : null);

    const filmItems: GroupItem[] = [];
    addItem(filmItems, t("Product"), strVal(card?.product));
    addItem(filmItems, t("Series"), strVal(card?.series));
    addItem(filmItems, "ROLL NO", strVal(row.filmSerial), true);
    addItem(filmItems, t("Invoice number"), strVal(row.invoiceNumber), true);
    addItem(filmItems, "Serial Number", strVal(row.rollId), true);

    const coverageItems: GroupItem[] = [];
    addItem(coverageItems, t("Film warranty ends"), strVal(row.filmEnds) ?? strVal(card?.coverage?.filmEnds));
    addItem(coverageItems, t("Installation warranty ends"), strVal(card?.coverage?.installEnds));

    const specItems: GroupItem[] = [];
    if (card?.specs) {
      if (card.specs.vlt !== null && card.specs.vlt !== undefined) {
        addItem(specItems, "VLT", `${card.specs.vlt}%`);
      }
      if (card.specs.irr !== null && card.specs.irr !== undefined) {
        addItem(specItems, t("IR rejection"), `${card.specs.irr}%`);
      }
      if (card.specs.uvr !== null && card.specs.uvr !== undefined) {
        addItem(specItems, t("UV rejection"), `${card.specs.uvr}%`);
      }
      if (card.specs.thicknessMil !== null && card.specs.thicknessMil !== undefined) {
        addItem(specItems, t("Thickness"), t("{n} mil", { n: card.specs.thicknessMil }));
      }
    }

    const reviewItems: GroupItem[] = [];
    addItem(reviewItems, t("Reviewed by"), strVal(row.reviewedBy));
    const createdAt = strVal(row.createdAt);
    addItem(reviewItems, t("Registered"), createdAt ? (Number.isNaN(new Date(createdAt).getTime()) ? createdAt : date(createdAt)) : null);

    const allGroups: GroupDef[] = [
      { title: t("Owner"), items: ownerItems },
      { title: t("Vehicle"), items: carItems },
      { title: t("Installation"), items: installItems },
      { title: t("Film & invoice"), items: filmItems },
      { title: t("Warranty coverage"), items: coverageItems },
      { title: t("Film specs"), items: specItems },
      { title: t("Review"), items: reviewItems },
    ];

    for (const g of allGroups) {
      if (g.items.length > 0) {
        groups.push(g);
      }
    }
  }

  return (
    <div
      className={s.dialog}
      role="dialog"
      aria-modal="true"
      aria-label={t("Warranty details")}
      {...backdropProps(onClose)}
    >
      <div className={s.dialogInner} style={{ maxWidth: 900, width: "100%" }}>
        <button
          type="button"
          className={s.dialogClose}
          aria-label={t("Close")}
          onClick={onClose}
        >
          ×
        </button>

        {loading && <p className={s.empty}>{t("Loading…")}</p>}

        {!loading && error && (
          <p role="alert" className={s.errorText}>
            {error}
          </p>
        )}

        {!loading && !error && data && (
          <>
            <header className={s.wHead}>
              <span className={s.eyebrow}>{t("Warranty details")}</span>
              <h2>
                <code dir="ltr">{data.row.code}</code>
              </h2>
              <div className={s.wMeta}>
                <span className={s.badge} data-tone={data.row.status}>
                  {t(STATUS_LABELS[data.row.status] ?? data.row.status)}
                </span>
                <span className={s.wChip}>
                  {data.row.type === "ppf" ? "PPF" : t("Window film")}
                </span>
                {strVal(data.row.filmEnds) && (
                  <span className={s.wChip}>{t("Warranty until {date}", { date: data.row.filmEnds })}</span>
                )}
              </div>
            </header>

            {flags.length > 0 && (
              <div className={s.wFlags} role="note">
                <b>{t("Flags")}</b>
                {flags.map((flag, i) => (
                  <span key={`${flag}-${i}`} className={s.wFlag}>
                    {t(FLAG_LABELS[flag] ?? flag)}
                  </span>
                ))}
              </div>
            )}

            {groups.length > 0 && (
              <div className={s.wGroups}>
                {groups.map((group) => (
                  <section key={group.title} className={s.wGroup}>
                    <h3>{group.title}</h3>
                    <dl>
                      {group.items.map((item) => (
                        <div key={item.label}>
                          <dt>{item.label}</dt>
                          <dd dir={item.ltr ? "ltr" : undefined}>{item.value}</dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                ))}
              </div>
            )}

            {data.card?.areas && data.card.areas.length > 0 && (
              <section className={s.wGroup}>
                <h3>{t("Installed areas")}</h3>
                <div className={s.wMeta}>
                  {data.card.areas.map((area, i) => (
                    <span key={`${area}-${i}`} className={s.wChip}>
                      {area}
                    </span>
                  ))}
                </div>
              </section>
            )}

            {data.card?.description && (
              <p className={s.wNote}>
                <b>{t("Product description")}</b>
                {data.card.description}
              </p>
            )}

            {reviewNote && (
              <p className={s.wNote}>
                <b>{t("Review note")}</b>
                {reviewNote}
              </p>
            )}

            <section className={s.wGroup}>
              <h3>{t("Installation photos")}</h3>
              <WarrantyPhotos refId={data.ref} />
            </section>
          </>
        )}
      </div>
    </div>
  );
}
