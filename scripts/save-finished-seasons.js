// Saves finished Sleeper seasons into data/realm.js, so the site loads them from the file
// instead of rebuilding them from Sleeper on every visit.
// Run by .github/workflows/save-finished-seasons.yml each February. It opens the site in a headless
// browser, lets the site's own code archive any finished season, and writes the result back.
// It also saves each finished Sleeper season's record book (weekly lineup stats), so its season
// page doesn't have to rebuild it from Sleeper's player stats.
//
// Usage: node scripts/save-finished-seasons.js <site url> <path to data/realm.js>
const fs = require('fs');
const { chromium } = require('playwright');

const [siteUrl, realmPath] = process.argv.slice(2);
if (!siteUrl || !realmPath) {
    console.error('Usage: node scripts/save-finished-seasons.js <site url> <path to data/realm.js>');
    process.exit(2);
}

(async () => {
    const browser = await chromium.launch();
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(siteUrl, { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction(() => window.seasonReady, null, { timeout: 60000 });

    const result = await page.evaluate(async () => {
        await window.seasonReady; // the site's own rollover (needs Sleeper to have renewed the league)
        const before = Object.keys(REALM_DATA.pastSeasonDetails || {});
        // A season that is over is saved even if Sleeper hasn't renewed the league yet:
        // the site finds the new league on its own once it exists.
        for (let i = 0; i < 10; i++) {
            if (!realmData.sleeperLeagueId) break;
            await updateCurrentSeasonFromSleeper();
            if (!isCurrentSeasonFinished()) break;
            const nextYear = String(parseInt(realmData.currentSeason.year) + 1);
            const nextId = await findRenewedSleeperLeague(realmData.sleeperLeagueId, nextYear);
            await archiveCurrentSeason(nextId || '');
        }
        const added = Object.keys(realmData.pastSeasonDetails || {}).filter(y => !before.includes(y));
        // Record books for finished Sleeper seasons that don't have one saved yet
        const books = [];
        for (const [y, d] of Object.entries(realmData.pastSeasonDetails || {})) {
            if (!d.sleeperLeagueId || (d.recordBook && d.recordBook.length)) continue;
            const rows = await buildRecordBookRows({ leagueId: d.sleeperLeagueId, year: y, done: draftRegularSeasonWeeks(y) });
            if (rows.length) { d.recordBook = rows; books.push(`${y} (${rows.length} team-weeks)`); }
        }
        const keep = ['standings', 'seasons', 'pastSeasonDetails', 'currentSeason', 'sleeperLeagueId'];
        // Only a rollover changes the season in progress; otherwise keep the file's copy of it
        const source = added.length ? realmData : Object.assign({}, realmData, { standings: REALM_DATA.standings, currentSeason: REALM_DATA.currentSeason, sleeperLeagueId: REALM_DATA.sleeperLeagueId });
        return { added, books, data: Object.fromEntries(keep.map(k => [k, source[k]])) };
    });
    await browser.close();

    if (errors.length) {
        console.error('The site reported errors, so nothing was saved:\n' + errors.join('\n'));
        process.exit(1);
    }
    if (!result.added.length && !result.books.length) {
        console.log('No newly finished season or missing record book. data/realm.js is unchanged.');
        return;
    }
    if (result.books.length) console.log(`Saving record books: ${result.books.join(', ')}.`);
    for (const y of result.added) {
        const d = result.data.pastSeasonDetails[y];
        const champ = d.championship && (d.championship.winner === 2 ? d.championship.t2 : d.championship.t1);
        if (!champ || !d.standings || d.standings.length < 6) {
            console.error(`Season ${y} looks incomplete (champion: ${champ || 'none'}), so nothing was saved.`);
            process.exit(1);
        }
        console.log(`Saving season ${y}: champion ${champ}, ${d.standings.length} houses, ${(d.archivedMatchups || []).length} matchups.`);
    }
    const old = fs.readFileSync(realmPath, 'utf8');
    const header = old.slice(0, old.indexOf('const REALM_DATA'));
    // One line per record book row keeps the file readable
    const rows = [];
    const json = JSON.stringify(result.data, (k, v) => {
        if (v && typeof v === 'object' && !Array.isArray(v) && 'week' in v && 'tds' in v) { rows.push(JSON.stringify(v)); return `@@RB${rows.length - 1}@@`; }
        return v;
    }, 1).replace(/"@@RB(\d+)@@"/g, (_, i) => rows[i]);
    fs.writeFileSync(realmPath, header + 'const REALM_DATA = ' + json + ';\n');
})().catch(err => { console.error(err); process.exit(1); });
