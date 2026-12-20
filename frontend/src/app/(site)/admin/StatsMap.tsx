"use client";

import { useEffect, useRef, useState } from "react";
import type { StatsData } from "@/lib/api";
import { countryFromText } from "@/lib/countries";
import { useAdminFmt } from "./AdminKit";
import "leaflet/dist/leaflet.css";
import c from "./stats.module.css";

type Installer = StatsData["installers"][number];
type City = StatsData["byCity"][number];
type Mode = "installations" | "delivered" | "installers" | "distributors" | "growth" | "points";

const MODES: [Mode, string][] = [
  ["installations", "Install count"], ["delivered", "Rolls delivered"], ["installers", "Active installers"],
  ["distributors", "Non-installer recipients"], ["growth", "Install growth vs comparison"], ["points", "Each installer pin"],
];
const TEAL = "#007f8b", AMBER = "#c27a12", NONE = "#8a94a6";
const valid = (lat?: number | null, lng?: number | null): lat is number =>
  lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

/** Cities are colored by the chosen metric (darker = more); growth uses teal for a rise and amber for a fall. Saved coordinates only. */
export default function StatsMap({ installers, cities, onSelect, onCity }: {
  installers: Installer[]; cities: City[]; onSelect: (phone: string) => void; onCity: (city: string, country: string) => void;
}) {
  const { t, lang, dir, n: fmtN } = useAdminFmt();
  const fmt = (v: number) => fmtN(v, { maximumFractionDigits: 1 });
  const countryLabel = (raw: string) => raw === "—" ? raw : (countryFromText(raw)?.names[lang] ?? raw);
  const box = useRef<HTMLDivElement>(null);
  const select = useRef(onSelect), pickCity = useRef(onCity);
  useEffect(() => { select.current = onSelect; pickCity.current = onCity; }, [onSelect, onCity]);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<Mode>("installations");
  const mapped = cities.filter(x => valid(x.latitude, x.longitude) && x.city !== "—");
  const max = mode === "growth" ? Math.max(1, ...mapped.map(x => Math.abs(x.growth ?? 0)))
    : mode === "points" ? 1 : Math.max(1, ...mapped.map(x => x[mode]));

  useEffect(() => {
    let cancelled = false;
    let map: import("leaflet").Map | undefined;
    import("leaflet").then(L => {
      if (cancelled || !box.current) return;
      map = L.map(box.current, { scrollWheelZoom: false });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        referrerPolicy: "strict-origin-when-cross-origin", maxZoom: 18,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
      }).addTo(map);
      const points: [number, number][] = [];
      const popup = (title: string, lines: string[], action: string, onClick: () => void) => {
        const content = document.createElement("div");
        content.dir = dir;
        const name = document.createElement("strong"); name.textContent = title;
        content.append(name, ...lines.map(text => { const p = document.createElement("p"); p.textContent = text; return p; }));
        const button = document.createElement("button"); button.type = "button"; button.textContent = action;
        button.addEventListener("click", onClick);
        content.append(button);
        return content;
      };
      if (mode === "points") {
        for (const i of installers) {
          if (!valid(i.latitude, i.longitude)) continue;
          const point: [number, number] = [i.latitude, i.longitude!];
          points.push(point);
          L.circleMarker(point, { radius: 6 + Math.min(20, Math.sqrt(i.installations) * 2), color: TEAL, fillColor: "#19b7c5", fillOpacity: .65, weight: 2 })
            .addTo(map).bindPopup(popup(i.name, [`${i.city || t("Unknown city")} · ${t("{n} installs", { n: fmt(i.installations) })}`], t("Installer performance"), () => select.current(i.phone)));
        }
      } else {
        for (const x of mapped) {
          const point: [number, number] = [x.latitude!, x.longitude!];
          points.push(point);
          const value = mode === "growth" ? x.growth : x[mode];
          const share = value == null ? 0 : Math.min(1, Math.abs(value) / max);
          const color = value == null ? NONE : mode === "growth" && value < 0 ? AMBER : TEAL;
          L.circleMarker(point, { radius: 8 + share * 18, color, fillColor: color, fillOpacity: value == null ? .25 : .25 + share * .6, weight: 2 })
            .addTo(map).bindPopup(popup(`${countryLabel(x.country)} / ${x.city}`, [
              t("Rolls delivered: {delivered} · Installs: {installs}", { delivered: fmt(x.delivered), installs: fmt(x.installations) }),
              t("Active installers: {installers} · Non-installer recipients: {distributors}", { installers: fmt(x.installers), distributors: fmt(x.distributors) }),
              t("Install growth: {value}", { value: x.growth == null ? t("No prior period") : `${x.growth > 0 ? "+" : ""}${fmt(x.growth)}%` }),
            ], t("Filter dashboard by this city"), () => pickCity.current(x.city, x.country)));
        }
      }
      if (points.length) map.fitBounds(L.latLngBounds(points), { padding: [30, 30], maxZoom: 10 });
      else map.setView([25, 30], 2);
    }).catch(() => { if (!cancelled) setError(t("Could not load map; the geography table is still available.")); });
    return () => { cancelled = true; map?.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [installers, cities, mode, lang]);

  return <>
    <div className={c.mapBar}>
      <label className={c.field}>{t("Map coloring")}<select value={mode} onChange={e => setMode(e.target.value as Mode)}>{MODES.map(([v, label]) => <option key={v} value={v}>{t(label)}</option>)}</select></label>
      {mode !== "points" && <p className={c.mapLegend}>
        {mode === "growth" ? <><span style={{ background: TEAL }} />{t("Growth")}<span style={{ background: AMBER }} />{t("Drop")}<span style={{ background: NONE }} />{t("No prior period")}</>
          : <><span style={{ background: TEAL, opacity: .3 }} />{t("Low")}<span style={{ background: TEAL }} />{t("High (max {max})", { max: fmt(max) })}</>}
        {" · "}{t("{shown} of {total} cities on map", { shown: fmt(mapped.length), total: fmt(cities.filter(x => x.city !== "—").length) })}
      </p>}
    </div>
    {error && <p role="status">{error}</p>}
    <div ref={box} className={c.map} aria-label={t("Sales & installation map")} dir="ltr" />
  </>;
}
