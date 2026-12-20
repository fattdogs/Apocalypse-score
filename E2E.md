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
2. Scavenge, barricade twice, hold, treat wounds and hold twice. Skip trades. Toggle an offer on and off to check that the preview reverts. Lay low replaces Hold once cover reaches six. Expect victory and no rations.
3. Continue into Endless. Keep holding without trading. Expect eventual defeat and a working Play again button.
4. Start Endless and scout. Move to a new stop and scout again. Return to the starting camp and reload the page. Resume the run. Check that both groups of destinations remain selectable and the original camp is still marked as scouted.
5. Start another location while the run is unfinished. Check Cancel, Resume saved run and Start new run separately.
6. When a healing trade appears, check that the displayed gain fits under 100 HP. Compare the forecast and field log after accounting for incoming damage.
7. Exit to the report and choose New simulation at the same pin. Cancel and resume to verify the night is unchanged. Repeat and confirm to start on night one. Return home, delete the test save, reload and verify Resume is gone.
8. In Endless, preview a bike trip to Daly City from Mission District. Switch to Car and compare health and fuel. Commit once, then check the log, fuel and the ability to scout at the destination. A failed area lookup should cost nothing.
9. Check the score badge, navigation, map, travel controls, action buttons and dialogs at 320, 390, 430, 720, 768, 1024 and 1440 CSS pixels.
10. In Endless, choose Car. Click and release Explore another area, then move the mouse over different choices. The picker should stay open without selecting a stop. Scroll and cancel with Escape. Reopen and choose a city. Confirm that Cancel preserves that choice and that no night or fuel was spent. Repeat with Bike and with touch input.
