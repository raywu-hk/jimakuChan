# Caption clear timer ownership

- Route: `http://localhost:4444/overlay.html?preview=1`
- App build: `v2026.12.30 13:37`, shown on the settings page during the same browser session.
- Sent an interim caption, a soft clear, a newer interim caption after 80 ms, and a second soft clear through the `jimakuChan` window event.
- After the older timeout deadline and before the newer timeout deadline, the row still contained `Current caption`, was not empty, and was fading.
- After the newer timeout deadline, the row was empty and no longer fading.
- Screenshots: `clear-timer-before.png`, `clear-timer-after.png`, and `clear-timer-cleared.png`.