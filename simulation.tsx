import React, { useState, useEffect, useRef } from "react";
import L from "leaflet";
import { Streets } from "./streets.ts";
import {
  HeartPulse,
  Package,
  Cross,
  Shield,
  ArrowLeft,
  Radio,
  RotateCcw,
  Footprints,
  ChevronRight,
  Backpack,
  Moon,
  ShieldPlus,
} from "lucide-react";
import {
  advance,
  encounter,
  canScout,
  findAt,
  pins,
  scout,
  attack,
  buildup,
  campType,
  horizon,
  outcome,
  supplies,
  travel,
  type Run,
  type Action,
} from "./survival.ts";
import { message as placeMessage } from "./placeSource.ts";
import { useCoverage } from "./coverage.ts";
import { modes, ranges, type Place } from "./model.ts";
import "./simulation.css";

function Board({
  game: g,
  pin,
  choose,
}: {
  game: Run;
  pin: number;
  choose: (n: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  useEffect(() => {
    const map = L.map(ref.current!, {
      zoomControl: false,
      scrollWheelZoom: false,
      zoomSnap: 0.25,
      minZoom: 3,
      maxZoom: 18,
    });
    mapRef.current = map;
    new Streets({
      maxNativeZoom: 14,
      maxZoom: 18,
      attribution:
        '<a href="https://openfreemap.org/">OpenFreeMap</a> · <a href="https://openmaptiles.org/">OpenMapTiles</a> · <a href="https://openstreetmap.org/copyright">© OpenStreetMap</a>',
    }).addTo(map);
    L.control.zoom({ position: "topright" }).addTo(map);
    const fit = () => {
      map.invalidateSize();
      map.fitBounds(
        pins(g).map((i) => [g.camps[i].lat, g.camps[i].lon] as L.LatLngTuple),
        { padding: [38, 42], maxZoom: 15, animate: false },
      );
    };
    fit();
    const resize = new ResizeObserver(fit);
    resize.observe(ref.current!);
    return () => {
      resize.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, [g.camps.length]);
  useEffect(() => {
    const map = mapRef.current!;
    const layer = L.layerGroup().addTo(map);
    const xy = (i: number): L.LatLngTuple => [g.camps[i].lat, g.camps[i].lon];
    if (g.history.length > 1)
      L.polyline(g.history.map(xy), {
        color: "#d1ff69",
        weight: 2,
        opacity: 0.72,
      }).addTo(layer);
    if (pin !== g.at)
      L.polyline([xy(g.at), xy(pin)], {
        color: "#ffc04d",
        dashArray: "6 5",
        weight: 3,
      }).addTo(layer);
    pins(g).forEach((i) => {
      const c = g.camps[i];
      const type =
        i === g.at
          ? "base"
          : i === pin
            ? "dest"
            : c.food + c.kits
              ? "full"
              : "bare";
      L.marker(xy(i), {
        icon: L.divIcon({
          className: "dzpin " + type,
          iconSize: [32, 32],
          html: String(i + 1),
        }),
        title: c.name,
        zIndexOffset: i === pin ? 1000 : 0,
      })
        .on("click", () => choose(i))
        .addTo(layer);
    });
    return () => {
      layer.remove();
    };
  }, [g, pin, choose]);
  return (
    <div className="dzmap" ref={ref} aria-label="Camps and traveled route" />
  );
}
function suggested(g: Run): Action {
  const camp = g.camps[g.at];
  return camp.food + camp.kits
    ? "scavenge"
    : camp.cover < 12
      ? "fortify"
      : "wait";
}
export function Simulation({
  game: g,
  data,
  update,
  exit,
  restart,
}: {
  game: Run;
  data: Place[];
  update: (v: Run) => void;
  exit: () => void;
  restart: () => void;
}) {
  const [pin, choose] = useState(g.at);
  const [confirm, setConfirm] = useState(false);
  const [rules, setRules] = useState(false);
  const here = g.camps[g.at],
    dest = g.camps[pin],
    moving = pin !== g.at,
    end = outcome(g);
  const [picked, setAction] = useState<Action>(suggested(g));
  const act = moving ? pin : picked;
  const [accept, trade] = useState(false);
  const offer = encounter(g);
  const availableKits = g.kits + (accept && offer ? offer.kits : 0);
  const beforeAction = Math.min(
    100,
    g.health + (accept && offer ? offer.hp : 0),
  );
  const [retry, retryScan] = useState(0);
  const available = canScout(g);
  const coverage = useCoverage(
    { ...here, city: "" },
    ranges[g.mode],
    data,
    available,
    retry,
  );
  const shown = pins(g);
  function scan() {
    if (!available || coverage.status || !data.length) return;
    const next = scout(g, coverage.rows);
    update(next);
    if (next.camps.length > g.camps.length) choose(g.camps.length);
  }
  const preview = advance(g, act, accept);
  const change = preview.health - g.health;
  const choices: [Action, string, string, typeof Shield][] = [
    ["scavenge", "Scavenge", supplies(here), Backpack],
    [
      "fortify",
      "Barricade",
      here.cover === 12
        ? "Fully fortified"
        : "+" + Math.min(6, 12 - here.cover) + " cover",
      ShieldPlus,
    ],
    [
      "heal",
      "Treat wounds",
      availableKits
        ? beforeAction === 100
          ? "Full health"
          : "+" + Math.min(35, 100 - beforeAction) + " HP"
        : "No kits",
      Cross,
    ],
    ["wait", "Hold position", "Skip action", Moon],
  ];
  function takeTurn() {
    if (preview === g) return;
    trade(false);
    update(preview);
    choose(preview.at);
    setAction(suggested(preview));
    setConfirm(false);
    window.scrollTo(0, 0);
  }
  return (
    <main className="dz">
      <div className="dznav">
        <button onClick={exit}>
          <ArrowLeft size={17} />
          Report
        </button>
        <button onClick={() => setRules(!rules)}>
          {rules ? "Hide rules" : "Rules"}
        </button>
        <button onClick={() => setConfirm(!confirm)}>
          <RotateCcw size={16} />
          Restart
        </button>
      </div>
      {confirm && (
        <div className="dzhelp">
          Start over at your original pin? Your current run will be lost.
          <button className="lime" onClick={restart}>
            Restart run
          </button>
          <button onClick={() => setConfirm(false)}>Cancel</button>
        </div>
      )}
      {rules && (
        <div className="dzhelp">
          {g.endless
            ? "Stay alive as long as you can. Scout once per camp for free. Move camp lists every stop you’ve discovered. Returning keeps your barricades and never refills supplies."
            : "Survive seven nights with at least 1 HP."}{" "}
          Choose one action each day. Every other night you can take a trade
          before your action. Leave it off to pass. Scavenge to collect a
          location’s bonus. Scavenging takes all remaining supplies at that
          camp. Each night costs one ration or 24 HP. Crowded areas attract more
          infected. Staying adds {buildup(g.fast)} damage per night. Barricades
          stay at that camp and block up to 12 damage. Moving costs health based
          on distance and travel mode, resets the nightly buildup and takes a
          full turn. Supplies never refill. Lines show straight-line distances.
          All stock and danger are fictional. When storage is available, this
          tab remembers one run and its coordinates until you close it or start
          over.
        </div>
      )}
      <div className="dzmast">
        <div>
          <small>
            <Radio size={16} /> Dead Zone ·{" "}
            {g.fast ? "Fast infected" : "Classic zombies"}
          </small>
          <h1>
            {end === "playing"
              ? g.endless
                ? "Endless survival"
                : "Survive seven nights"
              : end === "won"
                ? "You made it"
                : "Camp overrun"}
          </h1>
        </div>
        <div className="dzclock">
          <b>
            {g.endless
              ? end === "lost"
                ? g.night - 1
                : g.night
              : Math.min(horizon, end === "lost" ? g.night - 1 : g.night) +
                " / " +
                horizon}
          </b>
          Night
        </div>
      </div>
      {!g.endless && (
        <div className="dzprogress">
          {Array.from({ length: horizon }, (_, i) => (
            <i
              key={i}
              className={
                i < g.night - 1 ? "done" : i === g.night - 1 ? "now" : ""
              }
            />
          ))}
        </div>
      )}
      {g.night === 1 && !g.scouted?.length && (
        <div className="dzswitch dzmode" aria-label="Game length">
          <button
            aria-pressed={!g.endless}
            onClick={() => {
              choose(g.at);
              update({
                ...g,
                endless: false,
              });
            }}
          >
            Seven nights
          </button>
          <button
            aria-pressed={!!g.endless}
            onClick={() =>
              update({
                ...g,
                endless: true,
              })
            }
          >
            ∞ Endless
          </button>
        </div>
      )}
      <div className="dzstats">
        {(
          [
            [HeartPulse, "Health", g.health],
            [Package, "Rations", g.food],
            [Cross, "Kits", g.kits],
            [Shield, "Cover", here.cover],
          ] as const
        ).map(([Icon, label, value]) => (
          <div
            key={label}
            className={
              (label === "Health" && value <= 30) ||
              (label === "Rations" && !value)
                ? "low"
                : ""
            }
          >
            <Icon size={19} />
            <span>{label}</span>
            <b>{value}</b>
          </div>
        ))}
      </div>
      {end !== "playing" ? (
        <section className="dzend">
          <h2>
            {end === "won"
              ? "Seven nights survived"
              : "You fell on night " + (g.night - 1)}
          </h2>
          <p>
            {g.moves} camp moves · {g.health} HP left · {g.food} rations left
          </p>
          <p>{g.log[0]}</p>
          {end === "won" && (
            <button
              className="lime"
              onClick={() =>
                update({
                  ...g,
                  endless: true,
                })
              }
            >
              Continue in endless mode
            </button>
          )}
          <button className="line" onClick={restart}>
            Play again
          </button>
          <button className="line" onClick={exit}>
            Return to report
          </button>
        </section>
      ) : (
        <>
          <div className="dzbrief" role="status">
            {g.log[0] ||
              (g.endless
                ? "No time limit. Eat one ration per night. Scout once per camp. Return to any discovered stop with Move camp."
                : "You start with 3 rations. Find 4 more to eat every night. Scavenge here or pick a numbered camp to move.")}
          </div>
          <div className="dzlayout">
            <div className="dzfield">
              <Board game={g} pin={pin} choose={choose} />
              <div className="dzlegend">
                <span>● Current camp</span>
                <span>● Destination</span>Started day {g.day} · {modes[g.mode]}
              </div>
            </div>
            <section className="dzplan">
              {offer && (
                <button
                  className="dzoffer"
                  aria-pressed={accept}
                  onClick={() => {
                    trade(!accept);
                    if (advance(g, picked, !accept) === g)
                      setAction(suggested(g));
                  }}
                >
                  <Radio size={18} />
                  <span>
                    {offer.title}
                    <small>{offer.text}</small>
                  </span>
                  <b>{accept ? "Undo" : "Accept"}</b>
                </button>
              )}
              {g.endless && (
                <div className="dzscan">
                  {!available ? (
                    <button disabled>Area scouted</button>
                  ) : !!placeMessage(coverage.status) &&
                    !["empty", "wide"].includes(coverage.status) ? (
                    <button onClick={() => retryScan(retry + 1)}>
                      Retry scouting
                    </button>
                  ) : (
                    <button
                      disabled={!!coverage.status || !data.length}
                      onClick={scan}
                    >
                      Scout nearby
                    </button>
                  )}
                  <span role="status">
                    {!available
                      ? (g.scanned === 0
                          ? "No new stops. "
                          : g.scanned
                            ? g.scanned +
                              (g.scanned === 1 ? " new stop. " : " new stops. ")
                            : "") + "Move to an unscouted camp."
                      : placeMessage(coverage.status) ||
                        (coverage.status || !data.length
                          ? "Loading places…"
                          : "Free · once per camp")}
                  </span>
                </div>
              )}
              <div className="dzswitch">
                <button aria-pressed={!moving} onClick={() => choose(g.at)}>
                  Stay here
                </button>
                <button
                  aria-pressed={moving}
                  disabled={shown.length === 1}
                  onClick={() =>
                    !moving && choose(shown.find((i) => i !== g.at) ?? g.at)
                  }
                >
                  Move camp{g.endless ? " (" + (shown.length - 1) + ")" : ""}
                </button>
              </div>
              {moving ? (
                <>
                  <label className="dzto">
                    {g.endless
                      ? "All destinations (" + (shown.length - 1) + ")"
                      : "Destination"}
                    <select
                      aria-label="Destination"
                      value={pin}
                      onChange={(e) => choose(+e.target.value)}
                    >
                      {shown.map((i) =>
                        i === g.at ? null : (
                          <option key={i} value={i}>
                            {i + 1}. {g.camps[i].name}
                            {g.endless
                              ? " · " +
                                supplies(g.camps[i]) +
                                (g.scouted?.includes(i)
                                  ? " · Scouted"
                                  : " · Unscouted")
                              : ""}
                          </option>
                        ),
                      )}
                    </select>
                  </label>
                  <div className="dzmove">
                    <b>
                      <Footprints size={17} /> {travel(g, pin).miles.toFixed(2)}{" "}
                      mi · −{travel(g, pin).cost} HP to move
                    </b>
                    <p>
                      {campType[dest.kind]} · {supplies(dest)} · {dest.cover}{" "}
                      cover
                    </p>
                    {!g.endless && g.night === horizon
                      ? "Last night. You won’t have time to scavenge."
                      : dest.food + dest.kits
                        ? "Scavenge next turn to collect supplies."
                        : "No supplies left here."}{" "}
                    Moving resets the buildup of infected.
                  </div>
                </>
              ) : (
                <>
                  <div className="dzplace">
                    {g.at + 1}. {here.name}
                  </div>
                  {shown.length === 1 && (
                    <p>
                      Our map data shows no other supply stops in range. Try
                      another starting pin.
                    </p>
                  )}
                  <div className="dzactions">
                    {choices.map(([id, label, hint, Icon]) => (
                      <button
                        key={id}
                        disabled={advance(g, id, accept) === g}
                        aria-pressed={picked === id}
                        onClick={() => setAction(id)}
                      >
                        <Icon size={18} />
                        <span>
                          {label}
                          <small>{hint}</small>
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )}
              {findAt(dest) && (
                <div className="dzfind">
                  Scavenge bonus · {findAt(dest)?.text}
                </div>
              )}
              <div className="dzrisk">
                Infected −
                {attack(preview.camps[pin], moving ? 0 : g.streak, g.fast)} HP{" "}
                {g.food + (accept && offer ? offer.food : 0) === 0 &&
                !(act === "scavenge" && (here.food || findAt(here)?.food))
                  ? " · Hunger −24 HP"
                  : ""}
                {!moving && g.streak > 0
                  ? " · Includes buildup of +" +
                    g.streak * buildup(g.fast) +
                    " damage"
                  : ""}
              </div>
              <div className="dzforecast">
                <span>After tonight</span>
                <b className={preview.health <= 25 ? "low" : ""}>
                  {preview.health} HP ({change > 0 ? "+" : ""}
                  {change}) · {preview.food}{" "}
                  {preview.food === 1 ? "ration" : "rations"}
                </b>
              </div>
              <button
                className="lime dzcommit"
                disabled={preview === g}
                onClick={takeTurn}
              >
                {!preview.health
                  ? "Lose run"
                  : moving
                    ? "Move camp"
                    : choices.find((c) => c[0] === act)?.[1]}{" "}
                · End night {g.night} <ChevronRight size={19} />
              </button>
            </section>
          </div>
        </>
      )}
      {!!g.log.length && (
        <details className="dzlog">
          <summary>
            Field log · {g.log.length}{" "}
            {g.log.length === 1 ? "entry" : "entries"}
          </summary>
          {g.log.map((l) => (
            <p key={l}>{l}</p>
          ))}
        </details>
      )}
    </main>
  );
}
