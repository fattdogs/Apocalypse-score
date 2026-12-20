import React, { useEffect, useState } from "react";
import { ArrowLeftRight, ChevronDown, Flag, Radar } from "lucide-react";
import { categories, ranges, type Site, type Place } from "./model.ts";
import { type Ranking } from "./relocation.ts";
import { message as placeMessage } from "./placeSource.ts";
import { useCoverage } from "./coverage.ts";
import { MapView } from "./map.tsx";
import { analyze } from "./model.ts";

type Props = {
  s: Site;
  data: Place[];
  mode: number;
  day: number;
  fast: boolean;
  filter: number;
  a: ReturnType<typeof analyze>;
  onCompare: (t: Site) => void;
  onSelect: (t: Site) => void;
};
export function Nearby({
  s,
  data,
  mode,
  day,
  fast,
  filter,
  a,
  onCompare,
  onSelect,
}: Props) {
  const [open, setOpen] = useState(false);
  const [radius, setRadius] = useState(2);
  const [run, setRun] = useState(0);
  const [result, setResult] = useState<Ranking | null>(null);
  const [failed, setFailed] = useState(false);
  // Every candidate needs its full travel circle, including those at the perimeter.
  const outer =
    radius +
    (ranges[mode] * Math.cos((s.lat * Math.PI) / 180)) /
      Math.cos(((Math.abs(s.lat) + radius / 69) * Math.PI) / 180);
  const { rows, status } = useCoverage(s, outer, data, run > 0, run, true);
  const blocked = !!placeMessage(status) || failed;
  const busy = !!run && !blocked && !result;
  useEffect(() => {
    if (!run || status) return;
    let worker: Worker;
    try {
      worker = new Worker(new URL("./relocation.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.onmessage = (event: MessageEvent<Ranking>) => {
        setResult(event.data);
        worker.terminate();
      };
      worker.onerror = () => {
        setFailed(true);
        worker.terminate();
      };
      // Restrict the worker payload to the requested bounding box.
      const dy = outer / 69,
        dx = dy / Math.cos((s.lat * Math.PI) / 180);
      worker.postMessage({
        origin: s,
        rows: rows.filter(
          (p) => Math.abs(p[0] - s.lat) <= dy && Math.abs(p[1] - s.lon) <= dx,
        ),
        radius,
        mode,
        day,
        fast,
      });
    } catch {
      setFailed(true);
    }
    return () => worker?.terminate();
  }, [run, rows, status, mode, day, fast, radius, s, outer]);
  function reset() {
    setRun(0);
    setFailed(false);
    setResult(null);
  }
  const best = result?.best;
  const gain = best ? best.score - a.score : 0;
  const target = open && gain > 0 && best ? best : null;
  return (
    <>
      <div className="finder">
        <button
          className="finderToggle"
          aria-expanded={open}
          aria-controls="scan"
          onClick={() => setOpen(!open)}
        >
          <Radar size={20} /> Find the best score nearby
          <ChevronDown size={18} />
        </button>
        {open && (
          <div id="scan">
            <div className="scanControls">
              <label>
                Search radius{" "}
                <input
                  type="range"
                  aria-label="Search radius in miles"
                  min="0.5"
                  max="5"
                  step="0.5"
                  value={radius}
                  onChange={(e) => {
                    reset();
                    setRadius(+e.target.value);
                  }}
                />
                <b>{radius.toFixed(1)} mi</b>
              </label>
              <button
                className="lime"
                onClick={() => {
                  if (busy) return reset();
                  setResult(null);
                  setFailed(false);
                  setRun((n) => n + 1);
                }}
              >
                {busy ? "Cancel" : blocked ? "Retry" : "Find best spot"}
              </button>
            </div>
            <div role="status" aria-live="polite">
              {!run ? (
                "Search around your pin using the current travel mode, outbreak and day."
              ) : blocked ? (
                status === "wide" ? (
                  "This area is too large to search. Reduce the radius or switch to walking."
                ) : status === "empty" ? (
                  "Our map data shows no places in this area. Try another starting point."
                ) : (
                  placeMessage(status) ||
                  "We couldn’t finish the search. Try again or reduce the radius."
                )
              ) : busy ? (
                status ? (
                  "Loading map data · " + status
                ) : (
                  "Scoring nearby locations…"
                )
              ) : !best ? (
                "Our data shows no named supply stops in this area. Try another pin or a wider radius."
              ) : gain <= 0 ? (
                "We checked " +
                result!.count +
                (result!.count === 1
                  ? " nearby spot. It didn’t score above "
                  : " nearby spots. None scored above ") +
                a.score +
                "/100."
              ) : (
                <div className="winner">
                  <Flag size={20} />
                  <div>
                    <b>Near {best.site.name}</b>
                    <div>
                      {best.address && best.address + " · "}
                      {best.distance.toFixed(2)} mi away · {result!.count} spots
                      checked
                    </div>
                    <strong>
                      {a.score} → {best.score}/100 · +{gain} points
                    </strong>
                  </div>
                  <button onClick={() => onCompare(best.site)}>
                    <ArrowLeftRight size={16} /> Compare
                  </button>
                  <button onClick={() => onSelect(best.site)}>
                    View report
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      <div className="atlas">
        <MapView
          s={s}
          a={a}
          filter={filter}
          target={target}
          searchRadius={open && result ? radius : undefined}
          onPick={(lat, lon) =>
            onSelect({ lat, lon, name: "Map pin", city: "Custom location" })
          }
        />
        <div className="legend">
          {open && result ? (
            "Amber · " + radius + " mi search"
          ) : filter < 0 || filter === 3 ? (
            <>
              <span>Low</span>
              <i />
              High exposure
            </>
          ) : (
            categories[filter]
          )}{" "}
          · {a.r} mi{a.car ? " · Lime = walk" : ""}
        </div>
      </div>
    </>
  );
}
