"use client";

import { useMemo, useState } from "react";
import { type InstallerWarranty } from "@/lib/api";
import { formatDate } from "@/lib/i18n";
import { useLang, useT } from "@/lib/i18n/client";
import { downloadXlsx } from "@/lib/xlsx";
import { AREA_LABELS } from "../activate/CarWindows";
import own from "./account.module.css";
import css from "./returns.module.css";

const STATUS_NAMES = {
  pending: "Waiting for review",
  active: "Approved",
  rejected: "Sent back",
} as const;

export default function ReportSection({ rows = [] }: { rows: InstallerWarranty[] }) {
  const t = useT();
  const lang = useLang();

  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");

  const filteredRows = useMemo(() => {
    return rows.filter((r) => {
      const w = r.warranty;
      if (fromDate && w.installed < fromDate) return false;
      if (toDate && w.installed > toDate) return false;
      if (statusFilter !== "all" && w.status !== statusFilter) return false;
      if (typeFilter !== "all" && w.type !== typeFilter) return false;
      return true;
    });
  }, [rows, fromDate, toDate, statusFilter, typeFilter]);

  const summary = useMemo(() => {
    const uniqueVehicles = new Set(
      filteredRows.map((r) => `${r.warranty.vinMasked}|${r.warranty.plate}`.toUpperCase())
    );
    let totalMeters = 0;
    let approvedCount = 0;
    let pendingCount = 0;
    let rejectedCount = 0;
    let lateCount = 0;
    let totalPoints = 0;

    for (const r of filteredRows) {
      if (r.warranty.usedLengthM) {
        totalMeters += r.warranty.usedLengthM;
      }
      if (r.warranty.status === "active") approvedCount++;
      if (r.warranty.status === "pending") pendingCount++;
      if (r.warranty.status === "rejected") rejectedCount++;
      if (r.late) lateCount++;
      if (typeof r.points === "number") {
        totalPoints += r.points;
      }
    }

    return {
      vehicles: uniqueVehicles.size,
      rolls: filteredRows.length,
      meters: Number(totalMeters.toFixed(2)),
      approved: approvedCount,
      waiting: pendingCount,
      rejected: rejectedCount,
      late: lateCount,
      points: totalPoints,
    };
  }, [filteredRows]);

  const handleDownloadExcel = () => {
    if (filteredRows.length === 0) return;
    const header = [
      t("Installed"),
      t("Registered"),
      t("Make"),
      t("Model"),
      t("Plate"),
      t("VIN"),
      "ROLL NO",
      t("Film type"),
      t("Meters"),
      t("Areas"),
      t("Status"),
      t("Invoice"),
      t("Customer"),
      t("Country"),
      t("Points"),
    ];

    const excelRows = filteredRows.map((r) => {
      const w = r.warranty;
      const areasStr = w.areas.map((a) => t(AREA_LABELS[a] ?? a)).join(" · ");
      const statusStr = t(STATUS_NAMES[w.status as keyof typeof STATUS_NAMES] ?? w.status);
      const filmType = w.type === "ppf" ? t("Paint protection film") : t("Window film");
      return [
        w.installed,
        formatDate(lang, r.createdAt),
        w.make,
        w.model,
        w.plate,
        w.vinMasked,
        w.filmSerial,
        filmType,
        w.usedLengthM ?? "",
        areasStr,
        statusStr,
        w.invoiceNumber ?? "",
        r.ownerPhoneMasked ?? "",
        r.country ?? "",
        r.points ?? 0,
      ];
    });

    const fileDatePart = fromDate || toDate ? `${fromDate || "start"}-to-${toDate || "today"}` : "all";
    downloadXlsx(`solarzed-work-report-${fileDatePart}`, header, excelRows, {
      sheet: "Report",
      rtl: lang !== "en",
    });
  };

  return (
    <section>
      <div className={own.sectionHead}>
        <div>
          <h2>{t("Work report")}</h2>
          <p>{t("Every installation you registered in a date range, with its points. Download it as an Excel file.")}</p>
        </div>
        <div>
          <button
            type="button"
            className={own.button || undefined}
            onClick={handleDownloadExcel}
            disabled={filteredRows.length === 0}
            style={{
              padding: "8px 16px",
              borderRadius: 8,
              fontWeight: 600,
              cursor: filteredRows.length === 0 ? "not-allowed" : "pointer",
              opacity: filteredRows.length === 0 ? 0.6 : 1,
            }}
          >
            {t("Download Excel")}
          </button>
        </div>
      </div>

      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
        <div>
          <label style={{ display: "block", fontSize: 12, marginBottom: 4, color: "var(--sz-fg-3)" }}>
            {t("From date")}
          </label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid rgb(var(--sz-tint) / 0.2)" }}
          />
        </div>
        <div>
          <label style={{ display: "block", fontSize: 12, marginBottom: 4, color: "var(--sz-fg-3)" }}>
            {t("To date")}
          </label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid rgb(var(--sz-tint) / 0.2)" }}
          />
        </div>
        <div>
          <label style={{ display: "block", fontSize: 12, marginBottom: 4, color: "var(--sz-fg-3)" }}>
            {t("Status")}
          </label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ padding: "7px 10px", borderRadius: 8, border: "1px solid rgb(var(--sz-tint) / 0.2)" }}
          >
            <option value="all">{t("All statuses")}</option>
            <option value="pending">{t("Waiting for review")}</option>
            <option value="active">{t("Approved")}</option>
            <option value="rejected">{t("Sent back")}</option>
          </select>
        </div>
        <div>
          <label style={{ display: "block", fontSize: 12, marginBottom: 4, color: "var(--sz-fg-3)" }}>
            {t("Film type")}
          </label>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            style={{ padding: "7px 10px", borderRadius: 8, border: "1px solid rgb(var(--sz-tint) / 0.2)" }}
          >
            <option value="all">{t("All types")}</option>
            <option value="tint">{t("Window film")}</option>
            <option value="ppf">{t("Paint protection film")}</option>
          </select>
        </div>
      </div>

      <div className={css.facts} style={{ marginBottom: 20 }}>
        <div>
          <dt>{t("Vehicles")}</dt>
          <dd>{summary.vehicles}</dd>
        </div>
        <div>
          <dt>{t("Rolls used")}</dt>
          <dd>{summary.rolls}</dd>
        </div>
        <div>
          <dt>{t("Meters")}</dt>
          <dd>{summary.meters}</dd>
        </div>
        <div>
          <dt>{t("Approved")}</dt>
          <dd>{summary.approved}</dd>
        </div>
        <div>
          <dt>{t("Waiting")}</dt>
          <dd>{summary.waiting}</dd>
        </div>
        <div>
          <dt>{t("Sent back")}</dt>
          <dd>{summary.rejected}</dd>
        </div>
        <div>
          <dt>{t("Late registrations")}</dt>
          <dd>{summary.late}</dd>
        </div>
        <div>
          <dt>{t("Points")}</dt>
          <dd>{summary.points}</dd>
        </div>
      </div>

      {filteredRows.length === 0 ? (
        <p className={own.muted}>{t("No installations in this range")}</p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table
            style={{
              width: "100%",
              borderCollapse: "collapse",
              textAlign: lang === "fa" || lang === "ar" ? "right" : "left",
              fontSize: 14,
            }}
          >
            <thead>
              <tr style={{ borderBottom: "1px solid rgb(var(--sz-tint) / 0.2)" }}>
                <th style={{ padding: "10px 8px" }}>{t("Installed")}</th>
                <th style={{ padding: "10px 8px" }}>{t("Registered")}</th>
                <th style={{ padding: "10px 8px" }}>{t("Vehicle")}</th>
                <th style={{ padding: "10px 8px" }}>{t("Plate")}</th>
                <th style={{ padding: "10px 8px" }}>{"ROLL NO"}</th>
                <th style={{ padding: "10px 8px" }}>{t("Film")}</th>
                <th style={{ padding: "10px 8px" }}>{t("Meters")}</th>
                <th style={{ padding: "10px 8px" }}>{t("Areas")}</th>
                <th style={{ padding: "10px 8px" }}>{t("Status")}</th>
                <th style={{ padding: "10px 8px" }}>{t("Rating")}</th>
                <th style={{ padding: "10px 8px" }}>{t("Points")}</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((r) => {
                const w = r.warranty;
                const areasStr = w.areas.map((a) => t(AREA_LABELS[a] ?? a)).join(" · ");
                const statusLabel = t(STATUS_NAMES[w.status as keyof typeof STATUS_NAMES] ?? w.status);
                const filmType = w.type === "ppf" ? t("PPF") : t("Tint");

                return (
                  <tr key={w.ref} style={{ borderBottom: "1px solid rgb(var(--sz-tint) / 0.1)" }}>
                    <td style={{ padding: "10px 8px", whiteSpace: "nowrap" }}>{w.installed}</td>
                    <td style={{ padding: "10px 8px", whiteSpace: "nowrap" }}>{formatDate(lang, r.createdAt)}</td>
                    <td style={{ padding: "10px 8px", whiteSpace: "nowrap" }}>{w.make} {w.model}</td>
                    <td style={{ padding: "10px 8px", whiteSpace: "nowrap" }}><span dir="ltr">{w.plate}</span></td>
                    <td style={{ padding: "10px 8px", whiteSpace: "nowrap" }}><code dir="ltr">{w.filmSerial}</code></td>
                    <td style={{ padding: "10px 8px", whiteSpace: "nowrap" }}>{filmType}</td>
                    <td style={{ padding: "10px 8px", whiteSpace: "nowrap" }}>{w.usedLengthM != null ? w.usedLengthM : "—"}</td>
                    <td style={{ padding: "10px 8px" }}>{areasStr || "—"}</td>
                    <td style={{ padding: "10px 8px", whiteSpace: "nowrap" }}>
                      {statusLabel}
                      {r.late && ` · ${t("Late")}`}
                      {r.unfixed && ` · ${t("Not fixed")}`}
                    </td>
                    <td style={{ padding: "10px 8px", whiteSpace: "nowrap" }}>
                      {w.rating != null ? `${w.rating} ★` : "—"}
                    </td>
                    <td
                      style={{
                        padding: "10px 8px",
                        whiteSpace: "nowrap",
                        fontWeight: 700,
                        color: (r.points ?? 0) < 0 ? "var(--sz-red)" : "inherit",
                      }}
                    >
                      {r.points ?? 0}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
