"use client";

import { useEffect, useRef, useState } from "react";
import type { StatsData } from "@/lib/api";
import "leaflet/dist/leaflet.css";
import c from "./stats.module.css";

type Installer = StatsData["installers"][number];

/** Use saved coordinates only; unknown locations remain in the geographic tables. */
export default function StatsMap({ installers, onSelect }: { installers: Installer[]; onSelect: (phone: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const select = useRef(onSelect);
  useEffect(() => { select.current = onSelect; }, [onSelect]);
  const [error, setError] = useState("");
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
      for (const i of installers) {
        if (i.latitude == null || i.longitude == null || !Number.isFinite(i.latitude) || !Number.isFinite(i.longitude)
          || Math.abs(i.latitude) > 90 || Math.abs(i.longitude) > 180) continue;
        const point: [number, number] = [i.latitude, i.longitude];
        points.push(point);
        const content = document.createElement("div");
        content.dir = "rtl";
        const name = document.createElement("strong"); name.textContent = i.name;
        const detail = document.createElement("p"); detail.textContent = `${i.city || "شهر نامشخص"} · ${i.installations.toLocaleString("fa-IR")} نصب`;
        const button = document.createElement("button"); button.type = "button"; button.textContent = "عملکرد نصاب";
        button.addEventListener("click", () => select.current(i.phone));
        content.append(name, detail, button);
        L.circleMarker(point, { radius: 6 + Math.min(20, Math.sqrt(i.installations) * 2), color: "#007f8b", fillColor: "#19b7c5", fillOpacity: .65, weight: 2 })
          .addTo(map).bindPopup(content);
      }
      if (points.length) map.fitBounds(L.latLngBounds(points), { padding: [30, 30], maxZoom: 10 });
      else map.setView([25, 30], 2);
    }).catch(() => { if (!cancelled) setError("بارگذاری نقشه ممکن نشد؛ جدول جغرافیا در دسترس است."); });
    return () => { cancelled = true; map?.remove(); };
  }, [installers]);
  return <>{error && <p role="status">{error}</p>}<div ref={box} className={c.map} aria-label="نقشه عملکرد نصابان" dir="ltr" /></>;
}
