# Game of Throws

Website for the Game of Throws fantasy football league, served by GitHub Pages at gameofthrowsfantasy.com.

## Where things live

| File | What it's for |
| --- | --- |
| `index.html` | Page layout: header, menu, and each page's sections. Also the league rules on the home page. |
| `css/styles.css` | All styling (colors, fonts, cards, tables). |
| `js/league-config.js` | **The league's owners and rivalries.** Edit this when the league changes (see below). |
| `js/app.js` | Everything the site does: loading data, standings, H2H, brackets, Sleeper sync, editing. |
| `data/2019.js` … `data/2025.js` | Built-in matchups for older seasons. Newer seasons are archived automatically when you click Conclude. |
| `*_banner.png` / `*.PNG` | House banners and trophy images. |

League data (seasons, standings, announcements) is stored in the Cloudflare worker, not in this repo. Live scores come from Sleeper.

## Common changes

**A new owner joins:** add one line to `HOUSES` in `js/league-config.js` with their name, banner file and Sleeper username, and add their banner image to the repo.

**An owner renames their Sleeper team:** nothing to do. Teams are matched by Sleeper username.

**A new named rivalry:** add a line to `BOWL_GAMES` in `js/league-config.js`.

**League rules change:** edit the Commandments or Decrees sections near the top of `index.html`.

## Admin password and the worker

`worker/worker.js` is a copy of the Cloudflare worker that stores the league data. The live code is pasted into the Cloudflare dashboard (Workers & Pages → game-of-throws → Edit code).

- Anyone can read the data; saving needs the admin password.
- The password lives only in Cloudflare, as the secret `ADMIN_PASSWORD` (Workers & Pages → game-of-throws → Settings → Variables and Secrets). It is never in this repo. To change it, edit that secret.
- Every save backs up the previous data as `realm_backup_<time>` in the KV namespace, kept for 60 days. To restore one, copy its value into `realm_data_main` (Storage & Databases → KV).

## Previewing locally

From this folder, run `python3 -m http.server` and open http://localhost:8000.
