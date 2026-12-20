"use client";

import { useEffect, useMemo, useState } from "react";
import { warehouseRolls, type WarehouseRoll } from "@/lib/api";
import { useAdminFmt, STATUS_LABELS } from "./AdminKit";
import { backdropProps } from "@/components/backdrop";
import s from "./admin.module.css";

type ModelSummary = { model: string; rolls: number; meters: number };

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
  const { t, n, date, err: fmtErr } = useAdminFmt();
  const formatType = (type: string) => type === "tint" ? t("Window film") : type === "ppf" ? "PPF" : type;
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
        setError(fmtErr(e, "Failed to load warehouse stock."));
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, [warehouse.id, fmtErr]);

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
      aria-label={t("Stock of {name}", { name: warehouse.name })}
      {...backdropProps(onClose)}
    >
      <div className={s.dialogInner} style={{ maxWidth: 1000, width: "100%" }}>
        <button
          type="button"
          className={s.dialogClose}
          aria-label={t("Close")}
          onClick={onClose}
        >
          ×
        </button>
        <h2>{t("Stock of {name}", { name: warehouse.name })}</h2>

        {loading && <p className={s.empty}>{t("Loading…")}</p>}

        {!loading && error && (
          <p role="alert" className={s.errorText}>
            {error}
          </p>
        )}

        {!loading && !error && (
          <>
            <p className={s.empty}>
              {t("Total rolls: {n}", { n: n(items.length) })}
            </p>

            {models.length > 0 && (
              <div style={{ overflowX: "auto" }}>
                <table className={s.table}>
                  <thead>
                    <tr>
                      <th>{t("Model")}</th>
                      <th>{t("Roll count")}</th>
                      <th>{t("Total length")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {models.map((m) => (
                      <tr key={m.model}>
                        <td>{m.model}</td>
                        <td>{n(m.rolls)}</td>
                        <td>
                          {t("{n} m", { n: n(m.meters, { maximumFractionDigits: 1 }) })}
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
                placeholder={t("Search ROLL NO, model or Batch")}
                aria-label={t("Search ROLL NO, model or Batch")}
              />
            </div>

            {items.length === 0 ? (
              <p className={s.empty}>{t("No rolls in this warehouse.")}</p>
            ) : filtered.length === 0 ? (
              <p className={s.empty}>{t("No items found.")}</p>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table className={s.table}>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>ROLL NO</th>
                      <th>{t("Model")}</th>
                      <th>{t("Type")}</th>
                      <th>{t("Batch")}</th>
                      <th>{t("Size")}</th>
                      <th>QC</th>
                      <th>{t("Card")}</th>
                      <th>{t("Installations")}</th>
                      <th>{t("Received")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((item) => (
                      <tr key={item.number}>
                        <td>{n(item.number)}</td>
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
                        <td>{t(STATUS_LABELS[item.qc] ?? item.qc)}</td>
                        <td>{item.cards > 0 ? t("Issued") : "—"}</td>
                        <td>{n(item.installs)}</td>
                        <td>{date(item.receivedAt)}</td>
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
