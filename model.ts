export type Place = [number, number, string, string, string];
export type Site = {
  privateLocation?: boolean;
  name: string;
  city: string;
  lat: number;
  lon: number;
};
export const cities = ["San Francisco", "Charlotte"];
export const sites: Site[] = [
  ["Mission District", 37.7599, -122.4148],
  ["Hayes Valley", 37.776, -122.424],
  ["Inner Sunset", 37.763, -122.467],
  ["The Castro", 37.76, -122.435],
  ["North Beach", 37.8, -122.409],
  ["SoMa", 37.778, -122.401],
  ["Golden Gate Park", 37.7694, -122.486],
  ["Uptown", 35.2271, -80.8431],
  ["NoDa", 35.247, -80.805],
  ["South End", 35.213, -80.859],
  ["Dilworth", 35.201, -80.847],
  ["Plaza Midwood", 35.222, -80.813],
  ["Belmont", 35.232, -80.822],
].map(([name, lat, lon]) => ({
  name: String(name),
  lat: +lat,
  lon: +lon,
  city: cities[+lat > 36 ? 0 : 1],
}));
sites.push(
  { name: "Belmont", city: "NC, US", lat: 35.2432, lon: -81.0373 },
  {
    name: "Whitewater Center",
    city: "Charlotte",
    lat: 35.27223,
    lon: -81.00424,
  },
);
export const modes = [
  "15 min walk",
  "30 min walk",
  "15 min bike",
  "10 min drive",
  "15 min drive",
];
export const ranges = [0.75, 1.5, 2.5, 3, 4.5];
export const categories = [
  "Food access",
  "Medical care",
  "Equipment",
  "Infection avoidance",
  "Shelter",
  "Fuel access",
];
export const dist = (s: Site, p: Place) =>
  69 *
  Math.hypot(s.lat - p[0], (s.lon - p[1]) * Math.cos((s.lat * Math.PI) / 180));
export function analyze(
  s: Site,
  data: Place[],
  mode: number,
  day: number,
  fast: boolean,
) {
  const car = mode > 2,
    r = ranges[mode];
  const nearby = data
    .map((p) => ({ p, d: dist(s, p) }))
    .filter((x) => x.d <= r)
    .sort((a, b) => a.d - b.d);
  const pressure = nearby.filter((x) => x.d < 0.45).length;
  const groups = categories.map((_, i) =>
    nearby.filter((x) => i === 3 || +x.p[3] === i),
  );
  const raw = groups.map((g, i) => {
    if (i === 3)
      return Math.round(100 * Math.exp(-pressure / (fast ? 300 : 530)));
    const stock = Math.exp(-(day - 1) * [0.045, 0.035, 0.015, 0, 0, 0.084][i]);
    const supply = g
      .slice(0, 12)
      .reduce((a, x) => a + Math.exp(-x.d / Math.min(1.4, r * 0.72)), 0);
    return Math.round(
      100 * (1 - Math.exp((-supply * stock) / [4, 2, 1.35, 1, 2, 1.8][i])),
    );
  });
  const weights = fast ? [20, 14, 10, 40, 16] : [25, 20, 15, 22, 18];
  const base = Math.round(weights.reduce((a, w, i) => a + w * raw[i], 0) / 100);
  const walk: number = car ? analyze(s, data, 0, day, fast).score : base;
  const score: number = car
    ? Math.round(walk + ((base - walk) * raw[5]) / 100)
    : base;
  return {
    score,
    walk,
    base,
    groups,
    raw: raw.slice(0, car ? 6 : 5),
    r,
    pressure,
    nearby,
    car,
  };
}
