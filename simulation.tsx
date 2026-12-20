import React, { useState, useEffect, useRef } from "react";
import L from "leaflet";
import { Streets } from "./streets.ts";
import {
  HeartPulse,
  Fuel,
  Package,
  Cross,
  Shield,
  ArrowLeft,
  Radio,
  RotateCcw,
  Footprints,
  ChevronRight,
  ChevronDown,
  Backpack,
  Moon,
  ShieldPlus,
} from "lucide-react";
import {
  advance,
  stocked,
  canRest,
  tripOptions,
  type Vehicle,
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
import { dist, modes, ranges, type Site, type Place } from "./model.ts";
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
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);
  useEffect(() => {
    const map = mapRef.current!;
    const xy = (i: number): L.LatLngTuple => [g.camps[i].lat, g.camps[i].lon];
    // Keep distant discoveries accessible without shrinking the current area.
    const focus = pins(g).filter(
      i => !g.endless || i === pin || i === g.at || travel(g, i).miles <= 1.5,
    );
    const fit = () => {
      map.invalidateSize();
      map.fitBounds(focus.map(xy), {
        padding: [34, 36], maxZoom: 15, animate: false,
      });
    };
    fit();
    const resize = new ResizeObserver(fit);
    resize.observe(ref.current!);
    const layer = L.layerGroup().addTo(map);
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
            : stocked(c)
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
      resize.disconnect();
      layer.remove();
    };
  }, [g, pin, choose]);
  return (
    <div className="dzmap" ref={ref} aria-label="Camps and traveled route" />
  );
}
function suggested(g: Run): Action {
  const camp = g.camps[g.at];
  return stocked(camp)
    ? "scavenge"
    : canRest(camp) && g.health < 90 ? "wait"
    : camp.cover < 12
      ? "fortify"
      : "wait";
}
function destinations(origin: Site, world: Site[], range: number) {
  const distance = (s: Site) => dist(origin, [s.lat, s.lon, "", "", ""]);
  const cities = world.map(site => ({site, miles: distance(site)}))
    .filter(({miles}) => miles >= 2 && miles <= range)
    .sort((a,b) => a.miles - b.miles)
    .map(({site, miles}) => ({ ...site, name: site.name + " · " + miles.toFixed(1) + " mi" }));
  const miles = range > 8 ? range - 2 : 6;
  const bearings = ["N","NE","E","SE","S","SW","W","NW"].map((dir,i) => ({
    name: dir + " · " + miles + " mi", city: "",
    lat: origin.lat + miles * Math.cos(i * Math.PI / 4) / 69,
    lon: origin.lon + miles * Math.sin(i * Math.PI / 4) / (69 * Math.cos(origin.lat * Math.PI / 180)),
  })).filter(t => Math.abs(t.lat) < 80 && Math.abs(t.lon) < 180);
  return [...bearings, ...cities];
}

function AreaPicker({
  targets,
  target,
  onPick,
}: {
  targets: Site[];
  target?: Site;
  onPick: (key: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cities = targets.filter(t => t.city);
  const directions = targets.filter(t => !t.city);

  function option(t: Site) {
    const key = t.lat + "/" + t.lon;
    return (
      <button
        type="button"
        key={key}
        aria-current={target === t ? "true" : undefined}
        onClick={() => {
          dialog.current?.close();
          onPick(key);
        }}
      >
        {t.name}
      </button>
    );
  }

  return (
    <div className="dzarea">
      <span id="area-label">Explore another area</span>
      <button
        className="areaTrigger"
        type="button"
        aria-haspopup="dialog"
        aria-labelledby="area-label area-value"
        onClick={() => dialog.current?.showModal()}
      >
        <span id="area-value">{target?.name ?? "Choose a city or direction"}</span>
        <ChevronDown size={18} />
      </button>
      <dialog ref={dialog} className="areaPicker" aria-labelledby="area-title">
        <div className="areaTop">
          <h2 id="area-title">Explore another area</h2>
          <button type="button" onClick={() => dialog.current?.close()}>Cancel</button>
        </div>
        <div className="areaList">
          <h3>Directions</h3>
          <div className="bearings">{directions.map(option)}</div>
          {cities.length > 0 && <>
            <h3>Nearby cities</h3>
            {cities.map(option)}
          </>}
        </div>
      </dialog>
    </div>
  );
}

export function Simulation({
  game: g,
  world,
  data,
  update,
  exit,
  restart,
}: {
  game: Run;
  world: Site[];
  data: Place[];
  update: (v: Run) => void;
  exit: () => void;
  restart: () => void;
}) {
  const [selected, selectPin] = useState(g.at);
  const [vehicle, ride] = useState<Vehicle>("local");
  const [region, aim] = useState("");
  const [retry, retryScan] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const [rules, setRules] = useState(false);
  const here = g.camps[g.at], end = outcome(g);
  const fuel = g.fuel ?? 2;
  const targets = React.useMemo(() => vehicle === "local" ? [] :
    destinations({...here, city: ""}, world, vehicle === "bike" ? 8 : Math.min(fuel * 12, 36)),
    [here, world, vehicle, fuel]);
  const target = targets.find(t => t.lat + "/" + t.lon === region);
  const area = useCoverage(target ?? {...here, city: ""}, 1.5, data, !!target, retry);
  const stops = React.useMemo(() => target && !area.status && data.length ?
    tripOptions(g, target, area.rows, vehicle) : [],
    [target, area.status, area.rows, g, vehicle, data.length]);
  // Only the chosen camp becomes part of the saved game.
  const board = React.useMemo(
    () => stops.length ? { ...g, camps: [...g.camps, ...stops] } : g,
    [g, stops],
  );
  const pin = !target ? selected : !stops.length ? g.at
    : Math.max(g.camps.length, Math.min(selected, board.camps.length - 1));
  const dest = board.camps[pin], moving = pin !== g.at;
  const route = travel(board, pin, vehicle);
  const choose = React.useCallback((i: number) => {
    if (i < g.camps.length) aim("");
    selectPin(i);
  }, [g.camps.length]);
  const [picked, setAction] = useState<Action>(suggested(g));
  const act = moving ? pin : picked;
  const [accept, trade] = useState(false);
  const offer = encounter(g);
  const availableKits = g.kits + (accept && offer ? offer.kits : 0);
  const beforeAction = Math.min(
    100,
    g.health + (accept && offer ? offer.hp : 0),
  );
  const available = canScout(g);
  const coverage = useCoverage(
    { ...here, city: "" },
    ranges[g.mode],
    data,
    available,
    retry,
  );
  const shown = pins(g);
  const newStop = shown.find(i => i !== g.at && stocked(g.camps[i]) && travel(g, i, vehicle).allowed);
  const defaultStop = newStop ?? shown.find(i => i !== g.at) ?? g.at;
  function scan() {
    if (!available || coverage.status || !data.length) return;
    const next = scout(g, coverage.rows);
    update(next);
    if (next.camps.length > g.camps.length) {
      aim("");
      ride("local");
      selectPin(g.camps.length);
    }
  }
  const exploring = pin >= g.camps.length;
  const candidate = exploring ? {...g, camps: [...g.camps, dest]} : g;
  const preview = target && !moving ? g :
    advance(candidate, exploring ? g.camps.length : act, accept, vehicle);
  const blocked = preview === candidate;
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
    canRest(here)
      ? ["wait", "Lay low", "Clear buildup · heal up to 18 HP", Moon]
      : ["wait", "Hold position", here.rested ? "Rest used" : "6 cover unlocks rest", Moon],
  ];
  function takeTurn() {
    if (blocked) return;
    trade(false);
    update(preview);
    aim("");
    ride("local");
    selectPin(preview.at);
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
          full turn. With 6 cover you can lay low once per camp to clear
          buildup and recover up to 18 HP before the attack. Supplies never refill.
          In Endless you can walk up to 1.5 miles, bike up to 8 miles or drive up to 36 miles.
          Driving costs one fuel per 12 miles, rounded up. Look for fuel stops
          and repair shops. Choose a city or compass heading to find new stops. Lines show straight-line distances.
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
              ride("local");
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
      <div className={g.endless ? "dzstats endless" : "dzstats"}>
        {(
          [
            [HeartPulse, "Health", g.health],
            [Package, "Rations", g.food],
            [Cross, "Kits", g.kits],
            [Shield, "Cover", here.cover],
            ...g.endless ? [[Fuel, "Fuel", fuel] as const] : [],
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
              <Board game={board} pin={pin} choose={choose} />
              <div className="dzlegend">
                <span>● Current camp</span>
                <span>● Destination</span>Day {g.day} start · {modes[g.mode]} scan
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
              {g.endless && (
                <div className="dztrip">
                  <div className="dzswitch" aria-label="Travel mode">
                    {(["local", "bike", "car"] as const).map(v =>
                      <button key={v} aria-pressed={vehicle === v}
                        disabled={v === "car" && !fuel}
                        onClick={() => {
                          ride(v);
                          aim("");
                          selectPin(selected < g.camps.length ? selected : g.at);
                        }}>
                        {v === "local" ? "Walk · 1.5 mi" : v === "bike" ? "Bike · 8 mi" : "Car · " + Math.min(36, fuel * 12) + " mi"}
                      </button>)}
                  </div>
                  {vehicle !== "local" && <>
                    <AreaPicker
                      targets={targets}
                      target={target}
                      onPick={key => {
                        aim(key);
                        selectPin(g.at);
                      }}
                    />
                    {target && !stops.length && <div role="status">
                      {placeMessage(area.status) || (area.status || !data.length ?
                        "Searching for stops…" : "No new stops in reach. Try another direction.")}
                      {placeMessage(area.status) && <button onClick={() => retryScan(retry + 1)}>Retry</button>}
                    </div>}
                  </>}
                </div>
              )}
              <div className="dzswitch">
                <button aria-pressed={!moving && !target} onClick={() => choose(g.at)}>
                  Stay here
                </button>
                <button
                  aria-pressed={moving && !target}
                  disabled={shown.length === 1}
                  onClick={() =>
                    (!moving || target) && choose(defaultStop)
                  }
                >
                  Move camp{g.endless ? " (" + (shown.length - 1) + ")" : ""}
                </button>
              </div>
              {target && !moving ? <div>Pick another area or choose Stay here.</div> : moving ? (
                <>
                  <label className="dzto">
                    {exploring ? "New stops (" + stops.length + ")" : g.endless
                      ? "All destinations (" + (shown.length - 1) + ")"
                      : "Destination"}
                    <select
                      aria-label="Destination"
                      value={pin}
                      onChange={(e) => choose(+e.target.value)}
                    >
                      {(exploring ? stops.map((_,i) => g.camps.length + i) : shown).map((i) =>
                        i === g.at ? null : (
                          <option key={i} value={i}>
                            {i + 1}. {board.camps[i].name}
                            {g.endless
                              ? " · " +
                                supplies(board.camps[i]) +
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
                      <Footprints size={17} /> {route.miles.toFixed(2)}{" "}
                      mi · −{route.cost} HP {route.fuel ? " · −" + route.fuel + " fuel" : ""}
                    </b>
                    <p>
                      {campType[dest.kind]} · {supplies(dest)} · {dest.cover}{" "}
                      cover
                    </p>
                    {!route.allowed ? "Out of range. Choose another travel mode or a closer stop." : !g.endless && g.night === horizon
                      ? "Last night. You won’t have time to scavenge."
                      : stocked(dest)
                        ? "Scavenge next turn to collect supplies."
                        : "No supplies left here."}{" "}
                    Moving resets the buildup of infected.
                  </div>
                </>
              ) : (
                <>
                  <div className="dzplace">
                    {g.at + 1}. {here.name} · {campType[here.kind]}
                  </div>
                  {shown.length === 1 && (
                    <p>
                      Our map data shows no other supply stops in range. Try
                      a bike or car in Endless.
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
              {!blocked && <>
              <div className="dzrisk">
                Infected −
                {attack(preview.camps[preview.at], preview.streak - 1, g.fast)} HP{" "}
                {g.food + (accept && offer ? offer.food : 0) === 0 &&
                !(act === "scavenge" && (here.food || findAt(here)?.food))
                  ? " · Hunger −24 HP"
                  : ""}
                {preview.streak > 1
                  ? " · Includes buildup of +" +
                    (preview.streak - 1) * buildup(g.fast) +
                    " damage"
                  : ""}
              </div>
              <div className="dzforecast">
                <span>After tonight</span>
                <b className={preview.health <= 25 ? "low" : ""}>
                  {preview.health} HP ({change > 0 ? "+" : ""}
                  {change}) · {preview.food}{" "}
                  {preview.food === 1 ? "ration" : "rations"}
                  {g.endless && " · " + (preview.fuel ?? 2) + " fuel"}
                </b>
              </div>
              </>}
              <button
                className="lime dzcommit"
                disabled={blocked}
                onClick={takeTurn}
              >
                {blocked ? "Choose another action" : !preview.health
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
