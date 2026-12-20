import type { Site } from "./model.ts";
const aliases: Record<string, string> = {
  ROAD: "RD",
  STREET: "ST",
  DRIVE: "DR",
  LANE: "LN",
  AVENUE: "AVE",
  BOULEVARD: "BLVD",
  CIRCLE: "CIR",
  COURT: "CT",
  PLACE: "PL",
  TERRACE: "TER",
  HIGHWAY: "HWY",
  PARKWAY: "PKWY",
  TRAIL: "TRL",
  NORTH: "N",
  SOUTH: "S",
  EAST: "E",
  WEST: "W",
  WAY: "WAY",
  RIDGE: "RDG",
};
function normalized(text: string) {
  return text
    .toUpperCase()
    .replace(/[.']/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(/\s+/)
    .map((w) => (Object.hasOwn(aliases, w) ? aliases[w] : w))
    .join(" ");
}
function streetMatches(query: string, address: string) {
  const prefix = normalized(address),
    entered = normalized(query);
  return entered === prefix || entered.startsWith(prefix + " ");
}
type CountyPoint = {
  attributes: { address: string; nme_po_city: string; cde_zip1: string };
  geometry?: { x: number; y: number };
};
const countyUrl =
  "https://meckgis.mecklenburgcountync.gov/server/rest/services/MasterAddressPoints/FeatureServer/0/query";
// Only infer a local search when the query ends at a street suffix.
// An explicit city elsewhere must still go to the global geocoder.
function streetOnly(q: string) {
  if (q.includes(",")) return null;
  return normalized(q).match(
    /^(\d{1,7}) (.+ (?:RD|ST|DR|LN|AVE|BLVD|CIR|CT|PL|TER|HWY|PKWY|TRL|WAY|RDG|LOOP|PATH|RUN|PIKE|SQ|PLZ|XING|WALK)(?: [NSEW])?)$/,
  );
}
export function countyParams(q: string) {
  const local =
    q.match(
      /^\s*(\d{1,7})\s+(.+?)(?:,?\s+CHARLOTTE(?:,?\s+(?:NC|NORTH CAROLINA))?|,?\s+(?:NC\s+)?282\d{2})(?:[\s,]+\d{5}(?:-\d{4})?)?\s*$/i,
    ) ?? streetOnly(q);
  if (!local) return;
  // Only digits and an allowlisted street prefix enter the remote filter.
  const prefix = normalized(local[2])
    .match(/^[A-Z0-9 ]+/)?.[0]
    ?.trim()
    .split(" ")
    .slice(0, 2)
    .join(" ");
  if (!prefix) return;
  return new URLSearchParams({
    where:
      "txt_street_number=" +
      Number(local[1]) +
      " AND address LIKE '" +
      local[1] +
      " " +
      prefix +
      "%'",
    outFields: "address,nme_po_city,cde_zip1",
    outSR: "4326",
    f: "json",
    resultRecordCount: "30",
  });
}
// Never interpolate raw user text into the county's filter expression.
export function partialParams(q: string) {
  const term = normalized(q);
  if (term.length < 3 || term.length > 90 || !/^[A-Z0-9 ]+$/.test(term)) return;
  const query = new URLSearchParams({
    f: "json",
    outSR: "4326",
    outFields: "address,nme_po_city,cde_zip1",
    resultRecordCount: "18",
  });
  const number = term.match(/^(\d{1,7}) (.+)$/);
  let where = "full_address LIKE '%" + term + "%'";
  if (/^282\d\d$/.test(term)) where = "cde_zip1='" + term + "'";
  else if (/^\d+$/.test(term)) where = "address LIKE '" + term + "%'";
  else if (number)
    where =
      "txt_street_number=" +
      Number(number[1]) +
      " AND full_address LIKE '" +
      term +
      "%'";
  query.set("where", where);
  return query;
}

export function countyMatches(
  q: string,
  rows: CountyPoint[],
  partial = false,
): Site[] {
  const zip = q.match(/\b(\d{5})(?:-\d{4})?\s*$/)?.[1];
  const bare = streetOnly(q);
  const seen = new Set<string>();
  return rows.flatMap(({ attributes: p, geometry: g }) => {
    const key = [p.address, p.nme_po_city, p.cde_zip1].join("|");
    if (
      !g ||
      !Number.isFinite(g.x) ||
      !Number.isFinite(g.y) ||
      !p.address ||
      (partial
        ? !normalized(
            [p.address, p.nme_po_city, "NC", p.cde_zip1].join(" "),
          ).includes(normalized(q))
        : !streetMatches(q, p.address)) ||
      (bare && normalized(p.address) !== bare[0]) ||
      (zip && zip !== p.cde_zip1) ||
      seen.has(key)
    )
      return [];
    seen.add(key);
    return [
      {
        name: p.address,
        city: [p.nme_po_city, "NC", p.cde_zip1].filter(Boolean).join(" "),
        lat: g.y,
        lon: g.x,
        privateLocation: true,
      },
    ];
  });
}

type Match = {
  properties: Record<string, string>;
  geometry: { coordinates: [number, number] };
};
export function matches(q: string, features: Match[]) {
  const house = q.match(/^\s*(\d+[a-z]?(?:-\d+)?)\s+/i)?.[1].toLowerCase();
  const seen = new Set<string>();
  return features.flatMap(({ properties: p, geometry }): Site[] => {
    const [lon, lat] = geometry.coordinates;
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      Math.abs(lat) > 80 ||
      Math.abs(lon) >= 180
    )
      return [];
    if (
      house &&
      (String(p.housenumber).toLowerCase() !== house ||
        !p.street ||
        (!streetMatches(q, house + " " + p.street) &&
          !normalized(house + " " + p.street).startsWith(normalized(q))))
    )
      return [];
    const name =
      p.street && p.housenumber
        ? [p.housenumber, p.street].join(" ")
        : p.name || p.street;
    const city = [
      ...new Set(
        [
          p.city || p.district || p.county,
          p.state,
          p.postcode,
          p.countrycode,
        ].filter(Boolean),
      ),
    ].join(", ");
    if (!name || seen.has(name + city)) return [];
    seen.add(name + city);
    return [{ name, city, lat, lon, privateLocation: true }];
  });
}
// Request street candidates only. Match the house number locally.
const venturaUrl =
  "https://maps.ventura.org/arcgis/rest/services/DataDownloads/Address/FeatureServer/0/query";
type VenturaFeature = {
  attributes: Record<string, string | null>;
  geometry?: { x: number; y: number };
};
export function venturaParams(q: string) {
  const text = normalized(q);
  if (
    !/\b(THOUSAND OAKS|NEWBURY PARK|WESTLAKE VILLAGE|VENTURA|CAMARILLO|OXNARD|SIMI VALLEY|MOORPARK|9136[012]|91320|91377|930\d\d)\b/.test(
      text,
    )
  )
    return;
  const street = text.match(/^\d+\s+(?:[NSEW]\s+)?([A-Z]{3,})\b/)?.[1];
  if (!street) return;
  return new URLSearchParams({
    where: "UPPER(street_nam) LIKE '" + street + "%'",
    outFields: "address,street_dir,street_nam,street_suf,city,zip",
    f: "json",
    outSR: "4326",
    resultRecordCount: "2000",
  });
}
export function venturaMatches(q: string, rows: VenturaFeature[]): Site[] {
  const text = normalized(q);
  const wantedZip = text.match(/\b(\d{5})(?: \d{4})?$/)?.[1];
  const hits = new Map<string, Site>();
  for (const { attributes: p, geometry: g } of rows) {
    if (
      !g ||
      !Number.isFinite(g.x) ||
      !Number.isFinite(g.y) ||
      !p.address ||
      !p.street_nam
    )
      continue;
    const zip = String(p.zip || "").slice(0, 5);
    if (wantedZip && wantedZip !== zip) continue;
    const name = [p.address, p.street_dir, p.street_nam, p.street_suf]
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    const withoutDir = [p.address, p.street_nam, p.street_suf]
      .filter(Boolean)
      .join(" ");
    if (!streetMatches(q, name) && !streetMatches(q, withoutDir)) continue;
    const city = [p.city, "CA", zip].filter(Boolean).join(" ");
    hits.set(name + city, {
      name,
      city,
      lat: g.y,
      lon: g.x,
      privateLocation: true,
    });
  }
  return [...hits.values()].slice(0, 8);
}
async function venturaSearch(
  params: URLSearchParams,
  q: string,
  signal: AbortSignal,
) {
  const r = await fetch(venturaUrl + "?" + params, {
    signal,
    referrerPolicy: "no-referrer",
  });
  if (!r.ok) throw Error("County lookup unavailable");
  const result = await r.json();
  if (!result.features) throw Error("Missing county data");
  return venturaMatches(q, result.features);
}

export async function searchAddress(q: string, signal: AbortSignal) {
  const ventura = venturaParams(q);
  if (ventura) return venturaSearch(ventura, q, signal);

  const exact = countyParams(q);
  const county = exact ?? partialParams(q);
  if (county) {
    try {
      const response = await fetch(countyUrl + "?" + county, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(8500)]),
        referrerPolicy: "no-referrer",
      });
      if (response.ok) {
        const hits = countyMatches(
          q,
          (await response.json()).features ?? [],
          !exact,
        );
        if (hits.length) return hits.slice(0, 8);
      }
    } catch (error) {
      if (signal.aborted) throw error;
    }
  }
  const params = new URLSearchParams({ q, limit: "8", lang: "en" });
  const r = await fetch("https://photon.komoot.io/api/?" + params, {
    signal,
    referrerPolicy: "no-referrer",
  });
  if (!r.ok) throw Error("Address lookup unavailable");
  return matches(q, (await r.json()).features);
}
export function getLocation(gps: Geolocation): Promise<Site> {
  return new Promise((resolve, reject) => {
    function request(precise: boolean) {
      gps.getCurrentPosition(
        ({ coords }) =>
          resolve({
            name: "Your location",
            city: "GPS",
            lat: coords.latitude,
            lon: coords.longitude,
            privateLocation: true,
          }),
        (e) => {
          if (precise && e.code !== 1) {
            request(false);
            return;
          }
          reject(
            Error(
              e.code === 1
                ? "Location access is off. Allow it in your browser and device settings, or enter an address."
                : e.code === 3
                  ? "We couldn’t get your location in time. Try again or enter an address."
                  : "Location unavailable. Turn on device location or enter your address.",
            ),
          );
        },
        {
          enableHighAccuracy: precise,
          timeout: precise ? 12000 : 8000,
          maximumAge: precise ? 30000 : 300000,
        },
      );
    }
    request(true);
  });
}
export const shareName = (s: Site) =>
  s.privateLocation ? "Private location" : s.name;

// Coordinate-like input stays local, including partial or invalid pairs.
export function coordinateSearch(input: string): Site | string | null {
  const q = input.trim();
  if (!/^[+-]?\d+(?:\.\d*)?\s*,\s*[-+\d.]*$/.test(q) && !/^[+-]?\d+\./.test(q))
    return null;
  const match = q.match(/^([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)$/);
  if (!match)
    return "Enter latitude and longitude separated by a comma, like 37.76, -122.43.";
  const lat = Number(match[1]),
    lon = Number(match[2]);
  if (Math.abs(lat) > 80 || Math.abs(lon) >= 180)
    return "This map supports latitudes from −80 to 80 and longitudes greater than −180 and less than 180.";
  return { lat, lon, name: "Map pin", city: "Custom location" };
}
export const samePin = (a: Site, b: Site) => a.lat === b.lat && a.lon === b.lon;
