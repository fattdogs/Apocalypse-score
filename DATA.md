# Technical notes

## Run locally

Use Node 24 and npm. Run `npm ci`, then `npm run dev`. Run `npm test` for score invariants, `npm run typecheck` for type checking and `npm run build` to create dist. The app uses React, TypeScript, Leaflet and custom Canvas rendering of OpenFreeMap vector tiles. Snapshots around Charlotte, San Francisco and Thousand Oaks are bundled. The basemap and additional areas require internet access. No API key is required.

## Data

Overture Maps Foundation Places, release 2026-12-16.0, CDLA Permissive 2.0. See public/LICENSE.txt. The bundled snapshots retain only coordinates for uncategorized places. Live tiles also keep names for six game-only groups such as bakeries and schools. These groups do not count as score resources. Named resource rows retain the address for searching. Outside the bundled rectangles, coverage.ts requests zoom 14 vector tiles with HTTP range reads and caches decoded rows in memory. The browser requests up to 160 tiles per area, five at a time. Failed archive requests fall back to the same release on Overture’s S3 host. Missing tiles in a readable archive mean no records. Failed requests leave coverage unknown. The map retains the selected pin and any available places, and scoring waits for full coverage. The app distinguishes HTTP errors, timeouts, browser-reported offline status and unreadable responses. A generic fetch failure can also mean the browser blocked a request, so it does not identify the cause. Avoid extreme latitudes and the date line. Tile requests disclose the viewed region. Belmont, NC and the Belmont neighborhood in Charlotte have separate entries.

To regenerate with Python 3.12, install dependencies with `pip install -r requirements.txt`, then run `python extract.py` and `python classify.py` in order. The first script uses range requests for zoom 14 PMTiles from public S3. The second groups place taxonomy entries into five resource types and removes identical output rows. The upstream release can expire. To refresh, update the release in extract.py and placeSource.ts and clear the local .cache folder before extracting again.

## Design choices

Model logic lives in model.ts. The app scores straight-line catchments for fast, repeatable comparisons. It cannot detect blocked crossings, actual inventories or traffic. The 12 closest matches have exponentially declining value. Crowded business clusters raise fictional exposure, even when a vehicle makes a larger region accessible. The fuel score interpolates between walking and full vehicle access. Supply decay rates and weights are game assumptions. No live outbreak or emergency guidance is implied.

I kept travel distances straight-line so comparisons and turns stay fast. Preset links encode area IDs and settings. Custom location sharing omits coordinates. Tile requests disclose the viewed map area to OpenFreeMap and Overture.

City lookup uses a local index adapted from GeoNames cities15000 (https://www.geonames.org/, CC BY 4.0, https://creativecommons.org/licenses/by/4.0/). Run `python cities.py` to rebuild. Coordinates and map clicks support places absent from the index.

Address suggestions run after 400 ms of inactivity for queries of three or more characters. For supported Ventura County queries that contain the locality or ZIP, the browser requests a street prefix from Ventura County GIS Master Address Points and checks the house number and ZIP locally. Otherwise Mecklenburg County Master Address Points is searched first for local fragments. Unmatched searches use Photon (OpenStreetMap). Editing a query cancels outstanding work. Coordinate pairs are parsed locally. Select a match to run the same Overture model at those coordinates. The geocoder may lack a building or return alternatives, so a numbered query must match the building number and the user confirms the street. Share text redacts geocoded and device locations. GPS requires a secure context and browser permission. After a precise fix fails or times out, the app accepts a less precise fix up to five minutes old. The public map and geocoding endpoints are for light demo use and may be unavailable or throttled.

## Nearby search

From a report, open Find the best score nearby and choose 0.5 to 5 miles. The search ranks unique locations of named resource businesses and facilities in the selected circle. The area around a landmark is the candidate, with no claim about occupancy, housing, real safety or walkable routes. Ties favor staying and then shorter straight-line distance.

The browser expands the data request by the travel distance so a candidate near the edge can still access resources outside the search area. It reuses the local extract tiles and caps new requests at 360 tiles per scan. If the extract bounds change, update the tile ranges in coverage.ts. A worker runs the report scoring function with the same day, transport and outbreak settings. A spatial index limits the business-density calculation to adjacent cells. Tests check that the optimized results agree with scoring each location individually.

## Dead Zone

A run stores its seed, original board, visited camps and coordinates in session storage. The tab keeps one run. Its private starting address label is omitted. Deleting the run clears the saved copy. Older runs keep their discovered supplies and start with two fuel if they predate travel.

The forecast and the end-of-night button use the same transition in `survival.ts`. The seed and location determine supplies so checking a destination twice gives the same result. Scouting adds up to six stops once per camp. A trip searches within 1.5 miles of the chosen city center or compass target. Only the stop you travel to joins your permanent map. If the area fails to load, no turn or fuel is spent.

In Endless, walking reaches 1.5 miles and cycling reaches eight. A car uses one fuel per 12 miles, rounded up, with a 36-mile limit. You start with two fuel. Scavenge gas stations for more. At six cover, you can spend a turn laying low once per camp to clear the crowd buildup and recover up to 18 HP before the attack.
