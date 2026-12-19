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
  /denied/,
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
