"use client";

import { useEffect, useMemo, useState } from "react";
import { warehouseRolls, FA_DATE, IRAN_TZ, type WarehouseRoll } from "@/lib/api";
import { errorText } from "./AdminKit";
import { backdropProps } from "@/components/backdrop";
import s from "./admin.module.css";

type ModelSummary = { model: string; rolls: number; meters: number };

function formatType(type: string): string {
  if (type === "tint") return "فیلم شیشه";
  if (type === "ppf") return "PPF";
  return type;
}

function formatDimensions(widthCm: number | null, lengthM: number | null): string {
  const w = widthCm !== null ? String(widthCm) : "—";
  const l = lengthM !== null ? String(lengthM) : "—";
  return `${w}×${l}`;
}

export function WarehouseRollsDialog({
  warehouse,
  onClose,
}: {
  warehouse: { id: number; name: string };
  onClose: () => void;
}) {
  const [items, setItems] = useState<WarehouseRoll[]>([]);
  const [models, setModels] = useState<ModelSummary[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState<string>("");

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const res = await warehouseRolls(warehouse.id);
        if (!active) return;
        setItems(res.items);
        setModels(res.models);
        setError(null);
      } catch (e: unknown) {
        if (!active) return;
        setError(errorText(e, "خطا در دریافت موجودی انبار"));
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, [warehouse.id]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => {
      const rollNo = (item.rollNo ?? "").toLowerCase();
      const modelCode = item.modelCode.toLowerCase();
      const batch = item.batch.toLowerCase();
      return rollNo.includes(q) || modelCode.includes(q) || batch.includes(q);
    });
  }, [items, query]);

  return (
    <div
      className={s.dialog}
      role="dialog"
      aria-modal="true"
      aria-label={"موجودی " + warehouse.name}
      {...backdropProps(onClose)}
    >
      <div className={s.dialogInner} style={{ maxWidth: 1000, width: "100%" }}>
        <button
          type="button"
          className={s.dialogClose}
          aria-label="بستن"
          onClick={onClose}
        >
          ×
        </button>
        <h2>موجودی {warehouse.name}</h2>

        {loading && <p className={s.empty}>در حال بارگذاری…</p>}

        {!loading && error && (
          <p role="alert" className={s.errorText}>
            {error}
          </p>
        )}

        {!loading && !error && (
          <>
            <p className={s.empty}>
              تعداد کل رول‌ها: {items.length.toLocaleString("fa-IR")}
            </p>

            {models.length > 0 && (
              <div style={{ overflowX: "auto" }}>
                <table className={s.table}>
                  <thead>
                    <tr>
                      <th>مدل</th>
                      <th>تعداد رول</th>
                      <th>مجموع متراژ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {models.map((m) => (
                      <tr key={m.model}>
                        <td>{m.model}</td>
                        <td>{m.rolls.toLocaleString("fa-IR")}</td>
                        <td>
                          {m.meters.toLocaleString("fa-IR", {
                            maximumFractionDigits: 1,
                          })}{" "}
                          متر
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className={s.filters}>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="جستجوی ROLL NO، مدل یا Batch"
                aria-label="جستجوی ROLL NO، مدل یا Batch"
              />
            </div>

            {items.length === 0 ? (
              <p className={s.empty}>رولی در این انبار نیست.</p>
            ) : filtered.length === 0 ? (
              <p className={s.empty}>موردی یافت نشد.</p>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table className={s.table}>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>ROLL NO</th>
                      <th>مدل</th>
                      <th>نوع</th>
                      <th>Batch</th>
                      <th>ابعاد</th>
                      <th>QC</th>
                      <th>کارت</th>
                      <th>نصب‌ها</th>
                      <th>دریافت</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((item) => (
                      <tr key={item.number}>
                        <td>{item.number.toLocaleString("fa-IR")}</td>
                        <td>
                          {item.rollNo ? (
                            <code dir="ltr">{item.rollNo}</code>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td>{item.modelCode}</td>
                        <td>{formatType(item.type)}</td>
                        <td dir="ltr">{item.batch ? item.batch : "—"}</td>
                        <td dir="ltr">
                          {formatDimensions(item.widthCm, item.lengthM)}
                        </td>
                        <td>{item.qc}</td>
                        <td>{item.cards > 0 ? "صادر شده" : "—"}</td>
                        <td>{item.installs.toLocaleString("fa-IR")}</td>
                        <td>
                          {new Date(item.receivedAt).toLocaleDateString(
                            FA_DATE,
                            IRAN_TZ
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
