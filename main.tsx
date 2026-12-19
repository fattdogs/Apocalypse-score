import { Nearby } from "./nearby.tsx";
import { getLocation, searchAddress, shareName } from "./location.ts";
import React, { useState, useMemo, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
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

function App() {
  const [data, setData] = useState<Place[]>([]),
    [error, fail] = useState(false);
  useEffect(() => {
    Promise.all(
      ["sf", "clt"].map((k) => fetch("./" + k + ".json").then((r) => r.json())),
    )
      .then((d) => setData(d.flat()))
      .catch(() => fail(true));
  }, []);
  const [view, show] = useState(
    params.has("b") ? "compare" : params.has("a") ? "report" : "home",
  );
  const [s, pick] = useState(sites[num("a", sites.length - 1)]),
    [b, pickB] = useState(
      sites[params.has("b") ? num("b", sites.length - 1) : 7],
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
      .catch(() => notify("City index unavailable. Try coordinates."));
  }, []);
  const first = useCoverage(s, ranges[mode], data, !home, retry);
  const second = useCoverage(b, ranges[mode], data, compare, retry);
  const status = first.status || second.status;
  const a = useMemo(
    () => analyze(s, first.rows, mode, day, fast),
    [s, first.rows, mode, day, fast],
  );
  const other = useMemo(
    () => analyze(b, second.rows, mode, day, fast),
    [b, second.rows, mode, day, fast],
  );
  const [recent, remember] = useState<Site[]>([]);
  const choices = [...sites, ...recent];
  const options = useMemo(() => {
    const query = q.trim().toLowerCase();
    const list = sites.filter((t) =>
      (t.name + " " + t.city)
        .toLowerCase()
        .replaceAll(",", "")
        .includes(query.replaceAll(",", "")),
    );
    const coords = query.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    if (coords && Math.abs(+coords[1]) <= 80 && Math.abs(+coords[2]) < 180)
      return [
        {
          name: "Map pin",
          city: "Custom location",
          lat: +coords[1],
          lon: +coords[2],
        },
      ];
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
          city: cities[lat > 36 ? 0 : 1],
          lat,
          lon,
        });
        if (list.length >= 10) break;
      }
    return list;
  }, [q, data, world]);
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
  const coordinateInput =
    /^[-+]?\d+(?:\.\d*)?\s*,\s*[-+\d.]*$/.test(term) || /^-?\d+\./.test(term);
  const remote = term.length >= 3 && !coordinateInput && home;
  const numbered = /^\d/.test(term) && !coordinateInput;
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
      show(entry.view);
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
  function go(t: Site) {
    if (!sites.includes(t))
      remember((prev) => [t, ...prev.filter((x) => x !== t)].slice(0, 12));
    pick(t);
    if (t === b) pickB(t === sites[0] ? sites[7] : sites[0]);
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
      prompt("Copy your result", text + " " + link);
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
        Day {day}
        <input
          aria-label="Day of outbreak"
          type="range"
          min="1"
          max="30"
          value={day}
          onChange={(e) => setDay(+e.target.value)}
        />
      </label>
    </div>
  );
  const lowest = a.raw.indexOf(Math.min(...a.raw)),
    best = a.raw.indexOf(Math.max(...a.raw));
  return (
    <>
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
              <button className="lime" disabled={busy === "Locating…"}>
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
                        (remote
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
              <button
                onClick={() =>
                  go(sites[Math.floor(Math.random() * sites.length)])
                }
              >
                <Shuffle /> Surprise me
              </button>
            </div>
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
      ) : error ? (
        <p>
          Couldn’t load city data.{" "}
          <button onClick={() => location.reload()}>Retry</button>
        </p>
      ) : status ? (
        <section className="loading">
          <button className="backSearch" onClick={() => navigate("home")}>
            <ArrowLeft />
            Back to search
          </button>
          <h2>{first.status ? s.name : b.name}</h2>
          <p role="status">
            {status === "error"
              ? "Overture data could not load. Check your connection or retry."
              : status === "wide"
                ? "Area too wide at this latitude. Try walking."
                : status === "empty"
                  ? "No mapped places in these tiles. Try another location."
                  : "Loading Overture Places · " + status}
          </p>
          {status === "error" && (
            <button className="lime" onClick={() => tryAgain(retry + 1)}>
              Retry
            </button>
          )}
          {mode !== 0 && (
            <button
              className="line"
              onClick={() => {
                setMode(0);
                select(-1);
              }}
            >
              Use 15 min walk
            </button>
          )}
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
              <button className="line" onClick={() => navigate("compare")}>
                <ArrowLeftRight /> Compare
              </button>
            )}
            <button className="lime" onClick={share}>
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
                                disabled={v === (i ? s : b)}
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
                  ? "Dead heat"
                  : (a.score > other.score ? s : b).name +
                    " leads by " +
                    Math.abs(a.score - other.score) +
                    " points"}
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
                  {categories[best]} is your strongest category. Your weak spot
                  is {categories[lowest].toLowerCase()}.
                </p>
                {a.car && (
                  <div className="fuel">
                    <b>Without a car · {a.walk}/100</b>
                    <br />
                    {a.groups[5].length} mapped fuel listings ·{" "}
                    {a.score - a.walk} points depend on driving.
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
            mapped resource business in San Francisco or Charlotte. Tap the map
            to rescore another point. Recent locations appear in Compare. Select
            a score row to isolate its markers. Zoom in to separate nearby
            places. Compare two areas under the same conditions.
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
            Advance the day to deplete fictional supplies. Fuel depletes
            fastest. A fuel score of 60 unlocks 60% of the difference between a
            15-minute walk and full driving access. No real fuel levels or
            safety conditions are known.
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
