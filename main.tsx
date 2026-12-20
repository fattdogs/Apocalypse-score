import { Nearby } from "./nearby.tsx";
import {
  coordinateSearch,
  samePin,
  getLocation,
  searchAddress,
  shareName,
} from "./location.ts";
import React, { useState, useMemo, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  Play,
  MapPin,
  Shuffle,
  LocateFixed,
  ArrowRight,
  ArrowLeft,
  ArrowLeftRight,
  Share2,
  X,
  ChevronDown,
  Check,
  Flag,
  ChevronRight,
} from "lucide-react";
import { message as placeMessage } from "./placeSource.ts";
import { useCoverage } from "./coverage.ts";
import { MapView, icons } from "./map.tsx";
import {
  analyze,
  sites,
  cities,
  modes,
  ranges,
  categories,
  type Site,
  type Place,
} from "./model.ts";
import "@fontsource/anton/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "./style.css";
const color = (v: number) =>
  v >= 70 ? "#c1fa49" : v >= 45 ? "#ffb839" : "#ff695a";
const params = new URLSearchParams(location.hash.slice(1));
const num = (k: string, max: number, d = 0) =>
  Math.min(max, Math.max(0, Math.floor(Number(params.get(k))) || d));
const examples = [
  "Grocery stores, markets and convenience stores",
  "Pharmacies, urgent care and hospitals",
  "Hardware, tools and sporting goods",
  "Business density within 0.45 mi",
  "Hotels, hostels and community centers",
  "Fueling stations",
];
const noAddressMatch =
  "We couldn’t find this address in our map data. Add a city or ZIP code, or search nearby and tap the map to place your pin.";
const lookupUnavailable =
  "Address search is temporarily unavailable. Try again in a moment, or paste coordinates.";

import { Simulation } from "./simulation.tsx";
import { startRun, outcome, restoreScouting, type Run } from "./survival.ts";
type Saved = { game: Run; initial: Run; origin: Site };
const saveKey = "apocalypse-run-v1";
function readRun(): Saved | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(saveKey) || "null");
    if (
      saved?.game?.camps?.[saved.game.at] &&
      saved.initial?.camps?.length &&
      saved.origin
    )
      return { ...saved, game: restoreScouting(saved.game) };
  } catch {}
  return null;
}
function App() {
  const [saved, save] = useState<Saved | null>(readRun);
  const [choosingRun, chooseRun] = useState<false | "new" | "delete">(false);
  const [round, nextRound] = useState(0);
  useEffect(() => {
    if (!saved) return;
    try {
      const origin = saved.origin.privateLocation
        ? { ...saved.origin, name: "Saved pin", city: "Custom location" }
        : saved.origin;
      sessionStorage.setItem(saveKey, JSON.stringify({ ...saved, origin }));
    } catch {}
  }, [saved]);
  const [attempt, reload] = useState(0);
  const [data, setData] = useState<Place[]>([]),
    [error, fail] = useState(false);
  useEffect(() => {
    Promise.all(
      ["sf", "clt", "toaks"].map((k) =>
        fetch("./" + k + ".json").then((r) => r.json()),
      ),
    )
      .then((d) => setData(d.flat()))
      .catch(() => fail(true));
  }, [attempt]);
  const [manualCopy, setManualCopy] = useState("");
  const [view, show] = useState(
    params.has("b") ? "compare" : params.has("a") ? "report" : "home",
  );
  const [s, pick] = useState(sites[num("a", sites.length - 1)]),
    [b, pickB] = useState(
      sites[
        params.has("b") && num("b", sites.length - 1) !== sites.indexOf(s)
          ? num("b", sites.length - 1)
          : s === sites[7]
            ? 0
            : 7
      ],
    );
  const [mode, setMode] = useState(num("m", 4)),
    [fast, setFast] = useState(!!num("f", 1)),
    [day, setDay] = useState(num("d", 30, 1)),
    [filter, select] = useState(-1);
  const [q, type] = useState(""),
    [open, toggle] = useState(false),
    [msg, notify] = useState(""),
    [help, explain] = useState(false),
    [copied, copy] = useState(false);
  const searchMessage = msg === noAddressMatch || msg === lookupUnavailable;
  const home = view === "home",
    compare = view === "compare";
  const [retry, tryAgain] = useState(0);
  const [world, setWorld] = useState<Site[]>([]);
  useEffect(() => {
    fetch("./cities.json")
      .then((r) => r.json())
      .then((rows) =>
        setWorld(
          rows.map(
            ([name, city, lat, lon]: [string, string, number, number]) => ({
              name,
              city,
              lat,
              lon,
            }),
          ),
        ),
      )
      .catch(() =>
        notify(
          "We couldn’t load city suggestions. Try a street address or coordinates.",
        ),
      );
  }, []);
  const first = useCoverage(s, ranges[mode], data, !home, retry);
  const second = useCoverage(b, ranges[mode], data, compare, retry);

  const a = useMemo(
    () => analyze(s, first.rows, mode, day, fast),
    [s, first.rows, mode, day, fast],
  );
  const other = useMemo(
    () => analyze(b, second.rows, mode, day, fast),
    [b, second.rows, mode, day, fast],
  );
  const firstIssue =
    first.status || (data.length && !a.nearby.length ? "empty" : "");
  const status =
    firstIssue ||
    (compare
      ? second.status || (data.length && !other.nearby.length ? "empty" : "")
      : "");
  const context = firstIssue ? s : b;
  const partial = firstIssue ? a : other;
  const issue = placeMessage(status);
  const [recent, remember] = useState<Site[]>([]);
  const choices = [...sites, ...recent];
  const coordinate = useMemo(() => coordinateSearch(q), [q]);
  const options = useMemo(() => {
    if (coordinate) return typeof coordinate === "string" ? [] : [coordinate];
    const query = q.trim().toLowerCase();
    const list = sites.filter((t) =>
      (t.name + " " + t.city)
        .toLowerCase()
        .replaceAll(",", "")
        .includes(query.replaceAll(",", "")),
    );
    if (query.length >= 2) {
      const term = query.replaceAll(",", "");
      const matches = world.filter((t) =>
        (t.name + " " + t.city)
          .toLowerCase()
          .replaceAll(",", "")
          .startsWith(term),
      );
      const exact = matches.filter((t) => t.name.toLowerCase() === term);
      list.push(...exact.slice(0, 4));
      list.push(...matches.filter((t) => !exact.includes(t)).slice(0, 5));
    }
    if (query.length > 2)
      for (const [lat, lon, name, cat, addr] of data) {
        if (cat === "-1" || !(name + " " + addr).toLowerCase().includes(query))
          continue;
        list.push({
          name: name || addr,
          city: lat < 35 ? "Thousand Oaks area, CA" : cities[lat > 36 ? 0 : 1],
          lat,
          lon,
        });
        if (list.length >= 10) break;
      }
    return list;
  }, [q, data, world, coordinate]);
  const [addresses, setAddresses] = useState<Site[]>([]);
  const [busy, setBusy] = useState("");
  const request = React.useRef<AbortController | null>(null);
  function cancelLookup() {
    request.current?.abort();
    request.current = null;
    window.clearTimeout(timer.current);
    setHighlight(-1);
    setAddresses([]);
    setBusy("");
    notify("");
  }
  const term = q.trim();
  const remote = term.length >= 3 && !coordinate && home;
  const numbered = /^\d/.test(term) && !coordinate;
  const suggestions = numbered
    ? [...addresses, ...options]
    : [...options.slice(0, 4), ...addresses, ...options.slice(4)];
  const [highlight, setHighlight] = useState(-1);
  const timer = React.useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!open || !remote) return;
    timer.current = window.setTimeout(() => void lookup(), 400);
    return () => window.clearTimeout(timer.current);
  }, [q, open, remote]);
  async function lookup() {
    window.clearTimeout(timer.current);
    if (!remote || busy) return;
    request.current?.abort();
    notify("");
    const controller = new AbortController();
    request.current = controller;
    setBusy("Searching…");
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const found = await searchAddress(q.trim(), controller.signal);
      if (request.current !== controller) return;
      setHighlight(-1);
      if (/^\d{5}$/.test(q.trim()))
        found.sort(
          (a, b) =>
            Number(/\bUS$/i.test(b.city)) - Number(/\bUS$/i.test(a.city)),
        );
      setAddresses(found);
      if (!found.length && !options.length) notify(noAddressMatch);
    } catch {
      if (request.current === controller && !options.length)
        notify(lookupUnavailable);
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) setBusy("");
    }
  }
  // Keep location coordinates in memory. Browser history holds only an index.
  const entries = React.useRef(
    new Map<
      number,
      {
        view: string;
        s: Site;
        b: Site;
        mode: number;
        fast: boolean;
        day: number;
        filter: number;
      }
    >(),
  );
  useEffect(() => {
    history.replaceState({ screen: 0 }, "");
    const restore = (event: PopStateEvent) => {
      const entry = entries.current.get(event.state?.screen);
      if (!entry) return;
      cancelLookup();
      chooseRun(false);
      setManualCopy("");
      show(entry.view === "game" && !readRun() ? "home" : entry.view);
      pick(entry.s);
      pickB(entry.b);
      setMode(entry.mode);
      setFast(entry.fast);
      setDay(entry.day);
      select(entry.filter);
      explain(false);
      toggle(false);
      notify("");
      type("");
      scrollTo(0, 0);
    };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  useEffect(() => {
    entries.current.set(history.state.screen, {
      view,
      s,
      b,
      mode,
      fast,
      day,
      filter,
    });
  }, [view, s, b, mode, fast, day, filter]);
  function submitSearch() {
    if (busy === "Locating…") return;
    if (open && highlight >= 0 && suggestions[highlight])
      return go(suggestions[highlight]);
    if (
      numbered &&
      addresses.length === 1 &&
      term.toLowerCase() === addresses[0].name.toLowerCase()
    )
      return go(addresses[0]);
    if (numbered || !suggestions.length) {
      toggle(true);
      if (open && !addresses.length) void lookup();
    } else go(suggestions[0]);
  }
  function go(t: Site) {
    if (!sites.includes(t))
      remember((prev) => [t, ...prev.filter((x) => x !== t)].slice(0, 12));
    pick(t);
    if (samePin(t, b))
      pickB(!samePin(t, s) ? s : samePin(t, sites[0]) ? sites[7] : sites[0]);
    navigate("report");
  }
  async function locate() {
    cancelLookup();
    toggle(false);
    const policy = (
      document as Document & {
        featurePolicy?: { allowsFeature: (feature: string) => boolean };
      }
    ).featurePolicy;
    if (
      !window.isSecureContext ||
      !navigator.geolocation ||
      policy?.allowsFeature("geolocation") === false
    )
      return notify(
        "This view blocks location. Open this page in your phone’s browser or enter a street address.",
      );
    const current = new AbortController();
    request.current = current;
    setBusy("Locating…");
    try {
      const place = await getLocation(navigator.geolocation);
      if (request.current !== current) return;
      if (Math.abs(place.lat) > 80) return notify("Outside map coverage.");
      go(place);
    } catch (e) {
      if (request.current === current)
        notify(e instanceof Error ? e.message : "Try an address instead.");
    } finally {
      if (request.current === current) setBusy("");
    }
  }
  function navigate(v: string) {
    cancelLookup();
    chooseRun(false);
    show(v);
    toggle(false);
    select(-1);
    type("");
    notify("");
    if (view !== v || v === "report") {
      history.pushState(
        { screen: history.state.screen + 1 },
        "",
        location.pathname,
      );
    }
    scrollTo(0, 0);
  }
  async function share() {
    const text = [
      shareName(s),
      a.score + "/100",
      compare ? shareName(b) + " " + other.score + "/100" : "",
      modes[mode],
      "Day " + day,
      fast ? "Fast infected" : "Classic zombies",
    ]
      .filter(Boolean)
      .join(" · ");
    const link =
      location.origin +
      location.pathname +
      (sites.includes(s) && (!compare || sites.includes(b))
        ? "#a=" +
          sites.indexOf(s) +
          (compare ? "&b=" + sites.indexOf(b) : "") +
          "&m=" +
          mode +
          "&d=" +
          day +
          "&f=" +
          Number(fast)
        : "");
    try {
      await navigator.clipboard.writeText(
        "Apocalypse Score — " + text + "\n" + link,
      );
      copy(true);
      setTimeout(() => copy(false), 2200);
    } catch {
      setManualCopy("Apocalypse Score — " + text + "\n" + link);
    }
  }
  const controls = (
    <div className="controls">
      <label>
        <select
          aria-label="Travel mode"
          value={mode}
          onChange={(e) => {
            setMode(+e.target.value);
            select(-1);
          }}
        >
          {modes.map((m, i) => (
            <option key={m} value={i}>
              {m}
            </option>
          ))}
        </select>
        <ChevronDown />
      </label>
      <label>
        <select
          aria-label="Outbreak"
          value={Number(fast)}
          onChange={(e) => setFast(!!+e.target.value)}
        >
          <option value="0">Classic zombies</option>
          <option value="1">Fast infected</option>
        </select>
        <ChevronDown />
      </label>
      <label className="day">
        Start day {day}
        <input
          aria-label="Starting day of outbreak"
          type="range"
          min="1"
          max="30"
          value={day}
          onChange={(e) => setDay(+e.target.value)}
        />
      </label>
    </div>
  );
  const sameRun =
    saved &&
    saved.origin.lat === s.lat &&
    saved.origin.lon === s.lon &&
    saved.game.mode === mode &&
    saved.game.fast === fast &&
    saved.game.day === day;
  const active = saved && outcome(saved.game) === "playing";
  function resume(fresh = false) {
    if (!saved) return;
    pick(
      sites.find(
        (t) => t.lat === saved.origin.lat && t.lon === saved.origin.lon,
      ) ?? saved.origin,
    );
    if (fresh) {
      const initial = { ...saved.initial, seed: Math.floor(Math.random() * 4294967296) };
      save({ ...saved, game: initial, initial });
    }
    setMode(saved.game.mode);
    setFast(saved.game.fast);
    setDay(saved.game.day);
    navigate("game");
  }
  function play() {
    if (sameRun && active) return resume();
    if (active) return chooseRun("new");
    startNew();
  }
  function startNew() {
    const game = startRun(s, a, mode, day, fast);
    save({ game, initial: game, origin: s });
    navigate("game");
  }
  const lowest = a.raw.indexOf(Math.min(...a.raw)),
    best = a.raw.indexOf(Math.max(...a.raw));
  return (
    <>
      {view !== "game" && (
        <header>
          <button className="brand" onClick={() => navigate("home")}>
            <svg
              viewBox="0 0 60 60"
              width="49"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
            >
              <circle cx="30" cy="30" r="23" strokeDasharray="33 3" />
              <path d="M30 0v12m0 36v12M0 30h12m36 0h12" />
              <path
                fill="currentColor"
                stroke="none"
                d="M10 40L34 11 22 31ZM15 49L29 26 47 9 32 32ZM26 49L38 29 50 19 37 39Z"
              />
            </svg>
            Apocalypse Score
          </button>
          <nav>
            <button
              className={compare ? "" : "active"}
              onClick={() => navigate("home")}
            >
              Analyze
            </button>
            <button
              className={compare ? "active" : ""}
              onClick={() => navigate("compare")}
            >
              Compare
            </button>
            <button onClick={() => explain(true)}>How it works</button>
          </nav>
        </header>
      )}
      {home ? (
        <main className="hero" onClick={() => toggle(false)}>
          <section>
            <div className="eyebrow">
              <LocateFixed /> Zombie outbreak simulator
            </div>
            <h1>
              Would you
              <br />
              <em>survive?</em>
            </h1>
            <p>See how your neighborhood stacks up in a zombie apocalypse.</p>
            <form
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => {
                e.preventDefault();
                submitSearch();
              }}
            >
              <MapPin />
              <input
                aria-label="Search"
                role="combobox"
                aria-expanded={open}
                aria-autocomplete="list"
                aria-controls="results"
                aria-activedescendant={
                  open && highlight >= 0 ? "match-" + highlight : undefined
                }
                placeholder="Street, city, ZIP or coordinates"
                autoComplete="off"
                value={q}
                onFocus={() => toggle(true)}
                onChange={(e) => {
                  cancelLookup();
                  type(e.target.value);
                  toggle(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    submitSearch();
                    return;
                  }
                  if (e.key === "Escape") {
                    toggle(false);
                    setHighlight(-1);
                  }
                  if (
                    (e.key === "ArrowDown" || e.key === "ArrowUp") &&
                    suggestions.length
                  ) {
                    e.preventDefault();
                    toggle(true);
                    const next =
                      e.key === "ArrowDown"
                        ? (highlight + 1) % suggestions.length
                        : highlight <= 0
                          ? suggestions.length - 1
                          : highlight - 1;
                    setHighlight(next);
                    document
                      .getElementById("match-" + next)
                      ?.scrollIntoView({ block: "nearest" });
                  }
                }}
              />
              <button
                type="button"
                className="lime"
                onClick={submitSearch}
                disabled={busy === "Locating…"}
              >
                {numbered && highlight < 0 ? "Search" : "Analyze"}{" "}
                <ArrowRight />
              </button>
              {open && (
                <div className="choices" id="results" role="listbox">
                  {suggestions.map((t, i) => (
                    <button
                      type="button"
                      role="option"
                      aria-selected={highlight === i}
                      id={"match-" + i}
                      key={i}
                      onClick={() => go(t)}
                    >
                      {t.name}
                      <small>{t.city}</small>
                    </button>
                  ))}
                  {(!suggestions.length || busy === "Searching…") && (
                    <p role="status">
                      {busy ||
                        msg ||
                        (typeof coordinate === "string"
                          ? coordinate
                          : remote
                            ? "Looking for addresses…"
                            : "Type at least three characters to find addresses.")}
                    </p>
                  )}
                </div>
              )}
            </form>
            <div className="quick">
              <button onClick={locate} disabled={busy === "Locating…"}>
                <LocateFixed />{" "}
                {busy === "Locating…" ? busy : "Use my location"}
              </button>
              <button disabled={!world.length}
                onClick={() => {
                  // GeoNames is sorted by population. Skip the last pin.
                  const pool = world.slice(0, 1000).filter(t => !samePin(t, s));
                  if (pool.length) go(pool[Math.floor(Math.random() * pool.length)]);
                }}
              >
                <Shuffle /> Surprise me
              </button>
            </div>
            {saved && (
              <div className="saveActions">
                {active && (
                  <button className="resumeRun" onClick={() => resume()}>
                    <Play size={17} />
                    Resume Dead Zone · Night {saved.game.night}
                  </button>
                )}
                <button className="homeNew" onClick={() => chooseRun("new")}>
                  New simulation
                </button>
                <button className="deleteRun" onClick={() => chooseRun("delete")}>
                  Delete simulation
                </button>
              </div>
            )}
            <small role="status">
              {open && searchMessage
                ? null
                : msg || "Address suggestions via county maps & Photon"}
            </small>
            {msg && !searchMessage && (
              <a
                className="externalLink"
                href={location.origin + location.pathname}
                target="_blank"
                rel="noopener"
              >
                Open in a new tab ↗
              </a>
            )}
          </section>
          <div className="tag">
            <MapPin size={16} />
            San Francisco, CA
          </div>
        </main>
      ) : view === "game" && saved ? (
        <Simulation
          key={round}
          game={saved.game}
          world={world}
          data={data}
          update={(game) => save({ ...saved, game })}
          exit={() => {
            pick(sameRun ? s : saved.origin);
            setMode(saved.game.mode);
            setDay(saved.game.day);
            setFast(saved.game.fast);
            navigate("report");
          }}
          restart={() => {
            const initial = {
              ...saved.initial,
              endless: !!saved.game.endless,
              seed: Math.floor(Math.random() * 4294967296),
            };
            save({ ...saved, initial, game: initial });
            nextRound(round + 1);
          }}
        />
      ) : error ? (
        <p>
          We couldn’t load the saved city data. Try again in a moment.{" "}
          <button
            onClick={() => {
              fail(false);
              reload(attempt + 1);
            }}
          >
            Retry
          </button>
        </p>
      ) : status ? (
        <section className="loading">
          <button className="backSearch" onClick={() => navigate("home")}>
            <ArrowLeft />
            Back to search
          </button>
          <h2>
            {context.name} · {context.city}
          </h2>
          {controls}
          <div className="pendingMap">
            <MapView
              s={context}
              a={partial}
              onPick={(lat, lon) =>
                (firstIssue ? pick : pickB)({
                  lat,
                  lon,
                  name: "Map pin",
                  city: "Custom location",
                })
              }
            />
          </div>
          <p role="status">{issue || "Loading nearby places · " + status}</p>
          {issue && status !== "wide" && status !== "empty" && (
            <>
              <p>
                {partial.nearby.length
                  ? "Showing only the places we could load. "
                  : ""}
                We need the full area to calculate a score.
              </p>
              <button className="lime" onClick={() => tryAgain(retry + 1)}>
                Retry place data
              </button>
            </>
          )}
          <p>Tap the map to move your pin.</p>
        </section>
      ) : !data.length ? (
        <p>Loading city data…</p>
      ) : (
        <main className="report">
          <div className="heading">
            <button className="backSearch" onClick={() => navigate("home")}>
              <ArrowLeft size={19} /> Back to search
            </button>
            {compare ? (
              <h2>Compare locations</h2>
            ) : (
              <h2 className="title">
                <MapPin />
                {s.name}, {s.city}
              </h2>
            )}
            {!compare && (
              <>
                <button className="lime playRun" onClick={play}>
                  <Play size={19} />
                  {sameRun && active ? "Resume simulation" : "Play simulation"}
                </button>
                {sameRun && active && (
                  <button className="line newRun" onClick={() => chooseRun("new")}>
                    New simulation
                  </button>
                )}
                <button className="line" onClick={() => navigate("compare")}>
                  <ArrowLeftRight /> Compare
                </button>
              </>
            )}
            <button className={compare ? "lime" : "line"} onClick={share}>
              {copied ? <Check /> : <Share2 />}
              {copied ? "Copied" : "Share"}
            </button>
          </div>
          {compare ? (
            <section className="comparison">
              {controls}
              <div className="pair">
                {[s, b].map((t, i) => {
                  const result = i ? other : a;
                  return (
                    <div className="city" key={i}>
                      <MapView mini s={t} a={result} />
                      <article>
                        <label>
                          <select
                            aria-label={"Location " + (i + 1)}
                            value={choices.indexOf(t)}
                            onChange={(e) => {
                              (i ? pickB : pick)(choices[+e.target.value]);
                            }}
                          >
                            {!choices.includes(t) && (
                              <option value="-1">{t.name}</option>
                            )}
                            {choices.map((v, j) => (
                              <option
                                key={j}
                                disabled={samePin(v, i ? s : b)}
                                value={j}
                              >
                                {v.name} · {v.city}
                              </option>
                            ))}
                          </select>
                          <ChevronDown />
                        </label>
                        <small>{t.city}</small>
                        <button
                          onClick={() => go(t)}
                          style={{ color: color(result.score) }}
                        >
                          {result.score}
                          <sub>/100</sub>
                          <ChevronRight />
                        </button>
                        {result.car && <small>On foot {result.walk}</small>}
                      </article>
                    </div>
                  );
                })}
              </div>
              {a.raw.map((v, i) => (
                <div className="versus" key={i}>
                  {[v, other.raw[i]].map((n, j) => (
                    <div
                      key={j}
                      style={{
                        color:
                          n === Math.max(v, other.raw[i])
                            ? "var(--lime)"
                            : "#b6bcb4",
                      }}
                    >
                      {n}
                      <div className="track">
                        <i style={{ width: n + "%" }} />
                      </div>
                    </div>
                  ))}
                  <span>{categories[i]}</span>
                </div>
              ))}
              <h3>
                <Flag />
                {a.score === other.score
                  ? "Both locations scored " + a.score + "/100"
                  : (a.score > other.score ? s : b).name +
                    " leads by " +
                    Math.abs(a.score - other.score) +
                    (Math.abs(a.score - other.score) === 1
                      ? " point"
                      : " points")}
              </h3>
            </section>
          ) : (
            <section className="split">
              <aside>
                <small>Survival score</small>
                <div className="total" style={{ color: color(a.score) }}>
                  {a.score}
                  <sub>/100</sub>
                  <strong>
                    {a.score >= 70
                      ? "Resilient"
                      : a.score >= 45
                        ? "At risk"
                        : "Critical"}
                  </strong>
                </div>
                <p>
                  {best === lowest ? (
                    "All categories scored equally."
                  ) : (
                    <>
                      Highest score · {categories[best]}
                      <br />
                      Lowest score · {categories[lowest]}
                    </>
                  )}
                </p>
                {a.car && (
                  <div className="fuel">
                    <b>Without a car · {a.walk}/100</b>
                    <br />
                    {a.groups[5].length} mapped fuel{" "}
                    {a.groups[5].length === 1 ? "stop" : "stops"} · Driving adds{" "}
                    {a.score - a.walk}{" "}
                    {a.score - a.walk === 1 ? "point" : "points"}.
                  </div>
                )}
                <small className="break">Score breakdown</small>
                {a.raw.map((v, i) => {
                  const Icon = icons[i];
                  return (
                    <React.Fragment key={i}>
                      <button
                        className={"metric " + (filter === i ? "selected" : "")}
                        aria-pressed={filter === i}
                        onClick={() => select(filter === i ? -1 : i)}
                      >
                        <Icon />
                        <div>
                          {categories[i]}
                          <div className="track">
                            <i style={{ width: v + "%", color: color(v) }} />
                          </div>
                        </div>
                        <b>{v}</b>
                      </button>
                      {filter === i && (
                        <div className="detail">
                          {examples[i]} ·{" "}
                          {i === 3 ? a.pressure : a.groups[i].length}
                          {i !== 3 &&
                            a.groups[i].slice(0, 3).map(({ p, d }, j) => (
                              <div key={j}>
                                {p[2] || p[4] || "Unnamed"} · {d.toFixed(2)} mi
                              </div>
                            ))}
                        </div>
                      )}
                    </React.Fragment>
                  );
                })}
              </aside>
              <div className="stage">
                {controls}
                <Nearby
                  key={[s.lat, s.lon, mode, day, fast].join("/")}
                  s={s}
                  data={data}
                  a={a}
                  mode={mode}
                  day={day}
                  fast={fast}
                  filter={filter}
                  onSelect={go}
                  onCompare={(t) => {
                    remember((prev) =>
                      [t, ...prev.filter((x) => x !== t)].slice(0, 12),
                    );
                    pickB(t);
                    navigate("compare");
                  }}
                />
              </div>
            </section>
          )}
        </main>
      )}
      <footer>
        <button onClick={() => explain(true)}>
          Data © Overture Maps Foundation
        </button>
        <span>Fictional survival simulation</span>
      </footer>
      {choosingRun && saved && (
        <dialog
          className="runChoice"
          aria-labelledby="runChoiceTitle"
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onCancel={() => chooseRun(false)}
        >
          <h2 id="runChoiceTitle">
            {choosingRun === "delete" ? "Delete simulation?" : "Start a new run?"}
          </h2>
          {choosingRun === "delete" ? (
            <p>This will erase your saved simulation from this tab. You can’t undo this.</p>
          ) : (
          <p>
            Starting a new run at <strong>{home ? saved.origin.name : s.name}</strong>{" "}
            with the {modes[home ? saved.game.mode : mode]} setting will replace your saved run.
          </p>)}
          <div className="savedRun">
            <small>Saved run · Night {saved.game.night}</small>
            <strong>{saved.origin.name}</strong>
            <span>
              {modes[saved.game.mode]} · {saved.game.health} HP ·{" "}
              {saved.game.endless ? "Endless" : "Seven nights"}
            </span>
          </div>
          {choosingRun === "delete" ? (
            <button className="line deleteRun" onClick={() => {
              try {
                sessionStorage.removeItem(saveKey);
              } catch {
                notify("Couldn’t clear the saved run. Check browser storage settings.");
                chooseRun(false);
                return;
              }
              save(null);
              chooseRun(false);
            }}>Delete saved run</button>
          ) : <>
          <button className="lime" onClick={() => home ? resume(true) : startNew()}>
            <Play size={18} />
            Start new run
          </button>
          {active && (
            <button className="line" onClick={() => resume()}>
              Resume saved run
            </button>
          )}
          </>}
          <button onClick={() => chooseRun(false)}>Cancel</button>
        </dialog>
      )}
      {manualCopy && (
        <dialog
          className="runChoice"
          aria-label="Share result"
          onCancel={() => setManualCopy("")}
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
        >
          <h2>Share result</h2>
          <p>
            Automatic copying is unavailable. Select and copy your result below.
          </p>
          <textarea
            aria-label="Result to copy"
            readOnly
            rows={6}
            value={manualCopy}
            onFocus={(e) => e.currentTarget.select()}
            style={{ width: "100%", fontSize: 16 }}
          />
          <button className="line" onClick={() => setManualCopy("")}>
            Close
          </button>
        </dialog>
      )}
      {help && (
        <dialog
          open
          ref={(el) => el?.focus()}
          tabIndex={-1}
          onKeyDown={(e) => {
            if (e.key === "Escape") explain(false);
          }}
        >
          <button onClick={() => explain(false)} aria-label="Close">
            <X />
          </button>
          <h2>How it works</h2>
          <p>
            Enter an address with city and postal code, then select a match.
            Search a city worldwide, paste latitude and longitude, or choose a
            mapped business around San Francisco, Charlotte or Thousand Oaks.
            Tap the map to rescore another point. Recent locations appear in
            Compare. Select a score row to isolate its markers. Zoom in to
            separate nearby places. Compare two areas under the same conditions.
          </p>
          <p>
            Find the best score nearby checks unique coordinates of named
            resource locations within the radius. Choose a radius between 0.5
            and 5 miles. It keeps your travel mode, outbreak and day fixed. The
            nearest location wins a tie. The flag marks a landmark for the
            surrounding area. It does not indicate available housing or a safe
            destination.
          </p>
          <p>
            Travel times use straight-line circles at 3, 10 or 18 mph. They
            ignore roads, water and traffic. Map coverage varies. Sparse areas
            can have incomplete scores.
          </p>
          <p>
            Each resource uses the 12 closest matching sites, with diminishing
            returns and more weight for nearby stops. Lodging and community
            centers represent potential shelter. Business density within 0.45
            miles reduces infection avoidance. Hexagons show local business
            density.
          </p>
          <p>
            Classic weights for food, medicine, equipment, avoidance and shelter
            are 25 / 20 / 15 / 22 / 18%. Fast infected changes them to 20 / 14 /
            10 / 40 / 16% and increases density risk.
          </p>
          <p>
            Start day sets how far into the outbreak you begin. Choose seven
            nights or endless mode before your first turn. Later starts reduce
            fictional supplies. Fuel depletes fastest. A fuel score of 60
            unlocks 60% of the difference between a 15-minute walk and full
            driving access. No real fuel levels or safety conditions are known.
          </p>
          <p>
            Choose Play simulation on a report. In endless mode, Scout nearby
            works once per camp. All discovered stops stay available under Move
            camp. Nearby places become camps with fictional supplies. Moving
            takes a turn and clears the buildup of infected. In Endless, ride a bike
            or spend fuel to explore farther. Build six cover to lay low once
            per camp and heal without a kit. This tab saves one
            run, including the starting coordinates, when browser storage is
            available.
          </p>
          <p>
            Preset report links include the selected neighborhoods and settings.
            Custom reports share a text summary without coordinates. Map tiles
            from OpenFreeMap and data requests to Overture reveal the viewed
            area. For supported Ventura County addresses, the app requests
            street candidates from Ventura County GIS and checks the house
            number and ZIP locally. Otherwise, once you pause after typing three
            characters, search text is sent to Mecklenburg County Master Address
            Points, then to Photon (OpenStreetMap) if needed. Coordinate pairs
            are handled locally. Address matches and GPS names are hidden in
            shared results. City search uses{" "}
            <a href="https://www.geonames.org/">GeoNames</a> cities15000,
            adapted under{" "}
            <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
            .
          </p>
          <small>
            Overture Places · Dec 16, 2026 ·{" "}
            <a href="./LICENSE.txt" target="_blank">
              CDLA Permissive 2.0
            </a>
          </small>
        </dialog>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
