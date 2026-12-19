import { analyze, dist, ranges, type Place, type Site } from "./model.ts";
export type Search = {
  origin: Site;
  rows: Place[];
  mode: number;
  day: number;
  fast: boolean;
  radius: number;
};
export type Candidate = {
  site: Site;
  distance: number;
  score: number;
  address: string;
};
export type Ranking = { best: Candidate | null; count: number };

// Unclassified places only contribute to exposure inside 0.45 miles.
// Bucket those points separately to avoid scanning the entire city per site.
export function rankNearby({
  origin,
  rows,
  mode,
  day,
  fast,
  radius,
}: Search): Ranking {
  const resources: Place[] = [];
  const grid = new Map<string, Place[]>();
  const xScale =
    (69 * Math.cos(((Math.abs(origin.lat) + radius / 69) * Math.PI) / 180)) /
    0.45;
  const yScale = 69 / 0.45;
  for (const p of rows) {
    if (+p[3] >= 0) {
      resources.push(p);
      continue;
    }
    const key = Math.floor(p[0] * yScale) + "," + Math.floor(p[1] * xScale);
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key)!.push(p);
  }
  const seen = new Set<string>();
  let best: Candidate | null = null;
  for (const p of resources) {
    const key = p[0] + "," + p[1];
    if (seen.has(key) || !p[2].trim()) continue;
    const distance = dist(origin, p);
    if (distance > radius || distance === 0) continue;
    seen.add(key);
    const site: Site = {
      name: p[2],
      city: p[4] || "Nearby landmark",
      lat: p[0],
      lon: p[1],
      privateLocation: true,
    };
    const near = resources.filter((point) => dist(site, point) <= ranges[mode]);
    const x = Math.floor(site.lon * xScale),
      y = Math.floor(site.lat * yScale);
    for (let i = y - 1; i <= y + 1; i++)
      for (let j = x - 1; j <= x + 1; j++) {
        const bin = grid.get(i + "," + j);
        if (bin)
          for (const point of bin)
            if (dist(site, point) < 0.45) near.push(point);
      }
    const { score } = analyze(site, near, mode, day, fast);
    if (
      !best ||
      score > best.score ||
      (score === best.score && distance < best.distance)
    )
      best = { site, score, distance, address: p[4] };
  }
  return { best, count: seen.size };
}
