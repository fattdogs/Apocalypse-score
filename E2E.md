# Browser regression checks

Start the app with `npm run dev`. Use a new tab for test runs to avoid replacing an unfinished game. Check the layout at 390 pixels wide and on desktop. Include an embedded browser that restricts native form submission and dialogs.

## Search and comparison

1. Paste `91.55, -122.42`. Expect a latitude limit message. Replace it with `+37.7599, -122.4148` and press Enter. Expect a map pin and report.
2. Search for The Castro, tap Analyze and switch to the 15-minute drive. Check the map, fuel adjustment and Play simulation.
3. Search for 91360 and choose Thousand Oaks, California. Share the result. The copied summary should hide the ZIP and coordinates.
4. Set Find the best score nearby to five miles. Compare the winning location. Open its report by tapping the second score. Reopen Compare. The original ZIP and the winner should both be present, with unchanged scores.
5. Compare The Castro and Mission District. Select the 15-minute drive, fast infected and day 30. Open the shared link in another tab. Expect both places, settings and scores to match.

## Simulation

1. Start in Mission District with classic zombies, day 1 and a 15-minute walk. Choose seven nights.
2. Scavenge, barricade twice, hold, treat wounds and hold twice. Skip trades. Toggle an offer on and off to check that the preview reverts. Expect victory with 4 HP and no rations.
3. Continue into Endless. Hold again without a trade. Expect defeat on night eight and a working Play again button.
4. Start Endless and scout. Move to a new stop and scout again. Return to the starting camp and reload the page. Resume the run. Check that both groups of destinations remain selectable and the original camp is still marked as scouted.
5. Start another location while the run is unfinished. Check Cancel, Resume saved run and Start new run separately.
6. When a healing trade appears, check that the displayed gain fits under 100 HP. Compare the forecast and field log after accounting for incoming damage.
