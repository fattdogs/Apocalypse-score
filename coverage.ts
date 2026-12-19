import { PMTiles } from "pmtiles";
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { pointToTile } from "@mapbox/tilebelt";
import { type Place, type Site } from "./model.ts";
import { useEffect, useState } from "react";
const archive = new PMTiles(
  "https://tiles.overturemaps.org/2026-12-16.0/places.pmtiles",
);
const categories = [
  "grocery_store convenience_store supermarket farmers_market",
  "pharmacy hospital urgent_care_clinic emergency_or_urgent_care_facility",
  "hardware_store building_supply_store outdoor_gear sporting_goods_store tool_store",
  "",
  "hotel motel community_center hostel",
  "gas_station fueling_station",
].map((s) => s.split(" "));
const cache = new Map<string, Promise<Place[]>>();
async function read(x: number, y: number) {
  const tile = await archive.getZxy(14, x, y, AbortSignal.timeout(18000));
  if (!tile) return [];
  const layer = new VectorTile(new PbfReader(new Uint8Array(tile.data))).layers
    .place;
  const result = new Map<string, Place>();
  if (!layer) return [];
  for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i),
      p = f.properties;
    if (p.operating_status === "permanently_closed") continue;
    const pos = f.loadGeometry()[0][0];
    if (pos.x < 0 || pos.y < 0 || pos.x >= f.extent || pos.y >= f.extent)
      continue;
    const geo = f.toGeoJSON(x, y, 14).geometry;
    if (geo.type !== "Point") continue;
    const [lon, lat] = geo.coordinates;
    const tags: string[] =
      JSON.parse(String(p.taxonomy || "{}")).hierarchy || [];
    const cat = categories.findIndex((group) =>
      tags.some((t) => group.includes(t)),
    );
    const row: Place = [
      +lat.toFixed(5),
      +lon.toFixed(5),
      cat < 0 ? "" : String(p["@name"] || ""),
      String(cat),
      cat < 0
        ? ""
        : JSON.parse(String(p.addresses || "[]"))?.[0]?.freeform || "",
    ];
    result.set(JSON.stringify(row), row);
  }
  return [...result.values()];
}
function cached(x: number, y: number) {
  const key = x + "," + y;
  if (!cache.has(key)) {
    if (cache.size >= 120) cache.delete(cache.keys().next().value!);
    cache.set(
      key,
      read(x, y).catch((e) => {
        cache.delete(key);
        throw e;
      }),
    );
  }
  return cache.get(key)!;
}
const empty: Place[] = [];
export function useCoverage(
  s: Site,
  r: number,
  local: Place[],
  enabled: boolean,
  retry: number,
  expanded = false,
) {
  const dy = r / 69,
    dx = dy / Math.cos((s.lat * Math.PI) / 180);
  const bundled = insideLocal(s, r);
  const key =
    enabled && !bundled ? [s.lat, s.lon, r, retry, expanded].join("/") : "";
  const [state, set] = useState({ key: "", rows: empty, status: "" });
  useEffect(() => {
    if (!key) return;
    let stopped = false;
    const [west, north] = pointToTile(s.lon - dx, s.lat + dy, 14);
    const [east, south] = pointToTile(s.lon + dx, s.lat - dy, 14);
    const queue: Array<[number, number]> = [];
    // The bundled extracts contain whole z14 tiles. Reuse those tiles even
    // when the outer portion of the requested area needs live coverage.
    let reuse = false;
    for (let x = west; x <= east; x++)
      for (let y = north; y <= south; y++) {
        if (local.length && inSnapshot(x, y)) reuse = true;
        else queue.push([x, y]);
      }
    if ((!queue.length && !reuse) || queue.length > (expanded ? 360 : 160)) {
      set({ key, rows: empty, status: "wide" });
      return;
    }
    const rows: Place[] = reuse ? local.slice() : [],
      total = queue.length;
    let done = 0;
    async function worker() {
      while (queue.length && !stopped) {
        const batch = await cached(...queue.shift()!);
        if (stopped) return;
        rows.push(...batch);
        set({ key, rows: empty, status: ++done + " / " + total });
      }
    }
    Promise.all(Array.from({ length: 5 }, worker))
      .then(() => {
        if (!stopped) set({ key, rows, status: rows.length ? "" : "empty" });
      })
      .catch(() => {
        if (!stopped) set({ key, rows: empty, status: "error" });
        stopped = true;
      });
    return () => {
      stopped = true;
    };
  }, [key, local]);
  return !key
    ? { rows: local, status: "" }
    : state.key === key
      ? state
      : { rows: empty, status: "…" };
}

export function insideLocal(s: Site, r: number) {
  const dy = r / 69,
    dx = dy / Math.cos((s.lat * Math.PI) / 180);
  const inside = (w: number, south: number, e: number, n: number) =>
    s.lon - dx > w && s.lon + dx < e && s.lat - dy > south && s.lat + dy < n;
  return (
    inside(-81.11, 35.155, -80.76, 35.36) ||
    inside(-122.52, 37.7, -122.36, 37.815)
  );
}
function inSnapshot(x: number, y: number) {
  return (
    (x >= 2615 && x <= 2623 && y >= 6330 && y <= 6337) ||
    (x >= 4500 && x <= 4516 && y >= 6469 && y <= 6481)
  );
}
