"use client";

import { useEffect, useState } from "react";
import { adminWarranties, warrantyCard, qs, fa, type WarrantyCard } from "@/lib/api";
import { errorText } from "./AdminKit";
import { WarrantyPhotos } from "./PartnersPanels";
import { formatPhone } from "@/lib/countries";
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

function formatCreatedAt(raw: string): string | null {
  const t = raw.trim();
  if (!t) return null;
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return t;
  return d.toLocaleDateString("fa-IR-u-ca-gregory", { timeZone: "Asia/Tehran" });
}

export function CustomerWarrantyDialog({
  code,
  onClose,
}: {
  code: string;
  onClose: () => void;
}) {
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
            throw new Error("گارانتی پیدا نشد.");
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
          setError(errorText(e, "خطا در دریافت اطلاعات گارانتی."));
          setLoading(false);
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [code]);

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
    addItem(ownerItems, "نام", strVal(row.owner));
    const phone = strVal(row.phone);
    addItem(ownerItems, "موبایل", phone ? formatPhone(phone) : null, true);

    const carItems: GroupItem[] = [];
    addItem(carItems, "برند", strVal(row.make));
    addItem(carItems, "مدل", strVal(row.model));
    addItem(carItems, "پلاک", strVal(row.plate), true);
    addItem(carItems, "VIN", strVal(row.vin), true);

    const installItems: GroupItem[] = [];
    addItem(installItems, "نصاب", strVal(row.installer));
    addItem(installItems, "تاریخ نصب", strVal(row.installed), true);
    addItem(installItems, "کشور", strVal(row.country) ?? strVal(card?.country));
    addItem(installItems, "فروشنده", strVal(row.sellerName));
    const sellerPhone = strVal(row.sellerPhone);
    addItem(installItems, "موبایل فروشنده", sellerPhone ? formatPhone(sellerPhone) : null, true);
    const usedLengthM = strVal(row.usedLengthM);
    addItem(installItems, "متراژ مصرفی", usedLengthM ? `${usedLengthM} متر` : null);

    const filmItems: GroupItem[] = [];
    addItem(filmItems, "محصول", strVal(card?.product));
    addItem(filmItems, "سری", strVal(card?.series));
    addItem(filmItems, "ROLL NO", strVal(row.filmSerial), true);
    addItem(filmItems, "شماره فاکتور", strVal(row.invoiceNumber), true);
    addItem(filmItems, "Serial Number", strVal(row.rollId), true);

    const coverageItems: GroupItem[] = [];
    addItem(coverageItems, "پایان گارانتی فیلم", strVal(row.filmEnds) ?? strVal(card?.coverage?.filmEnds));
    addItem(coverageItems, "پایان گارانتی نصب", strVal(card?.coverage?.installEnds));

    const specItems: GroupItem[] = [];
    if (card?.specs) {
      if (card.specs.vlt !== null && card.specs.vlt !== undefined) {
        addItem(specItems, "VLT", `${card.specs.vlt}%`);
      }
      if (card.specs.irr !== null && card.specs.irr !== undefined) {
        addItem(specItems, "رد IR", `${card.specs.irr}%`);
      }
      if (card.specs.uvr !== null && card.specs.uvr !== undefined) {
        addItem(specItems, "رد UV", `${card.specs.uvr}%`);
      }
      if (card.specs.thicknessMil !== null && card.specs.thicknessMil !== undefined) {
        addItem(specItems, "ضخامت", `${card.specs.thicknessMil} میل`);
      }
    }

    const reviewItems: GroupItem[] = [];
    addItem(reviewItems, "تأییدکننده", strVal(row.reviewedBy));
    addItem(reviewItems, "تاریخ ثبت", formatCreatedAt(row.createdAt));

    const allGroups: GroupDef[] = [
      { title: "مالک", items: ownerItems },
      { title: "خودرو", items: carItems },
      { title: "نصب", items: installItems },
      { title: "فیلم و فاکتور", items: filmItems },
      { title: "پوشش گارانتی", items: coverageItems },
      { title: "مشخصات فیلم", items: specItems },
      { title: "بررسی", items: reviewItems },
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
      aria-label="جزئیات گارانتی"
      {...backdropProps(onClose)}
    >
      <div className={s.dialogInner} style={{ maxWidth: 900, width: "100%" }}>
        <button
          type="button"
          className={s.dialogClose}
          aria-label="بستن"
          onClick={onClose}
        >
          ×
        </button>

        {loading && <p className={s.empty}>در حال بارگذاری…</p>}

        {!loading && error && (
          <p role="alert" className={s.errorText}>
            {error}
          </p>
        )}

        {!loading && !error && data && (
          <>
            <header className={s.wHead}>
              <span className={s.eyebrow}>جزئیات گارانتی</span>
              <h2>
                <code dir="ltr">{data.row.code}</code>
              </h2>
              <div className={s.wMeta}>
                <span className={s.badge} data-tone={data.row.status}>
                  {fa(data.row.status)}
                </span>
                <span className={s.wChip}>
                  {data.row.type === "ppf" ? "PPF" : "فیلم شیشه"}
                </span>
                {strVal(data.row.filmEnds) && (
                  <span className={s.wChip}>گارانتی تا {data.row.filmEnds}</span>
                )}
              </div>
            </header>

            {flags.length > 0 && (
              <div className={s.wFlags} role="note">
                <b>هشدارها</b>
                {flags.map((flag, i) => (
                  <span key={`${flag}-${i}`} className={s.wFlag}>
                    {fa(flag)}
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
                <h3>نواحی نصب‌شده</h3>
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
                <b>توضیحات محصول</b>
                {data.card.description}
              </p>
            )}

            {reviewNote && (
              <p className={s.wNote}>
                <b>یادداشت بررسی</b>
                {reviewNote}
              </p>
            )}

            <section className={s.wGroup}>
              <h3>عکس‌های نصب</h3>
              <WarrantyPhotos refId={data.ref} />
            </section>
          </>
        )}
      </div>
    </div>
  );
}
