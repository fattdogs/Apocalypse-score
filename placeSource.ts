import { PMTiles, type Source } from "pmtiles";
const release = "2026-12-16.0/places.pmtiles";
const hosts = [
  "https://tiles.overturemaps.org/",
  "https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/",
];
export class PlaceFailure extends Error {}

export function message(code: string) {
  if (code.startsWith("http-")) {
    const status = Number(code.slice(5));
    if (status === 404 || status === 410)
      return "The map service couldn’t find the place dataset. Try again later.";
    if (status === 429)
      return "The map service is handling too many requests. Try again in a minute.";
    return (
      "The map service returned an error (HTTP " +
      status +
      "). Try again later."
    );
  }
  switch (code) {
    case "offline":
      return "Your browser reports that you’re offline. Reconnect and try again.";
    case "timeout":
      return "The map service took too long to respond. Try again.";
    case "format":
      return "We received place data but couldn’t read it. Try again later.";
    case "network":
      return "We couldn’t reach the place data service. Try again in a moment.";
    case "empty":
      return "Our map data shows no places in this range. Try a wider range or a nearby pin.";
    case "wide":
      return "This area is too large to load. Choose a shorter travel range.";
    default:
      return "";
  }
}

// A missing tile in a readable archive means no records. A failed byte
// request to that archive means coverage is unknown, even on HTTP 404.
export function source(url: string, request = fetch): Source {
  return {
    getKey: () => url,
    async getBytes(offset, length, signal) {
      const limit = AbortSignal.timeout(12000);
      try {
        const response = await request(url, {
          headers: { Range: "bytes=" + offset + "-" + (offset + length - 1) },
          signal: signal ? AbortSignal.any([limit, signal]) : limit,
        });
        if (!response.ok) throw new PlaceFailure("http-" + response.status);
        if (response.status !== 206) {
          await response.body?.cancel();
          throw new PlaceFailure("format");
        }
        const range = response.headers.get("content-range");
        const data = await response.arrayBuffer();
        if (
          (range && !range.startsWith("bytes " + offset + "-")) ||
          data.byteLength !== length
        )
          throw new PlaceFailure("format");
        return { data };
      } catch (error) {
        if (error instanceof PlaceFailure) throw error;
        if (
          limit.aborted ||
          signal?.aborted ||
          (error instanceof Error && error.name === "TimeoutError")
        )
          throw new PlaceFailure("timeout");
        throw new PlaceFailure(
          globalThis.navigator?.onLine === false ? "offline" : "network",
        );
      }
    },
  };
}
const archives = hosts.map((host) => new PMTiles(source(host + release)));
let preferred = 0;
export async function loadTile(x: number, y: number) {
  const first = preferred;
  for (const index of [first, 1 - first]) {
    const archive = archives[index];
    try {
      const tile = await archive.getZxy(14, x, y);
      preferred = index;
      return tile;
    } catch (e) {
      // A rejected header or directory promise can otherwise poison future retries.
      if (archives[index] === archive)
        archives[index] = new PMTiles(source(hosts[index] + release));
      if (
        index !== first ||
        (e instanceof PlaceFailure && e.message === "offline")
      )
        throw e;
    }
  }
}
