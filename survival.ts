import { dist, ranges, type Site, type Place, type analyze } from "./model.ts";

export const horizon = 7;
export type Camp = {
  lat: number;
  lon: number;
  name: string;
  kind: number;
  danger: number;
  food: number;
  kits: number;
  cover: number;
  fuel?: number;
  rested?: boolean;
  variant?: number;
};
export type Run = {
  camps: Camp[];
  seed?: number;
  fuel?: number;
  endless?: boolean;
  scouted?: number[];
  scanned?: number;

  at: number;
  night: number;
  health: number;
  food: number;
  kits: number;
  streak: number;
  mode: number;
  day: number;
  fast: boolean;
  moves: number;
  history: number[];
  log: string[];
};
export type Action = "scavenge" | "fortify" | "heal" | "wait" | number;
export const outcome = (g: Run) =>
  g.health <= 0 ? "lost" : !g.endless && g.night > horizon ? "won" : "playing";
export const campType = [
  "Grocer",
  "Medical",
  "Equipment",
  "Base camp",
  "Shelter",
  "Fuel stop",
  "Bakery",
  "Restaurant",
  "Auto shop",
  "School",
  "Library",
  "Veterinary clinic",
];

// Negative place codes keep game-only destinations out of report scoring.
export const extraStops = [
  ["bakery"], ["restaurant", "cafe", "coffee_shop"],
  ["auto_repair", "auto_repair_shop", "car_repair"],
  ["school", "elementary_school", "high_school"],
  ["library"], ["veterinarian", "veterinary_clinic"],
];
function kindOf(p: Place) {
  const code = Number(p[3]);
  return code <= -2 ? 4 - code : code;
}

function roll(seed: number, lat: number, lon: number) {
  let n = seed ^ Math.imul(Math.round(lat * 1e5), 374761393)
    ^ Math.imul(Math.round(lon * 1e5), 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return (n ^ (n >>> 16)) >>> 0;
}

// Food, kits, fuel, cover. A place has one stock profile for the whole run.
const stock: number[][][] = [
  [[3,0,0,1],[4,0,0,0],[2,1,0,0],[5,0,0,0]],
  [[0,1,0,3],[1,1,0,0],[0,2,0,0],[2,0,0,4]],
  [[1,0,1,4],[0,1,0,6],[2,0,0,3]],
  [],
  [[2,0,0,7],[0,1,0,8],[1,0,1,6]],
  [[0,0,3,0],[1,0,2,1],[2,0,1,2]],
  [[3,0,0,0],[2,0,0,3]],
  [[1,0,0,4],[3,0,0,1],[1,1,0,0]],
  [[0,0,2,4],[1,0,1,6]],
  [[2,0,0,5],[0,1,0,7]],
  [[1,0,0,8],[0,1,0,6]],
  [[0,1,0,4],[1,1,0,0]],
];

function createCamp(
  lat: number,
  lon: number,
  name: string,
  kind: number,
  day: number,
  fast: boolean,
  nearby: { p: Place }[],
  raw: number[],
  seed: number,
): Camp {
  const lean = day >= 15 ? 1 : 0;

  const center = { lat, lon, name, city: "" };
  const crowd = nearby.filter(({ p }) => dist(center, p) < 0.2).length;
  const danger =
    Math.min(10, Math.floor(Math.log2(1 + crowd) * 1.3)) + (fast ? 3 : 0);
  const variant = roll(seed, lat, lon);
  const [food, kits, fuel, cover] = kind === 3
    ? [Math.min(2, Math.floor(raw[0] / 40)), 0, 0, Math.floor(raw[4] / 25)]
    : stock[kind][variant % stock[kind].length];
  return {
    lat, lon, name, kind, danger, variant, kits, fuel, cover,
    food: Math.max(0, food - lean),
  };
}

export function startRun(
  origin: Site,
  report: ReturnType<typeof analyze>,
  mode: number,
  day: number,
  fast: boolean,
  seed = Math.floor(Math.random() * 4294967296),
): Run {
  const camps: Camp[] = [];
  function add(lat: number, lon: number, name: string, kind: number) {
    camps.push(
      createCamp(lat, lon, name, kind, day, fast, report.nearby, report.raw, seed),
    );
  }
  add(origin.lat, origin.lon, "Starting camp", 3);
  const options = report.nearby.filter(
    ({ p, d }) => kindOf(p) >= 0 && !!p[2]?.trim() && d > 0.015,
  );
  // Prefer a mix of categories and geographically separated sites.
  for (const gap of [ranges[mode] * 0.2, 0.025]) {
    for (const kind of [0, 1, 4, 2, 5, -1]) {
      if (camps.length >= 7) break;
      if (kind !== -1 && camps.some((c) => c.kind === kind)) continue;
      const matches = options.filter(
        ({ p }) =>
          (kind === -1 || kindOf(p) === kind) &&
          camps.every(
            (c) => c.name !== p[2] && dist({ ...c, city: "" }, p) > gap,
          ),
      );
      if (!matches.length) continue;
      const item = matches[roll(seed ^ kind, origin.lat, origin.lon) % Math.min(4, matches.length)];
      if (item) add(item.p[0], item.p[1], item.p[2], kindOf(item.p));
    }
  }
  return {
    camps,
    seed,
    fuel: 2,
    at: 0,
    night: 1,
    health: 100,
    food: 3,
    kits: 1,
    streak: 0,
    mode,
    day,
    fast,
    moves: 0,
    history: [0],
    log: [],
  };
}
export type Vehicle = "local" | "bike" | "car";
export function travel(g: Run, to: number, vehicle: Vehicle = "local") {
  const dest = g.camps[to];
  const miles = dist({ ...g.camps[g.at], city: "" }, [
    dest.lat,
    dest.lon,
    "",
    "",
    "",
  ]);
  const fuel = vehicle === "car" ? Math.ceil(miles / 12) : 0;
  const limit = vehicle === "car" ? 36 : vehicle === "bike" ? 8 : g.endless ? 1.5 : 2 * ranges[g.mode];
  const cost = vehicle === "car" ? 3 + Math.ceil(miles / 6)
    : vehicle === "bike" ? 3 + Math.ceil(miles * 1.6)
    : Math.ceil(miles * (g.endless ? 6 : [6, 6, 4, 2, 2][g.mode]));
  return { miles, cost, fuel, limit, allowed: miles <= limit && fuel <= (g.fuel ?? 2) };
}
export function stocked(c: Camp) {
  return !!(c.food || c.kits || c.fuel);
}
export function canRest(c: Camp) {
  return c.cover >= 6 && !c.rested;
}
export function tripOptions(g: Run, target: Site, data: Place[], vehicle: Vehicle) {
  const origin = { ...g.camps[g.at], city: "" };
  const nearby = data.map(p => ({p, d: dist(target, p)}))
    .filter(row => row.d <= 1.5).sort((a,b) => a.d - b.d);
  const seen = new Set(g.camps.map(c => c.lat + "/" + c.lon));
  const stops: Camp[] = [];
  for (const {p} of nearby) {
    const key = p[0] + "/" + p[1];
    if (!p[2].trim() || kindOf(p) < 0 || seen.has(key) || dist(origin, p) < 1) continue;
    const c = createCamp(p[0], p[1], p[2], kindOf(p), g.day + g.night - 1,
      g.fast, nearby, [], g.seed ?? 0);
    if (!travel({...g, camps: [...g.camps, c]}, g.camps.length, vehicle).allowed) continue;
    seen.add(key);
    stops.push(c);
    if (stops.length === 6) break;
  }
  return stops;
}
export function supplies(c: Camp) {
  return (
    [
      c.food && c.food + (c.food === 1 ? " ration" : " rations"),
      c.fuel && c.fuel + " fuel",
      c.kits && c.kits + (c.kits === 1 ? " kit" : " kits"),
    ]
      .filter(Boolean)
      .join(" + ") || "Picked clean"
  );
}
export const buildup = (fast: boolean) => (fast ? 4 : 3);

export function attack(camp: Camp, streak: number, fast: boolean) {
  const base = fast ? 5 : 3;
  return Math.max(0, base + camp.danger + streak * buildup(fast) - camp.cover);
}
// Indexes are stable across the map, destination list, route and saved run.
export function pins(g: Run) {
  return g.camps.map((_, i) => i);
}

// Old saves only recorded the most recent scan, with its origin first.
export function restoreScouting(g: Run & { visible?: number[] }): Run {
  if (!g.visible) return g;
  const { visible, ...run } = g;
  return { ...run, scouted: [visible[0] ?? g.at] };
}

export function canScout(g: Run) {
  return !!g.endless && outcome(g) === "playing" && !g.scouted?.includes(g.at);
}

export function scout(g: Run, data: Place[]): Run {
  if (!canScout(g)) return g;
  const origin = { ...g.camps[g.at], city: "" };
  const radius = ranges[g.mode];
  const nearby = data
    .map((p) => ({ p, d: dist(origin, p) }))
    .filter((x) => x.d <= radius)
    .sort((a, b) => a.d - b.d);
  const key = (lat: number, lon: number) =>
    lat.toFixed(5) + "," + lon.toFixed(5);
  const seen = new Set(g.camps.map((c) => key(c.lat, c.lon)));
  const options = nearby.filter(
    ({ p, d }) =>
      d > 0.015 &&
      kindOf(p) >= 0 &&
      p[2]?.trim() &&
      !seen.has(key(p[0], p[1])),
  );
  // Sample a different mix each time, without rerolling on reload.
  const seed = g.seed ?? 0;
  const order = (p: Place) => roll(seed ^ g.at, p[0], p[1]);
  options.sort((a, b) => order(a.p) - order(b.p));
  const kinds = [...new Set(options.map(({p}) => kindOf(p)))];
  const camps = g.camps.slice();
  const batch = [g.at];
  const names = new Set([origin.name]);
  for (const gap of [radius * 0.13, 0.02]) {
    for (const kind of [...kinds, -1, -1, -1, -1, -1, -1]) {
      if (batch.length >= 7) break;
      const item = options.find(
        ({ p }) =>
          (kind === -1 || kindOf(p) === kind) &&
          !names.has(p[2]) &&
          batch.every((i) => dist({ ...camps[i], city: "" }, p) > gap),
      );
      if (!item) continue;
      const p = item.p;
      names.add(p[2]);
      batch.push(camps.length);
      camps.push(
        createCamp(p[0], p[1], p[2], kindOf(p), g.day + g.night - 1, g.fast, nearby, [], seed),
      );
    }
  }
  return {
    ...g,
    camps,
    scouted: [...(g.scouted ?? []), g.at],
    scanned: camps.length - g.camps.length,
  };
}
const offers = [
  {
    title: "Rooftop gardener",
    text: "Help carry water. Lose 4 HP for 3 rations.",
    hp: -4,
    food: 3,
    kits: 0,
  },
  {
    title: "Traveling medic",
    text: "Share one ration for {hp} HP.",
    hp: 22,
    food: -1,
    kits: 0,
  },
  {
    title: "Stranded courier",
    text: "Trade one ration for a medical kit.",
    hp: 0,
    food: -1,
    kits: 1,
  },
  {
    title: "Survivor convoy",
    text: "Give up a kit for 4 rations{bonus}.",
    hp: 12,
    food: 4,
    kits: -1,
  },
  {
    title: "Radio distress call",
    text: "Help a scout. Lose 5 HP for a medical kit.",
    hp: -5,
    food: 0,
    kits: 1,
  },
];
export function encounter(g: Run) {
  if (g.night % 2 || outcome(g) !== "playing") return null;
  // The same offer survives previews and reloads.
  let x = (g.seed ?? 0) ^ Math.imul(g.night, 0x9e3779b1);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  const choices = offers.filter(
    (o) =>
      g.food + o.food >= 0 &&
      g.kits + o.kits >= 0 &&
      g.health + o.hp > 0 &&
      !(o.hp > 0 && o.food < 0 && g.health === 100),
  );
  if (!choices.length) return null;
  const offer = choices[(x >>> 0) % choices.length];
  const hp = Math.min(offer.hp, 100 - g.health);
  const text = offer.text
    .replace("{hp}", String(hp))
    .replace("{bonus}", hp > 0 ? " and " + hp + " HP" : "");
  return { ...offer, hp, text };
}
export function findAt(c: Camp) {
  if (!stocked(c)) return null;
  if (c.variant !== undefined && c.kind !== 3) {
    const bonus = (food: number, hp: number, cover: number, text: string) =>
      ({ food, hp, cover, text });
    const pantry = bonus(1, 0, 0, "Dry goods · +1 ration");
    const aid = bonus(0, 12, 0, "First aid · up to 12 HP");
    const boards = bonus(0, 0, 4, "Spare boards · +4 cover (max 12)");
    const quiet = bonus(0, 6, 2, "Quiet room · up to 6 HP and 2 cover");
    const pairs = [[pantry, boards], [aid, quiet], [boards, pantry], [],
      [quiet, boards], [aid, pantry], [pantry, quiet], [pantry, aid],
      [boards, aid], [pantry, boards], [quiet, boards], [aid, quiet]];
    return pairs[c.kind][(c.variant >>> 8) % 2];
  }
  return [
    { text: "Sealed pantry · +2 rations", food: 2, hp: 0, cover: 0 },
    { text: "First aid station · heal up to 20 HP", food: 0, hp: 20, cover: 0 },
    { text: "Spare lumber · +5 cover (max 12)", food: 0, hp: 0, cover: 5 },
    null,
    { text: "Safe room · +4 cover (max 12)", food: 0, hp: 0, cover: 4 },
    {
      text: "Roadside cache · +1 ration and up to 8 HP",
      food: 1,
      hp: 8,
      cover: 0,
    },
  ][c.kind];
}
export function advance(g: Run, action: Action, accept = false, vehicle: Vehicle = "local"): Run {
  if (outcome(g) !== "playing") return g;
  const move = typeof action === "number";
  const index = move ? action : g.at;
  const camp = g.camps[index];
  if (!camp || (move && index === g.at)) return g;
  const next = {
    ...g,
    camps: g.camps.slice(),
    at: index,
    streak: move ? 0 : g.streak,
  };
  const here = (next.camps[index] = { ...camp });
  const offer = accept === true ? encounter(g) : null;
  if (offer) {
    next.food += offer.food;
    next.kits += offer.kits;
    next.health = Math.min(100, next.health + offer.hp);
  }
  let note = "";
  if (move) {
    const route = travel(g, index, vehicle);
    if (!route.allowed) return g;
    const { cost } = route;
    next.fuel = (g.fuel ?? 2) - route.fuel;
    next.health -= cost;
    next.moves++;
    next.scanned = undefined;
    next.history = [...g.history, index];
    note = "Moved to " + camp.name + " (−" + cost + " HP" + (route.fuel ? ", −" + route.fuel + " fuel" : "") + ").";
  } else if (action === "scavenge") {
    if (!stocked(camp)) return g;
    note = "Found " + supplies(camp) + ".";
    next.food += camp.food;
    next.kits += camp.kits;
    const find = findAt(camp);
    if (find) {
      next.food += find.food;
      next.health = Math.min(100, next.health + find.hp);
      here.cover = Math.min(12, here.cover + find.cover);
      note += " " + find.text + ".";
    }
    next.fuel = (g.fuel ?? 2) + (camp.fuel ?? 0);
    here.fuel = 0;
    here.food = 0;
    here.kits = 0;
  } else if (action === "fortify") {
    if (camp.cover >= 12) return g;
    here.cover = Math.min(12, camp.cover + 6);
    note = "Barricades now block " + here.cover + " damage a night.";
  } else if (action === "heal") {
    if (!next.kits || next.health >= 100) return g;
    const before = next.health;
    next.health = Math.min(100, before + 35);
    next.kits--;
    note = "Used a kit (+" + (next.health - before) + " HP).";
  } else if (action === "wait") {
    if (canRest(here)) {
      here.rested = true;
      next.streak = 0;
      const healed = Math.min(18, 100 - next.health);
      next.health += healed;
      note = "Laid low (+" + healed + " HP). Buildup cleared.";
    } else note = "Held position.";
  }
  else return g;
  const hunger = next.food > 0 ? 0 : 24;
  if (!hunger) next.food--;
  const damage = attack(here, next.streak, g.fast);
  next.health = Math.max(0, next.health - hunger - damage);
  next.streak++;
  next.night++;
  next.log = [
    "Night " +
      g.night +
      " · " +
      (offer ? offer.title + " · " + offer.text + " " : "") +
      note +
      " " +
      (hunger ? "No food (−24 HP)." : "Ate one ration.") +
      " " +
      (damage ? "Infected dealt " + damage + " damage." : "No breach."),
    ...g.log.slice(0, 99),
  ];
  return next;
}
