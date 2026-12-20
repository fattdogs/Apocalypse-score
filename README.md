# Apocalypse Score

[Play Apocalypse Score](https://fattdogs.github.io/Apocalypse-score/)

Would you stay home or head across town in a zombie outbreak? Apocalypse Score turns the real places around you into a survival score and a seven-night game.

## Why I built it

I wanted to settle a question I’d actually ask my friends. Whose place would we all meet at?

A grocery store down the street sounds great until you realize everyone else will head there too. I liked that the same map data could give you a reason to stay and a reason to leave.

## Give it a minute

1. Search for the Mission District in San Francisco, or hit **Surprise me**.
2. Switch from walking to driving. Move the outbreak forward a few weeks and watch what happens as fuel runs low.
3. Find a better spot nearby, or choose **Play simulation** and see how long you can hold out.

## What changed after playing

I made it to day 36 in Moscow by going from a grocery store to a medical stop, healing, and repeating. Once I knew the pattern, the name on each building barely mattered. Now supplies vary, and a good barricade can buy you a night to recover without using a kit.

I kept the first seven nights on a small map so you can see your options on a phone. Endless mode lets you scout, bike to another neighborhood or spend fuel to reach another town.

## Where the map ends

Overture Maps supplies the places. I made up the loot, danger and scoring rules. Distances are straight lines, so the game might send you across a river without a bridge. I chose fast comparisons over road routing and capped the nearby search at five miles.

Three areas ship with the app. Others need a live connection to Overture. If a request fails, the app holds back the score. A missing tile and an empty grocery shelf mean different things.

## Run it locally

Use Node 24. Run `npm ci` and `npm run dev`. No API key is needed.

Run `npm test`, `npm run typecheck` and `npm run build` before deploying.

[Data sources, extraction scripts and scoring](DATA.md) · [Browser checks](E2E.md)
