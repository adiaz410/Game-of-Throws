# Game of Throws

Website for the Game of Throws fantasy football league, served by GitHub Pages at gameofthrowsfantasy.com.

## Where things live

| File | What it's for |
| --- | --- |
| `index.html` | Page layout: header, menu, and each page's sections. Also the league rules on the home page. |
| `css/styles.css` | All styling (colors, fonts, cards, tables). |
| `js/league-config.js` | **The league's owners and rivalries.** Edit this when the league changes (see below). |
| `js/app.js` | Everything the site does: loading data, standings, H2H, brackets, Sleeper sync. |
| `data/2019.js` … `data/2025.js` | Built-in matchups for older seasons. |
| `data/realm.js` | Houses, finished seasons (final standings, playoff brackets and, for Sleeper seasons, the record book) and the current season's Sleeper league. Updated by the yearly GitHub Action. |
| `scripts/save-finished-seasons.js`, `.github/workflows/` | The yearly job that saves finished seasons into `data/realm.js`. |
| `*_banner.png` / `*.PNG` | House banners and trophy images. |

Nothing on the site is edited from the browser, and there is no admin password. Live scores, standings and brackets come straight from Sleeper, and everything else is automatic:

- **This season's league:** found from last season's Sleeper league.
- **House status:** houses in this season's Sleeper league are active; the rest are exiled to Essos.
- **New season:** once the championship is final and Sleeper has renewed the league, the finished season moves into history and the new league becomes the current season.
- **The Maester's Gazette:** a recap is written for every finished week.

- **Saving finished seasons:** every February 15, the "Save finished seasons" GitHub Action adds the season that just ended to `data/realm.js`, with its record book, and commits it. Until then, the site works the finished season out from Sleeper on each visit. To run it early, open the repository's Actions tab, pick "Save finished seasons" and click "Run workflow".

## Common changes

**A new owner joins:** add one line to `HOUSES` in `js/league-config.js` with their name, banner file and Sleeper username, and add their banner image to the repo.

**An owner renames their Sleeper team:** nothing to do. Teams are matched by Sleeper username.

**A new named rivalry:** add a line to `BOWL_GAMES` in `js/league-config.js`.

**League rules change:** edit the Commandments or Decrees sections near the top of `index.html`.

## Previewing locally

From this folder, run `python3 -m http.server` and open http://localhost:8000.
