import { analyze, sites } from "./model.ts";
import assert from "node:assert/strict";
import fs from "node:fs";
const data = ["sf", "clt"].flatMap((k) =>
  JSON.parse(fs.readFileSync("public/" + k + ".json")),
);
for (const s of sites) {
  const [walk, drive, late] = [
    [0, 1],
    [4, 1],
    [4, 30],
  ].map(([mode, day]) => analyze(s, data, mode, day, false));
  assert.equal(walk.score, drive.walk);
  assert.ok(drive.score >= walk.score && drive.score <= drive.base);
  assert.ok(late.raw[5] < drive.raw[5]);
  assert.ok(late.score <= drive.score);
  assert.equal(
    analyze(
      s,
      data.filter((p) => p[3] !== "5"),
      4,
      1,
      false,
    ).score,
    walk.score,
  );
  console.log(s.name, walk.score, drive.score, late.score);
}
import { getLocation, matches, shareName } from "./location.ts";
const sample = {
  properties: {
    street: "East 4th Street",
    housenumber: "600",
    city: "Charlotte",
  },
  geometry: { coordinates: [-80.84, 35.22] },
};
const [found] = matches("600 E 4th St", [sample]);
assert.equal(found.lat, 35.22);
assert.equal(shareName(found), "Private location");
assert.equal(matches("601 E 4th St", [sample]).length, 0);
assert.equal(matches("600 E 4th St", [sample, sample]).length, 1);
const attempts = [];
const fix = await getLocation({
  getCurrentPosition(ok, err, options) {
    attempts.push(options.enableHighAccuracy);
    if (options.enableHighAccuracy) err({ code: 3 });
    else ok({ coords: { latitude: 35.22, longitude: -80.84 } });
  },
});
assert.deepEqual(attempts, [true, false]);
assert.equal(shareName(fix), "Private location");
assert.equal(fix.lon, -80.84);
let denied = 0;
await assert.rejects(
  getLocation({
    getCurrentPosition(ok, err) {
      denied++;
      err({ code: 1 });
    },
  }),
  /Location access is off.*enter an address/,
);
assert.equal(denied, 1);
console.log(
  "Passed location fallback, permission denial, address filtering and redaction",
);
import { countyParams, countyMatches } from "./location.ts";
const countySample = {
  attributes: {
    address: "600 E 4TH ST",
    nme_po_city: "CHARLOTTE",
    cde_zip1: "28202",
  },
  geometry: { x: -80.84, y: 35.22 },
};
for (const q of [
  "600 E 4th St, charlotte, nc",
  "600 East 4th Street Charlotte NC 28202",
  "600 E 4th St 28202",
]) {
  assert.ok(countyParams(q));
  assert.equal(countyMatches(q, [countySample, countySample]).length, 1);
}
assert.equal(countyParams("600 East 4th St, Dallas, TX"), undefined);
assert.deepEqual(matches("600 E 5th St, Charlotte, NC", [sample]), []);
assert.deepEqual(
  countyMatches("600 E 4th St, Charlotte NC 28214", [countySample]),
  [],
);
assert.deepEqual(
  countyMatches("600 E 5th St, Charlotte NC", [countySample]),
  [],
);
for (const q of ["600 E 4th St", "600 East 4th Street", " 600  e 4th st. "]) {
  assert.equal(
    countyParams(q).toString(),
    countyParams("600 E 4th St, Charlotte, NC").toString(),
  );
  assert.equal(countyMatches(q, [countySample]).length, 1);
}
assert.equal(
  countyParams("123 Meadow Rd")?.get("where"),
  countyParams("123 Meadow Road Charlotte")?.get("where"),
);
assert.equal(countyParams("123 Meadow Rd Boise ID"), undefined);
assert.equal(countyParams("123 Meadow Road, Boise"), undefined);
assert.equal(countyParams("123 Meadow"), undefined);
assert.deepEqual(countyMatches("600 E 4th St Rd", [countySample]), []);
import { partialParams } from "./location.ts";
for (const prefix of ["600", "600 E 4", "4th", "28202", "Charlotte"]) {
  assert.ok(partialParams(prefix));
  assert.equal(countyMatches(prefix, [countySample], true).length, 1);
}
assert.equal(partialParams("60"), undefined);
assert.equal(countyMatches("600 E 6", [countySample], true).length, 0);
assert.equal(partialParams("28202").get("where"), "cde_zip1='28202'");
assert.equal(
  partialParams("600 E 4").get("where"),
  "txt_street_number=600 AND full_address LIKE '600 E 4%'",
);

import { rankNearby } from "./relocation.ts";
import { dist } from "./model.ts";
const origin = sites[8];
const regional = data.filter((p) => dist(origin, p) < 5.6);
const input = {
  origin,
  rows: regional,
  mode: 0,
  day: 1,
  fast: false,
  radius: 0.5,
};
const candidates = new Map();
for (const p of regional) {
  const d = dist(origin, p);
  if (+p[3] < 0 || !p[2] || d === 0 || d > input.radius) continue;
  candidates.set(p.slice(0, 2).join(","), {
    lat: p[0],
    lon: p[1],
    distance: d,
  });
}
for (const settings of [
  { mode: 0, day: 1, fast: false },
  { mode: 4, day: 14, fast: true },
]) {
  const { best, count } = rankNearby({ ...input, ...settings });
  assert.ok(count > 1);
  assert.equal(count, candidates.size);
  const truth = [...candidates.values()]
    .map((site) => ({
      ...site,
      score: analyze(site, regional, settings.mode, settings.day, settings.fast)
        .score,
    }))
    .sort((a, b) => b.score - a.score || a.distance - b.distance);
  assert.ok(best && best.distance <= input.radius);
  assert.equal(best.score, truth[0].score);
  assert.equal(best.distance, truth[0].distance);
}
assert.deepEqual(rankNearby({ ...input, rows: [] }), { best: null, count: 0 });
input.radius = 1;
const resource = (d, name) => [origin.lat + d / 69, origin.lon, name, "0", ""];
const tie = rankNearby({
  ...input,
  rows: [
    resource(0.9, "Far"),
    resource(-0.7, "Near"),
    resource(-0.7, "Duplicate"),
    resource(3, "Outside"),
  ],
});
assert.equal(tie.count, 2);
const tied = rankNearby({
  ...input,
  rows: [resource(0.9, "Far"), resource(-0.7, "Near"), resource(3, "Outside")],
});
assert.equal(tied.best.site.name, "Near");
const edge = rankNearby({
  ...input,
  rows: [resource(0.98, "Boundary"), resource(1.05, "Beyond")],
});
assert.equal(edge.count, 1);
assert.ok(
  edge.best.score >
    rankNearby({ ...input, rows: [resource(0.98, "Boundary")] }).best.score,
);
console.log(
  "Passed nearby search equivalence, ties, duplicate coordinates and perimeter tests",
);
import { venturaMatches, venturaParams } from "./location.ts";
const fixture = {
  attributes: {
    address: "125",
    street_dir: null,
    street_nam: "EXAMPLE",
    street_suf: "AVE",
    city: "THOUSAND OAKS",
    zip: "91362",
  },
  geometry: { x: -119, y: 34 },
};
const inputCA = "125 Example Avenue, Thousand Oaks, CA, 91362";
assert.equal(
  venturaParams(inputCA).get("where"),
  "UPPER(street_nam) LIKE 'EXAMPLE%'",
);
assert.equal(venturaParams("125 Example Ave, Charlotte NC"), undefined);
assert.equal(venturaMatches(inputCA, [fixture, fixture]).length, 1);
assert.equal(
  shareName(venturaMatches(inputCA, [fixture])[0]),
  "Private location",
);
assert.equal(
  venturaMatches("120 Example Ave, Thousand Oaks, CA", [fixture]).length,
  0,
);
assert.equal(
  venturaMatches("125 Example Ave, Thousand Oaks, CA, 91361", [fixture]).length,
  0,
);
console.log("Passed county parsing checks");

import { advance, startRun, outcome } from "./survival.ts";
const mission = analyze(sites[0], data, 0, 1, false);
const fresh = startRun(sites[0], mission, 0, 1, false, 14);
assert.ok(fresh.camps.length > 1 && fresh.camps.length <= 7);
assert.equal(fresh.camps[1].kind, 0);
assert.ok(mission.nearby.some(({ p }) => p[2] === fresh.camps[1].name));
assert.equal(advance(fresh, "heal"), fresh);
assert.equal(advance(fresh, 0), fresh);
const looted = advance(fresh, "scavenge");
assert.ok(fresh.camps[0].food > 0);
assert.equal(looted.camps[0].food, 0);
assert.equal(advance(looted, "scavenge"), looted);
const fortified = advance(looted, "fortify");
const back = advance(advance(fortified, 1), 0);
assert.equal(back.streak, 1);
assert.equal(back.camps[0].food, 0);
assert.equal(back.camps[0].cover, fortified.camps[0].cover);
const win = [
  "scavenge",
  "fortify",
  "fortify",
  "heal",
  1,
  "scavenge",
  "fortify",
].reduce(advance, fresh);
assert.equal(outcome(win), "won");
assert.equal(advance(win, 1), win);
const lost = Array(7).fill("wait").reduce(advance, fresh);
assert.equal(outcome(lost), "lost");
assert.equal(advance(lost, "heal"), lost);
const lateRun = startRun(
  sites[0],
  analyze(sites[0], data, 0, 20, true),
  0,
  20,
  true, 14,
);
assert.ok(lateRun.camps[1].food < fresh.camps[1].food);
assert.ok(lateRun.camps[0].danger > fresh.camps[0].danger);
const emptyRun = startRun(
  sites[0],
  analyze(sites[0], [], 0, 1, false),
  0,
  1,
  false,
);
assert.equal(emptyRun.camps.length, 1);
assert.equal(advance(emptyRun, 1), emptyRun);
console.log("Survival, camp persistence, victory and defeat passed");

// Classic should allow an early supply run without requiring a medkit.
const supplyRun = [
  "scavenge",
  "fortify",
  "fortify",
  1,
  "scavenge",
  "fortify",
  "fortify",
].reduce(advance, fresh);
assert.equal(outcome(supplyRun), "won");
assert.equal(supplyRun.food, fresh.food + fresh.camps[0].food + fresh.camps[1].food + findAt(fresh.camps[1]).food - 7);
assert.equal(supplyRun.kits, 1 + fresh.camps[1].kits);
const holdout = [
  "scavenge",
  "fortify",
  "fortify",
  "wait",
  "heal",
  "wait",
  "wait",
].reduce(advance, fresh);
assert.equal(outcome(holdout), "won");
assert.equal(holdout.food, 0);
assert.equal(holdout.moves, 0);
assert.equal(holdout.night, 8);

import { encounter, findAt, scout, pins } from "./survival.ts";
const withOffer = { ...looted, seed: 10 };
assert.ok(encounter(withOffer));
assert.deepEqual(
  encounter(withOffer),
  encounter(JSON.parse(JSON.stringify(withOffer))),
);
assert.equal(encounter(fresh), null);
assert.deepEqual(
  advance(withOffer, "wait", true),
  advance(withOffer, "wait", true),
);
assert.notDeepEqual(
  advance(withOffer, "wait", true),
  advance(withOffer, "wait"),
);
assert.equal(
  new Set(
    Array.from(
      { length: 200 },
      (_, seed) => encounter({ ...withOffer, seed })?.title,
    ),
  ).size,
  5,
);
for (const kind of [0, 1, 2, 4, 5]) {
  const at = fresh.camps.findIndex((c) => c.kind === kind);
  const arrival = advance(fresh, at);
  const bonus = findAt(arrival.camps[at]);
  assert.ok(bonus);
  const taken = advance(arrival, "scavenge");
  assert.equal(findAt(taken.camps[at]), null);
  assert.equal(
    taken.food,
    arrival.food + arrival.camps[at].food + bonus.food - 1,
  );
  assert.equal(
    taken.camps[at].cover,
    Math.min(12, arrival.camps[at].cover + bonus.cover),
  );
}
assert.equal(scout(win, data), win);
const ongoing = { ...win, endless: true };
assert.equal(outcome(ongoing), "playing");
const expanded = scout(ongoing, data);
assert.ok(expanded.scanned > 0);
assert.equal(expanded.night, 8);
assert.ok(expanded.camps.length > 7);
assert.ok(pins(expanded).includes(ongoing.at));
const farther = advance(expanded, ongoing.camps.length);
assert.equal(farther.night, 9);
const nextArea = scout(farther, data);
assert.equal(nextArea.camps[1].food, 0);
assert.equal(nextArea.camps[1].cover, win.camps[1].cover);
assert.equal(
  new Set(nextArea.camps.map((c) => [c.lat, c.lon].join(","))).size,
  nextArea.camps.length,
);
assert.equal(scout({ ...emptyRun, endless: true }, []).scanned, 0);
console.log("Passed seeded encounters, place bonuses, and endless scouting");

import { source, message } from "./placeSource.ts";
import { insideLocal } from "./coverage.ts";
for (const [mock, code] of [
  [async () => new Response(null, { status: 404 }), "http-404"],
  [async () => new Response(null, { status: 503 }), "http-503"],
  [async () => new Response(null, { status: 429 }), "http-429"],
  [async () => new Response("bad"), "format"],
  [async () => new Response("short", { status: 206 }), "format"],
  [
    async () => {
      throw new DOMException("Timeout", "TimeoutError");
    },
    "timeout",
  ],
  [
    async () => {
      throw new TypeError("Failed to fetch");
    },
    "network",
  ],
]) {
  await assert.rejects(
    source("test", mock).getBytes(0, 127),
    (err) =>
      err.message === code &&
      !!message(code) &&
      message(code) !== message("empty"),
  );
}
assert.equal(
  (
    await source(
      "test",
      async () => new Response("ABC", { status: 206 }),
    ).getBytes(0, 3)
  ).data.byteLength,
  3,
);
assert.ok(insideLocal(sites[3], 4.5));
const thousand = {
  name: "Thousand Oaks",
  city: "CA",
  lat: 34.17056,
  lon: -118.83759,
};
assert.ok(insideLocal(thousand, 4.5));
assert.ok(
  analyze(
    thousand,
    JSON.parse(fs.readFileSync("public/toaks.json")),
    0,
    1,
    false,
  ).nearby.length,
);
assert.ok(analyze(sites[3], data, 4, 1, false).nearby.length > 1000);
console.log("Passed coverage failures, Thousand Oaks and Castro drive checks");

import { canScout, restoreScouting } from "./survival.ts";
const unlimited = { ...fresh, endless: true };
const firstScan = scout(unlimited, data);
assert.equal(canScout(firstScan), false);
assert.equal(scout(firstScan, data), firstScan);
assert.ok(firstScan.scanned > 0 && firstScan.scanned <= 6);
assert.equal(firstScan.night, unlimited.night);
assert.equal(canScout(advance(firstScan, "wait")), false);
const cleaned = advance(firstScan, "scavenge");
const relocated = advance(cleaned, unlimited.camps.length);
assert.ok(canScout(relocated));
const secondScan = scout(relocated, data);
assert.ok(secondScan.scanned > 0);
for (const i of pins(firstScan)) {
  assert.ok(pins(secondScan).includes(i));
  if (i !== secondScan.at) assert.equal(advance(secondScan, i).at, i);
}
const returned = advance(JSON.parse(JSON.stringify(secondScan)), 0);
assert.equal(returned.camps[0].food, 0);
assert.equal(scout(returned, data), returned);
const legacy = restoreScouting({
  ...secondScan,
  scouted: undefined,
  visible: [secondScan.at, 0],
});
assert.equal(canScout(legacy), false);
assert.equal(pins(legacy).length, secondScan.camps.length);
const barren = scout({ ...emptyRun, endless: true }, []);
assert.equal(scout(barren, data), barren);
console.log(
  "Passed repeat scouting, persistent destinations, old saves and return trips",
);

import { coordinateSearch, samePin } from "./location.ts";
assert.ok(samePin(coordinateSearch("+37.7599, -122.4148"), sites[0]));
assert.equal(coordinateSearch("91360"), null);
assert.equal(coordinateSearch("123 Main St"), null);
assert.match(coordinateSearch("91.55, -122.42"), /latitudes/);
assert.match(coordinateSearch("35.0, -"), /comma/);
assert.match(coordinateSearch("35.0, 180"), /longitudes/);

for (const health of [65, 90, 99, 100]) {
  const seenOffers = new Set();
  for (let seed = 0; seed < 256; seed++) {
    const game = { ...looted, health, seed };
    const offer = encounter(game);
    assert.ok(offer.hp + health <= 100);
    assert.ok(!offer.text.includes("{"));
    if (offer.hp > 0) {
      assert.ok(offer.text.includes(offer.hp + " HP"));
      const result = advance(game, "wait", true);
      assert.ok(result.log[0].includes(offer.text));
      seenOffers.add(offer.title);
    }
  }
  assert.equal(seenOffers.size, health === 100 ? 0 : 2);
}
console.log("Passed coordinate validation and capped healing offers");

import { travel, tripOptions, canRest, supplies } from "./survival.ts";
const sheltered = { ...fortified, health: 49, streak: 5, food: 3 };
assert.ok(canRest(sheltered.camps[0]));
const rested = advance(sheltered, "wait");
assert.equal(rested.streak, 1);
assert.equal(rested.food, 2);
assert.ok(rested.health > sheltered.health);
assert.equal(canRest(advance(advance(rested, 1), 0).camps[0]), false);
assert.equal(advance(rested, "wait").streak, 2);

const road = { ...sites[0], lat: sites[0].lat + 18 / 69 };
const pump = [road.lat, road.lon, "Remote pump", "5", ""];
const bikeStop = { ...sites[0], lat: sites[0].lat + 6 / 69 };
const school = [bikeStop.lat, bikeStop.lon, "School", "-5", ""];
const options = tripOptions(unlimited, road, [pump, pump], "car");
assert.equal(options.length, 1);
assert.equal(tripOptions(unlimited, road, [pump], "bike").length, 0);
assert.equal(tripOptions(unlimited, bikeStop, [school], "bike")[0].kind, 9);
const trip = { ...unlimited, camps: [...unlimited.camps, ...options] };
const stop = unlimited.camps.length;
assert.equal(advance(trip, stop), trip);
assert.equal(travel(trip, stop, "car").fuel, 2);
const short = { ...trip, fuel: 1 };
assert.equal(advance(short, stop, false, "car"), short);
const driven = advance({ ...trip, fuel: undefined }, stop, false, "car");
assert.equal(driven.fuel, 0);
assert.equal(driven.night, 2);
assert.equal(driven.at, stop);
assert.equal(trip.fuel, 2);
const refilled = advance(driven, "scavenge");
assert.ok(refilled.fuel > 0);
assert.equal(advance(refilled, "scavenge"), refilled);
assert.equal(tripOptions(refilled, road, [pump], "car").length, 0);
assert.deepEqual(scout(unlimited, data), scout(JSON.parse(JSON.stringify(unlimited)), data));

// A late-game grocery / medical loop should no longer pay the same every time.
const moscow = { name: "Moscow", city: "RU", lat: 55.75, lon: 37.62 };
const fixtures = Array.from({length: 40}, (_, i) => [
  moscow.lat + (i % 8 - 4) / 500, moscow.lon + Math.floor(i / 8) / 500,
  "Stop " + i, String(i % 2), "",
]);
const combos = [new Set(), new Set()];
for (let seed = 0; seed < 40; seed++) {
  const run = startRun(moscow, analyze(moscow, fixtures, 0, 1, false), 0, 1, false, seed);
  const late = scout({...run, endless: true, night: 36, food: 8, kits: 4}, fixtures);
  for (const c of late.camps.slice(run.camps.length)) {
    combos[c.kind].add(supplies(c));
    if (c.kind === 1) assert.ok(c.food < 1 || c.kits < 2);
  }
}
assert.ok(combos.every(set => set.size >= 3));
console.log("Passed rest, fuel, range, legacy saves and day-36 loot variety");
