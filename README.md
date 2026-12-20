# Apocalypse Score

How much would losing your car change your neighborhood’s chances in a zombie outbreak?

I wanted to make the tradeoff between dense commercial areas and isolated neighborhoods tangible. Try Belmont in Charlotte and the Mission District in San Francisco. Compare a walk with a drive, then move from day 1 to day 30.

## Run locally

Use Node 24 and npm. Run `npm ci`, then `npm run dev`. Run `npm test` for score invariants, `npx tsc` for type checking and `npm run build` to create dist. The app uses React, TypeScript, Leaflet and custom Canvas rendering of OpenFreeMap vector tiles. Snapshots around Charlotte, San Francisco and Thousand Oaks are bundled. The basemap and additional areas require internet access. No API key is required.

## Data

Overture Maps Foundation Places, release 2026-12-16.0, CDLA Permissive 2.0. See public/LICENSE.txt. The browser uses only coordinates for uncategorized places. Named resource rows retain the address for searching. Outside the bundled rectangles, coverage.ts requests zoom 14 vector tiles with HTTP range reads and caches decoded rows in memory. The browser requests up to 160 tiles per area, five at a time. Failed archive requests fall back to the same release on Overture’s S3 host. Missing tiles in a readable archive mean no records. Failed requests leave coverage unknown. The map retains the selected pin and any available places, and scoring waits for full coverage. The app distinguishes HTTP errors, timeouts, browser-reported offline status and unreadable responses. A generic fetch failure can also mean the browser blocked a request, so it does not identify the cause. Avoid extreme latitudes and the date line. Tile requests disclose the viewed region. Belmont, NC and the Belmont neighborhood in Charlotte have separate entries.

To regenerate with Python 3.12, install dependencies with `pip install -r requirements.txt`, then run `python extract.py` and `python classify.py` in order. The first script uses range requests for zoom 14 PMTiles from public S3. The second groups place taxonomy entries into five resource types and removes identical output rows. The upstream release can expire. To refresh, update the release in extract.py and placeSource.ts and clear the local .cache folder before extracting again.

## Design choices

Model logic lives in model.ts. The app scores straight-line catchments for fast, repeatable comparisons. It cannot detect blocked crossings, actual inventories or traffic. The 12 closest matches have exponentially declining value. Crowded business clusters raise fictional exposure, even when a vehicle makes a larger region accessible. The fuel score interpolates between walking and full vehicle access. Supply decay rates and weights are game assumptions. No live outbreak or emergency guidance is implied.

I kept travel distances straight-line so comparisons and turns stay fast. Preset links encode area IDs and settings. Custom location sharing omits coordinates. Tile requests disclose the viewed map area to OpenFreeMap and Overture.

City lookup uses a local index adapted from GeoNames cities15000 (https://www.geonames.org/, CC BY 4.0, https://creativecommons.org/licenses/by/4.0/). Run `python cities.py` to rebuild. Coordinates and map clicks support places absent from the index.

Address suggestions run after 400 ms of inactivity for queries of three or more characters. For supported Ventura County queries that contain the locality or ZIP, the browser requests a street prefix from Ventura County GIS Master Address Points and checks the house number and ZIP locally. Otherwise Mecklenburg County Master Address Points is searched first for local fragments. Unmatched searches use Photon (OpenStreetMap). Editing a query cancels outstanding work. Coordinate pairs are parsed locally. Select a match to run the same Overture model at those coordinates. The geocoder may lack a building or return alternatives, so a numbered query must match the building number and the user confirms the street. Share text redacts geocoded and device locations. GPS requires a secure context and browser permission. After a precise fix fails or times out, the app accepts a less precise fix up to five minutes old. The public map and geocoding endpoints are for light demo use and may be unavailable or throttled.

## Nearby search

From a report, open Find the best score nearby and choose 0.5 to 5 miles. The search ranks unique locations of named resource businesses and facilities in the selected circle. The area around a landmark is the candidate, with no claim about occupancy, housing, real safety or walkable routes. Ties favor staying and then shorter straight-line distance.

The browser expands the data request by the travel distance so a candidate near the edge can still access resources outside the search area. It reuses the local extract tiles and caps new requests at 360 tiles per scan. If the extract bounds change, update the tile ranges in coverage.ts. A worker runs the report scoring function with the same day, transport and outbreak settings. A spatial index limits the business-density calculation to adjacent cells. Tests check that the optimized results agree with scoring each location individually.

## Deploy on GitHub Pages

1. Create an empty GitHub repository named `apocalypse-score` and push this folder's contents to `main`. Include the hidden `.github` directory. Keep `package.json` at the repository root.
2. In the repository, open Settings → Pages and choose GitHub Actions as the source.
3. Open Actions → Deploy Apocalypse Score → Run workflow. Subsequent pushes to `main` deploy automatically. The workflow installs dependencies with Node 24, checks TypeScript, tests the scoring model, builds the app and publishes only `dist`.
4. Use the URL in the deployment summary. A normal project site lives at `https://USERNAME.github.io/apocalypse-score/`. Test the link while signed out before sharing.

The build uses relative asset paths to support a project subdirectory. No server or API secrets are required. This app has no built-in access control. Use public examples when demonstrating the search. A public Pages site is visible to anyone with the link.

## Dead Zone

After analyzing a pin, choose Play simulation. Survive seven nights by spending one action each day to scavenge, barricade, heal, wait or move. Each night consumes one ration or costs 24 HP. The start day sets outbreak age, not the length of the run. You start with three rations and need four more to eat every night. Staying adds 3 damage per night in Classic and 4 with fast infected, so a depleted camp with good cover can still become a liability.

The initial board uses up to six named Overture resource locations from the original search area, favoring different categories and spacing. Seven-night mode keeps this board fixed to make the choices readable on phones. Sparse locations can have fewer options or no destinations. Local business density affects danger. Category affects loot and cover, and the starting pin uses the report’s food and shelter scores. Later starts (day 15 onward) have less food. Travel mode affects the search area and HP cost per mile. Fuel influences the driving report only. Supplies, infection, defenses and costs are fictional. Some settings may be unwinnable.

The turn preview and commit use the same immutable transition in survival.ts. One run including precise coordinates is saved in sessionStorage when available. Private address labels are omitted. Runs do not sync across devices.


### Encounters and endless mode

Every other night, an optional trade resolves before the selected action. A random seed saved with the run keeps offers consistent through previews and reloads. Each resource type has a one-time scavenging bonus, such as extra rations at groceries or first aid at medical sites.

Choose Endless before the first turn or continue after surviving seven nights. Scout nearby searches within the travel radius around the current camp for up to six new mapped stops per scan. Each camp allows one free scan per run, even if the scan finds nothing. The map and Move camp list retain all discovered stops. Returning preserves loot depletion, cover and scouting history. Moving extends the search area. No night limit applies, but local supplies and map coverage are finite. The last 100 turns appear in the field log.
