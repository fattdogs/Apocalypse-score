import type { Candidate } from "./relocation.ts";
import React, { useEffect, useRef } from "react";
import { Streets } from "./streets.ts";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { categories, type Site, type analyze } from "./model.ts";
import { renderToStaticMarkup } from "react-dom/server";
import {
  ShoppingCart,
  Cross,
  Wrench,
  Biohazard,
  House,
  Fuel,
  LocateFixed,
  Flag,
} from "lucide-react";
export const icons = [ShoppingCart, Cross, Wrench, Biohazard, House, Fuel];
type Result = ReturnType<typeof analyze>;
export function MapView({
  s,
  a,
  filter = -1,
  mini = false,
  onPick,
  target,
  searchRadius,
}: {
  s: Site;
  a: Result;
  filter?: number;
  mini?: boolean;
  target?: Candidate | null;
  searchRadius?: number;
  onPick?: (lat: number, lon: number) => void;
}) {
  const handler = useRef(onPick);
  handler.current = onPick;
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const map = L.map(el.current!, {
      zoomControl: false,
      scrollWheelZoom: !mini,
      doubleClickZoom: false,
      dragging: !mini,

      touchZoom: !mini,
      zoomSnap: 0.25,
      preferCanvas: true,
    });
    new Streets({
      attribution:
        '<a href="https://openfreemap.org/">OpenFreeMap</a> · <a href="https://openmaptiles.org/">OpenMapTiles</a> · <a href="https://openstreetmap.org/copyright">© OpenStreetMap</a>',
      maxNativeZoom: 14,
      maxZoom: 18,
      minZoom: 2,
      keepBuffer: 1,
    }).addTo(map);
    if (!mini) L.control.zoom({ position: "topright" }).addTo(map);
    if (!mini)
      map.on("click", (e) => {
        const { lat, lng } = e.latlng.wrap();
        if (Math.abs(lat) <= 80) handler.current?.(lat, lng);
      });
    map.setView([s.lat, s.lon], 13);
    const circle = L.circle([s.lat, s.lon], {
      interactive: false,
      radius: a.r * 1609,
      color: "#eeeada",
      weight: 1.6,
      dashArray: "7 7",
      fillOpacity: 0.025,
    }).addTo(map);
    if (a.car)
      L.circle([s.lat, s.lon], {
        interactive: false,
        radius: 0.75 * 1609,
        color: "#ccff41",
        weight: 2,
        fillOpacity: 0.04,
      }).addTo(map);
    const scan = searchRadius
      ? L.circle([s.lat, s.lon], {
          radius: searchRadius * 1609,
          interactive: false,
          weight: 2,
          color: "#ffbc48",
          fillOpacity: 0.025,
        }).addTo(map)
      : null;
    if (target) {
      const end = L.latLng(target.site.lat, target.site.lon);
      L.polyline([[s.lat, s.lon], end], {
        color: "#ffc053",
        dashArray: "5 5",
        weight: 3,
        interactive: false,
      }).addTo(map);
      const label = document.createElement("div");
      label.innerText = target.site.name + " · " + target.score + "/100";
      L.marker(end, {
        title: target.site.name,
        zIndexOffset: 2100,
        icon: L.divIcon({
          className: "bestPin",
          iconSize: [38, 38],
          html: renderToStaticMarkup(<Flag size={22} />),
        }),
      })
        .bindPopup(label)
        .addTo(map);
    }
    const fit = () => {
      map.invalidateSize();
      map.fitBounds((scan && searchRadius! > a.r ? scan : circle).getBounds(), {
        padding: [24, 24],
        animate: false,
      });
      if (mini) map.zoomIn(1);
    };
    fit();
    const obs = new ResizeObserver(fit);
    obs.observe(el.current!);
    if (filter === 3 || filter === -1) {
      const bins = new Map<string, number>(),
        scale = Math.cos((s.lat * Math.PI) / 180),
        step = 0.002;
      for (const { p } of a.nearby) {
        const x = Math.round(((p[1] - s.lon) * scale) / (1.5 * step)),
          y = Math.round((p[0] - s.lat) / (step * Math.sqrt(3)) - (x & 1) / 2);
        const k = x + "," + y;
        bins.set(k, (bins.get(k) || 0) + 1);
      }
      bins.forEach((n, k) => {
        if (n < 5) return;
        const [x, y] = k.split(",").map(Number);
        const color = n > 32 ? "#ff4d3e" : n > 15 ? "#f7ac37" : "#c7fb4b";
        L.polygon(
          Array.from(
            { length: 6 },
            (_, i) =>
              [
                s.lat +
                  step *
                    ((y + (x & 1) / 2) * Math.sqrt(3) +
                      Math.sin((i * Math.PI) / 3)),
                s.lon +
                  (step * (1.5 * x + Math.cos((i * Math.PI) / 3))) / scale,
              ] as L.LatLngTuple,
          ),
          {
            color,
            weight: 0.6,
            opacity: 0.36,
            fillOpacity: Math.min(0.52, 0.08 + n / 130),
            interactive: false,
          },
        ).addTo(map);
      });
    }
    const placed: L.Point[] = [];
    const pin = (i: number) =>
      L.divIcon({
        className: i < 0 ? "homePin" : "poi",
        iconSize: i < 0 ? [38, 38] : [32, 32],
        html: renderToStaticMarkup(
          React.createElement(i < 0 ? LocateFixed : icons[i], {
            size: i < 0 ? 24 : 18,
          }),
        ),
      });
    if (!mini) {
      L.marker([s.lat, s.lon], {
        icon: pin(-1),
        zIndexOffset: 999,
        title: s.name,
      }).addTo(map);
      const draw = () => {
        placed.length = 0;
        placed.push(map.latLngToLayerPoint([s.lat, s.lon]));
        if (target)
          placed.push(
            map.latLngToLayerPoint([target.site.lat, target.site.lon]),
          );
        layer.clearLayers();
        for (const { p, d } of a.nearby) {
          const i = +p[3];
          if (i < 0 || i >= (a.car ? 6 : 5) || (filter >= 0 && i !== filter))
            continue;
          const pos = L.latLng(p[0], p[1]),
            pt = map.latLngToLayerPoint(pos);
          if (
            !map.getBounds().contains(pos) ||
            placed.some((q) => q.distanceTo(pt) < 43)
          )
            continue;
          placed.push(pt);
          const info = document.createElement("div");
          info.innerText =
            (p[2] || categories[i]) +
            "\n" +
            (p[4] || categories[i]) +
            " · " +
            d.toFixed(2) +
            " mi";
          L.marker(pos, { icon: pin(i), title: p[2] })
            .bindPopup(info)
            .addTo(layer);
          if (placed.length > 50) break;
        }
      };
      const layer = L.layerGroup().addTo(map);
      draw();
      map.on("moveend", draw);
    }
    return () => {
      obs.disconnect();
      map.remove();
    };
  }, [s, a.r, filter, mini, target, searchRadius]);
  return (
    <div className="map" ref={el} aria-label={"Resource map of " + s.name} />
  );
}
