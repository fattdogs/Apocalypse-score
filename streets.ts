import L from "leaflet";
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";

// Use vector geometry so a provider error image can never pass as a map.
let source: Promise<string> | undefined;
async function getUrl() {
  const response = await fetch("https://tiles.openfreemap.org/planet", {
    signal: AbortSignal.timeout(12000),
  });
  const url = (await response.json()).tiles[0];
  if (!url.startsWith("https://tiles.openfreemap.org/planet/"))
    throw Error("Invalid tile source");
  return url as string;
}
const greens = [
  "forest",
  "park",
  "wood",
  "grass",
  "grassland",
  "garden",
  "cemetery",
  "recreation_ground",
];
const major = ["motorway", "trunk", "primary", "secondary"];
export class Streets extends L.GridLayer {
  createTile(coords: L.Coords, done: L.DoneCallback) {
    const c = document.createElement("canvas");
    const scale =
      coords.z === 14
        ? 3
        : Math.max(1, Math.min(2, Math.ceil(window.devicePixelRatio)));
    c.width = c.height = 256 * scale;
    const ctx = c.getContext("2d")!;
    ctx.scale(scale, scale);
    ctx.fillStyle = "#17201e";
    ctx.fillRect(0, 0, 256, 256);
    this.draw(coords, ctx)
      .then(() => done(undefined, c))
      .catch((error) => {
        ctx.fillStyle = "#d7dccc";
        ctx.fillText("Map unavailable", 80, 123);
        done(error, c);
      });
    return c;
  }
  async draw({ x, y, z }: L.Coords, ctx: CanvasRenderingContext2D) {
    source ??= getUrl().catch((e) => {
      source = undefined;
      throw e;
    });
    const url = L.Util.template(await source, { x, y, z });
    const response = await fetch(url, { signal: AbortSignal.timeout(18000) });
    if (response.status === 204) return;
    if (!response.ok) throw Error("Map unavailable");
    const layers = new VectorTile(
      new PbfReader(new Uint8Array(await response.arrayBuffer())),
    ).layers;
    const labels = new Set<string>(),
      occupied: number[][] = [];
    for (const key of [
      "landuse",
      "landcover",
      "park",
      "water",
      "waterway",
      "building",
      "transportation",
      "transportation_name",
      "place",
    ]) {
      const layer = layers[key];
      if (!layer) continue;
      for (let i = 0; i < layer.length; i++) {
        const f = layer.feature(i),
          p = f.properties,
          kind = String(p.class),
          main = major.includes(kind);
        const scale = 256 / f.extent;
        if (key === "place" || key === "transportation_name") {
          const text = String(p["name:en"] || p.name || "");
          if (!text || labels.has(text) || (!main && key !== "place" && z < 14))
            continue;
          const points = f.loadGeometry()[0];
          if (!points?.length) continue;
          const first = points[0],
            end = points.at(-1)!;
          const isPlace = key === "place";
          ctx.font = isPlace ? "bold 12px Arial" : "10px Arial";
          const width = ctx.measureText(text).width;
          if (
            !isPlace &&
            Math.hypot(end.x - first.x, end.y - first.y) * scale < width
          )
            continue;
          const mid = isPlace
              ? first
              : points[Math.floor((points.length - 1) / 2)],
            next = isPlace
              ? first
              : points[Math.floor((points.length - 1) / 2) + 1];
          const cx = ((mid.x + next.x) * scale) / 2,
            cy = ((mid.y + next.y) * scale) / 2;
          let angle = Math.atan2(next.y - mid.y, next.x - mid.x);
          if (Math.abs(angle) > Math.PI / 2) angle += Math.PI;
          const w = (Math.abs(Math.cos(angle)) * width) / 2 + 7,
            h = (Math.abs(Math.sin(angle)) * width) / 2 + 8;
          if (
            cx < w ||
            cx > 256 - w ||
            cy < h ||
            cy > 256 - h ||
            occupied.some(
              ([a, b, c, d]) =>
                Math.abs(cx - a) < w + c && Math.abs(cy - b) < h + d,
            )
          )
            continue;
          occupied.push([cx, cy, w, h]);
          labels.add(text);
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(angle);
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.lineWidth = 3;
          ctx.strokeStyle = "#121916";
          ctx.strokeText(text, 0, 0);
          ctx.fillStyle = isPlace ? "#e7e6ca" : "#b8c5b8";
          ctx.fillText(text, 0, 0);
          ctx.restore();
          continue;
        }
        if (f.type === 1) continue;
        if (
          (key === "landuse" || key === "landcover") &&
          !greens.includes(kind)
        )
          continue;
        const road = key === "transportation",
          water = key === "water" || key === "waterway";
        ctx.beginPath();
        for (const line of f.loadGeometry()) {
          line.forEach(({ x, y }, j) => {
            if (j) ctx.lineTo(x * scale, y * scale);
            else ctx.moveTo(x * scale, y * scale);
          });
        }
        if (f.type === 3) {
          ctx.fillStyle = water
            ? "#0b2837"
            : key === "building"
              ? "#35403b"
              : road
                ? "#4a554b"
                : "#26452d";
          ctx.fill("evenodd");
        } else {
          ctx.strokeStyle = water
            ? "#17506a"
            : main
              ? "#8a8870"
              : kind === "minor" || kind === "tertiary"
                ? "#617063"
                : "#3d4a43";
          ctx.lineWidth = main
            ? 2.6
            : kind === "minor" || kind === "tertiary"
              ? 1.5
              : 0.7;
          ctx.stroke();
        }
      }
    }
  }
}
