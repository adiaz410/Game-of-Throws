// Saves finished Sleeper seasons into data/realm.js, so the site loads them from the file
// instead of rebuilding them from Sleeper on every visit.
// Run by .github/workflows/save-finished-seasons.yml each February. It opens the site in a headless
// browser, lets the site's own code archive any finished season, and writes the result back.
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
        const keep = ['standings', 'seasons', 'pastSeasonDetails', 'currentSeason', 'sleeperLeagueId'];
        return { added, data: Object.fromEntries(keep.map(k => [k, realmData[k]])) };
    });
    await browser.close();

    if (errors.length) {
        console.error('The site reported errors, so nothing was saved:\n' + errors.join('\n'));
        process.exit(1);
    }
    if (!result.added.length) {
        console.log('No newly finished season. data/realm.js is unchanged.');
        return;
    }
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
    fs.writeFileSync(realmPath, header + 'const REALM_DATA = ' + JSON.stringify(result.data, null, 1) + ';\n');
})().catch(err => { console.error(err); process.exit(1); });
