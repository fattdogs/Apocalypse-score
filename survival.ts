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
};
export type Run = {
  camps: Camp[];
  seed?: number;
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
): Camp {
  const lean = day >= 15 ? 1 : 0;

  const center = { lat, lon, name, city: "" };
  const crowd = nearby.filter(({ p }) => dist(center, p) < 0.2).length;
  const danger =
    Math.min(10, Math.floor(Math.log2(1 + crowd) * 1.3)) + (fast ? 3 : 0);
  const food =
    kind === 3
      ? Math.min(2, Math.floor(raw[0] / 40))
      : kind === 0
        ? 4
        : kind === 5
          ? 2
          : 1;
  return {
    lat,
    lon,
    name,
    kind,
    danger,
    food: Math.max(0, food - lean),
    kits: kind === 1 ? 2 : 0,
    cover:
      kind === 4
        ? 7
        : kind === 2
          ? 5
          : kind === 3
            ? Math.floor(raw[4] / 25)
            : 0,
  };
}

export function startRun(
  origin: Site,
  report: ReturnType<typeof analyze>,
  mode: number,
  day: number,
  fast: boolean,
): Run {
  const camps: Camp[] = [];
  function add(lat: number, lon: number, name: string, kind: number) {
    camps.push(
      createCamp(lat, lon, name, kind, day, fast, report.nearby, report.raw),
    );
  }
  add(origin.lat, origin.lon, "Starting camp", 3);
  const options = report.nearby.filter(
    ({ p, d }) => +p[3] >= 0 && !!p[2]?.trim() && d > 0.015,
  );
  // Prefer a mix of categories and geographically separated sites.
  for (const gap of [ranges[mode] * 0.2, 0.025]) {
    for (const kind of [0, 1, 4, 2, 5, -1]) {
      if (camps.length >= 7) break;
      if (kind !== -1 && camps.some((c) => c.kind === kind)) continue;
      const item = options.find(
        ({ p }) =>
          (kind === -1 || +p[3] === kind) &&
          camps.every(
            (c) => c.name !== p[2] && dist({ ...c, city: "" }, p) > gap,
          ),
      );
      if (item) add(item.p[0], item.p[1], item.p[2], +item.p[3]);
    }
  }
  return {
    camps,
    seed: Math.floor(Math.random() * 4294967296),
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
export function travel(g: Run, to: number) {
  const dest = g.camps[to];
  const miles = dist({ ...g.camps[g.at], city: "" }, [
    dest.lat,
    dest.lon,
    "",
    "",
    "",
  ]);
  return { miles, cost: Math.ceil(miles * [6, 6, 4, 2, 2][g.mode]) };
}
export function supplies(c: Camp) {
  return (
    [
      c.food && c.food + (c.food === 1 ? " ration" : " rations"),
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
      [0, 1, 2, 4, 5].includes(+p[3]) &&
      p[2]?.trim() &&
      !seen.has(key(p[0], p[1])),
  );
  const camps = g.camps.slice();
  const batch = [g.at];
  const names = new Set([origin.name]);
  for (const gap of [radius * 0.13, 0.02]) {
    for (const kind of [0, 1, 4, 2, 5, -1, -1, -1, -1, -1, -1]) {
      if (batch.length >= 7) break;
      const item = options.find(
        ({ p }) =>
          (kind === -1 || +p[3] === kind) &&
          !names.has(p[2]) &&
          batch.every((i) => dist({ ...camps[i], city: "" }, p) > gap),
      );
      if (!item) continue;
      const p = item.p;
      names.add(p[2]);
      batch.push(camps.length);
      camps.push(
        createCamp(p[0], p[1], p[2], +p[3], g.day, g.fast, nearby, []),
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
  if (!c.food && !c.kits) return null;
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
export function advance(g: Run, action: Action, accept = false): Run {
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
    const { cost } = travel(g, index);
    next.health -= cost;
    next.moves++;
    next.scanned = undefined;
    next.history = [...g.history, index];
    note = "Moved to " + camp.name + " (−" + cost + " HP on the road).";
  } else if (action === "scavenge") {
    if (!camp.food && !camp.kits) return g;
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
  } else if (action === "wait") note = "Held position.";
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
