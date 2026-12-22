// Writes data/players.js: a small copy of Sleeper's NFL player list (name, position, team)
// for the fantasy positions, so the site can show player names without downloading
// Sleeper's full list (about 15 MB) on every visit. Run daily by
// .github/workflows/update-players.yml.
//   node scripts/update-players.js [output-file]
const fs = require('fs');

const OUT = process.argv[2] || 'data/players.js';
const POSITIONS = new Set(['QB', 'RB', 'WR', 'TE', 'K', 'DEF']);

(async () => {
    const res = await fetch('https://api.sleeper.app/v1/players/nfl');
    if (!res.ok) throw new Error(`Sleeper returned ${res.status}`);
    const all = await res.json();
    const out = {};
    for (const [id, p] of Object.entries(all)) {
        if (!p || !POSITIONS.has(p.position)) continue;
        if (!p.team && !p.active) continue;
        const name = p.position === 'DEF'
            ? `${p.first_name || id} ${p.last_name || ''}`.trim()
            : (p.full_name || `${p.first_name || ''} ${p.last_name || ''}`.trim() || id);
        out[id] = [name, p.position, p.team || ''];
    }
    const ids = Object.keys(out).sort();
    if (ids.length < 1000) throw new Error(`Only ${ids.length} players: not writing`);
    const body = ids.map(id => `${JSON.stringify(id)}:${JSON.stringify(out[id])}`).join(',\n');
    fs.writeFileSync(OUT, `// NFL players from Sleeper: id -> [name, position, team]. Written by scripts/update-players.js; don't edit by hand.\nconst SLEEPER_PLAYERS = {\n${body}\n};\n`);
    console.log(`Wrote ${ids.length} players to ${OUT}`);
})().catch(err => { console.error(err.message); process.exit(1); });
