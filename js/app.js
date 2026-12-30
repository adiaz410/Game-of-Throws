// Permanent automatic map from Sleeper Owner/User IDs to Custom House Names

let realmData = {};
let activePageId = 'landing';
	let h2hViewMode = 'cards';
let teamSortColumn = 'team';
let teamSortDirection = 'asc';

let standingsSortState = {
    alltime: { column: 'winPct', direction: 'desc' },
    regular: { column: 'winPct', direction: 'desc' },
    playoff: { column: 'winPct', direction: 'desc' }
};

function renderGazette() {
    const box = document.getElementById('gazette-recaps');
    if (!box) return;
    // Between a new season starting and its first final week there are no recaps yet
    const cs = realmData.currentSeason;
    box.innerHTML = renderWeeklyRecaps() || `<p class="gazette-empty">The ravens return once Week 1${cs && cs.year ? ` of the ${cs.year} season` : ''} is final.</p>`;
}

function setH2HView(view) {
    h2hViewMode = view;
    document.getElementById('btn-h2h-cards').classList.toggle('active', view === 'cards');
    document.getElementById('btn-h2h-matrix').classList.toggle('active', view === 'matrix');
    renderH2H();
}

let h2hRivalriesOnly = false;

function toggleRivalryFilter() {
    h2hRivalriesOnly = !h2hRivalriesOnly;
    const btn = document.getElementById('btn-rivalry-filter');
    if (btn) {
        btn.classList.toggle('active', h2hRivalriesOnly);
    }
    filterH2H();
}

function filterH2H() {
    const selectedHouse = document.getElementById('h2h-house-filter') ? document.getElementById('h2h-house-filter').value.toLowerCase() : '';
    const cards = document.querySelectorAll('#h2h-grid .duel-card');
    
    cards.forEach(card => {
        const text = card.innerText.toLowerCase();
        const hasBowl = card.querySelector('.bowl-title') !== null;
        
        let matchesHouse = (selectedHouse === "" || text.includes(selectedHouse));
        let matchesRivalry = (!h2hRivalriesOnly || hasBowl);

        if (matchesHouse && matchesRivalry) {
            card.style.display = "flex";
        } else {
            card.style.display = "none";
        }
    });
}

// Every game from past seasons and the live season's finished weeks, one entry per game:
// { year, week, a, b, scoreA, scoreB, playoff }. Ties are included (scoreA === scoreB).
function collectAllGames() {
    const games = [];

    let datasets = {};
    for (let yr in HISTORICAL_MATCHUPS) datasets[yr] = HISTORICAL_MATCHUPS[yr];

    if (realmData.pastSeasonDetails) {
        for (let yr in realmData.pastSeasonDetails) {
            let details = realmData.pastSeasonDetails[yr];
            if (details && Array.isArray(details.archivedMatchups)) {
                datasets[yr] = details.archivedMatchups;
            }
        }
    }

    const liveSeason = getLiveSeason();
    if (liveSeason && !(Array.isArray(datasets[liveSeason.year]) && datasets[liveSeason.year].length)) {
        datasets[liveSeason.year] = getLiveCompletedGames(liveSeason).map(g => ({
            owner: g.a,
            opponentOwner: g.b,
            week: g.week,
            score: `${g.scoreA} - ${g.scoreB}`,
            type: g.week > REG_SEASON_WEEKS ? 'playoff' : 'reg'
        }));
    }

    for (let yr in datasets) {
        let ds = datasets[yr];
        if (!ds || !Array.isArray(ds)) continue;

        let processedGames = new Set();
        const addGame = (wk, ownerA, ownerB, scoreA, scoreB, playoff) => {
            if (!ownerA || !ownerB || ownerA === ownerB) return;
            let sortedOwners = [ownerA.toLowerCase(), ownerB.toLowerCase()].sort();
            let gameKey = `${yr}-w${wk}-${sortedOwners[0]}-${sortedOwners[1]}`;
            if (processedGames.has(gameKey)) return;
            processedGames.add(gameKey);
            games.push({ year: String(yr), week: parseInt(wk) || 0, a: ownerA, b: ownerB, scoreA, scoreB, playoff });
        };

        // Raw Sleeper objects (grouped by week & matchup_id)
        let isRawSleeper = ds.length > 0 && ds[0].matchup_id !== undefined;

        if (isRawSleeper) {
            let weeksMap = {};
            ds.forEach(m => {
                let wk = m.week;
                let mId = m.matchup_id;
                if (!wk || !mId) return;
                if (!weeksMap[wk]) weeksMap[wk] = {};
                if (!weeksMap[wk][mId]) weeksMap[wk][mId] = [];
                weeksMap[wk][mId].push(m);
            });

            for (let wk in weeksMap) {
                for (let mId in weeksMap[wk]) {
                    let pair = weeksMap[wk][mId];
                    if (pair.length < 2) continue;
                    let t1 = pair[0];
                    let t2 = pair[1];
                    let ownerA = getOwnerName(t1.houseName || SLEEPER_AUTO_HOUSE_MAP[t1.roster_id]);
                    let ownerB = getOwnerName(t2.houseName || SLEEPER_AUTO_HOUSE_MAP[t2.roster_id]);
                    addGame(wk, ownerA, ownerB, parseFloat(t1.points) || 0, parseFloat(t2.points) || 0, parseInt(wk) >= playoffStartWeek(yr));
                }
            }
        } else {
            // Manual or preloaded datasets (like the 2019-2025 files in /data)
            ds.forEach(m => {
                let wk = m.week;
                let parts = m.score ? m.score.split(" - ") : [0, 0];
                let matchType = m.type || "reg";
                let playoff = String(matchType).toLowerCase().includes("playoff") || parseInt(wk) >= playoffStartWeek(yr);
                addGame(wk, getOwnerName(m.owner), getOwnerName(m.opponentOwner), parseFloat(parts[0]) || 0, parseFloat(parts[1]) || 0, playoff);
            });
        }
    }
    return games;
}

function compileH2HData() {
    let records = {};

    collectAllGames().forEach(g => {
        let { a: ownerA, b: ownerB, scoreA, scoreB } = g;
        if (scoreA === scoreB) return;

        let actualWinner = scoreA > scoreB ? ownerA : ownerB;
        let regPair = [ownerA, ownerB].sort((x, y) => x.localeCompare(y));
        let k1 = regPair[0];
        let k2 = regPair[1];

        let matchedBowlTitle = getBowlTitle(ownerA, ownerB);

        if (!records[k1]) records[k1] = {};
        if (!records[k1][k2]) {
            records[k1][k2] = {
                k1RegW: 0, k1RegL: 0, k1PlayW: 0, k1PlayL: 0,
                k2RegW: 0, k2RegL: 0, k2PlayW: 0, k2PlayL: 0,
                bowlName: matchedBowlTitle
            };
        } else if (matchedBowlTitle && !records[k1][k2].bowlName) {
            records[k1][k2].bowlName = matchedBowlTitle;
        }

        let stat = records[k1][k2];
        let k1IsWinner = (actualWinner.toLowerCase() === k1.toLowerCase());

        if (k1IsWinner) {
            if (g.playoff) { stat.k1PlayW++; stat.k2PlayL++; }
            else { stat.k1RegW++; stat.k2RegL++; }
        } else {
            if (g.playoff) { stat.k2PlayW++; stat.k1PlayL++; }
            else { stat.k2RegW++; stat.k1RegL++; }
        }
    });

    let flattenedRecords = {};
    for (let k1 in records) {
        for (let k2 in records[k1]) {
            let data = records[k1][k2];
            if (!flattenedRecords[k1]) flattenedRecords[k1] = {};
            if (!flattenedRecords[k2]) flattenedRecords[k2] = {};

            let sharedBowlName = data.bowlName || "";

            flattenedRecords[k1][k2] = { regW: data.k1RegW, regL: data.k1RegL, playW: data.k1PlayW, playL: data.k1PlayL, bowlName: sharedBowlName };
            flattenedRecords[k2][k1] = { regW: data.k2RegW, regL: data.k2RegL, playW: data.k2PlayW, playL: data.k2PlayL, bowlName: sharedBowlName };
        }
    }

    return flattenedRecords;
}

// ---------- Rivalries (the named Bowl games) ----------
// URL-friendly house name: "Couple (JM/G)" -> "couple-jm-g"
function houseSlug(name) {
    return String(name).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function matchupRoute(houseA, houseB) {
    return `matchup/${houseSlug(houseA)}-vs-${houseSlug(houseB)}`;
}

// Opens the page for any two houses (Bowl or not)
function openMatchup(houseA, houseB) {
    switchPage(matchupRoute(houseA, houseB));
}

// Opens a Bowl's page by its name
function openRivalry(bowlName) {
    const bowl = BOWL_GAMES.find(([, , name]) => name === bowlName);
    if (bowl) openMatchup(bowl[0], bowl[1]);
}

function renderMatchupPage(param) {
    const container = document.getElementById('matchup-content');
    if (!container) return;
    const allGames = collectAllGames();
    const names = new Set(HOUSES.map(h => h.name));
    getAvailableTeams().forEach(t => t && names.add(t.trim()));
    allGames.forEach(g => { names.add(g.a); names.add(g.b); });
    const bySlug = {};
    names.forEach(n => { bySlug[houseSlug(n)] = n; });

    const parts = String(param || '').split('-vs-');
    const houseA = parts.length === 2 ? bySlug[parts[0]] : null;
    const houseB = parts.length === 2 ? bySlug[parts[1]] : null;
    if (!houseA || !houseB || houseA === houseB) {
        container.innerHTML = `
            <div class="riv-toolbar"><button class="action-btn" onclick="switchPage('h2h')">← H2H Records</button></div>
            <p style="color:var(--text-muted);">That matchup couldn't be found. Pick one from the H2H Records page.</p>`;
        return;
    }
    const stats = buildRivalryStats(houseA, houseB, allGames);
    stats.name = getBowlTitle(houseA, houseB);
    container.innerHTML = renderRivalryDetail(stats);
}

// Shares (phones) or copies (computers) the link to the matchup being viewed
async function shareMatchup(btn, title) {
    const url = window.location.href.split('#')[0] + window.location.hash;
    if (navigator.share) {
        try { await navigator.share({ title, text: title, url }); } catch (e) { /* cancelled */ }
        return;
    }
    try {
        await navigator.clipboard.writeText(url);
        const old = btn.textContent;
        btn.textContent = '✓ Link copied';
        btn.classList.add('active');
        setTimeout(() => { btn.textContent = old; btn.classList.remove('active'); }, 2000);
    } catch (e) {
        prompt('Copy this link:', url);
    }
}

function getHouseBanner(name) {
    const house = HOUSES.find(h => h.banner && h.name.toLowerCase() === String(name).trim().toLowerCase());
    return house ? house.banner : '';
}


// Everything about one rivalry, from house A's point of view.
function buildRivalryStats(houseA, houseB, allGames) {
    const lowA = houseA.toLowerCase(), lowB = houseB.toLowerCase();
    const games = allGames
        .filter(g => {
            const x = g.a.toLowerCase(), y = g.b.toLowerCase();
            return (x === lowA && y === lowB) || (x === lowB && y === lowA);
        })
        .map(g => {
            const aFirst = g.a.toLowerCase() === lowA;
            const ptsA = aFirst ? g.scoreA : g.scoreB, ptsB = aFirst ? g.scoreB : g.scoreA;
            return { year: g.year, week: g.week, playoff: g.playoff, ptsA, ptsB,
                     winner: ptsA > ptsB ? 'A' : ptsB > ptsA ? 'B' : 'T', margin: Math.abs(ptsA - ptsB), total: ptsA + ptsB };
        })
        .sort((x, y) => (parseInt(y.year) - parseInt(x.year)) || (y.week - x.week)); // newest first

    const st = { houseA, houseB, games, wA: 0, wB: 0, ties: 0, regA: 0, regB: 0, poA: 0, poB: 0, ptsA: 0, ptsB: 0 };
    games.forEach(g => {
        st.ptsA += g.ptsA; st.ptsB += g.ptsB;
        if (g.winner === 'T') { st.ties++; return; }
        const a = g.winner === 'A';
        if (a) st.wA++; else st.wB++;
        if (g.playoff) { if (a) st.poA++; else st.poB++; } else { if (a) st.regA++; else st.regB++; }
    });

    // Current streak (from the latest game back) and longest streak for each side
    st.streak = null;
    for (const g of games) {
        if (g.winner === 'T') break;
        if (!st.streak) st.streak = { who: g.winner, n: 1 };
        else if (st.streak.who === g.winner) st.streak.n++;
        else break;
    }
    st.longest = { A: 0, B: 0 };
    let run = { who: null, n: 0 };
    [...games].reverse().forEach(g => {
        if (g.winner === 'T') { run = { who: null, n: 0 }; return; }
        run = run.who === g.winner ? { who: g.winner, n: run.n + 1 } : { who: g.winner, n: 1 };
        st.longest[g.winner] = Math.max(st.longest[g.winner], run.n);
    });

    const decided = games.filter(g => g.winner !== 'T');
    const pick = (list, fn) => list.reduce((best, g) => (!best || fn(g, best)) ? g : best, null);
    st.blowout = pick(decided, (g, b) => g.margin > b.margin);
    st.closest = pick(decided, (g, b) => g.margin < b.margin);
    st.shootout = pick(games, (g, b) => g.total > b.total);
    st.highA = pick(games, (g, b) => g.ptsA > b.ptsA);
    st.highB = pick(games, (g, b) => g.ptsB > b.ptsB);
    return st;
}

function rivalryWeekLabel(g) {
    return g.playoff ? (seasonWeekLabel(g.year, g.week, true).replace(/^Week \d+$/, 'Playoffs')) : `Week ${g.week}`;
}

function rivalryGameLine(st, g) {
    if (!g) return '—';
    const w = g.winner === 'A' ? st.houseA : g.winner === 'B' ? st.houseB : 'Tie';
    return `<strong>${w}</strong> ${Math.max(g.ptsA, g.ptsB).toFixed(2)} – ${Math.min(g.ptsA, g.ptsB).toFixed(2)} <span class="riv-when">${g.year} · ${rivalryWeekLabel(g)}</span>`;
}

function rivalrySeriesText(st) {
    if (st.wA === st.wB) return `Series tied ${st.wA}–${st.wB}`;
    return st.wA > st.wB ? `${st.houseA} leads ${st.wA}–${st.wB}` : `${st.houseB} leads ${st.wB}–${st.wA}`;
}

function renderRivalryDetail(r) {
    const n = r.games.length;
    const avgA = n ? (r.ptsA / n).toFixed(2) : '—', avgB = n ? (r.ptsB / n).toFixed(2) : '—';
    const pct = (r.wA + r.wB) ? Math.round(100 * r.wA / (r.wA + r.wB)) : 50;
    const streak = r.streak ? `${r.streak.who === 'A' ? r.houseA : r.houseB} has won ${r.streak.n} straight` : 'No streak';
    const fact = (label, html) => `<div class="riv-fact"><span>${label}</span><div>${html}</div></div>`;

    const rows = r.games.map(g => {
        const w = g.winner === 'A' ? r.houseA : g.winner === 'B' ? r.houseB : 'Tie';
        return `
            <tr class="${g.playoff ? 'riv-playoff' : ''}">
                <td>${g.year}</td>
                <td>${rivalryWeekLabel(g)}${g.playoff ? ' <span class="riv-chip">Playoffs</span>' : ''}</td>
                <td><strong>${w === 'Tie' ? 'Tie' : formatNameWithBanner(w)}</strong></td>
                <td class="num ${g.winner === 'A' ? 'win' : ''}">${g.ptsA.toFixed(2)}</td>
                <td class="num ${g.winner === 'B' ? 'win' : ''}">${g.ptsB.toFixed(2)}</td>
                <td class="num">${g.margin.toFixed(2)}</td>
            </tr>`;
    }).join('');

    const title = r.name ? r.name : `${r.houseA} vs ${r.houseB}`;
    const shareTitle = `${title}: ${n ? rivalrySeriesText(r) : 'yet to meet'}`;
    return `
        <div class="riv-toolbar">
            <button class="action-btn" onclick="switchPage('h2h')">← H2H Records</button>
            <button class="action-btn" onclick="shareMatchup(this, '${shareTitle.replace(/'/g, "\\'").replace(/"/g, '&quot;')}')">🔗 Share</button>
        </div>
        <div class="riv-hero">
            <div class="riv-hero-name">${r.name ? `⚔️ ${r.name} ⚔️` : `${r.houseA} <span class="riv-hero-vs">vs</span> ${r.houseB}`}</div>
            <div class="riv-hero-row">
                <div class="riv-hero-side"><img src="${getHouseBanner(r.houseA)}" alt=""><span>${r.houseA}</span></div>
                <div class="riv-hero-score"><b class="${r.wA > r.wB ? 'lead' : ''}">${r.wA}</b><i>–</i><b class="${r.wB > r.wA ? 'lead' : ''}">${r.wB}</b></div>
                <div class="riv-hero-side"><img src="${getHouseBanner(r.houseB)}" alt=""><span>${r.houseB}</span></div>
            </div>
            <div class="riv-hero-sub">${n ? rivalrySeriesText(r) : 'These houses have yet to meet'}${r.ties ? ` · ${r.ties} tie${r.ties === 1 ? '' : 's'}` : ''}</div>
            <div class="riv-bar"><div class="${r.wA > r.wB ? 'lead' : ''}" style="width:${pct}%"></div><div class="${r.wB > r.wA ? 'lead' : ''}" style="width:${100 - pct}%"></div></div>
        </div>

        <div class="riv-stats">
            <div class="riv-stat"><span>Regular season</span><b>${r.regA}–${r.regB}</b></div>
            <div class="riv-stat"><span>Playoffs</span><b>${r.poA}–${r.poB}</b></div>
            <div class="riv-stat"><span>Avg. points</span><b>${avgA} – ${avgB}</b></div>
            <div class="riv-stat"><span>Current streak</span><b>${streak}</b></div>
            <div class="riv-stat"><span>Longest streak</span><b>${r.houseA} ${r.longest.A} · ${r.houseB} ${r.longest.B}</b></div>
        </div>

        <div class="riv-facts">
            ${fact('Biggest blowout', r.blowout ? `${rivalryGameLine(r, r.blowout)} <em>by ${r.blowout.margin.toFixed(2)}</em>` : '—')}
            ${fact('Closest game', r.closest ? `${rivalryGameLine(r, r.closest)} <em>by ${r.closest.margin.toFixed(2)}</em>` : '—')}
            ${fact('Highest-scoring game', r.shootout ? `${rivalryGameLine(r, r.shootout)} <em>${r.shootout.total.toFixed(2)} combined</em>` : '—')}
            ${fact(`${r.houseA}'s best score`, r.highA ? `<strong>${r.highA.ptsA.toFixed(2)}</strong> <span class="riv-when">${r.highA.year} · ${rivalryWeekLabel(r.highA)}</span>` : '—')}
            ${fact(`${r.houseB}'s best score`, r.highB ? `<strong>${r.highB.ptsB.toFixed(2)}</strong> <span class="riv-when">${r.highB.year} · ${rivalryWeekLabel(r.highB)}</span>` : '—')}
        </div>

        <h3 class="profile-section-title">Every Meeting</h3>
        <div class="table-container table-compact">
            <table class="riv-log">
                <thead><tr><th>Season</th><th>Week</th><th>Winner</th><th class="num">${r.houseA}</th><th class="num">${r.houseB}</th><th class="num">Margin</th></tr></thead>
                <tbody>${rows || '<tr><td colspan="6">No meetings yet.</td></tr>'}</tbody>
            </table>
        </div>`;
}

function renderH2H() {
    const grid = document.getElementById('h2h-grid');
    const matrixContainer = document.getElementById('h2h-matrix-container');
    const filterContainer = document.getElementById('h2h-filter-container');
    const availableTeams = getAvailableTeams();

    const filterSelect = document.getElementById('h2h-house-filter');
    if (filterSelect) {
const currentVal = filterSelect.value;
let houses = new Set();
availableTeams.filter(t => h2hShowAllHouses || isActiveHouse(t)).forEach(t => houses.add(t.trim()));
let sortedHouses = Array.from(houses).sort();
filterSelect.innerHTML = '<option value="">All Houses</option>' + sortedHouses.map(h => `
    <option value="${h}" ${currentVal === h ? 'selected' : ''}>${h}</option>
`).join('');
    }

    grid.innerHTML = `<p style="color:var(--border-gold);">Compiling all-time head-to-head records across seasons...</p>`;
    
    let h2hMap = compileH2HData();

    if (h2hViewMode === 'cards') {
grid.style.display = 'grid';
matrixContainer.style.display = 'none';
filterContainer.style.display = 'flex';

let pairKeysProcessed = new Set();
let matchupsList = [];

// Loop through all teams present in the h2hMap
let allTeams = Object.keys(h2hMap);
for (let i = 0; i < allTeams.length; i++) {
    for (let j = i + 1; j < allTeams.length; j++) {
        let t1 = allTeams[i];
        let t2 = allTeams[j];

        let pairKey = [t1.toLowerCase(), t2.toLowerCase()].sort().join('|');
        if (pairKeysProcessed.has(pairKey)) continue;
        pairKeysProcessed.add(pairKey);
        if (!h2hShowAllHouses && (!isActiveHouse(t1) || !isActiveHouse(t2))) continue;

        // Safely pull stats from each team's perspective
        let stats1 = (h2hMap[t1] && h2hMap[t1][t2]) ? h2hMap[t1][t2] : { regW: 0, regL: 0, playW: 0, playL: 0, bowlName: "" };
        let stats2 = (h2hMap[t2] && h2hMap[t2][t1]) ? h2hMap[t2][t1] : { regW: 0, regL: 0, playW: 0, playL: 0, bowlName: "" };

        let t1TotalW = (stats1.regW || 0) + (stats1.playW || 0);
        let t2TotalW = (stats2.regW || 0) + (stats2.playW || 0);
        let totalGames = t1TotalW + t2TotalW;
        
        // If no games were played between these two at all, skip generating a blank card
        if (totalGames === 0) continue;

        let bowlName = stats1.bowlName || stats2.bowlName || "";

        matchupsList.push({ t1, t2, stats1, stats2, t1TotalW, t2TotalW, totalGames, bowlName });
    }
}

matchupsList.sort((a, b) => {
    if (b.totalGames !== a.totalGames) {
        return b.totalGames - a.totalGames;
    }
    let aHasBowl = a.bowlName.trim() !== "" ? 1 : 0;
    let bHasBowl = b.bowlName.trim() !== "" ? 1 : 0;
    return bHasBowl - aHasBowl;
});

let cardsHtml = '';
matchupsList.forEach(m => {
    let { t1, t2, stats1, stats2, t1TotalW, t2TotalW, bowlName } = m;

    let leaderClass = "";
    if (t1TotalW > t2TotalW) leaderClass = "leader-left";
    else if (t2TotalW > t1TotalW) leaderClass = "leader-right";

    let colorT1 = t1TotalW > t2TotalW ? '#c5a059' : 'var(--text-main)';
    let colorT2 = t2TotalW > t1TotalW ? '#c5a059' : 'var(--text-main)';

    // Every card has the same top line, so rivalry and regular cards line up at the same height
    let bowlHtml = bowlName.trim() !== ""
        ? `<button class="bowl-title bowl-link" onclick="openMatchup('${t1.replace(/'/g, "\\'")}', '${t2.replace(/'/g, "\\'")}')" title="Open rivalry page">⚔️ ${bowlName} ⚔️</button>`
        : `<div class="duel-meta">${m.totalGames} meeting${m.totalGames === 1 ? '' : 's'}</div>`;

    cardsHtml += `
        <div class="duel-card ${leaderClass}">
            ${bowlHtml}
            <div class="duel-header">
                <span class="duel-house">${formatNameWithBanner(t1)}</span>
                <span class="duel-vs">vs</span>
                <span class="duel-house" style="text-align:right;">${formatNameWithBanner(t2)}</span>
            </div>
            <div class="duel-stats-single" onclick="toggleCardExpansion(this.nextElementSibling)" style="cursor:pointer;" title="Click to view breakdown">
                <div class="stat-col-header">All-Time Record</div>
                <div class="stat-val-row">
                    <strong style="color:${colorT1};">${t1TotalW}</strong>
                    <span style="color:var(--text-muted)">–</span>
                    <strong style="color:${colorT2};">${t2TotalW}</strong>
                </div>
            </div>
            <div class="duel-card-actions">
                <button class="expand-toggle-btn" onclick="toggleCardExpansion(this)">▼ Breakdown</button>
                <button class="expand-toggle-btn" onclick="openMatchup('${t1.replace(/'/g, "\\'")}', '${t2.replace(/'/g, "\\'")}')">Matchup →</button>
            </div>
            <div class="duel-details-container">
                <div style="font-size: 0.8rem; font-family:'Cinzel',serif; color:var(--border-gold); text-align:center; border-bottom:1px dashed var(--line); padding-bottom:0.3rem;">Regular & Playoff Splits</div>
                <div style="display:flex; justify-content:space-between; font-size:0.85rem; padding: 0.2rem 0;">
                    <span>Regular Season:</span>
                    <strong>${stats1.regW} – ${stats1.regL}</strong>
                </div>
                <div style="display:flex; justify-content:space-between; font-size:0.85rem; padding: 0.2rem 0;">
                    <span>Playoffs:</span>
                    <strong>${stats1.playW} – ${stats1.playL}</strong>
                </div>
            </div>
        </div>
    `;
});

grid.innerHTML = cardsHtml || `<p style="color: var(--text-muted);">No head-to-head records found.</p>`;
filterH2H();
    } else {
grid.style.display = 'none';
matrixContainer.style.display = 'block';
filterContainer.style.display = 'none';

let activeTeams = availableTeams.filter(t => h2hShowAllHouses || isActiveHouse(t));

let headerCols = activeTeams.map(t => `<th>${formatNameWithBanner(t)}</th>`).join('');
let matrixRows = activeTeams.map(rowTeam => {
    let cells = activeTeams.map(colTeam => {
        if (rowTeam === colTeam) return `<td style="background:var(--surface-sunken);">-</td>`;
        let entry = (h2hMap[rowTeam] && h2hMap[rowTeam][colTeam]) ? h2hMap[rowTeam][colTeam] : { regW: 0, regL: 0, playW: 0, playL: 0 };
        let totalW = entry.regW + entry.playW;
        let totalL = entry.regL + entry.playL;
        let cls = totalW > totalL ? 'matrix-cell-win' : (totalL > totalW ? 'matrix-cell-loss' : 'matrix-cell-tie');
        return `<td class="${cls} matrix-link" onclick="openMatchup('${rowTeam.replace(/'/g, "\\'")}', '${colTeam.replace(/'/g, "\\'")}')" title="${rowTeam} vs ${colTeam}">${totalW}–${totalL}</td>`;
    }).join('');

    return `<tr><th><strong>${formatNameWithBanner(rowTeam)}</strong></th>${cells}</tr>`;
}).join('');

matrixContainer.innerHTML = `
    <table class="matrix-table">
        <thead><tr><th>House vs Opponent</th>${headerCols}</tr></thead>
        <tbody>${matrixRows}</tbody>
    </table>
`;
    }
}
// A rivalry's series between houses a and b: games before the given week (and that week too
// once it is final), plus the latest earlier meeting.
function bowlSeries(a, b, allGames, year, week, includeWeek) {
    const la = String(a).toLowerCase(), lb = String(b).toLowerCase();
    const out = { a, b, wA: 0, wB: 0, ties: 0, last: null };
    allGames.forEach(g => {
        const x = g.a.toLowerCase(), y = g.b.toLowerCase();
        if (!((x === la && y === lb) || (x === lb && y === la))) return;
        const same = String(g.year) === String(year) && +g.week === +week;
        const later = +g.year > +year || (String(g.year) === String(year) && +g.week > +week);
        if (later || (same && !includeWeek)) return;
        const pa = x === la ? g.scoreA : g.scoreB, pb = x === la ? g.scoreB : g.scoreA;
        if (pa > pb) out.wA++; else if (pb > pa) out.wB++; else out.ties++;
        if (same) return;
        const prev = out.last;
        if (!prev || +g.year > +prev.year || (+g.year === +prev.year && +g.week > +prev.week))
            out.last = { year: g.year, week: g.week, playoff: g.playoff, win: pa >= pb ? a : b, ws: Math.max(pa, pb), ls: Math.min(pa, pb) };
    });
    return out;
}

// Moves the finished current season into history and starts the next one on its renewed Sleeper league.
// Runs automatically (see keepSeasonCurrent); nothing is saved, so every visit works it out again
// until the season is added to data/realm.js.
async function archiveCurrentSeason(nextLeagueId) {
    let cs = realmData.currentSeason;
    let yr = cs.year || "2026";

    // Fully sync and lock the final state of the bracket right now
    syncBracketData(cs);

    let leagueId = realmData.sleeperLeagueId;
    let archivedMatchups = [];

    if (leagueId) {
        try {
            let weekPromises = [];
            for (let w = 1; w <= 17; w++) {
                weekPromises.push(fetch(`https://api.sleeper.app/v1/league/${leagueId}/matchups/${w}`).then(res => res.json()).catch(() => []));
            }

            const [usersRes, rostersRes, ...allWeeksData] = await Promise.all([
                fetch(`https://api.sleeper.app/v1/league/${leagueId}/users`),
                fetch(`https://api.sleeper.app/v1/league/${leagueId}/rosters`),
                ...weekPromises
            ]);

            let users = usersRes.ok ? await usersRes.json() : [];
            let rosters = rostersRes.ok ? await rostersRes.json() : [];

            let userMap = {};
            users.forEach(u => { userMap[u.user_id] = u.display_name || u.username; });

            let rosterToHouseMap = {};
            rosters.forEach(r => {
                let ownerName = userMap[r.owner_id] || `Roster #${r.roster_id}`;
                let assignedHouse = resolveSleeperHouse(r, userMap);
                rosterToHouseMap[r.roster_id] = assignedHouse;
            });

            allWeeksData.forEach((weekMatchups, index) => {
                let wkNum = index + 1;
                if (Array.isArray(weekMatchups)) {
                    weekMatchups.forEach(m => {
                        let resolvedHouse = rosterToHouseMap[m.roster_id] || `Roster #${m.roster_id}`;
                        archivedMatchups.push({ 
                            season: yr, 
                            week: wkNum.toString(), 
                            houseName: resolvedHouse,
                            ...m 
                        });
                    });
                }
            });
        } catch (e) {
            console.error("Could not fetch full Sleeper history during conclusion:", e);
        }
    }

    // Save a deep-cloned static snapshot so past brackets never change again
    realmData.pastSeasonDetails[yr] = JSON.parse(JSON.stringify(cs));
    realmData.pastSeasonDetails[yr].archivedMatchups = archivedMatchups;
    realmData.pastSeasonDetails[yr].isLocked = true; // Flag to lock historical bracket
    if (leagueId) realmData.pastSeasonDetails[yr].sleeperLeagueId = leagueId; // lets the Draft Room find this season's draft
    
    if (!realmData.seasons.some(s => s.year === yr)) {
        realmData.seasons.unshift({ year: yr });
    }

    let nextYr = (parseInt(yr) + 1).toString();
    realmData.currentSeason = {
        year: nextYr,
        standings: realmData.standings.filter(s => s.status !== 'exiled to Essos').map(s => ({ team: s.team, owner: s.team, w: 0, l: 0, pts: 0, against: 0 })),
        quarterfinals: [{ t1: "", t2: "", winner: 0 }, { t1: "", t2: "", winner: 0 }],
        semifinals: [{ t1: "", t2: "", winner: 0 }, { t1: "", t2: "", winner: 0 }],
        thirdPlaceGame: { t1: "", t2: "", winner: 0 },
        championship: { t1: "", t2: "", winner: 0 }
    };

    realmData.sleeperLeagueId = nextLeagueId;
    // Cached data for the old league must not be reused for the new one
    liveWeekMatchups = null;
}

const teamsPages = ['teams', 'rankings', 'team-profiles'];
const currentPages = ['current-season', 'record-book-page', 'transactions', 'trade-tracker'];
const historyPages = ['h2h', 'matchup', 'standings', 'seasons', 'champions', 'accolades', 'draft-room'];

function switchPage(route) {
    // The Gazette (Announcements) now sits at the bottom of the Overview page
    if (route === 'maesters-gazette') route = 'landing';
    // The old Rivalries page now lives in H2H Records, filtered to the Bowl games
    if (route === 'rivalries') {
        if (!h2hRivalriesOnly) toggleRivalryFilter();
        route = 'h2h';
    }
    // A route can carry a detail after a slash, e.g. "matchup/aaron-vs-andrew"
    const slash = route.indexOf('/');
    let pageId = slash === -1 ? route : route.slice(0, slash);
    if (pageId === 'record-book') pageId = 'record-book-page'; // the record book box itself is #record-book
    const routeParam = slash === -1 ? '' : decodeURIComponent(route.slice(slash + 1));
    activePageId = pageId;
    window.location.hash = `#/${route}`;
    window.scrollTo(0, 0);
    
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.querySelectorAll('nav button, .dropdown-toggle').forEach(b => b.classList.remove('active'));
    
    const targetPage = document.getElementById(pageId);
    if (targetPage) targetPage.classList.add('active');

    if (pageId.startsWith('past-season-')) {
        document.getElementById('past-seasons-tab').classList.add('active');
    } else if (currentPages.includes(pageId)) {
        document.getElementById('current-season-tab').classList.add('active');
    } else if (teamsPages.includes(pageId)) {
        document.getElementById('teams-menu-tab').classList.add('active');
    } else if (historyPages.includes(pageId)) {
        document.getElementById('history-tab').classList.add('active');
    } else {
        const btn = document.querySelector(`nav button[onclick*="'${pageId}'"]`);
        if (btn) btn.classList.add('active');
    }

    if (pageId === 'current-season') {
        loadSleeperMatchups();
    } else if (pageId === 'team-profiles') {
        initTeamProfileDropdown(routeParam);
    } else if (pageId === 'landing') {
        renderGazette();
    } else if (pageId === 'h2h') {
        renderH2H();
    } else if (pageId === 'matchup') {
        renderMatchupPage(routeParam);
    } else if (pageId === 'draft-room') {
        loadDraftRoom(routeParam);
    } else if (pageId === 'transactions') {
        renderTransactionsPage();
    } else if (pageId === 'trade-tracker') {
        renderTradeTracker();
    } else if (pageId === 'record-book-page') {
        // The live record book needs this season's lineups, loaded with the standings on page load
        renderRecordBook();
    } else if (pageId.startsWith('past-season-')) {
        renderPastRecordBook(pageId.slice('past-season-'.length));
    }
}

function sortDataNewestToOldest() {
    if (realmData.seasons) realmData.seasons.sort((a, b) => parseInt(b.year) - parseInt(a.year));
}

function getAvailableTeams() {
    return realmData.standings ? realmData.standings.map(s => s.team) : [];
}

// True if the house is on the Houses list with status "active" (a blank status counts as active).
function isActiveHouse(name) {
    if (!name || !realmData.standings) return false;
    const key = String(name).trim().toLowerCase();
    const row = realmData.standings.find(s => s.team && s.team.trim().toLowerCase() === key);
    return !!row && (row.status || 'active') === 'active';
}

// H2H and Prestige Rankings show active houses only, unless "Show All Houses" is switched on.
let h2hShowAllHouses = false;
let rankingsShowAllHouses = false;

function toggleShowAllHouses(page) {
    if (page === 'h2h') {
        h2hShowAllHouses = !h2hShowAllHouses;
        renderH2H();
    } else if (page === 'rankings') {
        rankingsShowAllHouses = !rankingsShowAllHouses;
        renderRankings();
    }
    const on = page === 'h2h' ? h2hShowAllHouses : rankingsShowAllHouses;
    const btn = document.getElementById(`btn-${page}-show-all`);
    if (btn) btn.classList.toggle('active', on);
}

function toggleCardExpansion(btn) {
    const card = btn.closest('.duel-card');
    card.classList.toggle('expanded');
    const toggle = card.querySelector('.expand-toggle-btn');
    if (toggle) toggle.textContent = card.classList.contains('expanded') ? '▲ Breakdown' : '▼ Breakdown';
}

function sortStandingsArray(standingsArr) {
    if (!standingsArr) return;
    standingsArr.sort((a, b) => {
        // A tie counts as half a win
        let wDiff = ((b.w || 0) + (b.t || 0) / 2) - ((a.w || 0) + (a.t || 0) / 2);
        if (wDiff !== 0) return wDiff;
        return (b.pts || 0) - (a.pts || 0);
    });
}

function areAllTeams14Games(cs) {
    if (!cs || !cs.standings || cs.standings.length === 0) return false;
    for (let st of cs.standings) {
        let played = (st.w || 0) + (st.l || 0) + (st.t || 0);
        if (played < 14) return false;
    }
    return true;
}

function renderArchivedSeasonMatchups(year) {
    const grid = document.getElementById(`past-season-${year}-matchups-grid`);
    const weekSelect = document.getElementById(`season-${year}-week-select`);
    if (!grid || !weekSelect) return;

    const selectedWeek = weekSelect.value;
    const details = realmData.pastSeasonDetails ? realmData.pastSeasonDetails[year] : null;
    let dataset = details && details.archivedMatchups ? details.archivedMatchups : [];

    // Fallback support for older static past seasons (2019-2025)
    if (dataset.length === 0) {
const builtIn = getHistoricalMatchups(year);
if (builtIn) dataset = builtIn;
    }

    const weekMatches = dataset.filter(m => String(m.week) === String(selectedWeek));

    if (weekMatches.length === 0) {
grid.innerHTML = `<p style="color: var(--text-muted); font-style: italic;">No matchup records found for Week ${selectedWeek}.</p>`;
return;
    }

    // Group matchups by matchup_id if they are raw Sleeper objects, or unique pairs otherwise
    let matchupPairs = {};
    weekMatches.forEach(m => {
let mId = m.matchup_id || `${m.owner}-${m.opponentOwner}`;
if (!matchupPairs[mId]) matchupPairs[mId] = [];
matchupPairs[mId].push(m);
    });

    let html = '';
    for (let mId in matchupPairs) {
let pair = matchupPairs[mId];

// Handle static custom dataset format (the built-in 2019-2025 data in /data)
if (pair.length === 1 && pair[0].score) {
    let m = pair[0];
    let scores = m.score.split(" - ");
    let teamScore = parseFloat(scores[0]) || 0;
    let oppScore = parseFloat(scores[1]) || 0;
    let colorTeam = teamScore > oppScore ? '#c5a059' : 'var(--text-main)';
    let colorOpp = oppScore > teamScore ? '#c5a059' : 'var(--text-main)';

    html += `
        <div class="duel-card">
            <div class="duel-header">
                <span class="duel-house">${formatNameWithBanner(m.owner || m.house)}</span>
                <span class="duel-vs">vs</span>
                <span class="duel-house" style="text-align:right;">${formatNameWithBanner(m.opponentOwner || m.opponent)}</span>
            </div>
            <div class="duel-stats" style="display:flex; justify-content:space-around; padding: 0.8rem 0; background:var(--surface-sunken); border:1px solid var(--line);">
                <div style="text-align:center;">
                    <div style="font-size:0.7rem; color:var(--text-muted); text-transform:uppercase;">${m.owner || m.house}</div>
                    <div style="font-size:1.1rem; font-weight:bold; color:${colorTeam};">${teamScore.toFixed(2)}</div>
                </div>
                <div style="display:flex; align-items:center; color:var(--text-muted);">–</div>
                <div style="text-align:center;">
                    <div style="font-size:0.7rem; color:var(--text-muted); text-transform:uppercase;">${m.opponentOwner || m.opponent}</div>
                    <div style="font-size:1.1rem; font-weight:bold; color:${colorOpp};">${oppScore.toFixed(2)}</div>
                </div>
            </div>
        </div>
    `;
} else if (pair.length >= 2) {
    // Handle raw Sleeper multi-roster object structure
    let team1 = pair[0];
    let team2 = pair[1];
    
    // 1. Check if houseName was pre-saved during conclusion
    let t1Name = team1.houseName || "";
    let t2Name = team2.houseName || "";

    // 2. Fallback lookup via SLEEPER_AUTO_HOUSE_MAP or standings
    if (!t1Name || t1Name.startsWith("Roster #")) {
        t1Name = SLEEPER_AUTO_HOUSE_MAP[team1.roster_id] || `Roster #${team1.roster_id}`;
    }
    if (!t2Name || t2Name.startsWith("Roster #")) {
        t2Name = SLEEPER_AUTO_HOUSE_MAP[team2.roster_id] || `Roster #${team2.roster_id}`;
    }

    if (details && details.standings) {
        // If standings stored owner/team info, attempt matching
        let found1 = details.standings.find(st => st.team && st.team.toLowerCase().includes(t1Name.toLowerCase()));
        let found2 = details.standings.find(st => st.team && st.team.toLowerCase().includes(t2Name.toLowerCase()));
        if (found1) t1Name = found1.team;
        if (found2) t2Name = found2.team;
    }

    let t1Score = team1.points !== undefined ? team1.points : 0;
    let t2Score = team2.points !== undefined ? team2.points : 0;
    let colorT1 = t1Score > t2Score ? '#c5a059' : 'var(--text-main)';
    let colorT2 = t2Score > t1Score ? '#c5a059' : 'var(--text-main)';

    html += `
        <div class="duel-card">
            <div class="duel-header">
                <span class="duel-house">${formatNameWithBanner(t1Name)}</span>
                <span class="duel-vs">vs</span>
                <span class="duel-house" style="text-align:right;">${formatNameWithBanner(t2Name)}</span>
            </div>
            <div class="duel-stats">
                <div class="duel-stat-box" style="text-align: left; padding-left: 0.5rem;">
                    <div style="font-size: 1.1rem; margin-top: 0.3rem;">
                        <strong style="color:${colorT1};">${t1Score.toFixed(2)}</strong> <span style="font-size:0.75rem; color:var(--text-muted);">PTS</span>
                    </div>
                </div>
                <div class="duel-stat-box" style="text-align: right; padding-right: 0.5rem;">
                    <div style="font-size: 1.1rem; margin-top: 0.3rem;">
                        <strong style="color:${colorT2};">${t2Score.toFixed(2)}</strong> <span style="font-size:0.75rem; color:var(--text-muted);">PTS</span>
                    </div>
                </div>
            </div>
        </div>
    `;
}
    }

    grid.innerHTML = html || `<p style="color: var(--text-muted);">No matchups found for Week ${selectedWeek}.</p>`;
}

function calculateTeamStats() {
    let stats = {};
    let available = getAvailableTeams();

    available.forEach(name => {
        let foundStanding = realmData.standings ? realmData.standings.find(s => s.team.trim().toLowerCase() === name.trim().toLowerCase()) : null;
        let defaultStatus = foundStanding && foundStanding.status ? foundStanding.status : "active";

        stats[name] = { 
            championships: 0, seasonsPlayed: 0, playoffApps: 0, champApps: 0, champSeasons: [], status: defaultStatus, worstRank: -1,
            hasWonChamp: false, hasLostChamp: false, hasWon3rd: false, hasLost3rd: false,
            bestRegRank: Infinity,
            winsVs: {}, lossesVs: {}
        };
    });

    const findMatchingTeamKey = (name, targetStats) => {
        if (!name) return null;
        let cleanName = name.toLowerCase();
        return Object.keys(targetStats).find(k => k.toLowerCase() === cleanName || cleanName.includes(k.toLowerCase()) || k.toLowerCase().includes(cleanName));
    };

    let allTimeH2H = compileH2HData();
    for (let teamA in allTimeH2H) {
        let matchedA = findMatchingTeamKey(teamA, stats) || teamA;
        if (!stats[matchedA]) {
            let foundS = realmData.standings ? realmData.standings.find(s => s.team.trim().toLowerCase() === matchedA.toLowerCase()) : null;
            stats[matchedA] = { championships: 0, seasonsPlayed: 0, playoffApps: 0, champApps: 0, champSeasons: [], status: foundS ? foundS.status : "active", worstRank: -1, bestRegRank: Infinity, winsVs: {}, lossesVs: {} };
        }
        for (let teamB in allTimeH2H[teamA]) {
            let matchedB = findMatchingTeamKey(teamB, stats) || teamB;
            let matchData = allTimeH2H[teamA][teamB];
            let totalW = (matchData.regW || 0) + (matchData.playW || 0);
            let totalL = (matchData.regL || 0) + (matchData.playL || 0);
            if (totalW > 0) stats[matchedA].winsVs[matchedB] = totalW;
            if (totalL > 0) stats[matchedA].lossesVs[matchedB] = totalL;
        }
    }

    if (realmData.seasons) {
        realmData.seasons.forEach(season => {
            const details = realmData.pastSeasonDetails ? realmData.pastSeasonDetails[season.year] : null;
            if (!details) return;

            if (details.standings) {
                details.standings.forEach((st, idx) => {
                    let matchedKey = findMatchingTeamKey(st.team, stats);
                    if (matchedKey && stats[matchedKey]) {
                        stats[matchedKey].seasonsPlayed += 1;
                        let rank = idx + 1;
                        if (rank < stats[matchedKey].bestRegRank) stats[matchedKey].bestRegRank = rank;
                        if (rank > stats[matchedKey].worstRank) stats[matchedKey].worstRank = rank;
                    }
                });
            }

            if (details.championship && (details.championship.winner === 1 || details.championship.winner === 2)) {
                const champTeam = details.championship.winner === 2 ? details.championship.t2 : details.championship.t1;
                const runnerTeam = details.championship.winner === 2 ? details.championship.t1 : details.championship.t2;

                let matchedChamp = findMatchingTeamKey(champTeam, stats);
                let matchedRunner = findMatchingTeamKey(runnerTeam, stats);

                if (matchedChamp && stats[matchedChamp]) {
                    stats[matchedChamp].hasWonChamp = true;
                    stats[matchedChamp].championships += 1;
                    if (!stats[matchedChamp].champSeasons.includes(season.year)) stats[matchedChamp].champSeasons.push(season.year);
                }
                if (matchedRunner && stats[matchedRunner]) {
                    stats[matchedRunner].hasLostChamp = true;
                }

                [matchedChamp, matchedRunner].forEach(mKey => {
                    if (mKey && stats[mKey]) stats[mKey].champApps += 1;
                });
            }

            if (details.thirdPlaceGame && (details.thirdPlaceGame.winner === 1 || details.thirdPlaceGame.winner === 2)) {
                const tpWinner = details.thirdPlaceGame.winner === 2 ? details.thirdPlaceGame.t2 : details.thirdPlaceGame.t1;
                const tpLoser = details.thirdPlaceGame.winner === 2 ? details.thirdPlaceGame.t1 : details.thirdPlaceGame.t2;

                let matchedTpWin = findMatchingTeamKey(tpWinner, stats);
                let matchedTpLose = findMatchingTeamKey(tpLoser, stats);

                if (matchedTpWin && stats[matchedTpWin]) stats[matchedTpWin].hasWon3rd = true;
                if (matchedTpLose && stats[matchedTpLose]) stats[matchedTpLose].hasLost3rd = true;
            }

            let playoffTeams = new Set();
            if (details.byes) details.byes.forEach(b => { if (b.team) playoffTeams.add(b.team.trim()); });
            if (details.quarterfinals) details.quarterfinals.forEach(q => { if (q.t1) playoffTeams.add(q.t1.trim()); if (q.t2) playoffTeams.add(q.t2.trim()); });
            if (details.semifinals) details.semifinals.forEach(sf => { if (sf.t1) playoffTeams.add(sf.t1.trim()); if (sf.t2) playoffTeams.add(sf.t2.trim()); });

            playoffTeams.forEach(ptName => {
                let matchedPt = findMatchingTeamKey(ptName, stats);
                if (matchedPt && stats[matchedPt]) stats[matchedPt].playoffApps += 1;
            });
        });
    }

    return Object.keys(stats).map(team => {
        let data = stats[team];
        
        let maxL = 0;
        let nemesisList = [];
        for (let opp in data.lossesVs) {
            let val = data.lossesVs[opp];
            if (val > maxL) {
                maxL = val;
                nemesisList = [opp];
            } else if (val === maxL && val > 0) {
                nemesisList.push(opp);
            }
        }
        
        if (nemesisList.length > 1) {
            let maxPlayoffL = -1;
            let bestNemesis = [];
            nemesisList.forEach(opp => {
                let h2hData = allTimeH2H[team] && allTimeH2H[team][opp] ? allTimeH2H[team][opp] : { playL: 0 };
                let pL = h2hData.playL || 0;
                if (pL > maxPlayoffL) {
                    maxPlayoffL = pL;
                    bestNemesis = [opp];
                } else if (pL === maxPlayoffL) {
                    bestNemesis.push(opp);
                }
            });
            nemesisList = bestNemesis;
        }

        let nemesisStr = "-";
        if (nemesisList.length === 1) {
            nemesisStr = formatNameWithBanner(nemesisList[0]);
        } else if (nemesisList.length > 1) {
            nemesisStr = `Many (${nemesisList.length})`;
        }

        let maxW = 0;
        let victimList = [];
        for (let opp in data.winsVs) {
            let val = data.winsVs[opp];
            if (val > maxW) {
                maxW = val;
                victimList = [opp];
            } else if (val === maxW && val > 0) {
                victimList.push(opp);
            }
        }

        if (victimList.length > 1) {
            let maxPlayoffW = -1;
            let bestVictim = [];
            victimList.forEach(opp => {
                let h2hData = allTimeH2H[team] && allTimeH2H[team][opp] ? allTimeH2H[team][opp] : { playW: 0 };
                let pW = h2hData.playW || 0;
                if (pW > maxPlayoffW) {
                    maxPlayoffW = pW;
                    bestVictim = [opp];
                } else if (pW === maxPlayoffW) {
                    bestVictim.push(opp);
                }
            });
            victimList = bestVictim;
        }

        let victimStr = "-";
        if (victimList.length === 1) {
            victimStr = formatNameWithBanner(victimList[0]);
        } else if (victimList.length > 1) {
            victimStr = `Many (${victimList.length})`;
        }

        const ordinal = (n) => {
            if (n === Infinity || n <= 0) return "-";
            let s = ["th", "st", "nd", "rd"], v = n % 100;
            return n + (s[(v - 20) % 10] || s[v] || s[0]);
        };

        let bestStr = "-";
        let bestColor = "var(--text-main)";

        if (data.hasWonChamp) {
            bestStr = "1st";
            bestColor = "#ffd700";
        } else if (data.hasLostChamp) {
            bestStr = "2nd";
            bestColor = "#c0c0c0";
        } else if (data.hasWon3rd) {
            bestStr = "3rd";
            bestColor = "#cd7f32";
        } else if (data.hasLost3rd) {
            bestStr = "4th";
            bestColor = "var(--text-main)";
        } else if (data.bestRegRank !== Infinity) {
            bestStr = ordinal(data.bestRegRank);
            bestColor = data.bestRegRank === 1 ? "#ffd700" : (data.bestRegRank === 2 ? "#c0c0c0" : (data.bestRegRank === 3 ? "#cd7f32" : "var(--text-main)"));
        }

        return {
            team: formatNameWithBanner(team),
            rawTeam: team,
            championships: data.championships,
            seasonsPlayed: data.seasonsPlayed,
            playoffApps: data.playoffApps,
            champApps: data.champApps,
            champSeasons: data.champSeasons.length > 0 ? data.champSeasons.join(', ') : '-',
            nemesis: nemesisStr,
            victim: victimStr,
            bestFinish: `<strong style="color:${bestColor};">${bestStr}</strong>`,
            worstFinish: `<strong style="color:var(--text-main);">${ordinal(data.worstRank)}</strong>`,
            status: data.status === 'exiled to Essos' ? '<em>exiled to Essos</em>' : data.status
        };
    });
}

// ===== Live current season -> history views =====
// The current season counts toward H2H and All-Time Standings as it happens,
// but only for fully completed weeks, so in-progress games never flip records.
// Once a season is concluded it lives in pastSeasonDetails and is skipped here.
const REG_SEASON_WEEKS = 14;
// Playoffs start in Week 15 (Weeks 15-17), except 2020, when they were Weeks 14-16.
function playoffStartWeek(year) { return String(year) === '2020' ? 14 : REG_SEASON_WEEKS + 1; }
function regularSeasonWeeks(year) { return playoffStartWeek(year) - 1; }
// "Week 9", or the playoff round for that season's playoff weeks
function seasonWeekLabel(year, week, short) {
    const r = Number(week) - playoffStartWeek(year);
    if (r < 0) return `Week ${week}`;
    return (short ? ['Quarterfinal', 'Semifinal', 'Final'] : ['Playoff Rd 1', 'Playoff Semis', 'Championship'])[r] || `Week ${week}`;
}
const FINAL_WEEK = 17;

function getLiveSeason() {
    const cs = realmData.currentSeason;
    if (!cs || !cs.year) return null;
    if (realmData.pastSeasonDetails && realmData.pastSeasonDetails[cs.year]) return null; // already archived
    return cs;
}

// Last fully completed week of the live season. null = not known yet (Sleeper still loading).
function getLiveCompletedWeek(cs) {
    if (!realmData.sleeperLeagueId) return FINAL_WEEK; // manual entry: trust what the commissioner entered
    return typeof cs.completedThroughWeek === 'number' ? cs.completedThroughWeek : null;
}

// Works out the last completed week from Sleeper's NFL state.
function computeCompletedWeek(nflState, seasonYear, games) {
    const yr = parseInt(seasonYear);
    if (nflState && nflState.season) {
        const stateYr = parseInt(nflState.season);
        if (stateYr > yr) return FINAL_WEEK;
        if (stateYr < yr || nflState.season_type === 'pre') return 0;
        if (nflState.season_type === 'post' || nflState.season_type === 'off') return FINAL_WEEK;
        return Math.max(0, Math.min(FINAL_WEEK, (parseInt(nflState.week) || 1) - 1));
    }
    // Fallback if the state call fails: a week counts once a later week has started scoring.
    let lastScoredWeek = 0;
    (games || []).forEach(g => {
        if ((Number(g.score1) || 0) + (Number(g.score2) || 0) > 0) lastScoredWeek = Math.max(lastScoredWeek, Number(g.week));
    });
    return Math.max(0, lastScoredWeek - 1);
}

function getLiveCompletedGames(cs) {
    const done = getLiveCompletedWeek(cs);
    if (!done || !Array.isArray(cs.archivedMatchups)) return [];
    return cs.archivedMatchups
        .filter(m => m.team1House !== undefined && Number(m.week) <= done)
        .map(m => ({ week: Number(m.week), a: m.team1House, b: m.team2House, scoreA: Number(m.score1) || 0, scoreB: Number(m.score2) || 0 }));
}

// Regular-season rows ({team, w, l, pts, against}) for the live season.
function getLiveRegularSeasonRows(cs) {
    if (!realmData.sleeperLeagueId) return cs.standings || [];
    const rows = {};
    const row = (t) => rows[t] || (rows[t] = { team: t, w: 0, l: 0, pts: 0, against: 0 });
    getLiveCompletedGames(cs).forEach(g => {
        if (g.week > REG_SEASON_WEEKS || !g.a || !g.b) return;
        const A = row(g.a), B = row(g.b);
        A.pts += g.scoreA; A.against += g.scoreB;
        B.pts += g.scoreB; B.against += g.scoreA;
        if (g.scoreA > g.scoreB) { A.w++; B.l++; }
        else if (g.scoreB > g.scoreA) { B.w++; A.l++; }
    });
    return Object.values(rows);
}

// Playoff rounds of the live season whose week has finished.
function getLivePlayoffDetails(cs) {
    const done = getLiveCompletedWeek(cs) || 0;
    return {
        quarterfinals: done >= 15 ? (cs.quarterfinals || []) : [],
        semifinals: done >= 16 ? (cs.semifinals || []) : [],
        thirdPlaceGame: done >= 17 ? cs.thirdPlaceGame : null,
        championship: done >= 17 ? cs.championship : null
    };
}

// Small note shown on the H2H and standings pages.
function getLiveSeasonNote(forH2H) {
    const cs = getLiveSeason();
    if (!cs) return '';
    if (!realmData.sleeperLeagueId) {
        if (forH2H) return '';
        const anyGames = (cs.standings || []).some(st => (st.w || 0) + (st.l || 0) > 0);
        return anyGames ? `Includes the ${cs.year} season to date` : '';
    }
    const done = getLiveCompletedWeek(cs);
    if (done === null) return `Syncing the ${cs.year} season…`;
    if (done === 0) return '';
    if (done >= FINAL_WEEK) return `Includes the full ${cs.year} season`;
    return `Includes the ${cs.year} season through Week ${done}`;
}

function renderLiveSeasonNotes() {
    [['standings-live-note', false], ['h2h-live-note', true]].forEach(([id, forH2H]) => {
        const el = document.getElementById(id);
        if (!el) return;
        const text = getLiveSeasonNote(forH2H);
        el.innerHTML = text ? `<span class="live-dot"></span>${text}` : '';
        el.style.display = text ? 'inline-flex' : 'none';
    });
}

// Re-draws just the views that include live data (no Sleeper re-fetch).
// The live season in the same shape as a past season, holding only what is settled:
//  - regular-season standings once every team has played all 14 games
//    (Master of Coin, Mad King's Fool, records, seeds and playoff spots),
//  - each playoff round once its week is final (1st, 2nd and 3rd after week 17).
// rowsToDate has the regular season so far, for running totals like career wins.
function getLiveSeasonHistory() {
    const cs = getLiveSeason();
    if (!cs) return null;
    if (realmData.seasons && realmData.seasons.some(s => s.year === cs.year)) return null; // has its own row
    const regDone = areAllTeams14Games(cs);
    const out = { year: cs.year, isLive: true, regDone, rowsToDate: getLiveRegularSeasonRows(cs),
                  standings: null, byes: [], quarterfinals: [], semifinals: [], thirdPlaceGame: null, championship: null };
    if (!regDone) return out;

    const standings = cs.standings.map(st => ({ ...st }));
    sortStandingsArray(standings);
    out.standings = standings;
    if (standings.length >= 6) {
        out.byes = [{ team: standings[0].team }, { team: standings[1].team }];
        out.quarterfinals = [
            { t1: standings[2].team, t2: standings[5].team, winner: 0 },
            { t1: standings[3].team, t2: standings[4].team, winner: 0 }
        ];
    }
    const p = getLivePlayoffDetails(cs);
    const decided = g => g && g.t1 && g.t2 && (g.winner === 1 || g.winner === 2);
    // Keep the seeded matchups; take a winner only once that round is final.
    if (p.quarterfinals.length) out.quarterfinals = out.quarterfinals.map((q, i) => decided(p.quarterfinals[i]) ? { ...p.quarterfinals[i] } : q);
    out.semifinals = (p.semifinals || []).filter(decided).map(g => ({ ...g }));
    out.thirdPlaceGame = decided(p.thirdPlaceGame) ? { ...p.thirdPlaceGame } : null;
    out.championship = decided(p.championship) ? { ...p.championship } : null;
    return out;
}

// Champion of the live season, once its title game is final (null until then).
// Shown in the Hall of Champions before the season is concluded.
function getLiveSeasonChampion() {
    const cs = getLiveSeason();
    if (!cs) return null;
    if (realmData.seasons && realmData.seasons.some(s => s.year === cs.year)) return null; // has its own row
    const g = getLivePlayoffDetails(cs).championship;
    if (!g || (g.winner !== 1 && g.winner !== 2)) return null;
    const winner = g.winner === 2 ? g.t2 : g.t1;
    return winner ? { year: cs.year, house: winner, standings: cs.standings } : null;
}

// Season Chronicles table: past seasons, plus the current season at the top.
// For the current season, Master of Coin and Mad King's Fool fill in once the
// regular season (week 14) is over; 1st, 2nd and 3rd once the playoffs finish.
// A new season gets its row only once its Sleeper draft is complete.
function renderSeasonChronicles() {
    const body = document.getElementById('seasons-body');
    if (!body) return;
    const rows = (realmData.seasons || []).map(s => ({ year: s.year, details: realmData.pastSeasonDetails ? realmData.pastSeasonDetails[s.year] : null }));
    const live = getLiveSeasonHistory();
    if (live && realmData.currentSeason.draftDone) rows.unshift({ year: live.year, details: live });

    body.innerHTML = rows.map(({ year, details }) => {
        let champText = "-", runnerUpText = "-", thirdText = "-", spoonText = "-", masterOfCoinText = "-";

        if (details) {
            if (details.championship && (details.championship.winner === 1 || details.championship.winner === 2)) {
                champText = details.championship.winner === 2 ? details.championship.t2 : details.championship.t1;
                runnerUpText = details.championship.winner === 2 ? details.championship.t1 : details.championship.t2;
            }
            if (details.thirdPlaceGame && (details.thirdPlaceGame.winner === 1 || details.thirdPlaceGame.winner === 2)) {
                thirdText = details.thirdPlaceGame.winner === 2 ? details.thirdPlaceGame.t2 : details.thirdPlaceGame.t1;
            }
            if (details.standings && details.standings.length > 0) {
                const lastTeamObj = details.standings[details.standings.length - 1];
                if (lastTeamObj) spoonText = lastTeamObj.team;
            }
            masterOfCoinText = getMasterOfCoin(details);
        }

        const inProgress = details && details.isLive && champText === "-";
        return `<tr>
            <td><strong>${year}</strong>${inProgress ? '<div class="chronicle-live">In progress</div>' : ''}</td>
            <td>${formatNameWithBanner(champText)}</td>
            <td>${formatNameWithBanner(runnerUpText)}</td>
            <td>${formatNameWithBanner(thirdText)}</td>
            <td>${masterOfCoinText}</td>
            <td>${formatNameWithBanner(spoonText)}</td>
        </tr>`;
    }).join('');
}

function renderChampionsGrid() {
    const grid = document.getElementById('champions-grid');
    if (!grid) return;
    const entries = [];
    const live = getLiveSeasonChampion();
    if (live) entries.push(live);
    (realmData.seasons || []).forEach(row => {
        const details = realmData.pastSeasonDetails ? realmData.pastSeasonDetails[row.year] : null;
        let house = "TBD";
        if (details && details.championship && (details.championship.winner === 1 || details.championship.winner === 2)) {
            house = details.championship.winner === 2 ? details.championship.t2 : details.championship.t1;
        }
        entries.push({ year: row.year, house, standings: details ? details.standings : null });
    });

    grid.innerHTML = entries.map(({ year, house, standings }) => {
        let teamName = "";
        if (house !== "TBD" && standings) {
            const teamStanding = standings.find(st => st.team && st.team.toLowerCase() === house.toLowerCase());
            if (teamStanding) teamName = teamStanding.owner || teamStanding.team.replace(/\([^)]*\)/g, '').trim();
        }
        if (teamName.toLowerCase() === house.toLowerCase()) teamName = ""; // no separate team name known
        const colors = house !== "TBD" ? getHouseColors(house) : null;
        const colorStyle = colors ? ` style="--house-bg:${colors.bg}; --house-stripe:${colors.stripe}; --house-text:${colors.text};"` : "";

        return `
            <div class="champion-card${colors ? ' champion-card-house' : ''}"${colorStyle}>
                <div class="champion-year">${year} Champion</div>
                <div class="champion-name">${formatNameWithBanner(house)}</div>
                <div class="champion-team">${formatNameWithBanner(teamName)}</div>
            </div>
        `;
    }).join('');
}

function refreshLiveHistoryViews() {
    renderCurrentSeasonDisplay();
    renderHousesDirectory();
    renderRankings();
    renderGazette();
    renderRecordBook();
    renderChampionsGrid();
    renderSeasonChronicles();
    renderAccolades();
    renderStandingsTables();
    renderH2H();
    renderLiveSeasonNotes();
    renderLiveHeader();
}

function calculateRegularSeasonStandings() {
    let stats = {};
    if (realmData.standings) {
        realmData.standings.forEach(row => {
            let name = row.team.trim();
            let status = row.status || "active";
            if (name && status !== 'exiled to Essos') {
                stats[name] = { wins: 0, losses: 0, pts: 0, against: 0 };
            }
        });
    }

    if (realmData.seasons) {
        realmData.seasons.forEach(season => {
            const details = realmData.pastSeasonDetails ? realmData.pastSeasonDetails[season.year] : null;
            if (!details || !details.standings) return;

            details.standings.forEach(st => {
                let tName = st.team.trim();
                let matchedKey = Object.keys(stats).find(k => k.toLowerCase() === tName.toLowerCase());
                if (matchedKey) {
                    stats[matchedKey].wins += (st.w || 0);
                    stats[matchedKey].losses += (st.l || 0);
                    stats[matchedKey].pts += (st.pts || 0);
                    stats[matchedKey].against += (st.against || 0);
                }
            });
        });
    }

    const liveSeason = getLiveSeason();
    if (liveSeason) {
        getLiveRegularSeasonRows(liveSeason).forEach(st => {
            let matchedKey = Object.keys(stats).find(k => k.toLowerCase() === String(st.team || '').trim().toLowerCase());
            if (matchedKey) {
                stats[matchedKey].wins += (st.w || 0);
                stats[matchedKey].losses += (st.l || 0);
                stats[matchedKey].pts += (Number(st.pts) || 0);
                stats[matchedKey].against += (Number(st.against) || 0);
            }
        });
    }

    return Object.keys(stats).map(team => {
        let data = stats[team];
        let totalGames = data.wins + data.losses;
        let winPct = totalGames > 0 ? (data.wins / totalGames) : 0;
        return { 
            team: formatNameWithBanner(team), 
            wins: data.wins, 
            losses: data.losses, 
            pts: Number(data.pts.toFixed(1)), 
            against: Number(data.against.toFixed(1)), 
            winPct 
        };
    });
}

function calculatePlayoffStandings() {
    let stats = {};
    if (realmData.standings) {
        realmData.standings.forEach(row => {
            let name = row.team.trim();
            let status = row.status || "active";
            if (name && status !== 'exiled to Essos') {
                stats[name] = { wins: 0, losses: 0, pts: 0, against: 0 };
            }
        });
    }

    const processPlayoffs = (details) => {
        if (!details) return;
        const addGame = (winnerTeam, loserTeam) => {
            if (winnerTeam) {
                let wKey = Object.keys(stats).find(k => k.toLowerCase() === winnerTeam.trim().toLowerCase());
                if (wKey) stats[wKey].wins += 1;
            }
            if (loserTeam) {
                let lKey = Object.keys(stats).find(k => k.toLowerCase() === loserTeam.trim().toLowerCase());
                if (lKey) stats[lKey].losses += 1;
            }
        };

        // Points for and against: each bracket game's own score (taken from that season's playoff
        // weeks: 14-16 in 2020, 15-17 otherwise), counted once the game is decided.
        const addPoints = (team, pf, pa) => {
            const key = team && Object.keys(stats).find(k => k.toLowerCase() === team.trim().toLowerCase());
            if (!key) return;
            stats[key].pts += Number(pf) || 0;
            stats[key].against += Number(pa) || 0;
        };
        const playoffGame = g => {
            if (!g || (g.winner !== 1 && g.winner !== 2)) return;
            addGame(g.winner === 2 ? g.t2 : g.t1, g.winner === 2 ? g.t1 : g.t2);
            addPoints(g.t1, g.score1, g.score2);
            addPoints(g.t2, g.score2, g.score1);
        };
        (details.quarterfinals || []).forEach(playoffGame);
        (details.semifinals || []).forEach(playoffGame);
        playoffGame(details.thirdPlaceGame);
        playoffGame(details.championship);
    };

    if (realmData.seasons) {
        realmData.seasons.forEach(season => {
            const details = realmData.pastSeasonDetails ? realmData.pastSeasonDetails[season.year] : null;
            processPlayoffs(details);
        });
    }

    const liveSeason = getLiveSeason();
    if (liveSeason) processPlayoffs(getLivePlayoffDetails(liveSeason));

    return Object.keys(stats).map(team => {
        let data = stats[team];
        let totalGames = data.wins + data.losses;
        let winPct = totalGames > 0 ? (data.wins / totalGames) : 0;
        return { 
            team: formatNameWithBanner(team), 
            wins: data.wins, 
            losses: data.losses, 
            pts: Number(data.pts.toFixed(2)), 
            against: Number(data.against.toFixed(2)), 
            winPct 
        };
    });
}

function calculateAllTimeStandings() {
    let reg = calculateRegularSeasonStandings();
    let play = calculatePlayoffStandings();
    let combined = {};

    reg.forEach(r => { combined[r.team] = { team: r.team, wins: r.wins, losses: r.losses, pts: r.pts, against: r.against }; });
    play.forEach(p => {
        if (!combined[p.team]) combined[p.team] = { team: p.team, wins: 0, losses: 0, pts: 0, against: 0 };
        combined[p.team].wins += p.wins;
        combined[p.team].losses += p.losses;
        combined[p.team].pts += p.pts;
        combined[p.team].against += p.against;
    });

    return Object.keys(combined).map(t => {
        let data = combined[t];
        let totalGames = data.wins + data.losses;
        let winPct = totalGames > 0 ? (data.wins / totalGames) : 0;
        return { 
            team: data.team, 
            wins: data.wins, 
            losses: data.losses, 
            pts: Number(data.pts.toFixed(1)), 
            against: Number(data.against.toFixed(1)), 
            winPct 
        };
    });
}

function sortTeamsTable(column) {
    if (teamSortColumn === column) teamSortDirection = teamSortDirection === 'asc' ? 'desc' : 'asc';
    else { teamSortColumn = column; teamSortDirection = 'asc'; }
    renderData();
}

function sortStandingsTable(tableType, column) {
    let state = standingsSortState[tableType];
    if (state.column === column) state.direction = state.direction === 'asc' ? 'desc' : 'asc';
    else { state.column = column; state.direction = column === 'winPct' || column === 'wins' || column === 'pts' ? 'desc' : 'asc'; }
    renderStandingsTables();
}

function calculateRankings(activeOnly = false) {
    let stats = {};
    if (realmData.standings) {
        realmData.standings.forEach(row => {
            let name = row.team.trim();
            if (name) stats[name] = { firsts: 0, seconds: 0, thirds: 0, lasts: 0, playoffApps: 0, bestRecordReg: 0, mostPtsReg: 0 };
        });
    }

    // Past seasons, plus the current season once its regular season is over (after week 14):
    // playoff spots, best record, most points and last place count then; 1st, 2nd and 3rd
    // count once each of those games is final (week 17).
    const seasonDetails = (realmData.seasons || []).map(season => realmData.pastSeasonDetails ? realmData.pastSeasonDetails[season.year] : null);
    const live = getLiveSeasonHistory();
    if (live && live.regDone) seasonDetails.push(live);

    {
        seasonDetails.forEach(details => {
            if (!details) return;

            if (details.championship && (details.championship.winner === 1 || details.championship.winner === 2)) {
                const champWinnerTeam = details.championship.winner === 2 ? details.championship.t2 : details.championship.t1;
                let matchedC = Object.keys(stats).find(k => k.toLowerCase() === champWinnerTeam.toLowerCase()) || champWinnerTeam;
                if (matchedC && stats[matchedC]) stats[matchedC].firsts += 1;

                const champLoserTeam = details.championship.winner === 2 ? details.championship.t1 : details.championship.t2;
                let matchedR = Object.keys(stats).find(k => k.toLowerCase() === champLoserTeam.toLowerCase()) || champLoserTeam;
                if (matchedR && stats[matchedR]) stats[matchedR].seconds += 1;
            }

            if (details.thirdPlaceGame && (details.thirdPlaceGame.winner === 1 || details.thirdPlaceGame.winner === 2)) {
                const tpWinnerTeam = details.thirdPlaceGame.winner === 2 ? details.thirdPlaceGame.t2 : details.thirdPlaceGame.t1;
                let matchedTP = Object.keys(stats).find(k => k.toLowerCase() === tpWinnerTeam.toLowerCase()) || tpWinnerTeam;
                if (matchedTP && stats[matchedTP]) stats[matchedTP].thirds += 1;
            }

            if (details.standings && details.standings.length > 0) {
                const lastTeamObj = details.standings[details.standings.length - 1];
                if (lastTeamObj) {
                    let matchedS = Object.keys(stats).find(k => k.toLowerCase() === lastTeamObj.team.toLowerCase()) || lastTeamObj.team;
                    if (matchedS && stats[matchedS]) stats[matchedS].lasts += 1;
                }

                let bestW = details.standings[0].w;
                let topTeamObj = details.standings.find(st => st.w === bestW);
                if (topTeamObj) {
                    let matchedBR = Object.keys(stats).find(k => k.toLowerCase() === topTeamObj.team.toLowerCase());
                    if (matchedBR && stats[matchedBR]) stats[matchedBR].bestRecordReg += 1;
                }

                let maxPts = -1;
                details.standings.forEach(st => { if ((st.pts || 0) > maxPts) maxPts = st.pts || 0; });
                if (maxPts > 0) {
                    details.standings.filter(st => (st.pts || 0) === maxPts).forEach(st => {
                        let matchedMP = Object.keys(stats).find(k => k.toLowerCase() === st.team.toLowerCase());
                        if (matchedMP && stats[matchedMP]) stats[matchedMP].mostPtsReg += 1;
                    });
                }
            }

            let playoffTeams = new Set();
            if (details.byes) details.byes.forEach(b => { if (b.team) playoffTeams.add(b.team.trim()); });
            if (details.quarterfinals) details.quarterfinals.forEach(q => { if (q.t1) playoffTeams.add(q.t1.trim()); if (q.t2) playoffTeams.add(q.t2.trim()); });
            if (details.semifinals) details.semifinals.forEach(sf => { if (sf.t1) playoffTeams.add(sf.t1.trim()); if (sf.t2) playoffTeams.add(sf.t2.trim()); });

            playoffTeams.forEach(ptName => {
                let matchedKey = Object.keys(stats).find(k => k.toLowerCase() === ptName.toLowerCase());
                if (matchedKey && stats[matchedKey]) stats[matchedKey].playoffApps += 1;
            });
        });
    }

    let arr = Object.keys(stats).filter(team => !activeOnly || isActiveHouse(team)).map(team => {
        let data = stats[team];
        let pts = (data.firsts * 5) + (data.seconds * 2) + (data.thirds * 1.5) + (data.playoffApps * 0.5) + (data.bestRecordReg * 1) + (data.mostPtsReg * 1) + (data.lasts * -1);
        return { rawTeam: team, team: formatNameWithBanner(team), firsts: data.firsts, seconds: data.seconds, thirds: data.thirds, lasts: data.lasts,
                 playoffApps: data.playoffApps, bestRecordReg: data.bestRecordReg, mostPtsReg: data.mostPtsReg, pts };
    });

    arr.sort((a, b) => b.pts - a.pts);

    let rankedArr = [];
    let currentRank = 1;
    for (let i = 0; i < arr.length; i++) {
        if (i > 0 && arr[i].pts === arr[i - 1].pts) {
            let prevRankNum = rankedArr[i - 1].rankNum;
            rankedArr.push({ ...arr[i], rankNum: prevRankNum, displayRank: `${prevRankNum} (Tie)` });
            if (!rankedArr[i - 1].displayRank.includes("(Tie)")) rankedArr[i - 1].displayRank = `${prevRankNum} (Tie)`;
        } else {
            currentRank = i + 1;
            rankedArr.push({ ...arr[i], rankNum: currentRank, displayRank: `${currentRank}` });
        }
    }

    return rankedArr;
}

function calculateAccolades() {
    let records = {
        "Iron Throne: Most championships": { val: -1, teams: [] },
        "Running Up: Most 2nds": { val: -1, teams: [] },
        "3rd place finishes": { val: -1, teams: [] },
        "Most championship appearances": { val: -1, teams: [] },
        "Most playoff appearances": { val: -1, teams: [] },
        "Reek: last finishes": { val: -1, teams: [] },
        "Most Reg Season Wins": { val: -1, teams: [] },
        "Most Reg Season losses": { val: -1, teams: [] },
        "Most Playoff Wins": { val: -1, teams: [] },
        "Most Playoff losses": { val: -1, teams: [] },
        "Most seasons above .500": { val: -1, teams: [] },
        "Most seasons below .500": { val: -1, teams: [] },
        "Most first round byes earned": { val: -1, teams: [] },
        "Most seasons with best record": { val: -1, teams: [] },
        "Most seasons with most points": { val: -1, teams: [] },
        "Most top 3 scoring seasons": { val: -1, teams: [] },
        "Most bottom 3 scoring seasons": { val: -1, teams: [] },
        "Most seasons missing playoffs": { val: -1, teams: [] },
        "Consecutive winning seasons": { val: -1, teams: [] },
        "Consecutive losing seasons": { val: -1, teams: [] },
        "Consecutive playoff appearances": { val: -1, teams: [] },
        "Consecutive championship appearances": { val: -1, teams: [] },
        "Longest playoff drought": { val: -1, teams: [] },
        "Highest average career points": { val: -1, teams: [] },
        "Lowest average career points": { val: Infinity, teams: [] },

        "Most Points in a Season": { val: -1, teams: [] },
        "Least Points in a Season": { val: Infinity, teams: [] },
        "Best single season record": { val: -1, teams: [] },
        "Worst single season record": { val: Infinity, teams: [] },
        "Luckiest: Lowest Points Against": { val: Infinity, teams: [] },
        "Highest differential": { val: -Infinity, teams: [] },
        "Just Got In: Won the #6 seed on points for": { val: Infinity, teams: [] },
        "Just Knocked Out: Lost the #6 seed on points for": { val: Infinity, teams: [] },
        "Most improved season": { val: -Infinity, teams: [] },
        "Biggest Overachiever": { val: -Infinity, teams: [] },
        "Biggest Underachiever": { val: Infinity, teams: [] }
    };

    let teamStats = {};
    if (realmData.standings) {
        realmData.standings.forEach(row => {
            let name = row.team.trim();
            if (name) {
                teamStats[name] = { 
                    firsts: 0, seconds: 0, thirds: 0, champApps: 0, playoffApps: 0, 
                    lasts: 0, regWins: 0, regLosses: 0, playWins: 0, playLosses: 0,
                    above500: 0, below500: 0, byes: 0, bestRecords: 0, mostPtsSeasons: 0,
                    top3Pts: 0, bottom3Pts: 0, missedPlayoffs: 0, totalPts: 0, seasonsPlayed: 0
                };
            }
        });
    }

    let seasonHistories = {};

    // Past seasons plus whatever is settled in the current one (see getLiveSeasonHistory).
    const accoladeSeasons = (realmData.seasons || []).map(s => ({ year: s.year, details: realmData.pastSeasonDetails ? realmData.pastSeasonDetails[s.year] : null }));
    const liveHistory = getLiveSeasonHistory();
    if (liveHistory) accoladeSeasons.push({ year: liveHistory.year, details: liveHistory });

    // Until the regular season is over, the current season only adds to career win/loss totals.
    if (liveHistory && !liveHistory.regDone) {
        liveHistory.rowsToDate.forEach(st => {
            const key = Object.keys(teamStats).find(k => k.toLowerCase() === String(st.team || '').trim().toLowerCase());
            if (!key) return;
            teamStats[key].regWins += (st.w || 0);
            teamStats[key].regLosses += (st.l || 0);
        });
    }

    if (accoladeSeasons.length) {
        accoladeSeasons.forEach(season => {
            const details = season.details;
            if (!details) return;

            let playoffTeams = new Set();
            if (details.byes) details.byes.forEach(b => { if (b.team) playoffTeams.add(b.team.trim().toLowerCase()); });
            if (details.quarterfinals) details.quarterfinals.forEach(q => { if (q.t1) playoffTeams.add(q.t1.trim().toLowerCase()); if (q.t2) playoffTeams.add(q.t2.trim().toLowerCase()); });
            if (details.semifinals) details.semifinals.forEach(sf => { if (sf.t1) playoffTeams.add(sf.t1.trim().toLowerCase()); if (sf.t2) playoffTeams.add(sf.t2.trim().toLowerCase()); });

            let champTeams = new Set();
            if (details.championship) {
                if (details.championship.t1) champTeams.add(details.championship.t1.trim().toLowerCase());
                if (details.championship.t2) champTeams.add(details.championship.t2.trim().toLowerCase());
            }

            if (details.standings && details.standings.length > 0) {
                let ptsSorted = [...details.standings].sort((a, b) => (b.pts || 0) - (a.pts || 0));
                let maxSeasonPts = ptsSorted[0] ? ptsSorted[0].pts : -1;

                details.standings.forEach((st, idx) => {
                    let tName = st.team.trim();
                    let pts = st.pts || 0;
                    let against = st.against || 0;
                    let diff = pts - against;
                    let w = st.w || 0;
                    let l = st.l || 0;
                    let isPlayoff = playoffTeams.has(tName.toLowerCase());
                    let isChamp = champTeams.has(tName.toLowerCase());

                    if (!teamStats[tName]) {
                        teamStats[tName] = { 
                            firsts: 0, seconds: 0, thirds: 0, champApps: 0, playoffApps: 0, 
                            lasts: 0, regWins: 0, regLosses: 0, playWins: 0, playLosses: 0,
                            above500: 0, below500: 0, byes: 0, bestRecords: 0, mostPtsSeasons: 0,
                            top3Pts: 0, bottom3Pts: 0, missedPlayoffs: 0, totalPts: 0, seasonsPlayed: 0
                        };
                    }

                    teamStats[tName].regWins += w;
                    teamStats[tName].regLosses += l;
                    teamStats[tName].totalPts += pts;
                    teamStats[tName].seasonsPlayed += 1;

                    if (w > l) teamStats[tName].above500 += 1;
                    if (l > w) teamStats[tName].below500 += 1;
                    if (idx === 0 || idx === 1) teamStats[tName].byes += 1;
                    if (idx === 0) teamStats[tName].bestRecords += 1;
                    if (pts === maxSeasonPts) teamStats[tName].mostPtsSeasons += 1;

                    let ptsRank = ptsSorted.findIndex(p => p.team.trim().toLowerCase() === tName.toLowerCase()) + 1;
                    let standingRank = idx + 1;
                    if (ptsRank <= 3) teamStats[tName].top3Pts += 1;
                    if (ptsRank >= details.standings.length - 2) teamStats[tName].bottom3Pts += 1;
                    if (!isPlayoff) teamStats[tName].missedPlayoffs += 1;
                    if (idx === details.standings.length - 1) teamStats[tName].lasts += 1;

                    if (!seasonHistories[tName]) seasonHistories[tName] = [];
                    seasonHistories[tName].push({
                        year: parseInt(season.year), w, l, pts, against, diff, rank: standingRank, ptsRank, isPlayoff, isChamp
                    });

                    let pKey = "Most Points in a Season";
                    if (pts > (records[pKey].rawVal !== undefined ? records[pKey].rawVal : -1)) {
                        records[pKey].val = `${pts} (${season.year})`; records[pKey].rawVal = pts; records[pKey].teams = [tName];
                    } else if (pts === records[pKey].rawVal) records[pKey].teams.push(tName);

                    let lPtsKey = "Least Points in a Season";
                    if (pts < (records[lPtsKey].rawVal !== undefined ? records[lPtsKey].rawVal : Infinity)) {
                        records[lPtsKey].val = `${pts} (${season.year})`; records[lPtsKey].rawVal = pts; records[lPtsKey].teams = [tName];
                    } else if (pts === records[lPtsKey].rawVal) records[lPtsKey].teams.push(tName);

                    let winPct = (w + l) > 0 ? (w / (w + l)) : 0;
                    let recKey = "Best single season record";
                    if (winPct > (records[recKey].rawVal !== undefined ? records[recKey].rawVal : -1)) {
                        records[recKey].val = `${w}-${l} (${season.year})`; records[recKey].rawVal = winPct; records[recKey].teams = [tName];
                    } else if (winPct === records[recKey].rawVal) records[recKey].teams.push(tName);

                    let worstRecKey = "Worst single season record";
                    if (winPct < (records[worstRecKey].rawVal !== undefined ? records[worstRecKey].rawVal : Infinity)) {
                        records[worstRecKey].val = `${w}-${l} (${season.year})`; records[worstRecKey].rawVal = winPct; records[worstRecKey].teams = [tName];
                    } else if (winPct === records[worstRecKey].rawVal) records[worstRecKey].teams.push(tName);

                    let luckKey = "Luckiest: Lowest Points Against";
                    if (against > 0 && against < (records[luckKey].rawVal !== undefined ? records[luckKey].rawVal : Infinity)) {
                        records[luckKey].val = `${against} PA (${season.year})`; records[luckKey].rawVal = against; records[luckKey].teams = [tName];
                    } else if (against > 0 && against === records[luckKey].rawVal) records[luckKey].teams.push(tName);

                    let diffKey = "Highest differential";
                    if (diff > (records[diffKey].rawVal !== undefined ? records[diffKey].rawVal : -Infinity)) {
                        records[diffKey].val = `${diff > 0 ? '+' : ''}${diff.toFixed(1)} (${season.year})`; records[diffKey].rawVal = diff; records[diffKey].teams = [tName];
                    } else if (records[diffKey].rawVal !== undefined && Math.abs(diff - records[diffKey].rawVal) < 0.01) records[diffKey].teams.push(tName);

                    let overVal = ptsRank - standingRank;
                    let overKey = "Biggest Overachiever";
                    if (overVal > (records[overKey].rawVal !== undefined ? records[overKey].rawVal : -Infinity)) {
                        records[overKey].val = `+${overVal} Ranks (${season.year})`; records[overKey].rawVal = overVal; records[overKey].teams = [tName];
                    } else if (records[overKey].rawVal !== undefined && overVal === records[overKey].rawVal) records[overKey].teams.push(tName);

                    let underVal = ptsRank - standingRank;
                    let underKey = "Biggest Underachiever";
                    if (underVal < (records[underKey].rawVal !== undefined ? records[underKey].rawVal : Infinity)) {
                        records[underKey].val = `${underVal} Ranks (${season.year})`; records[underKey].rawVal = underVal; records[underKey].teams = [tName];
                    } else if (records[underKey].rawVal !== undefined && underVal === records[underKey].rawVal) records[underKey].teams.push(tName);
                });

                // Just Got In / Just Knocked Out: the #6 and #7 seeds finished with the same
                // record and points for decided it. Smallest points-for margin wins both.
                const s6 = details.standings[5], s7 = details.standings[6];
                const sameRecord = s6 && s7 && (s6.w || 0) === (s7.w || 0) && (s6.l || 0) === (s7.l || 0) && (s6.t || 0) === (s7.t || 0);
                const lineHeld = s6 && s7 && (playoffTeams.size === 0 || (playoffTeams.has(s6.team.trim().toLowerCase()) && !playoffTeams.has(s7.team.trim().toLowerCase())));
                if (sameRecord && lineHeld) {
                    const margin = Math.round(((s6.pts || 0) - (s7.pts || 0)) * 10) / 10;
                    const label = `by ${margin.toFixed(1)} PF (${season.year})`;
                    [["Just Got In: Won the #6 seed on points for", s6], ["Just Knocked Out: Lost the #6 seed on points for", s7]].forEach(([key, team]) => {
                        const rec = records[key];
                        if (rec.rawVal === undefined || margin < rec.rawVal) { rec.val = label; rec.rawVal = margin; rec.teams = [team.team.trim()]; }
                        else if (margin === rec.rawVal) { rec.val += `, ${label}`; rec.teams.push(team.team.trim()); }
                    });
                }
            }

            if (details.championship) {
                let c1 = details.championship.t1 ? details.championship.t1.trim() : "";
                let c2 = details.championship.t2 ? details.championship.t2.trim() : "";
                let winnerNum = details.championship.winner;

                const findMatchingTeamKey = (name) => {
                    if (!name) return null;
                    let cleanName = name.toLowerCase();
                    return Object.keys(teamStats).find(k => k.toLowerCase() === cleanName || cleanName.includes(k.toLowerCase()) || k.toLowerCase().includes(cleanName));
                };

                let matchedC1 = findMatchingTeamKey(c1);
                let matchedC2 = findMatchingTeamKey(c2);

                if (winnerNum === 1 || winnerNum === 2) {
                    let champKey = winnerNum === 2 ? matchedC2 : matchedC1;
                    let runnerKey = winnerNum === 2 ? matchedC1 : matchedC2;
                    if (champKey && teamStats[champKey]) teamStats[champKey].firsts += 1;
                    if (runnerKey && teamStats[runnerKey]) teamStats[runnerKey].seconds += 1;
                }
                [matchedC1, matchedC2].forEach(key => {
                    if (key && teamStats[key]) teamStats[key].champApps += 1;
                });
            }

            if (details.thirdPlaceGame) {
                let tpWinner = details.thirdPlaceGame.winner === 2 ? details.thirdPlaceGame.t2 : details.thirdPlaceGame.t1;
                if (tpWinner && teamStats[tpWinner]) teamStats[tpWinner].thirds += 1;
            }

            playoffTeams.forEach(ptName => {
                let matchedKey = Object.keys(teamStats).find(k => k.toLowerCase() === ptName.toLowerCase());
                if (matchedKey && teamStats[matchedKey]) teamStats[matchedKey].playoffApps += 1;
            });

            const processPlayoffGame = (game) => {
                if (!game || (game.winner !== 1 && game.winner !== 2)) return;
                let wTeam = game.winner === 2 ? game.t2 : game.t1;
                let lTeam = game.winner === 2 ? game.t1 : game.t2;
                if (wTeam && teamStats[wTeam]) teamStats[wTeam].playWins += 1;
                if (lTeam && teamStats[lTeam]) teamStats[lTeam].playLosses += 1;
            };

            if (details.quarterfinals) details.quarterfinals.forEach(processPlayoffGame);
            if (details.semifinals) details.semifinals.forEach(processPlayoffGame);
            if (details.thirdPlaceGame) processPlayoffGame(details.thirdPlaceGame);
            if (details.championship) processPlayoffGame(details.championship);
        });
    }

    Object.keys(seasonHistories).forEach(tName => {
        let hList = seasonHistories[tName].sort((a, b) => a.year - b.year);
        let maxWinStreak = 0, currWinStreak = 0;
        let maxLoseStreak = 0, currLoseStreak = 0;
        let maxPlayoffStreak = 0, currPlayoffStreak = 0;
        let maxDroughtStreak = 0, currDroughtStreak = 0;
        let maxChampStreak = 0, currChampStreak = 0;

        for (let i = 0; i < hList.length; i++) {
            let s = hList[i];
            if (s.w > s.l) { currWinStreak++; maxWinStreak = Math.max(maxWinStreak, currWinStreak); } else { currWinStreak = 0; }
            if (s.l > s.w) { currLoseStreak++; maxLoseStreak = Math.max(maxLoseStreak, currLoseStreak); } else { currLoseStreak = 0; }

            if (s.isPlayoff) { currPlayoffStreak++; maxPlayoffStreak = Math.max(maxPlayoffStreak, currPlayoffStreak); currDroughtStreak = 0; } 
            else { currDroughtStreak++; maxDroughtStreak = Math.max(maxDroughtStreak, currDroughtStreak); currPlayoffStreak = 0; }

            if (s.isChamp) { currChampStreak++; maxChampStreak = Math.max(maxChampStreak, currChampStreak); } else { currChampStreak = 0; }

            if (i > 0 && hList[i - 1].year === s.year - 1) {
                let jump = hList[i - 1].rank - s.rank;
                let impKey = "Most improved season";
                if (jump > (records[impKey].rawVal !== undefined ? records[impKey].rawVal : -Infinity)) {
                    records[impKey].val = `+${jump} Ranks (${s.year})`; records[impKey].rawVal = jump; records[impKey].teams = [tName];
                } else if (records[impKey].rawVal !== undefined && jump === records[impKey].rawVal && jump > 0) {
                    records[impKey].teams.push(tName);
                }
            }
        }

        teamStats[tName].consecWinning = maxWinStreak;
        teamStats[tName].consecLosing = maxLoseStreak;
        teamStats[tName].consecPlayoffs = maxPlayoffStreak;
        teamStats[tName].consecDrought = maxDroughtStreak;
        teamStats[tName].consecChampApps = maxChampStreak;
    });

    Object.keys(teamStats).forEach(tName => {
        let ts = teamStats[tName];
        const checkMax = (key, val) => {
            if (val > records[key].val) { records[key].val = val; records[key].teams = [tName]; }
            else if (val === records[key].val && val > 0) { records[key].teams.push(tName); }
        };

        checkMax("Iron Throne: Most championships", ts.firsts);
        checkMax("Running Up: Most 2nds", ts.seconds);
        checkMax("3rd place finishes", ts.thirds);
        checkMax("Most championship appearances", ts.champApps);
        checkMax("Most playoff appearances", ts.playoffApps);
        checkMax("Reek: last finishes", ts.lasts);
        checkMax("Most Reg Season Wins", ts.regWins);
        checkMax("Most Reg Season losses", ts.regLosses);
        checkMax("Most Playoff Wins", ts.playWins);
        checkMax("Most Playoff losses", ts.playLosses);
        checkMax("Most seasons above .500", ts.above500);
        checkMax("Most seasons below .500", ts.below500);
        checkMax("Most first round byes earned", ts.byes);
        checkMax("Most seasons with best record", ts.bestRecords);
        checkMax("Most seasons with most points", ts.mostPtsSeasons);
        checkMax("Most top 3 scoring seasons", ts.top3Pts);
        checkMax("Most bottom 3 scoring seasons", ts.bottom3Pts);
        checkMax("Most seasons missing playoffs", ts.missedPlayoffs);
        checkMax("Consecutive winning seasons", ts.consecWinning);
        checkMax("Consecutive losing seasons", ts.consecLosing);
        checkMax("Consecutive playoff appearances", ts.consecPlayoffs);
        checkMax("Consecutive championship appearances", ts.consecChampApps);
        checkMax("Longest playoff drought", ts.consecDrought);

        if (ts.seasonsPlayed > 0) {
            let avgPts = (ts.totalPts / ts.seasonsPlayed).toFixed(1);
            let hAvgKey = "Highest average career points";
            if (avgPts > (records[hAvgKey].rawVal !== undefined ? records[hAvgKey].rawVal : -1)) {
                records[hAvgKey].val = `${avgPts} pts/yr`; records[hAvgKey].rawVal = avgPts; records[hAvgKey].teams = [tName];
            } else if (records[hAvgKey].rawVal !== undefined && avgPts === records[hAvgKey].rawVal) records[hAvgKey].teams.push(tName);

            let lAvgKey = "Lowest average career points";
            if (avgPts < (records[lAvgKey].rawVal !== undefined ? records[lAvgKey].rawVal : Infinity)) {
                records[lAvgKey].val = `${avgPts} pts/yr`; records[lAvgKey].rawVal = avgPts; records[lAvgKey].teams = [tName];
            } else if (records[lAvgKey].rawVal !== undefined && avgPts === records[lAvgKey].rawVal) records[lAvgKey].teams.push(tName);
        }
    });

    return records;
}

function renderAccolades() {
    let acc = calculateAccolades();
    let careerBody = document.getElementById('career-accolades-body');
    let singleBody = document.getElementById('singleseason-accolades-body');
    if (!careerBody || !singleBody) return;

    let careerHtml = '';
    let singleHtml = '';

    for (let title in acc) {
        let data = acc[title];
        let formattedTeams = data.teams.length > 0 ? data.teams.map(t => formatNameWithBanner(t)).join(', ') : '-';
        let valDisplay = data.val === -1 || data.val === Infinity || data.val === -Infinity ? '-' : data.val;
        
        let rowHtml = `
            <tr>
                <td><strong>${title}</strong></td>
                <td>${formattedTeams}</td>
                <td><strong style="color:var(--border-gold);">${valDisplay}</strong></td>
            </tr>
        `;

        if (typeof data.val === 'string' && data.val.includes('(') && data.val.includes(')')) {
            singleHtml += rowHtml;
        } else {
            careerHtml += rowHtml;
        }
    }

    careerBody.innerHTML = careerHtml;
    singleBody.innerHTML = singleHtml;
}

// doneWeek = last fully finished week. Games after it show live scores (or nothing) and no winner,
// and later rounds stay "TBD" instead of guessing. Past seasons pass nothing (everything is final).
function syncBracketData(details, doneWeek = FINAL_WEEK) {
    if (!details || !details.standings || details.standings.length < 6) return;
    const isLive = doneWeek < FINAL_WEEK;

    if (!details.quarterfinals) details.quarterfinals = [];
    if (!details.semifinals) details.semifinals = [];

    details.byes = [{ team: details.standings[0].team }, { team: details.standings[1].team }];

    if (!details.quarterfinals || details.quarterfinals.length < 2 || !details.quarterfinals[0].t1) {
        details.quarterfinals = [
            { t1: details.standings[2].team, t2: details.standings[5].team, winner: 0 },
            { t1: details.standings[3].team, t2: details.standings[4].team, winner: 0 }
        ];
    } else {
        details.quarterfinals[0].t1 = details.standings[2].team;
        details.quarterfinals[0].t2 = details.standings[5].team;
        details.quarterfinals[1].t1 = details.standings[3].team;
        details.quarterfinals[1].t2 = details.standings[4].team;
    }

    let yr = details.year || (realmData.seasons && realmData.seasons.find(s => realmData.pastSeasonDetails[s.year] === details)?.year);
    let rd1Week = playoffStartWeek(yr);
    let semisWeek = rd1Week + 1;
    let champWeek = rd1Week + 2;

    const resolveMatchupData = (t1, t2, weekNum) => {
        let target1 = (t1 || "").trim().toLowerCase();
        let target2 = (t2 || "").trim().toLowerCase();
        
        if (!target1 || !target2 || target1 === 'tbd' || target2 === 'tbd') {
            return { winner: 0, score1: undefined, score2: undefined };
        }

        let dataset = details.archivedMatchups;
        if (!dataset || dataset.length === 0) {
            const builtIn = getHistoricalMatchups(yr);
            if (builtIn) dataset = builtIn;
        }

        if (!dataset || !Array.isArray(dataset)) return { winner: 0, score1: undefined, score2: undefined };

        let weekMatches = dataset.filter(m => String(m.week) === String(weekNum));
        let matchupPairs = {};
        
        weekMatches.forEach(m => {
            let mId = m.matchup_id || `${m.roster_id || m.owner}`;
            if (!matchupPairs[mId]) matchupPairs[mId] = [];
            matchupPairs[mId].push(m);
        });

        for (let mId in matchupPairs) {
            let pair = matchupPairs[mId];
            if (pair.length >= 2) {
                let p0House = (pair[0].houseName || pair[0].team1House || pair[0].owner || "").trim().toLowerCase();
                let p1House = (pair[1].houseName || pair[1].team2House || pair[1].opponentOwner || "").trim().toLowerCase();

                let match0T1 = p0House.includes(target1) || target1.includes(p0House);
                let match1T2 = p1House.includes(target2) || target2.includes(p1House);
                let match0T2 = p0House.includes(target2) || target2.includes(p0House);
                let match1T1 = p1House.includes(target1) || target1.includes(p1House);

                if ((match0T1 && match1T2) || (match0T2 && match1T1)) {
                    let objA = pair[0];
                    let objB = pair[1];
                    let aHouse = (objA.houseName || objA.team1House || objA.owner || "").trim().toLowerCase();

                    let aIsTarget1 = aHouse.includes(target1) || target1.includes(aHouse);
                    let scoreTarget1 = aIsTarget1 ? Number(objA.points) : Number(objB.points);
                    let scoreTarget2 = aIsTarget1 ? Number(objB.points) : Number(objA.points);

                    scoreTarget1 = isNaN(scoreTarget1) ? 0 : scoreTarget1;
                    scoreTarget2 = isNaN(scoreTarget2) ? 0 : scoreTarget2;

                    let win = 0;
                    if (scoreTarget1 > scoreTarget2) win = 1;
                    else if (scoreTarget2 > scoreTarget1) win = 2;

                    return { winner: win, score1: scoreTarget1, score2: scoreTarget2 };
                }
            }
        }

        // Fallback for flat custom items
        for (let m of weekMatches) {
            let o1 = (m.houseName || m.team1House || m.owner || m.house || "").trim().toLowerCase();
            let o2 = (m.team2House || m.opponentOwner || m.opponent || "").trim().toLowerCase();

            if ((o1.includes(target1) && o2.includes(target2)) || (o1.includes(target2) && o2.includes(target1))) {
                let s1 = 0, s2 = 0;
                if (m.score && typeof m.score === 'string') {
                    let parts = m.score.split(" - ");
                    s1 = parseFloat(parts[0]) || 0;
                    s2 = parseFloat(parts[1]) || 0;
                } else {
                    s1 = m.score1 !== undefined ? m.score1 : (m.points || 0);
                    s2 = m.score2 !== undefined ? m.score2 : (m.points || 0);
                }

                let isO1Target = o1.includes(target1) || target1.includes(o1);
                let finalS1 = isO1Target ? s1 : s2;
                let finalS2 = isO1Target ? s2 : s1;

                let win = 0;
                if (Number(finalS1) > Number(finalS2)) win = 1;
                else if (Number(finalS2) > Number(finalS1)) win = 2;

                return { winner: win, score1: Number(finalS1), score2: Number(finalS2) };
            }
        }

        return { winner: 0, score1: undefined, score2: undefined };
    };

    const seedOf = (team) => details.standings.findIndex(st => st.team.trim().toLowerCase() === String(team || '').trim().toLowerCase());

    // Fills in one game's scores, winner and status ('final', 'live' or 'upcoming').
    const applyResult = (game, weekNum) => {
        if (!game.t1 || !game.t2) {
            if (isLive) { game.score1 = undefined; game.score2 = undefined; game.winner = 0; }
            game.status = 'upcoming';
            return;
        }
        let res = resolveMatchupData(game.t1, game.t2, weekNum);
        let hasScores = res.score1 !== undefined && res.score2 !== undefined;
        if (weekNum > doneWeek) {
            let started = hasScores && (res.score1 + res.score2) > 0;
            game.score1 = started ? res.score1 : undefined;
            game.score2 = started ? res.score2 : undefined;
            game.winner = 0;
            game.status = started ? 'live' : 'upcoming';
            return;
        }
        game.status = 'final';
        game.score1 = res.score1;
        game.score2 = res.score2;
        if (hasScores && res.score1 !== res.score2) {
            game.winner = res.score1 > res.score2 ? 1 : 2;
        } else if (hasScores && (res.score1 + res.score2) > 0) {
            // Exact tie: the higher seed advances
            let s1 = seedOf(game.t1), s2 = seedOf(game.t2);
            game.winner = (s2 !== -1 && (s1 === -1 || s2 < s1)) ? 2 : 1;
        } else if (!game.winner || game.winner === 0) {
            game.winner = res.winner;
        }
    };

    // Winner/loser of a game. Live seasons say "" (TBD) until it's decided;
    // past seasons keep the old fallback (higher score, else first team).
    const winnerOf = (g) => {
        if (g.winner === 1) return g.t1;
        if (g.winner === 2) return g.t2;
        if (isLive) return "";
        return Number(g.score2 || 0) > Number(g.score1 || 0) ? g.t2 : g.t1;
    };
    const loserOf = (g) => {
        let w = winnerOf(g);
        if (!w) return "";
        return w === g.t1 ? g.t2 : g.t1;
    };

    // 1. Resolve Quarterfinals (Week 15)
    details.quarterfinals.forEach((qf) => applyResult(qf, rd1Week));

    let qf0 = details.quarterfinals[0] || { t1: "", t2: "", winner: 0, score1: 0, score2: 0 };
    let qf1 = details.quarterfinals[1] || { t1: "", t2: "", winner: 0, score1: 0, score2: 0 };

    let qf0WinnerTeam = winnerOf(qf0);
    let qf1WinnerTeam = winnerOf(qf1);

    let rankQf0 = qf0WinnerTeam ? details.standings.findIndex(st => st.team.trim().toLowerCase() === qf0WinnerTeam.trim().toLowerCase()) : -1;
    let rankQf1 = qf1WinnerTeam ? details.standings.findIndex(st => st.team.trim().toLowerCase() === qf1WinnerTeam.trim().toLowerCase()) : -1;

    let semi1TeamA = details.byes[0].team; 
    let semi2TeamA = details.byes[1].team; 
    let semi1TeamB = "";
    let semi2TeamB = "";

    if (qf0WinnerTeam && qf1WinnerTeam) {
        if (rankQf0 > rankQf1) {
            semi1TeamB = qf0WinnerTeam;
            semi2TeamB = qf1WinnerTeam;
        } else {
            semi1TeamB = qf1WinnerTeam;
            semi2TeamB = qf0WinnerTeam;
        }
    } else if (!isLive) {
        semi1TeamB = qf0WinnerTeam || qf1WinnerTeam || "";
        semi2TeamB = qf1WinnerTeam || qf0WinnerTeam || "";
    }

    if (!details.semifinals || details.semifinals.length < 2) {
        details.semifinals = [
            { t1: semi1TeamA, t2: semi1TeamB, winner: 0 }, 
            { t1: semi2TeamA, t2: semi2TeamB, winner: 0 }
        ];
    } else {
        details.semifinals[0].t1 = semi1TeamA; 
        details.semifinals[0].t2 = semi1TeamB || (isLive ? "" : details.semifinals[0].t2);
        details.semifinals[1].t1 = semi2TeamA; 
        details.semifinals[1].t2 = semi2TeamB || (isLive ? "" : details.semifinals[1].t2);
    }

    // 2. Resolve Semifinals (Week 16)
    details.semifinals.forEach((sf) => applyResult(sf, semisWeek));

    let s0 = details.semifinals[0] || { t1: "", t2: "", winner: 0, score1: 0, score2: 0 };
    let s1 = details.semifinals[1] || { t1: "", t2: "", winner: 0, score1: 0, score2: 0 };

    let semi0WinnerTeam = winnerOf(s0);
    let semi0LoserTeam = loserOf(s0);
    let semi1WinnerTeam = winnerOf(s1);
    let semi1LoserTeam = loserOf(s1);

    if (!details.championship) {
        details.championship = { t1: "", t2: "", winner: 0 };
    }
    // Strict fallback assignment guaranteeing t2 populates from s1.t2 if resolver yields empty
    details.championship.t1 = semi0WinnerTeam || (isLive ? "" : details.semifinals[0].t1 || "");
    details.championship.t2 = semi1WinnerTeam || (isLive ? "" : details.semifinals[1].t2 || "");

    // 3. Resolve Championship & Third Place (Week 17)
    applyResult(details.championship, champWeek);

    if (!details.thirdPlaceGame) {
        details.thirdPlaceGame = { t1: "", t2: "", winner: 0 };
    }
    details.thirdPlaceGame.t1 = semi0LoserTeam; 
    details.thirdPlaceGame.t2 = semi1LoserTeam;

    applyResult(details.thirdPlaceGame, champWeek);
}

function getTeamSeedWithLabel(details, teamName) {
    if (!details || !details.standings || !teamName) return "";
    let index = details.standings.findIndex(st => st.team.trim().toLowerCase() === teamName.trim().toLowerCase());
    return index !== -1 ? `(#${index + 1}) ` : "";
}

function getMasterOfCoin(details) {
    if (!details || !details.standings || details.standings.length === 0) return "-";
    let topTeam = details.standings[0];
    let maxPts = topTeam.pts || 0;
    let topTeams = [topTeam.team];

    for (let i = 1; i < details.standings.length; i++) {
        let p = details.standings[i].pts || 0;
        if (p > maxPts) { maxPts = p; topTeams = [details.standings[i].team]; }
        else if (p === maxPts) { topTeams.push(details.standings[i].team); }
    }

    return topTeams.map(t => formatNameWithBanner(t)).join(', ');
}








function renderPastSeasonsDropdownAndPages() {
    const dropdownContainer = document.getElementById('past-seasons-dropdown');
    const pagesContainer = document.getElementById('past-seasons-pages-container');
    if (!dropdownContainer || !pagesContainer) return;

    if (!realmData.pastSeasonDetails) realmData.pastSeasonDetails = {};

    let dropdownHtml = '';
    let pagesHtml = '';

    const years = realmData.seasons ? realmData.seasons.map(s => s.year).sort((a, b) => parseInt(b) - parseInt(a)) : [];
    const availableTeams = getAvailableTeams();

    years.forEach(year => {
        if (!realmData.pastSeasonDetails[year]) return;
        dropdownHtml += `<button onclick="switchPage('past-season-${year}')">${year} Season</button>`;

        const details = realmData.pastSeasonDetails[year];
// Only sync brackets if the past season isn't locked/concluded yet
if (!details.isLocked) {
    syncBracketData(details);
}

        let standingsRows = details.standings.map((row, idx) => {
            const teamNameVal = row.owner || row.team.replace(/\([^)]*\)/g, '').trim();
            const ptsVal = row.pts !== undefined ? row.pts : 1200;
            const againstVal = row.against !== undefined ? row.against : 0;
            const diffVal = (ptsVal - againstVal).toFixed(1);
            const formattedDiff = diffVal > 0 ? `+${diffVal}` : diffVal;

            return `
                <tr class="${seedRowClass(idx, details.standings.length)}">
                    <td>${seedRankCell(idx)}</td>
                    <td><strong>${formatNameWithBanner(row.team)}</strong></td>
                    <td>${formatNameWithBanner(teamNameVal)}</td>
                    <td>${row.w}</td>
                    <td>${row.l}</td>
                    <td>${Number(ptsVal).toLocaleString()}</td>
                    <td>${Number(againstVal).toLocaleString()}</td>
                    <td><strong style="color:var(--text-main);">${formattedDiff}</strong></td>
                </tr>
            `;
        }).join('');

        let qfHtml = details.quarterfinals.map((qf) => {
            let rawS1 = qf.score1 !== undefined ? qf.score1 : (qf.pts1 !== undefined ? qf.pts1 : qf.team1Score);
            let rawS2 = qf.score2 !== undefined ? qf.score2 : (qf.pts2 !== undefined ? qf.pts2 : qf.team2Score);
            let s1 = rawS1 !== undefined && rawS1 !== null ? ` <span class="bracket-score">${Number(rawS1).toFixed(2)}</span>` : '';
            let s2 = rawS2 !== undefined && rawS2 !== null ? ` <span class="bracket-score">${Number(rawS2).toFixed(2)}</span>` : '';
            return `
                <div class="bracket-matchup">
                    <div class="bracket-team ${qf.winner === 1 ? 'winner' : ''}"><span>${getTeamSeedWithLabel(details, qf.t1)}${formatNameWithBanner(qf.t1)}</span>${s1}</div>
                    <div class="bracket-team ${qf.winner === 2 ? 'winner' : ''}"><span>${getTeamSeedWithLabel(details, qf.t2)}${formatNameWithBanner(qf.t2)}</span>${s2}</div>
                </div>
            `;
        }).join('');

        let semisHtml = details.semifinals.map((semi) => {
            let rawS1 = semi.score1 !== undefined ? semi.score1 : (semi.pts1 !== undefined ? semi.pts1 : semi.team1Score);
            let rawS2 = semi.score2 !== undefined ? semi.score2 : (semi.pts2 !== undefined ? semi.pts2 : semi.team2Score);
            let s1 = rawS1 !== undefined && rawS1 !== null ? ` <span class="bracket-score">${Number(rawS1).toFixed(2)}</span>` : '';
            let s2 = rawS2 !== undefined && rawS2 !== null ? ` <span class="bracket-score">${Number(rawS2).toFixed(2)}</span>` : '';
            return `
                <div class="bracket-matchup">
                    <div class="bracket-team ${semi.winner === 1 ? 'winner' : ''}"><span>${getTeamSeedWithLabel(details, semi.t1)}${formatNameWithBanner(semi.t1 || 'TBD')}</span>${s1}</div>
                    <div class="bracket-team ${semi.winner === 2 ? 'winner' : ''}"><span>${getTeamSeedWithLabel(details, semi.t2)}${formatNameWithBanner(semi.t2 || 'TBD')}</span>${s2}</div>
                </div>
            `;
        }).join('');

        const tp = details.thirdPlaceGame || { t1: '', t2: '', winner: 0 };
        let tpRawS1 = tp.score1 !== undefined ? tp.score1 : (tp.pts1 !== undefined ? tp.pts1 : tp.team1Score);
        let tpRawS2 = tp.score2 !== undefined ? tp.score2 : (tp.pts2 !== undefined ? tp.pts2 : tp.team2Score);
        let tpS1 = tpRawS1 !== undefined && tpRawS1 !== null ? ` <span class="bracket-score">${Number(tpRawS1).toFixed(2)}</span>` : '';
        let tpS2 = tpRawS2 !== undefined && tpRawS2 !== null ? ` <span class="bracket-score">${Number(tpRawS2).toFixed(2)}</span>` : '';
        let tpHtml = `
            <div class="bracket-matchup">
                <div class="bracket-team ${tp.winner === 1 ? 'winner' : ''}"><span>${getTeamSeedWithLabel(details, tp.t1)}${formatNameWithBanner(tp.t1 || 'TBD')}</span>${tpS1}</div>
                <div class="bracket-team ${tp.winner === 2 ? 'winner' : ''}"><span>${getTeamSeedWithLabel(details, tp.t2)}${formatNameWithBanner(tp.t2 || 'TBD')}</span>${tpS2}</div>
            </div>
        `;

        const champ = details.championship || { t1: '', t2: '', winner: 0 };
        let champRawS1 = champ.score1 !== undefined ? champ.score1 : (champ.pts1 !== undefined ? champ.pts1 : champ.team1Score);
        let champRawS2 = champ.score2 !== undefined ? champ.score2 : (champ.pts2 !== undefined ? champ.pts2 : champ.team2Score);
        let champS1 = champRawS1 !== undefined && champRawS1 !== null ? ` <span class="bracket-score">${Number(champRawS1).toFixed(2)}</span>` : '';
        let champS2 = champRawS2 !== undefined && champRawS2 !== null ? ` <span class="bracket-score">${Number(champRawS2).toFixed(2)}</span>` : '';
        let champHtml = `
            <div class="bracket-matchup" style="border-color: var(--border-gold);">
                <div class="bracket-team ${champ.winner === 1 ? 'winner' : ''}"><span>${champ.winner === 1 ? '👑 ' : ''}${getTeamSeedWithLabel(details, champ.t1)}${formatNameWithBanner(champ.t1 || 'TBD')}</span>${champS1}</div>
                <div class="bracket-team ${champ.winner === 2 ? 'winner' : ''}"><span>${champ.winner === 2 ? '👑 ' : ''}${getTeamSeedWithLabel(details, champ.t2)}${formatNameWithBanner(champ.t2 || 'TBD')}</span>${champS2}</div>
            </div>
        `;

        let yearMatchupsSection = `
            <h3 style="font-family:'Cinzel',serif; color:var(--border-gold); margin: 2rem 0 1rem 0;">Weekly Matchup Scores</h3>
            <div class="page-header" style="border-bottom: none; margin-bottom: 1rem;">
                <div class="action-btn-group">
                    <select id="season-${year}-week-select" onchange="renderArchivedSeasonMatchups('${year}')" class="ui-select">
                        ${Array.from({ length: playoffStartWeek(year) + 2 }, (_, k) => k + 1).map(w => `<option value="${w}">${seasonWeekLabel(year, w)}${w >= playoffStartWeek(year) ? ` (W${w})` : ''}</option>`).join('')}
                    </select>
                </div>
            </div>
            <div class="matchups-grid" id="past-season-${year}-matchups-grid"></div>
        `;

        pagesHtml += `
            <section id="past-season-${year}" class="page">
                <div class="page-header">
                    <h2>${year} Season</h2>
                </div>
                ${renderSeasonHeadline(year)}
                <h3 style="font-family:'Cinzel',serif; color:var(--border-gold); margin-bottom:1rem;">Playoff Bracket</h3>
                ${renderBracketRounds(qfHtml, semisHtml, champHtml, tpHtml)}
                <h3 style="font-family:'Cinzel',serif; color:var(--border-gold); margin: 2rem 0 1rem 0;">Season Standings</h3>
                <div class="table-container table-compact">
                    <table class="season-standings">
                        <thead>
                            <tr><th>Rank</th><th>House / Owner</th><th>Team Name</th><th>W</th><th>L</th><th>Points</th><th>Against</th><th>Diff.</th></tr>
                        </thead>
                        <tbody>${standingsRows || '<tr><td colspan="8">No standings recorded.</td></tr>'}</tbody>
                    </table>
                </div>
                ${details.standings.length > PLAYOFF_TEAMS ? seedLegend(false) : ''}
                ${yearMatchupsSection}
                <div id="past-record-book-${year}" class="record-book"></div>
            </section>
        `;
    });

    dropdownContainer.innerHTML = dropdownHtml;
    pagesContainer.innerHTML = pagesHtml;

    years.forEach(yr => {
        if (document.getElementById(`past-season-${yr}-matchups-grid`)) {
            renderArchivedSeasonMatchups(yr);
        }
    });
}

// Season standings: the top 2 seeds get first-round byes, seeds 1-6 make the playoffs.
const PLAYOFF_TEAMS = 6, BYE_TEAMS = 2;
function seedRowClass(idx, count) {
    if (count < PLAYOFF_TEAMS + 1) return '';
    const cls = [idx < BYE_TEAMS ? 'seed-bye' : idx < PLAYOFF_TEAMS ? 'seed-playoff' : 'seed-out'];
    if (idx === BYE_TEAMS - 1) cls.push('seed-bye-line');
    if (idx === PLAYOFF_TEAMS - 1) cls.push('seed-cut-line');
    return cls.join(' ');
}
function seedRankCell(idx) {
    return `${idx + 1}${idx < BYE_TEAMS ? ' <span class="seed-tag bye" title="First-round playoff bye">BYE</span>' : ''}`;
}
function seedLegend(isLive) {
    return `<div class="seed-legend">
        <span><i class="seed-swatch bye"></i>First-round bye</span>
        <span><i class="seed-swatch playoff"></i>${isLive ? 'Playoff spot' : 'Made the playoffs'}</span>
        <span><i class="seed-swatch cut"></i>Playoff line</span>
    </div>`;
}

// The playoff bracket's rounds, for the current season and past seasons alike.
// Each round is labelled as a playoff round; the Championship gets the throne treatment
// and the Third Place Game a bronze one.
function renderBracketRounds(qfHtml, semisHtml, champHtml, tpHtml) {
    const title = (cls, eyebrow, name) => `<div class="bracket-round-title round-title ${cls}"><span class="rt-eyebrow">${eyebrow}</span><span class="rt-name">${name}</span></div>`;
    return `
        <div class="bracket-container">
            <div class="bracket-round">${title('rt-qf', 'Playoffs · Round 1', '⚔️ Quarterfinals')}${qfHtml}</div>
            <div class="bracket-round">${title('rt-sf', 'Playoffs · Round 2', '🛡️ Semifinals')}${semisHtml}</div>
            <div class="bracket-round">
                <div class="bracket-final-wrap">${title('rt-final', 'The Iron Throne', '👑 Championship')}${champHtml}</div>
                <div class="bracket-third-wrap">${title('rt-third', 'Consolation', '🥉 Third Place Game')}${tpHtml}</div>
            </div>
        </div>`;
}

// LIVE / FINAL / UPCOMING tag for a game or a week.
function gameStatusTag(status) {
    if (status === 'live') return '<span class="game-tag live">Live</span>';
    if (status === 'final') return '<span class="game-tag final">Final</span>';
    return '<span class="game-tag upcoming">Upcoming</span>';
}

// One current-season bracket game. Scores only once a game has started; winner only once it's final.
function renderLiveBracketGame(cs, game, isChampionship = false) {
    const status = game.status || 'upcoming';
    const showScores = status !== 'upcoming';
    const score = (v) => showScores && v !== undefined && v !== null ? ` <span class="bracket-score">${Number(v).toFixed(2)}</span>` : '';
    const crown = (n) => isChampionship && status === 'final' && game.winner === n ? '👑 ' : '';
    const team = (n) => {
        const name = n === 1 ? game.t1 : game.t2;
        const won = status === 'final' && game.winner === n;
        return `<div class="bracket-team ${won ? 'winner' : ''}"><span>${crown(n)}${getTeamSeedWithLabel(cs, name)}${formatNameWithBanner(name || 'TBD')}</span>${score(n === 1 ? game.score1 : game.score2)}</div>`;
    };
    const tag = game.t1 && game.t2 ? `<div class="bracket-game-status">${gameStatusTag(status)}</div>` : '';
    return `
        <div class="bracket-matchup"${isChampionship ? ' style="border-color: var(--border-gold);"' : ''}>
            ${tag}${team(1)}${team(2)}
        </div>
    `;
}

function renderCurrentSeasonDisplay() {
    let cs = realmData.currentSeason;
    if (!cs) return;

    let seasonYear = cs.year || '2026';
    
    let prevYear = (parseInt(seasonYear) - 1).toString();
    let prevSeasonDetails = realmData.pastSeasonDetails ? realmData.pastSeasonDetails[prevYear] : null;
    let defendingChamp = "";
    
    if (prevSeasonDetails && prevSeasonDetails.championship) {
        let champWinnerNum = prevSeasonDetails.championship.winner;
        if (champWinnerNum === 1 || champWinnerNum === 2) {
            defendingChamp = champWinnerNum === 2 ? prevSeasonDetails.championship.t2 : prevSeasonDetails.championship.t1;
        }
    }

    const hasTies = cs.standings.some(row => (row.t || 0) > 0);
    // Seeds (byes, playoff line) only once games have been played
    const seededCount = cs.standings.some(row => (row.w || 0) + (row.l || 0) > 0) ? cs.standings.length : 0;
    let standingsRows = cs.standings.map((row, idx) => {
        let teamNameVal = row.owner || row.team.replace(/\([^)]*\)/g, '').trim();
        let ptsVal = row.pts !== undefined ? row.pts : 0;
        let againstVal = row.against !== undefined ? row.against : 0;
        let diffVal = (ptsVal - againstVal).toFixed(1);
        let formattedDiff = diffVal > 0 ? `+${diffVal}` : diffVal;

        let isDefendingChamp = defendingChamp && row.team.trim().toLowerCase() === defendingChamp.trim().toLowerCase();
        let displayName = formatNameWithBanner(row.team) + (isDefendingChamp ? ' <span style="font-size: 1.4rem; vertical-align: middle;">👑</span>' : '');

        return `
            <tr class="${seedRowClass(idx, seededCount)}">
                <td>${seededCount ? seedRankCell(idx) : idx + 1}</td>
                <td><strong>${displayName}</strong></td>
                <td>${formatNameWithBanner(teamNameVal)}</td>
                <td>${row.w}</td>
                <td>${row.l}</td>
                ${hasTies ? `<td>${row.t || 0}</td>` : ''}
                <td>${Number(ptsVal).toLocaleString()}</td>
                <td>${Number(againstVal).toLocaleString()}</td>
                <td><strong style="color:var(--text-main);">${formattedDiff}</strong></td>
            </tr>
        `;
    }).join('');

    let bracketDisplayHtml = '';
    if (areAllTeams14Games(cs)) {
        syncBracketData(cs, getLiveCompletedWeek(cs) || 0);

        let qfHtml = cs.quarterfinals.map(qf => renderLiveBracketGame(cs, qf)).join('');
        let semisHtml = cs.semifinals.map(semi => renderLiveBracketGame(cs, semi)).join('');
        let tpHtml = renderLiveBracketGame(cs, cs.thirdPlaceGame || { t1: '', t2: '', winner: 0 });
        let champHtml = renderLiveBracketGame(cs, cs.championship || { t1: '', t2: '', winner: 0 }, true);

        bracketDisplayHtml = `
            <h3 style="font-family:'Cinzel',serif; color:var(--border-gold); margin-bottom:1rem;">Playoff Bracket</h3>
            ${renderBracketRounds(qfHtml, semisHtml, champHtml, tpHtml)}
        `;
    } else {
        bracketDisplayHtml = `<p style="color:var(--text-muted); font-style:italic; margin-bottom:2rem;">Playoff bracket will appear once all teams have completed 14 games (Wins + Losses + Ties = 14).</p>`;
    }

    const currentSectionHeader = document.querySelector('#current-season .page-header h2');
    if (currentSectionHeader) {
        currentSectionHeader.textContent = `${seasonYear} Season`;
    }

    // Once the championship is final, the season gets its headline
    const liveHistory = getLiveSeasonHistory();
    document.getElementById('current-season-display').innerHTML = `
        ${liveHistory && liveHistory.championship ? renderSeasonHeadline(seasonYear) : ''}
        ${bracketDisplayHtml}
        <h3 style="font-family:'Cinzel',serif; color:var(--border-gold); margin: 2rem 0 1rem 0;">Season Standings</h3>
        <div class="table-container table-compact">
            <table class="season-standings">
                <thead>
                    <tr><th>Rank</th><th>House / Owner</th><th>Team Name</th><th>W</th><th>L</th>${hasTies ? '<th>T</th>' : ''}<th>Points</th><th>Against</th><th>Diff.</th></tr>
                </thead>
                <tbody>${standingsRows || '<tr><td colspan="8">No standings recorded.</td></tr>'}</tbody>
            </table>
        </div>
        ${seededCount > PLAYOFF_TEAMS ? seedLegend(!areAllTeams14Games(cs)) : ''}
    `;
}

function initTeamProfileDropdown(houseName) {
    const select = document.getElementById('profile-house-select');
    if (!select) return;
    const availableTeams = getAvailableTeams().sort((a, b) => a.localeCompare(b));
    const wanted = houseName && availableTeams.find(t => t.toLowerCase() === String(houseName).trim().toLowerCase());
    const currentVal = wanted || select.value;

    select.innerHTML = availableTeams.map(t => `<option value="${t}" ${currentVal === t ? 'selected' : ''}>${t}</option>`).join('');
    renderTeamProfile();
}

function renderTeamProfile() {
    const select = document.getElementById('profile-house-select');
    const container = document.getElementById('team-profile-content');
    if (!select || !container) return;

    const selectedTeam = select.value;
    if (!selectedTeam) {
        container.innerHTML = `<p style="color:var(--text-muted);">Please select a house.</p>`;
        return;
    }

    const allStats = calculateTeamStats();
    const teamStat = allStats.find(s => s.rawTeam.toLowerCase() === selectedTeam.toLowerCase()) || {
        championships: 0, seasonsPlayed: 0, playoffApps: 0, champApps: 0, champSeasons: '-', nemesis: '-', victim: '-', bestFinish: '-', worstFinish: '-', status: 'active'
    };

    let timelineHtml = '';
    let goldMedals = 0;
    let silverMedals = 0;
    let bronzeMedals = 0;
    const trophyYears = { gold: [], silver: [], bronze: [] };

    if (realmData.seasons) {
        realmData.seasons.forEach(season => {
            const yr = season.year;
            const details = realmData.pastSeasonDetails ? realmData.pastSeasonDetails[yr] : null;
            if (!details) return;

            let seasonRank = "-";
            let recordStr = "-";
            let finishLabel = "Missed Playoffs";
            let finishColor = "var(--text-muted)";

            if (details.standings) {
                let stIdx = details.standings.findIndex(st => st.team.trim().toLowerCase() === selectedTeam.toLowerCase());
                if (stIdx !== -1) {
                    seasonRank = `#${stIdx + 1}`;
                    recordStr = `${details.standings[stIdx].w}-${details.standings[stIdx].l}`;
                }
            }

            // If the team didn't play in this season, force postseason finish to "-"
            if (seasonRank === "-") {
                finishLabel = "-";
                finishColor = "var(--text-muted)";
            } else {
                let playoffTeams = new Set();
                if (details.byes) details.byes.forEach(b => { if (b.team) playoffTeams.add(b.team.trim().toLowerCase()); });
                if (details.quarterfinals) details.quarterfinals.forEach(q => { if (q.t1) playoffTeams.add(q.t1.trim().toLowerCase()); if (q.t2) playoffTeams.add(q.t2.trim().toLowerCase()); });
                if (details.semifinals) details.semifinals.forEach(sf => { if (sf.t1) playoffTeams.add(sf.t1.trim().toLowerCase()); if (sf.t2) playoffTeams.add(sf.t2.trim().toLowerCase()); });

                if (playoffTeams.has(selectedTeam.toLowerCase())) {
                    finishLabel = "Appearance";
                    finishColor = "var(--text-main)";
                }

                if (details.thirdPlaceGame && (details.thirdPlaceGame.winner === 1 || details.thirdPlaceGame.winner === 2)) {
                    let tpWinner = details.thirdPlaceGame.winner === 2 ? details.thirdPlaceGame.t2 : details.thirdPlaceGame.t1;
                    let tpLoser = details.thirdPlaceGame.winner === 2 ? details.thirdPlaceGame.t1 : details.thirdPlaceGame.t2;

                    if (tpWinner.toLowerCase() === selectedTeam.toLowerCase()) {
                        bronzeMedals++;
                        trophyYears.bronze.push(yr);
                        finishLabel = "3rd";
                        finishColor = "#cd7f32";
                    } else if (tpLoser.toLowerCase() === selectedTeam.toLowerCase()) {
                        finishLabel = "4th";
                        finishColor = "var(--text-main)";
                    }
                }

                if (details.championship && (details.championship.winner === 1 || details.championship.winner === 2)) {
                    let champ = details.championship.winner === 2 ? details.championship.t2 : details.championship.t1;
                    let runner = details.championship.winner === 2 ? details.championship.t1 : details.championship.t2;

                    if (champ.toLowerCase() === selectedTeam.toLowerCase()) {
                        goldMedals++;
                        trophyYears.gold.push(yr);
                        finishLabel = "1st";
                        finishColor = "#ffd700";
                    } else if (runner.toLowerCase() === selectedTeam.toLowerCase()) {
                        silverMedals++;
                        trophyYears.silver.push(yr);
                        finishLabel = "2nd";
                        finishColor = "#c0c0c0";
                    }
                }
            }

            timelineHtml += `
                <tr>
                    <td><strong>${yr}</strong></td>
                    <td>${seasonRank}</td>
                    <td>${recordStr}</td>
                    <td><strong style="color:${finishColor};">${finishLabel}</strong></td>
                </tr>
            `;
        });
    }

    // Each trophy with the season it was won, oldest first within each medal
    const trophy = (img, label, yr) => `<figure class="profile-trophy"><img src="${img}" class="profile-trophy-icon" alt="${label} ${yr}" title="${label}, ${yr}"><figcaption>${yr}</figcaption></figure>`;
    const byYear = list => list.slice().sort((a, b) => parseInt(a) - parseInt(b));
    let trophiesHtml = byYear(trophyYears.gold).map(yr => trophy('1st place trophy.png', 'Champion', yr)).join('')
        + byYear(trophyYears.silver).map(yr => trophy('2nd place trophy.png', 'Runner-up', yr)).join('')
        + byYear(trophyYears.bronze).map(yr => trophy('3rd place trophy.png', 'Third place', yr)).join('');

    if (!trophiesHtml) {
        trophiesHtml = `<p style="color:var(--text-muted); font-style:italic;">No podium finishes claimed yet in the realm.</p>`;
    }

    container.innerHTML = `
        <div class="house-profile">
            <div class="house-profile-head">
                <h3 class="house-profile-name">${formatNameWithBanner(selectedTeam)}</h3>
            </div>

            <h4 class="profile-section-title">House Statistics Overview</h4>
            <div class="table-container table-compact" style="margin-bottom:1.25rem;">
                <table>
                    <thead>
                        <tr>
                            <th>Seasons</th>
                            <th>PO Apps</th>
                            <th>Champ Apps</th>
                            <th>Champs</th>
                            <th>Nemesis (Most L)</th>
                            <th>Victim (Most W)</th>
                            <th>Best Finish</th>
                            <th>Worst Finish</th>
                            <th>Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td>${teamStat.seasonsPlayed}</td>
                            <td>${teamStat.playoffApps}</td>
                            <td>${teamStat.champApps}</td>
                            <td><strong style="color:var(--border-gold);">${teamStat.championships}</strong></td>
                            <td>${teamStat.nemesis}</td>
                            <td>${teamStat.victim}</td>
                            <td>${teamStat.bestFinish}</td>
                            <td>${teamStat.worstFinish}</td>
                            <td>${teamStat.status}</td>
                        </tr>
                    </tbody>
                </table>
            </div>

            <h4 class="profile-section-title">Trophy Case</h4>
            <div class="medal-trophy-grid" style="margin-bottom:1.25rem;">
                ${trophiesHtml}
            </div>

            <h4 class="profile-section-title">Timeline of Season Finishes</h4>
            <div class="table-container table-compact" style="margin-bottom:0;">
                <table>
                    <thead>
                        <tr>
                            <th>Year</th>
                            <th>Reg. Season Rank</th>
                            <th>Record (W-L)</th>
                            <th>Postseason Finish</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${timelineHtml || '<tr><td colspan="4">No historical season timelines recorded.</td></tr>'}
                    </tbody>
                </table>
            </div>
        </div>
    `;
}

// Sleeper requests that don't change while the page is open are fetched once and reused.
const sleeperCache = {};
// Raw weekly matchups from the last Sleeper sync (lineups and player points), for the record book.
let liveWeekMatchups = null;
let lastSleeperSync = 0;
function sleeperFetchOnce(key, url, fallback) {
    if (!sleeperCache[key]) {
        sleeperCache[key] = fetch(url)
            .then(res => { if (!res.ok) throw new Error(`Sleeper returned ${res.status}`); return res.json(); })
            .catch(err => { delete sleeperCache[key]; if (fallback !== undefined) return fallback; throw err; });
    }
    return sleeperCache[key];
}
function getSleeperNflState() {
    return sleeperFetchOnce('nflState', 'https://api.sleeper.app/v1/state/nfl', null);
}
function getSleeperLeagueBasics(leagueId) {
    return Promise.all([
        sleeperFetchOnce(`users:${leagueId}`, `https://api.sleeper.app/v1/league/${leagueId}/users`),
        sleeperFetchOnce(`rosters:${leagueId}`, `https://api.sleeper.app/v1/league/${leagueId}/rosters`)
    ]);
}
function getSleeperPlayers() {
    // Large file (several MB): download it once per visit
    return sleeperFetchOnce('players', 'https://api.sleeper.app/v1/players/nfl', {});
}

// Several parts of the page ask for a sync at once on load: share one in-flight request.
let sleeperSyncInFlight = null;
function updateCurrentSeasonFromSleeper() {
    if (!sleeperSyncInFlight) {
        sleeperSyncInFlight = syncCurrentSeasonFromSleeper().finally(() => { sleeperSyncInFlight = null; });
    }
    return sleeperSyncInFlight;
}

async function syncCurrentSeasonFromSleeper() {
    const leagueId = realmData.sleeperLeagueId;
    if (!leagueId || !realmData.currentSeason) return;

    try {
        // Fetch users, rosters, and all weeks up to Week 17 for standings & brackets
        let weekPromises = [];
        for (let w = 1; w <= 17; w++) {
            weekPromises.push(fetch(`https://api.sleeper.app/v1/league/${leagueId}/matchups/${w}`).then(res => res.json()).catch(() => []));
        }

        const nflStatePromise = getSleeperNflState();
        const draftsPromise = sleeperFetchOnce(`drafts:${leagueId}`, `https://api.sleeper.app/v1/league/${leagueId}/drafts`, null);
        const [[users, rosters], ...weeksData] = await Promise.all([
            getSleeperLeagueBasics(leagueId),
            ...weekPromises
        ]);

        let userMap = {};
        users.forEach(u => { 
            userMap[u.user_id] = u.display_name || u.username; 
        });

        let teamNamesMapping = {};
        users.forEach(u => {
            let customTeamName = u.metadata && u.metadata.team_name ? u.metadata.team_name : null;
            teamNamesMapping[u.user_id] = customTeamName || u.display_name || u.username;
        });

        let teamStatsMap = {};
        rosters.forEach(r => {
            let ownerName = userMap[r.owner_id] || `Roster #${r.roster_id}`;
            let assignedHouse = resolveSleeperHouse(r, userMap);

            teamStatsMap[r.roster_id] = {
                team: assignedHouse,
                owner: teamNamesMapping[r.owner_id] || ownerName,
                w: 0,
                l: 0,
                t: 0,
                pts: 0,
                against: 0
            };
        });

        liveWeekMatchups = { leagueId, weeks: weeksData, rosterHouse: Object.fromEntries(Object.entries(teamStatsMap).map(([rid, t]) => [rid, t.team])) };
        applySleeperHouseStatuses(Object.values(teamStatsMap).map(t => t.team));

        let archivedMatchups = [];
        let weekGames = [];

        weeksData.forEach((weekMatchups, index) => {
            let wkNum = index + 1;
            if (!Array.isArray(weekMatchups)) return;

            let matchupsByPair = {};
            weekMatchups.forEach(m => {
                if (!m.matchup_id) return;
                if (!matchupsByPair[m.matchup_id]) matchupsByPair[m.matchup_id] = [];
                matchupsByPair[m.matchup_id].push(m);
            });

            Object.values(matchupsByPair).forEach(pair => {
                if (pair.length < 2) return;
                let t1 = pair[0];
                let t2 = pair[1];

                let t1House = teamStatsMap[t1.roster_id] ? teamStatsMap[t1.roster_id].team : '';
                let t2House = teamStatsMap[t2.roster_id] ? teamStatsMap[t2.roster_id].team : '';
                let t1Pts = Number(t1.points) || 0;
                let t2Pts = Number(t2.points) || 0;

                archivedMatchups.push({
                    week: wkNum,
                    team1House: t1House,
                    score1: t1Pts,
                    team2House: t2House,
                    score2: t2Pts,
                    ...t1
                });
                weekGames.push({ wkNum, t1, t2, t1Pts, t2Pts });
            });
        });

        // Standings only count regular-season weeks (1-14) that have fully finished
        const nflState = await nflStatePromise;
        const completedWeek = computeCompletedWeek(nflState, realmData.currentSeason.year, archivedMatchups);
        weekGames.forEach(({ wkNum, t1, t2, t1Pts, t2Pts }) => {
            {
                if (wkNum <= REG_SEASON_WEEKS && wkNum <= completedWeek) {
                    if (teamStatsMap[t1.roster_id]) {
                        teamStatsMap[t1.roster_id].pts += t1Pts;
                        teamStatsMap[t1.roster_id].against += t2Pts;
                    }
                    if (teamStatsMap[t2.roster_id]) {
                        teamStatsMap[t2.roster_id].pts += t2Pts;
                        teamStatsMap[t2.roster_id].against += t1Pts;
                    }

                    if (t1Pts > t2Pts) {
                        if (teamStatsMap[t1.roster_id]) teamStatsMap[t1.roster_id].w++;
                        if (teamStatsMap[t2.roster_id]) teamStatsMap[t2.roster_id].l++;
                    } else if (t2Pts > t1Pts) {
                        if (teamStatsMap[t2.roster_id]) teamStatsMap[t2.roster_id].w++;
                        if (teamStatsMap[t1.roster_id]) teamStatsMap[t1.roster_id].l++;
                    } else {
                        if (teamStatsMap[t1.roster_id]) teamStatsMap[t1.roster_id].t++;
                        if (teamStatsMap[t2.roster_id]) teamStatsMap[t2.roster_id].t++;
                    }
                }
            }
        });

        realmData.currentSeason.archivedMatchups = archivedMatchups;

        let updatedStandings = Object.values(teamStatsMap).map(st => ({
            ...st,
            pts: Number(st.pts.toFixed(2)),
            against: Number(st.against.toFixed(2))
        }));

        sortStandingsArray(updatedStandings);
        realmData.currentSeason.standings = updatedStandings;

        realmData.currentSeason.completedThroughWeek = completedWeek;
        // Season Chronicles lists the new season only once its draft is done
        const drafts = await draftsPromise;
        if (Array.isArray(drafts)) realmData.currentSeason.draftDone = drafts.some(d => d.status === 'complete');
        lastSleeperSync = Date.now();
        refreshLiveHistoryViews();
    } catch (err) {
        console.error("Could not auto-pull Sleeper standings:", err);
    }
}

function renderStandingsTables() {
    let allTimeArr = calculateAllTimeStandings();
    let regArr = calculateRegularSeasonStandings();
    let playArr = calculatePlayoffStandings();

    const sortHelper = (arr, type) => {
        let st = standingsSortState[type];
        arr.sort((a, b) => {
            let valA = a[st.column], valB = b[st.column];
            if (typeof valA === 'string') { valA = valA.replace(/<[^>]*>/g, '').toLowerCase(); valB = valB.replace(/<[^>]*>/g, '').toLowerCase(); }
            if (valA < valB) return st.direction === 'asc' ? -1 : 1;
            if (valA > valB) return st.direction === 'asc' ? 1 : -1;
            return 0;
        });
    };

    sortHelper(allTimeArr, 'alltime');
    sortHelper(regArr, 'regular');
    sortHelper(playArr, 'playoff');

    document.getElementById('alltime-standings-body').innerHTML = allTimeArr.map(row => `
        <tr><td><strong>${row.team}</strong></td><td>${row.wins}</td><td>${row.losses}</td><td>${row.pts.toLocaleString()}</td><td>${row.against.toLocaleString()}</td><td>${(row.winPct * 100).toFixed(1)}%</td></tr>
    `).join('');

    document.getElementById('regular-standings-body').innerHTML = regArr.map(row => `
        <tr><td><strong>${row.team}</strong></td><td>${row.wins}</td><td>${row.losses}</td><td>${row.pts.toLocaleString()}</td><td>${row.against.toLocaleString()}</td><td>${(row.winPct * 100).toFixed(1)}%</td></tr>
    `).join('');

    document.getElementById('playoff-standings-body').innerHTML = playArr.map(row => `
        <tr><td><strong>${row.team}</strong></td><td>${row.wins}</td><td>${row.losses}</td><td>${row.pts.toLocaleString()}</td><td>${row.against.toLocaleString()}</td><td>${(row.winPct * 100).toFixed(1)}%</td></tr>
    `).join('');
}

function renderRankings() {
    const note = document.getElementById('rankings-live-note');
    if (note) {
        const live = getLiveSeasonHistory();
        let text = '';
        if (live && live.regDone) {
            text = live.championship && live.thirdPlaceGame
                ? `Includes the ${live.year} season`
                : `Includes ${live.year} · 1st–3rd count after week 17`;
        }
        note.innerHTML = text ? `<span class="live-dot"></span>${text}` : '';
        note.title = text ? 'Playoff spots, best record, most points and last place count once the regular season ends (week 14). 1st, 2nd and 3rd count once each game is final (week 17).' : '';
        note.style.display = text ? 'inline-flex' : 'none';
    }
    const rankings = calculateRankings(!rankingsShowAllHouses);
    document.getElementById('rankings-body').innerHTML = rankings.map((row) => `
        <tr>
            <td><strong>${row.displayRank}</strong></td>
            <td class="house-link" data-house="${row.rawTeam}"><strong>${row.team}</strong></td>
            <td>${row.firsts}</td>
            <td>${row.seconds}</td>
            <td>${row.thirds}</td>
            <td>${row.playoffApps}</td>
            <td>${row.bestRecordReg}</td>
            <td>${row.mostPtsReg}</td>
            <td>${row.lasts}</td>
            <td><strong style="color: var(--border-gold);">${row.pts} PTS</strong></td>
        </tr>
    `).join('');
}

function renderData() {
    sortDataNewestToOldest();

    if (realmData.sleeperLeagueId) {
        updateCurrentSeasonFromSleeper();
    }

    renderRankings();

    renderAccolades();

    renderHousesDirectory();

    renderStandingsTables();
    renderLiveSeasonNotes();


    if (realmData.seasons) {
        renderSeasonChronicles();

        renderChampionsGrid();
    }

    renderCurrentSeasonDisplay();
    renderPastSeasonsDropdownAndPages();
    renderGazette();
	    renderH2H();
    renderLiveHeader();

    const initialPage = window.location.hash ? window.location.hash.replace('#/', '') : activePageId;
    switchPage(initialPage);
};

window.onload = async () => {
    // League history lives in data/realm.js; nothing is edited or saved from the browser.
    realmData = JSON.parse(JSON.stringify(REALM_DATA));

    let hashPage = window.location.hash ? window.location.hash.replace('#/', '').replace('#', '') : 'landing';
    renderData();
    switchPage(hashPage);

    // Find this season's Sleeper league, and roll over to the next season once Sleeper has renewed it.
    // (The yearly save job in .github/workflows waits on this promise.)
    window.seasonReady = keepSeasonCurrent();
    window.seasonReady.finally(() => { seasonLoaded = true; renderRecordBook(); });
};

window.onpopstate = () => {
    const currentPage = window.location.hash ? window.location.hash.replace('#/', '') : 'landing';
    switchPage(currentPage);
};

// The week being played now (or the last week, once the season is over).
function getSleeperCurrentWeek(nflState) {
    const done = computeCompletedWeek(nflState, realmData.currentSeason ? realmData.currentSeason.year : '', []);
    return Math.max(1, Math.min(FINAL_WEEK, done + 1));
}

async function initSleeperWeekDropdown() {
    const select = document.getElementById('sleeper-week-select');
    if (!select || select.children.length > 0) return;
    
    let options = '';
    for (let w = 1; w <= 17; w++) {
        let label = w <= 14 ? `Week ${w}` : (w === 15 ? `Playoff Rd 1 (W15)` : (w === 16 ? `Playoff Semis (W16)` : `Championship (W17)`));
        options += `<option value="${w}">${label}</option>`;
    }
    select.innerHTML = options;
    // Open on the current week instead of Week 1
    select.value = String(getSleeperCurrentWeek(await getSleeperNflState()));
}

// The playoff games (pairs of houses) for weeks 15-17, from the bracket. null = not known yet.
function getPlayoffGamesForWeek(week) {
    const cs = realmData.currentSeason;
    if (!cs || !areAllTeams14Games(cs)) return null;
    let games = week === 15 ? cs.quarterfinals : week === 16 ? cs.semifinals : week === 17 ? [cs.championship, cs.thirdPlaceGame] : [];
    games = (games || []).filter(g => g && g.t1 && g.t2);
    if (games.length === 0) return null;
    return games.map(g => [g.t1, g.t2].map(t => t.trim().toLowerCase()).sort().join('|'));
}
  

  async function loadSleeperMatchups(forceRefresh = false) {
    await initSleeperWeekDropdown();
    const grid = document.getElementById('sleeper-matchups-grid');
    const leagueId = realmData.sleeperLeagueId;

    if (!leagueId) {
grid.innerHTML = `<p style="color: var(--text-muted); font-style: italic;">This season's Sleeper league isn't set up yet. Matchups appear here once it is.</p>`;
return;
    }

    const weekSelect = document.getElementById('sleeper-week-select');
    const selectedWeek = weekSelect ? parseInt(weekSelect.value) : 1;

    grid.innerHTML = `<p style="color: var(--border-gold);">Summoning live scores and player breakdowns from Sleeper for Week ${selectedWeek}...</p>`;

    try {
// Users, rosters, NFL state and the big player list are cached; only this week's scores are fetched fresh
const [[users, rosters], matchupsRes, playersMap, nflState] = await Promise.all([
    getSleeperLeagueBasics(leagueId),
    fetch(`https://api.sleeper.app/v1/league/${leagueId}/matchups/${selectedWeek}`),
    getSleeperPlayers(),
    getSleeperNflState()
]).catch(() => { throw new Error("Failed to fetch data from Sleeper. Verify your League ID."); });

if (!matchupsRes.ok) {
    throw new Error("Failed to fetch data from Sleeper. Verify your League ID.");
}
const matchups = await matchupsRes.json();

// Standings and the bracket refresh on page load, on "Refresh Scores", and at most every 5 minutes otherwise (not on every week change)
if (forceRefresh || Date.now() - lastSleeperSync > 5 * 60 * 1000) {
    await updateCurrentSeasonFromSleeper();
    renderCurrentSeasonDisplay();
}
const completedWeek = computeCompletedWeek(nflState, realmData.currentSeason ? realmData.currentSeason.year : '', []);
const weekIsFinal = selectedWeek <= completedWeek;

if (!matchups || matchups.length === 0) {
    grid.innerHTML = `<p style="color: var(--text-muted);">No matchup data found for Week ${selectedWeek}.</p>`;
    return;
}

let userMap = {};
users.forEach(u => {
    userMap[u.user_id] = u.display_name || u.username;
});

// Automatically map rosters to custom house names using the global map or owner fallback
let rosterToHouse = {};
rosters.forEach(r => {
    let ownerName = userMap[r.owner_id] || `Roster #${r.roster_id}`;
    let assignedHouse = resolveSleeperHouse(r, userMap);

    rosterToHouse[r.roster_id] = assignedHouse;
});

let top6Houses = new Set();
if (realmData.currentSeason && realmData.currentSeason.standings) {
    realmData.currentSeason.standings.slice(0, 6).forEach(st => top6Houses.add(st.team.trim().toLowerCase()));
}
// Playoff weeks: show only the bracket's games (consolation games are hidden).
// Before the bracket knows a round's teams, fall back to games between two top-6 houses.
const playoffGames = selectedWeek >= 15 ? getPlayoffGamesForWeek(selectedWeek) : null;

let matchupPairs = {};
matchups.forEach(m => {
    let mId = m.matchup_id;
    if (!mId) return; 
    if (!matchupPairs[mId]) matchupPairs[mId] = [];
    matchupPairs[mId].push(m);
});

let html = '';
for (let mId in matchupPairs) {
    let pair = matchupPairs[mId];
    if (pair.length < 2) continue; 

    let team1 = pair[0];
    let team2 = pair[1];

    let t1Name = rosterToHouse[team1.roster_id] || `Team ${team1.roster_id}`;
    let t2Name = rosterToHouse[team2.roster_id] || `Team ${team2.roster_id}`;

    if (selectedWeek >= 15) {
        const key = [t1Name, t2Name].map(t => t.trim().toLowerCase()).sort().join('|');
        if (playoffGames) {
            if (!playoffGames.includes(key)) continue;
        } else if (top6Houses.size > 0 && !(top6Houses.has(t1Name.trim().toLowerCase()) && top6Houses.has(t2Name.trim().toLowerCase()))) {
            continue;
        }
    }

    let t1Seed = getTeamSeedWithLabel(realmData.currentSeason, t1Name);
    let t2Seed = getTeamSeedWithLabel(realmData.currentSeason, t2Name);

    let t1Score = Number(team1.points) || 0;
    let t2Score = Number(team2.points) || 0;
    // FINAL once Sleeper has moved past this week; LIVE once scoring has started; otherwise UPCOMING
    let gameStatus = weekIsFinal ? 'final' : (t1Score + t2Score > 0 ? 'live' : 'upcoming');
    let showScores = gameStatus !== 'upcoming';

    let colorT1 = showScores && t1Score > t2Score ? '#c5a059' : 'var(--text-main)';
    let colorT2 = showScores && t2Score > t1Score ? '#c5a059' : 'var(--text-main)';

    const renderPlayerList = (starters, playersPoints) => {
        if (!starters || !Array.isArray(starters)) return '<div style="color:var(--text-muted); padding:0.5rem;">No lineup data</div>';
        return starters.map(pId => {
            let pInfo = playersMap[pId] || { first_name: "Unknown", last_name: "Player", position: "BN", team: "FA" };
            let pName = `${pInfo.first_name || ''} ${pInfo.last_name || ''}`.trim() || pId;
            let pPos = pInfo.position || 'FLEX';
            let pTeam = pInfo.team || '';
            let pts = playersPoints && playersPoints[pId] !== undefined ? playersPoints[pId] : 0;

            return `
                <div class="player-row">
                    <span>${pName} <span style="font-size:0.75rem; color:var(--text-muted);">(${pPos} - ${pTeam})</span></span>
                    <strong>${Number(pts).toFixed(2)}</strong>
                </div>
            `;
        }).join('');
    };

    let t1PlayersHtml = renderPlayerList(team1.starters, team1.players_points);
    let t2PlayersHtml = renderPlayerList(team2.starters, team2.players_points);

    html += `
        <div class="duel-card">
            <div class="duel-status">${gameStatusTag(gameStatus)}</div>
            <div class="duel-header">
                <span class="duel-house">${t1Seed}${formatNameWithBanner(t1Name)}</span>
                <span class="duel-vs">vs</span>
                <span class="duel-house" style="text-align:right;">${t2Seed}${formatNameWithBanner(t2Name)}</span>
            </div>
            <div class="duel-stats">
                <div class="duel-stat-box" style="text-align: left; padding-left: 0.5rem;">
                    <div style="font-size: 1.1rem; margin-top: 0.3rem;">
                        <strong style="color:${colorT1};">${showScores ? t1Score.toFixed(2) : '—'}</strong> <span style="font-size:0.75rem; color:var(--text-muted);">PTS</span>
                    </div>
                </div>
                <div class="duel-stat-box" style="text-align: right; padding-right: 0.5rem;">
                    <div style="font-size: 1.1rem; margin-top: 0.3rem;">
                        <strong style="color:${colorT2};">${showScores ? t2Score.toFixed(2) : '—'}</strong> <span style="font-size:0.75rem; color:var(--text-muted);">PTS</span>
                    </div>
                </div>
            </div>
            <div class="player-breakdown-container">
                <div class="player-list">${t1PlayersHtml}</div>
                <div class="player-list">${t2PlayersHtml}</div>
            </div>
        </div>
    `;
}

grid.innerHTML = html || `<p style="color: var(--text-muted);">No playoff matchups found for Week ${selectedWeek}.</p>`;

    } catch (err) {
grid.innerHTML = `<p style="color: #ff4d4f;">Error pulling data from Sleeper: ${err.message}</p>`;
    }
}

async function fetchSeasonTeamNames(leagueId) {
    try {
const response = await fetch(`https://api.sleeper.app/v1/league/${leagueId}/users`);
if (!response.ok) throw new Error("Could not fetch league users");

const users = await response.json();
let teamNamesMapping = {};

users.forEach(u => {
    // Check if the user set a custom team name for this specific league season
    let customTeamName = u.metadata && u.metadata.team_name ? u.metadata.team_name : null;
    let fallbackName = u.display_name || u.username;

    // Map their Sleeper user_id to their active team name
    teamNamesMapping[u.user_id] = customTeamName || fallbackName;
});

return teamNamesMapping;
    } catch (err) {
console.error("Error pulling team names from Sleeper:", err);
return {};
    }
}


// =====================================================================
//  DRAFT ROOM: each season's Sleeper snake draft, graded on the points
//  every pick scored for the house that drafted him.
//  - Grades use regular-season weeks only and lock after the last one.
//  - Before week 1 there is no grade; until week 4 it reads "Grade so far".
//  - Kickers and defenses score about the same wherever they're drafted,
//    so they aren't graded.
// =====================================================================

const DRAFT_POS_COLORS = { QB: '#b8913f', RB: '#3f8f5b', WR: '#3d6fb6', TE: '#a0522d', K: '#6d727e', DEF: '#6b4c9a' };
const DRAFT_GRADES = ['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'D-', 'F'];
let draftRoomYear = '';
let draftRoomRefresh = null;

function draftRegularSeasonWeeks(year) {
    return regularSeasonWeeks(year);
}

// Season -> Sleeper league ID: saved on Conclude, plus the chain of past
// leagues that Sleeper links from the current one.
async function getDraftRoomLeagues() {
    const byYear = {};
    for (const yr in (realmData.pastSeasonDetails || {})) {
        const id = realmData.pastSeasonDetails[yr] && realmData.pastSeasonDetails[yr].sleeperLeagueId;
        if (id) byYear[yr] = id;
    }
    const starts = [realmData.sleeperLeagueId, ...Object.values(byYear)].filter(Boolean);
    const seen = new Set();
    for (const start of starts) {
        let id = start;
        while (id && id !== '0' && !seen.has(id)) {
            seen.add(id);
            const league = await sleeperFetchOnce(`league:${id}`, `https://api.sleeper.app/v1/league/${id}`, null);
            if (!league || !league.season) break;
            if (!byYear[league.season]) byYear[league.season] = id;
            id = league.previous_league_id;
        }
    }
    return byYear;
}

// Every completed regular-season week's matchups for a season (saved data first).
async function getDraftSeasonWeeks(year, leagueId, weeks) {
    const details = realmData.pastSeasonDetails ? realmData.pastSeasonDetails[year] : null;
    const saved = details && Array.isArray(details.archivedMatchups) ? details.archivedMatchups : null;
    const out = [];
    for (let w = 1; w <= weeks; w++) {
        let entries = saved ? saved.filter(m => String(m.week) === String(w) && m.players_points) : [];
        if (!entries.length && leagueId) {
            entries = await sleeperFetchOnce(`matchups:${leagueId}:${w}`, `https://api.sleeper.app/v1/league/${leagueId}/matchups/${w}`, []);
        }
        out.push(entries || []);
    }
    return out;
}

function gradeDraftPicks(picks) {
    const core = picks.filter(p => p.pos !== 'K' && p.pos !== 'DEF');
    picks.forEach(p => { p.value = null; });
    if (core.length < 8) return null;
    // What a pick at this spot usually scores, worked out per position (QBs score more than
    // everyone else, so they're only compared with other QBs). Thin positions use the overall curve.
    const fit = list => {
        const xs = list.map(p => Math.log(p.pick_no)), ys = list.map(p => p.pts);
        const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
        const den = xs.reduce((s, x) => s + (x - mx) ** 2, 0) || 1;
        const slope = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / den;
        return pickNo => my + slope * (Math.log(pickNo) - mx);
    };
    const overall = fit(core);
    const byPos = {};
    core.forEach(p => { (byPos[p.pos] = byPos[p.pos] || []).push(p); });
    Object.values(byPos).forEach(list => {
        const curve = list.length >= 6 ? fit(list) : overall;
        list.forEach(p => { p.value = p.pts - curve(p.pick_no); });
    });

    const houses = {};
    picks.forEach(p => {
        const h = houses[p.house] || (houses[p.house] = { house: p.house, pts: 0, value: 0, picks: [] });
        h.pts += p.pts; h.picks.push(p);
        if (p.value !== null) h.value += p.value;
    });
    const ranked = Object.values(houses).sort((a, b) => b.value - a.value);
    // Spread the grade scale over however many houses there are (8 houses -> A to D, 10 or more -> A to F).
    ranked.forEach((h, i) => {
        const steps = Math.min(DRAFT_GRADES.length, ranked.length + 2) - 1;
        h.grade = DRAFT_GRADES[Math.round(i * steps / Math.max(1, ranked.length - 1))];
        const graded = h.picks.filter(p => p.value !== null);
        h.best = graded.length ? graded.reduce((m, p) => p.value > m.value ? p : m) : null;
    });
    const late = core.filter(p => p.round >= 5), early = core.filter(p => p.round <= 3);
    return {
        ranked,
        steal: late.length ? late.reduce((m, p) => p.value > m.value ? p : m) : null,
        bust: early.length ? early.reduce((m, p) => p.value < m.value ? p : m) : null,
        stealSet: new Set([...core].sort((a, b) => b.value - a.value).slice(0, 6)),
        bustSet: new Set(core.filter(p => p.round <= 6).sort((a, b) => a.value - b.value).slice(0, 6))
    };
}

async function loadDraftRoom(yearParam) {
    const box = document.getElementById('draft-room-content');
    if (!box) return;
    clearTimeout(draftRoomRefresh);
    if (!box.innerHTML.trim()) box.innerHTML = `<div class="page-header"><h2>The Draft Room</h2></div><p class="dr-empty">Reading the draft from Sleeper…</p>`;
    try {
        const leagues = await getDraftRoomLeagues();
        const years = Object.keys(leagues).sort((a, b) => b - a);
        if (!years.length) {
            box.innerHTML = `<div class="page-header"><h2>The Draft Room</h2></div>
                <p class="dr-empty">Drafts come from Sleeper. Once a Sleeper league is linked on the Current Season page, its drafts show up here.</p>`;
            return;
        }
        const year = years.includes(String(yearParam)) ? String(yearParam) : (years.includes(draftRoomYear) ? draftRoomYear : years[0]);
        draftRoomYear = year;
        const leagueId = leagues[year];

        const drafts = await sleeperFetchOnce(`drafts:${leagueId}`, `https://api.sleeper.app/v1/league/${leagueId}/drafts`, []);
        const draft = (drafts || []).find(d => d.type === 'snake') || (drafts || [])[0];
        const [users, rosters] = await getSleeperLeagueBasics(leagueId);
        const userMap = {};
        (users || []).forEach(u => { userMap[u.user_id] = u.display_name; });
        // Manual roster mappings belong to the current league only; past leagues match by Sleeper username.
        const rosterHouse = {};
        (rosters || []).forEach(r => {
            rosterHouse[r.roster_id] = leagueId === realmData.sleeperLeagueId ? resolveSleeperHouse(r, userMap)
                : (SLEEPER_AUTO_HOUSE_MAP[r.owner_id] || SLEEPER_AUTO_HOUSE_MAP[userMap[r.owner_id]] || getOwnerName(userMap[r.owner_id] || `Roster #${r.roster_id}`));
        });

        const header = draftRoomHeader(year, years);
        if (!draft) { box.innerHTML = header + `<p class="dr-empty">No draft found for ${year}.</p>`; return; }

        // Picks so far (the board fills in live on draft night).
        const rawPicks = await sleeperFetchOnce(`picks:${draft.draft_id}:${draft.status === 'complete' ? 'final' : Date.now()}`,
            `https://api.sleeper.app/v1/draft/${draft.draft_id}/picks`, []);

        // Draft order: slot -> house.
        const slotHouse = {};
        const slotToRoster = draft.slot_to_roster_id || {};
        Object.keys(slotToRoster).forEach(slot => { slotHouse[slot] = rosterHouse[slotToRoster[slot]]; });
        if (draft.draft_order) {
            const rosterOfUser = {};
            (rosters || []).forEach(r => { rosterOfUser[r.owner_id] = r.roster_id; });
            Object.entries(draft.draft_order).forEach(([uid, slot]) => { if (!slotHouse[slot]) slotHouse[slot] = rosterHouse[rosterOfUser[uid]]; });
        }
        (rawPicks || []).forEach(p => { if (p.round === 1 && !slotHouse[p.draft_slot]) slotHouse[p.draft_slot] = rosterHouse[p.roster_id]; });
        const teamsCount = (draft.settings && draft.settings.teams) || Object.keys(slotHouse).length;
        const order = Array.from({ length: teamsCount }, (_, i) => slotHouse[i + 1] || `Slot ${i + 1}`);

        // Points each pick scored for the house that drafted him.
        const isCurrent = getLiveSeason() && String(getLiveSeason().year) === year && realmData.sleeperLeagueId === leagueId;
        const regWeeks = draftRegularSeasonWeeks(year);
        // The current season's finished weeks come from the Sleeper sync; wait for it if it hasn't run yet.
        if (isCurrent && getLiveCompletedWeek(getLiveSeason()) === null) await updateCurrentSeasonFromSleeper();
        const weeksDone = isCurrent ? Math.min(getLiveCompletedWeek(getLiveSeason()) || 0, regWeeks) : regWeeks;
        const weeks = draft.status === 'complete' ? await getDraftSeasonWeeks(year, leagueId, weeksDone) : [];

        const picks = (rawPicks || []).map(p => {
            const md = p.metadata || {};
            let pts = 0;
            weeks.forEach(entries => entries.forEach(m => {
                if (String(m.roster_id) === String(p.roster_id) && m.players_points && m.players_points[p.player_id] !== undefined) pts += Number(m.players_points[p.player_id]) || 0;
            }));
            return {
                round: p.round, pick_no: p.pick_no, slot: p.draft_slot,
                house: rosterHouse[p.roster_id] || slotHouse[p.draft_slot] || `Roster #${p.roster_id}`,
                pos: md.position || '', team: md.team || 'FA',
                name: `${(md.first_name || '').charAt(0)}${md.first_name ? '. ' : ''}${md.last_name || p.player_id}`,
                pts: Math.round(pts * 10) / 10
            };
        });

        box.innerHTML = header + renderDraftRoom({ year, draft, picks, order, weeksDone, regWeeks, rounds: (draft.settings && draft.settings.rounds) || Math.max(0, ...picks.map(p => p.round)) });
        // On draft night, pick up new picks every 30 seconds while this page is open.
        if (draft.status === 'drafting' || draft.status === 'paused') {
            draftRoomRefresh = setTimeout(() => { if (activePageId === 'draft-room' && draftRoomYear === year) loadDraftRoom(year); }, 30000);
        }
    } catch (err) {
        console.error('Draft Room:', err);
        box.innerHTML = `<div class="page-header"><h2>The Draft Room</h2></div><p class="dr-empty">Couldn't reach Sleeper right now. Try again in a moment.</p>`;
    }
}

function draftRoomHeader(year, years) {
    return `
    <div class="page-header">
        <div class="title-stack"><h2>The Draft Room</h2>
            <span class="live-note" style="display:inline-block">From the Sleeper snake draft · points scored for the house that drafted them</span></div>
        <div class="action-btn-group">
            <select class="ui-select" onchange="switchPage('draft-room/' + this.value)">
                ${years.map(y => `<option value="${y}" ${y === year ? 'selected' : ''}>${y} Draft</option>`).join('')}
            </select>
        </div>
    </div>`;
}

function renderDraftRoom({ year, draft, picks, order, weeksDone, regWeeks, rounds }) {
    if (!picks.length) {
        return `<p class="dr-empty">The ${year} draft hasn't started yet.${order.some(h => !/^Slot /.test(h)) ? ` Draft order: ${order.map((h, i) => `${i + 1}. ${h}`).join(' · ')}` : ''}</p>`;
    }
    const live = draft.status !== 'complete';
    const g = !live && weeksDone > 0 ? gradeDraftPicks(picks) : null;
    const early = weeksDone < 4;
    const gradeLabel = !g ? '' : weeksDone >= regWeeks ? 'Final grade' : early ? 'Grade so far' : 'Grade';
    const ptsLabel = weeksDone >= regWeeks ? '' : ' so far';
    const pickLabel = p => `Rd ${p.round}, pick ${p.pick_no}`;
    const card = (icon, label, house, big, sub) => {
        const c = getHouseColors(house);
        return `<div class="dr-card" ${c ? `style="--hb:${c.bg};--hs:${c.stripe};--ht:${c.text}"` : ''}>
            <div class="dr-card-label">${icon} ${label}</div>
            <div class="dr-card-big">${big}</div>
            <div class="dr-card-house">${formatNameWithBanner(house)}</div>
            <div class="dr-card-sub">${sub}</div></div>`;
    };
    const first = picks.find(p => p.pick_no === 1);
    const cards = [];
    if (first) cards.push(card('👑', 'First overall pick', first.house, first.name, `${first.pos}${g ? ` · ${first.pts.toFixed(1)} pts${ptsLabel}` : ''}`));
    if (g && g.steal) cards.push(card('💎', 'Steal of the draft', g.steal.house, g.steal.name, `${pickLabel(g.steal)} · ${g.steal.pos} · ${g.steal.pts.toFixed(1)} pts`));
    if (g && g.bust) cards.push(card('💀', 'Biggest bust', g.bust.house, g.bust.name, `${pickLabel(g.bust)} · ${g.bust.pos} · only ${g.bust.pts.toFixed(1)} pts`));
    if (g) cards.push(card('🏆', 'Best draft', g.ranked[0].house, `${early ? 'So far: ' : ''}${g.ranked[0].grade}`, `${g.ranked[0].pts.toFixed(0)} pts from its picks`));

    let report;
    if (live) report = `<p class="dr-empty">🔴 The draft is on. The board fills in as picks are made; grades start after week 1.</p>`;
    else if (!g) report = `<p class="dr-empty">Graded after week 1. Grades are based on the points each pick scores for the house that drafted him.</p>`;
    else report = `
        <h3 class="dr-h3">Draft report card <span class="dr-sub">${weeksDone >= regWeeks ? `final, through week ${regWeeks}` : `through week ${weeksDone} of ${regWeeks}`}</span></h3>
        <div class="table-container"><table class="table-compact dr-grades"><thead><tr><th>${gradeLabel}</th><th>House</th><th>Pts from picks</th><th>vs. expected</th><th>Best pick</th></tr></thead><tbody>
        ${g.ranked.map(h => `<tr><td><span class="dr-grade g-${h.grade[0]}">${h.grade}</span></td><td>${formatNameWithBanner(h.house)}</td><td>${h.pts.toFixed(1)}</td>
            <td class="${h.value >= 0 ? 'dr-up' : 'dr-down'}">${h.value >= 0 ? '+' : ''}${h.value.toFixed(1)}</td>
            <td>${h.best ? `${h.best.name} <span class="dr-muted">(Rd ${h.best.round}, ${h.best.pts.toFixed(1)})</span>` : '-'}</td></tr>`).join('')}
        </tbody></table></div>`;

    const cell = {};
    picks.forEach(p => { cell[`${p.round}|${p.slot}`] = p; });
    const board = `
        <div class="dr-board-wrap"><div class="dr-board" style="grid-template-columns:44px repeat(${order.length}, minmax(118px, 1fr))">
            <div></div>${order.map(h => `<div class="dr-head">${formatNameWithBanner(h)}</div>`).join('')}
            ${Array.from({ length: rounds }, (_, r) => `<div class="dr-rd">Rd ${r + 1}<span>${r % 2 ? '←' : '→'}</span></div>` + order.map((h, i) => {
                const p = cell[`${r + 1}|${i + 1}`];
                if (!p) return '<div class="dr-cell dr-cell-empty"></div>';
                const tag = g && g.stealSet.has(p) ? ' <b class="dr-tag steal">steal</b>' : g && g.bustSet.has(p) ? ' <b class="dr-tag bust">bust</b>' : '';
                return `<div class="dr-cell" style="--pc:${DRAFT_POS_COLORS[p.pos] || '#6d727e'}">
                    <div class="dr-cell-top"><span>${p.pick_no}</span><span>${p.pos} · ${p.team}</span></div>
                    <div class="dr-cell-name" title="${p.name}">${p.name}</div>
                    <div class="dr-cell-pts">${g ? p.pts.toFixed(1) : '&nbsp;'}${tag}</div></div>`;
            }).join('')).join('')}
        </div></div>`;

    return `
        ${cards.length ? `<div class="dr-cards">${cards.join('')}</div>` : ''}
        ${report}
        <h3 class="dr-h3" style="margin-top:1.75rem">The board</h3>
        <div class="dr-legend">${Object.keys(DRAFT_POS_COLORS).map(p => `<span><i style="background:${DRAFT_POS_COLORS[p]}"></i>${p}</span>`).join('')}${g ? '<span><b class="dr-tag steal">steal</b></span><span><b class="dr-tag bust">bust</b></span>' : ''}</div>
        ${board}
        <p class="dr-note">Points count only while the player was on the house that drafted him, regular season only. Steals and busts compare those points with what a player at that position, drafted at that spot, usually scores in this league, and grades rank the houses on the same measure. Kickers and defenses aren't graded, since they score about the same wherever they're drafted.</p>`;
}

// Houses directory table (also refreshed after a Sleeper sync changes house statuses).
function renderHousesDirectory() {
    if (!document.getElementById('teams-body')) return;
    let teamStats = calculateTeamStats();
    teamStats.sort((a, b) => {
        // Houses that aren't active always sit below the active ones
        const isActiveRow = r => String(r.status).replace(/<[^>]*>/g, '').trim() === 'active';
        let activeDiff = (isActiveRow(b) ? 1 : 0) - (isActiveRow(a) ? 1 : 0);
        if (activeDiff !== 0) return activeDiff;
        let valA = a[teamSortColumn], valB = b[teamSortColumn];
        if (typeof valA === 'string') { valA = valA.replace(/<[^>]*>/g, '').toLowerCase(); valB = valB.replace(/<[^>]*>/g, '').toLowerCase(); }
        if (valA < valB) return teamSortDirection === 'asc' ? -1 : 1;
        if (valA > valB) return teamSortDirection === 'asc' ? 1 : -1;
        return 0;
    });

    document.getElementById('teams-body').innerHTML = teamStats.map(row => `
        <tr>
            <td class="house-link" data-house="${row.rawTeam}"><strong>${row.team}</strong></td>
            <td>${row.seasonsPlayed}</td>
            <td>${row.playoffApps}</td>
            <td>${row.champApps}</td>
            <td><strong style="color:var(--border-gold);">${row.championships}</strong></td>
            <td>${row.champSeasons}</td>
            <td>${row.nemesis}</td>
            <td>${row.victim}</td>
            <td>${row.bestFinish}</td>
            <td>${row.worstFinish}</td>
            <td>${row.status}</td>
        </tr>
    `).join('');
}

// =====================================================================
//  SLEEPER AUTOMATION: this season's league ID and house statuses
// =====================================================================

// The league Sleeper renewed from prevId for the given season (its previous_league_id points back), or null.
async function findRenewedSleeperLeague(prevId, year) {
    const users = await sleeperFetchOnce(`users:${prevId}`, `https://api.sleeper.app/v1/league/${prevId}/users`, []);
    // Any member's leagues for the new season will include the renewed league; try a few in case one left.
    for (const u of (users || []).slice(0, 4)) {
        const leagues = await sleeperFetchOnce(`userLeagues:${u.user_id}:${year}`, `https://api.sleeper.app/v1/user/${u.user_id}/leagues/nfl/${year}`, []);
        const hit = (leagues || []).find(l => String(l.previous_league_id) === String(prevId));
        if (hit) return hit.league_id;
    }
    return null;
}

// The current season's champion is decided and every week is final.
function isCurrentSeasonFinished() {
    const cs = realmData.currentSeason;
    if (!cs || getLiveCompletedWeek(cs) !== FINAL_WEEK) return false;
    const g = cs.championship;
    return !!(g && g.t1 && g.t2 && (g.winner === 1 || g.winner === 2));
}

// On load, with no saving and no admin:
// 1. no league ID for this season yet: find the one Sleeper renewed from last season's;
// 2. this season is over and Sleeper has renewed the league: archive it and start the new season.
async function keepSeasonCurrent() {
    let changed = false;
    try {
        if (!realmData.sleeperLeagueId && realmData.currentSeason) {
            const past = Object.entries(realmData.pastSeasonDetails || {})
                .filter(([, d]) => d && d.sleeperLeagueId)
                .sort((a, b) => parseInt(b[0]) - parseInt(a[0]))[0];
            const id = past && await findRenewedSleeperLeague(past[1].sleeperLeagueId, realmData.currentSeason.year);
            if (!id) return;
            realmData.sleeperLeagueId = id;
            changed = true;
        }
        for (let i = 0; i < 10; i++) { // catch up at most 10 seasons per visit
            await updateCurrentSeasonFromSleeper();
            if (!isCurrentSeasonFinished()) break;
            const nextYear = String(parseInt(realmData.currentSeason.year) + 1);
            const nextId = await findRenewedSleeperLeague(realmData.sleeperLeagueId, nextYear);
            if (!nextId) break; // not renewed yet: the finished season stays on the Current Season page
            await archiveCurrentSeason(nextId);
            changed = true;
        }
    } catch (err) {
        console.warn('Could not bring the season up to date from Sleeper:', err);
    } finally {
        if (changed) {
            await updateCurrentSeasonFromSleeper().catch(() => {});
            renderData();
            refreshLiveHistoryViews();
            if (activePageId === 'current-season') loadSleeperMatchups();
        }
    }
}

// Houses with a roster in this season's Sleeper league are active; every other house is exiled.
function applySleeperHouseStatuses(leagueHouses) {
    if (!realmData.standings) realmData.standings = [];
    const known = new Set(HOUSES.map(h => h.name.toLowerCase()));
    const inLeague = new Set(leagueHouses.map(h => String(h || '').trim().toLowerCase()).filter(h => known.has(h)));
    if (inLeague.size < 4) return; // league not matched to houses (yet): leave statuses alone
    realmData.standings.forEach(row => {
        if (!row.team) return;
        row.status = inLeague.has(row.team.trim().toLowerCase()) ? 'active' : 'exiled to Essos';
    });
    // A house in the league that isn't on the list yet (new owner already in league-config.js)
    inLeague.forEach(h => {
        if (!realmData.standings.some(r => r.team && r.team.trim().toLowerCase() === h)) {
            realmData.standings.push({ team: HOUSES.find(x => x.name.toLowerCase() === h).name, status: 'active' });
        }
    });
}

// =====================================================================
//  MAESTER'S GAZETTE: automatic weekly recaps for the current season
// =====================================================================

let openRecapWeek = null; // the one expanded Gazette entry (null: all collapsed)

function recapPick(seed, lines) {
    let h = 0;
    for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return lines[h % lines.length];
}

// Standings after a given week: { house: { rank, w, l, t, pts } }
function recapStandings(games, uptoWeek) {
    const t = {};
    const row = n => t[n] || (t[n] = { team: n, w: 0, l: 0, t: 0, pts: 0 });
    games.filter(g => g.week <= Math.min(uptoWeek, REG_SEASON_WEEKS) && g.a && g.b).forEach(g => {
        const A = row(g.a), B = row(g.b);
        A.pts += g.scoreA; B.pts += g.scoreB;
        if (g.scoreA > g.scoreB) { A.w++; B.l++; } else if (g.scoreB > g.scoreA) { B.w++; A.l++; } else { A.t++; B.t++; }
    });
    const list = Object.values(t);
    sortStandingsArray(list);
    list.forEach((r, i) => { r.rank = i + 1; });
    return Object.fromEntries(list.map(r => [r.team, r]));
}

function recapStreak(games, team, uptoWeek) {
    const res = games.filter(g => g.week <= uptoWeek && (g.a === team || g.b === team)).sort((x, y) => x.week - y.week)
        .map(g => { const my = g.a === team ? g.scoreA : g.scoreB, op = g.a === team ? g.scoreB : g.scoreA; return my > op ? 'W' : my < op ? 'L' : 'T'; });
    if (!res.length) return { type: '', len: 0 };
    const type = res[res.length - 1];
    let len = 0;
    for (let i = res.length - 1; i >= 0 && res[i] === type; i--) len++;
    return { type, len };
}

function buildWeeklyRecap(year, week, games) {
    const wk = games.filter(g => g.week === week && g.a && g.b);
    if (!wk.length) return null;
    const seed = `${year}-${week}`;
    const f = n => Number(n).toFixed(2);
    const H = n => `<strong>${n}</strong>`;
    const sides = wk.flatMap(g => [{ team: g.a, pts: g.scoreA, opp: g.b }, { team: g.b, pts: g.scoreB, opp: g.a }]);
    const high = sides.reduce((m, x) => x.pts > m.pts ? x : m);
    const low = sides.reduce((m, x) => x.pts < m.pts ? x : m);
    const res = wk.map(g => ({ ...g, margin: Math.abs(g.scoreA - g.scoreB), win: g.scoreA >= g.scoreB ? g.a : g.b, lose: g.scoreA >= g.scoreB ? g.b : g.a, ws: Math.max(g.scoreA, g.scoreB), ls: Math.min(g.scoreA, g.scoreB) }));
    const decided = res.filter(g => g.margin > 0);
    const blow = res.reduce((m, g) => g.margin > m.margin ? g : m);
    const close = (decided.length ? decided : res).reduce((m, g) => g.margin < m.margin ? g : m);
    const before = recapStandings(games, week - 1), after = recapStandings(games, week);
    const isReg = week <= REG_SEASON_WEEKS;
    const sections = [];

    sections.push(['💰 The Iron Bank pays', isReg ? recapPick(seed + 'hi', [
        `House ${H(high.team)} hung ${H(f(high.pts))} on ${high.opp}, the week's highest score, and collects the $50.`,
        `The Iron Bank always pays its debts: ${H(f(high.pts))} points makes House ${H(high.team)} this week's high scorer and $50 richer.`,
        `No house scored more than ${H(high.team)}'s ${H(f(high.pts))}. The $50 bounty is theirs.`
    ]) : `House ${H(high.team)} put up the week's highest score: ${H(f(high.pts))} against ${high.opp}.`]);

    sections.push(['🪦 Walk of shame', recapPick(seed + 'lo', [
        `House ${H(low.team)} managed only ${H(f(low.pts))}, the lowest score of the week. Shame. Shame. Shame.`,
        `${H(f(low.pts))} points. House ${H(low.team)} spent the week in the Black Cells.`,
        `The ravens bring grim news from House ${H(low.team)}: ${H(f(low.pts))} points, the fewest in the realm.`
    ])]);

    sections.push(['⚔️ Biggest blowout', recapPick(seed + 'bl', [
        `${H(blow.win)} put ${blow.lose} to the sword, ${f(blow.ws)} to ${f(blow.ls)}: ${(n => (/^8/.test(n) || n === '11' || n === '18') ? 'an' : 'a')(String(Math.floor(blow.margin)))} ${H(f(blow.margin))}-point rout.`,
        `A Red Wedding for ${blow.lose}: ${H(blow.win)} won by ${H(f(blow.margin))} (${f(blow.ws)}–${f(blow.ls)}).`
    ])]);

    sections.push(['🗡️ Closest battle', close.margin === 0
        ? `${H(close.a)} and ${H(close.b)} fought to a dead heat at ${f(close.scoreA)} apiece.`
        : recapPick(seed + 'cl', [
            `${H(close.win)} survived ${close.lose} by just ${H(f(close.margin))} points, ${f(close.ws)} to ${f(close.ls)}.`,
            `Decided by a hair: ${H(close.win)} edged ${close.lose} ${f(close.ws)}–${f(close.ls)}, a margin of ${H(f(close.margin))}.`
        ])]);

    if (week > 1) {
        const ups = decided.filter(g => before[g.win] && before[g.lose] && before[g.win].rank - before[g.lose].rank >= 3)
            .sort((x, y) => (before[y.win].rank - before[y.lose].rank) - (before[x.win].rank - before[x.lose].rank));
        if (ups.length) sections.push(['😱 Upsets', ups.map(g => recapPick(seed + g.win + 'up', [
            `#${before[g.win].rank} ${H(g.win)} toppled #${before[g.lose].rank} ${g.lose}, ${f(g.ws)}–${f(g.ls)}.`,
            `Nobody saw it coming: #${before[g.win].rank} ${H(g.win)} took down #${before[g.lose].rank} ${g.lose}.`
        ])).join(' ')]);
    }

    const streaks = [];
    [...new Set(sides.map(x => x.team))].forEach(t => {
        const now = recapStreak(games, t, week), prev = recapStreak(games, t, week - 1);
        if (now.type === 'W' && now.len >= 3) streaks.push(`${H(t)} has won ${now.len} straight.`);
        else if (now.type === 'L' && now.len >= 3) streaks.push(`${H(t)} has lost ${now.len} in a row.`);
        if (prev.type === 'W' && prev.len >= 3 && now.type !== 'W') streaks.push(`${H(t)}'s ${prev.len}-game win streak is over.`);
        if (prev.type === 'L' && prev.len >= 3 && now.type !== 'L') streaks.push(`${H(t)} finally ended a ${prev.len}-game skid.`);
    });
    if (streaks.length) sections.push(['🔥 Streaks', streaks.join(' ')]);

    const all = collectAllGames();
    const bowls = res.map(g => {
        const bowl = getBowlTitle(g.a, g.b);
        if (!bowl) return null;
        const pre = bowlSeries(g.win, g.lose, all, year, week, false), post = bowlSeries(g.win, g.lose, all, year, week, true);
        const leader = sr => sr.wA > sr.wB ? sr.a : sr.wB > sr.wA ? sr.b : null;
        const rec = sr => `${Math.max(sr.wA, sr.wB)}&ndash;${Math.min(sr.wA, sr.wB)}${sr.ties ? `&ndash;${sr.ties}` : ''}`;
        const was = leader(pre), now = leader(post);
        let tail;
        if (!pre.wA && !pre.wB && !pre.ties) tail = 'in the first meeting of the rivalry';
        else if (!now) tail = `evening the series at ${rec(post)}`;
        else if (was !== now) tail = `taking the series lead, ${rec(post)}`;
        else if (now === g.win) tail = `stretching the series lead to ${rec(post)}`;
        else tail = `cutting ${now}'s series lead to ${rec(post)}`;
        if (g.margin === 0) return `${H(bowl + ':')} ${g.a} and ${g.b} tied at ${f(g.ws)}; the series stands at ${rec(post)}.`;
        return `${H(bowl + ':')} ${g.win} beat ${g.lose} ${f(g.ws)}&ndash;${f(g.ls)}${g.week > REG_SEASON_WEEKS ? ' in the playoffs' : ''}, ${tail}.`;
    }).filter(Boolean);
    if (bowls.length) sections.push(['⚔️ The Bowl Games', bowls.join('<br>')]);

    if (isReg && week > 1) {
        const moves = [];
        const cut = 6;
        const inNow = Object.values(after).filter(r => r.rank <= cut).map(r => r.team);
        const inBefore = Object.values(before).filter(r => r.rank <= cut).map(r => r.team);
        inNow.filter(t => !inBefore.includes(t)).forEach(t => moves.push(`${H(t)} climbs into the #${after[t].rank} seed.`));
        inBefore.filter(t => !inNow.includes(t)).forEach(t => moves.push(`${H(t)} drops out of playoff position to #${after[t].rank}.`));
        const top = Object.values(after).find(r => r.rank === 1), topBefore = Object.values(before).find(r => r.rank === 1);
        if (top && topBefore && top.team !== topBefore.team) moves.push(`${H(top.team)} takes over the #1 seed from ${topBefore.team}.`);
        const s6 = Object.values(after).find(r => r.rank === cut), s7 = Object.values(after).find(r => r.rank === cut + 1);
        if (s6 && s7) moves.push(`On the bubble: #${cut} ${s6.team} (${s6.w}-${s6.l}${s6.t ? '-' + s6.t : ''}) holds off #${cut + 1} ${s7.team} (${s7.w}-${s7.l}${s7.t ? '-' + s7.t : ''}).`);
        sections.push(['📜 The race for the Throne', moves.join(' ')]);
    }

    const title = recapPick(seed + 't', [`${high.team} Strikes Gold`, 'Blood and Points', `${blow.win} Brings the Storm`, 'The Realm Reports', `A Lannister Payday for ${high.team}`]);
    return { title, sections };
}

function renderWeeklyRecaps() {
    const cs = getLiveSeason();
    if (!cs || !realmData.sleeperLeagueId) return '';
    const games = getLiveCompletedGames(cs);
    const weeks = [...new Set(games.map(g => g.week))].sort((a, b) => b - a);
    if (!weeks.length) return '';
    return `<div class="recap-list">` + weeks.map(week => {
        const recap = buildWeeklyRecap(cs.year, week, games);
        if (!recap) return '';
        const open = week === openRecapWeek;
        const label = week <= REG_SEASON_WEEKS ? `Week ${week}` : week === FINAL_WEEK ? 'Championship week' : week === FINAL_WEEK - 1 ? 'Semifinals' : 'Playoffs, round 1';
        return `<div class="medieval-slab recap-post ${open ? 'open' : ''}">
            <button class="recap-head" onclick="toggleRecapWeek(${week})">
                <span><span class="game-tag final">${label}</span> ${recap.title}</span><span class="recap-chev">${open ? '▾' : '▸'}</span>
            </button>
            ${open ? `<p class="recap-byline">Recorded by the Maester's ravens · ${cs.year} season, written automatically once the week is final</p>
            ${recap.sections.map(([h, t]) => `<div class="recap-section"><div class="recap-section-h">${h}</div><p>${t}</p></div>`).join('')}` : ''}
        </div>`;
    }).join('') + `</div>`;
}

function toggleRecapWeek(week) {
    openRecapWeek = openRecapWeek === week ? null : week;
    const box = document.getElementById('gazette-recaps');
    if (box) box.innerHTML = renderWeeklyRecaps();
}

// =====================================================================
//  RECORD BOOK: built from each week's Sleeper lineups (starters only)
//  and Sleeper's weekly player stats. The current season's is on its own
//  page (Current Season ▸ Record Book); a finished season's is at the bottom
//  of its season page, saved in data/realm.js by the yearly job.
// =====================================================================

let seasonLoaded = false;        // this season's Sleeper data has been fetched (or failed)
const recordBookViews = {};      // box id -> 'week' | 'season'
const recordBookCache = {};      // `${leagueId}:${weeks}` -> { teamWeeks } (or { loading: true })
const recordBookRenderers = {};  // box id -> redraw function
const recordBookObservers = {};

const RECORD_BOOK_POSITIONS = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'];
const RECORD_BOOK_ROWS = [
    { group: 'Touchdowns', key: 'tds', label: 'All touchdowns', unit: 'TD', dp: 0 },
    { key: 'tdQB', label: 'QB', unit: 'TD', dp: 0 },
    { key: 'tdRB', label: 'RB', unit: 'TD', dp: 0 },
    { key: 'tdWR', label: 'WR', unit: 'TD', dp: 0 },
    { key: 'tdTE', label: 'TE', unit: 'TD', dp: 0 },
    { group: 'Points by position', key: 'QB', label: 'QB' },
    { key: 'RB', label: 'RB' },
    { key: 'WR', label: 'WR' },
    { key: 'TE', label: 'TE' },
    { key: 'K', label: 'K' },
    { key: 'DEF', label: 'DEF' },
    { group: 'Yards & kicking', key: 'passYd', label: 'Passing yards', unit: 'yds', dp: 0 },
    { key: 'rushYd', label: 'Rushing yards', unit: 'yds', dp: 0 },
    { key: 'recYd', label: 'Receiving yards', unit: 'yds', dp: 0 },
    { key: 'fgm', label: 'Field goals', unit: 'FG', dp: 0 },
    // hi/lo: what the Most and Least columns mean for these rows
    { group: 'Luck & schedule', key: 'luck', label: 'Luck', hi: 'Unluckiest · highest score in a loss', lo: 'Luckiest · lowest score in a win' },
    { key: 'pa', label: 'Points against', hi: 'Toughest schedule', lo: 'Easiest schedule' }
];

// Which house owns each roster in a Sleeper league. The current league can use its manual mappings;
// past leagues match by Sleeper username.
async function sleeperRosterHouses(leagueId) {
    const [users, rosters] = await getSleeperLeagueBasics(leagueId);
    const userMap = {};
    (users || []).forEach(u => { userMap[u.user_id] = u.display_name; });
    const out = {};
    (rosters || []).forEach(r => {
        out[r.roster_id] = leagueId === realmData.sleeperLeagueId ? resolveSleeperHouse(r, userMap)
            : (SLEEPER_AUTO_HOUSE_MAP[r.owner_id] || SLEEPER_AUTO_HOUSE_MAP[userMap[r.owner_id]] || getOwnerName(userMap[r.owner_id] || `Roster #${r.roster_id}`));
    });
    return out;
}

// One row per house per regular-season week: points for and against, touchdowns (all and by
// position), yards, field goals and points by position, for the starting lineup only.
// weeks / rosterHouse are passed for the live season (already loaded); otherwise they're fetched.
async function buildRecordBookRows({ leagueId, year, done, weeks, rosterHouse }) {
    const [league, players] = await Promise.all([
        sleeperFetchOnce(`league:${leagueId}`, `https://api.sleeper.app/v1/league/${leagueId}`, null),
        getSleeperPlayers()
    ]);
    if (!rosterHouse) rosterHouse = await sleeperRosterHouses(leagueId);
    if (!weeks) weeks = await Promise.all(Array.from({ length: done }, (_, i) =>
        sleeperFetchOnce(`matchups:${leagueId}:${i + 1}`, `https://api.sleeper.app/v1/league/${leagueId}/matchups/${i + 1}`, [])));
    const slots = ((league && league.roster_positions) || []).filter(p => p !== 'BN' && p !== 'IR' && p !== 'TAXI');
    const stats = await Promise.all(Array.from({ length: done }, (_, i) =>
        sleeperFetchOnce(`stats:${year}:${i + 1}`, `https://api.sleeper.app/v1/stats/nfl/regular/${year}/${i + 1}`, {})));
    const round = n => Math.round(n * 100) / 100;
    const teamWeeks = [];
    for (let w = 1; w <= done; w++) {
        const entries = (weeks[w - 1] || []).filter(m => m.matchup_id);
        const st = stats[w - 1] || {};
        entries.forEach(m => {
            const opp = entries.find(o => o.matchup_id === m.matchup_id && o.roster_id !== m.roster_id);
            if (!opp) return;
            const row = { house: rosterHouse[m.roster_id] || `Roster #${m.roster_id}`, week: w,
                pf: Number(m.points) || 0, pa: Number(opp.points) || 0,
                tds: 0, tdQB: 0, tdRB: 0, tdWR: 0, tdTE: 0, passYd: 0, rushYd: 0, recYd: 0, fgm: 0,
                QB: 0, RB: 0, WR: 0, TE: 0, K: 0, DEF: 0 };
            (m.starters || []).forEach((pid, i) => {
                if (!pid || pid === '0') return;
                const slot = slots[i];
                const pos = RECORD_BOOK_POSITIONS.includes(slot) ? slot
                    : (players[pid] && players[pid].position) || (/^[A-Z]+$/.test(pid) ? 'DEF' : '');
                if (RECORD_BOOK_POSITIONS.includes(pos)) row[pos] += Number((m.starters_points || [])[i]) || 0;
                const s = st[pid] || {};
                const tds = (s.pass_td || 0) + (s.rush_td || 0) + (s.rec_td || 0);
                if (pos !== 'DEF') row.tds += tds;
                if (row['td' + pos] !== undefined) row['td' + pos] += tds;
                row.passYd += s.pass_yd || 0;
                row.rushYd += s.rush_yd || 0;
                row.recYd += s.rec_yd || 0;
                if (pos === 'K') row.fgm += s.fgm || 0;
            });
            Object.keys(row).forEach(k => { if (typeof row[k] === 'number') row[k] = round(row[k]); });
            teamWeeks.push(row);
        });
    }
    return teamWeeks;
}

// Draws a record book into a box. src: { key, title, rows } with rows already known (saved seasons),
// or { key, title, load } to build it from Sleeper once the box is on screen.
function showRecordBook(boxId, src) {
    const box = document.getElementById(boxId);
    if (!box) return;
    recordBookRenderers[boxId] = () => showRecordBook(boxId, src);
    const view = recordBookViews[boxId] || 'week';
    const header = `<div class="record-book-head">
            <h3>📖 Record Book <span class="dr-sub">${src.title}</span></h3>
            <div class="action-btn-group">
                <button class="action-btn ${view === 'week' ? 'active' : ''}" onclick="setRecordBookView('${boxId}', 'week')">Single week</button>
                <button class="action-btn ${view === 'season' ? 'active' : ''}" onclick="setRecordBookView('${boxId}', 'season')">Season average</button>
            </div></div>`;
    const cached = recordBookCache[src.key];
    const rows = src.rows || (cached && cached.teamWeeks);
    if (rows) { box.innerHTML = header + renderRecordBookTable(rows, view); return; }
    box.innerHTML = header + `<p class="dr-empty">Opening the record book…</p>`;
    if (cached) return; // already loading
    // Player stats are a few MB for a season: load them only once the box is on screen.
    if (recordBookObservers[boxId]) recordBookObservers[boxId].disconnect();
    recordBookObservers[boxId] = new IntersectionObserver(entries => {
        if (!entries.some(e => e.isIntersecting)) return;
        recordBookObservers[boxId].disconnect();
        if (recordBookCache[src.key]) return;
        recordBookCache[src.key] = { loading: true };
        src.load()
            .then(teamWeeks => { recordBookCache[src.key] = { teamWeeks }; })
            .catch(err => { console.error('Record book:', err); delete recordBookCache[src.key]; box.innerHTML = header + `<p class="dr-empty">Couldn't load the record book from Sleeper right now.</p>`; })
            .finally(() => { if (recordBookCache[src.key]) recordBookRenderers[boxId](); });
    }, { rootMargin: '300px' });
    recordBookObservers[boxId].observe(box);
}

function setRecordBookView(boxId, view) {
    recordBookViews[boxId] = view;
    if (recordBookRenderers[boxId]) recordBookRenderers[boxId]();
}

// Current Season ▸ Record Book page.
function renderRecordBook() {
    const box = document.getElementById('record-book');
    if (!box) return;
    const cs = getLiveSeason();
    const done = cs ? Math.min(getLiveCompletedWeek(cs) || 0, REG_SEASON_WEEKS) : 0;
    if (!seasonLoaded && realmData.sleeperLeagueId) {
        box.innerHTML = `<div class="record-book-head"><h3>📖 Record Book</h3></div><p class="dr-empty">Opening the record book…</p>`;
        return;
    }
    if (!cs || !realmData.sleeperLeagueId || !liveWeekMatchups || !done) {
        // Before week 1 is final (or a new season without its league yet): point to last season's book
        const last = (realmData.seasons || []).map(s => s.year).find(y => realmData.pastSeasonDetails[y] && (realmData.pastSeasonDetails[y].recordBook || realmData.pastSeasonDetails[y].sleeperLeagueId));
        box.innerHTML = `<div class="record-book-head"><h3>📖 Record Book</h3></div>
            <p class="dr-empty">${cs ? `The ${cs.year} record book opens once week 1 is final.` : 'The record book opens once week 1 is final.'}
            ${last ? ` Last season's is on the <a href="#/past-season-${last}" onclick="switchPage('past-season-${last}'); return false;">${last} season page</a>.` : ''}</p>`;
        return;
    }
    const leagueId = liveWeekMatchups.leagueId;
    showRecordBook('record-book', {
        key: `${leagueId}:${done}`,
        title: `${cs.year} regular season, through week ${done}`,
        load: () => buildRecordBookRows({ leagueId, year: cs.year, done, weeks: liveWeekMatchups.weeks, rosterHouse: liveWeekMatchups.rosterHouse })
    });
}

// Bottom of a past season's page: the saved record book, or built from Sleeper until it's saved.
function renderPastRecordBook(year) {
    const details = realmData.pastSeasonDetails && realmData.pastSeasonDetails[year];
    const box = document.getElementById(`past-record-book-${year}`);
    if (!details || !box) return;
    const done = draftRegularSeasonWeeks(year);
    if (details.recordBook && details.recordBook.length) {
        showRecordBook(box.id, { key: `saved:${year}`, title: `${year} regular season`, rows: details.recordBook });
    } else if (details.sleeperLeagueId) {
        const leagueId = details.sleeperLeagueId;
        showRecordBook(box.id, { key: `${leagueId}:${done}`, title: `${year} regular season`, load: () => buildRecordBookRows({ leagueId, year, done }) });
    } else {
        box.innerHTML = ''; // seasons before Sleeper have no lineup data
    }
}

function renderRecordBookTable(teamWeeks, view) {
    if (!teamWeeks.length) return `<p class="dr-empty">Couldn't load the record book from Sleeper right now.</p>`;
    const season = view === 'season';
    // Each record: the list of candidates { house, value, week? } for one row/side.
    const candidates = (rowKey, side) => {
        const field = rowKey === 'luck' ? 'pf' : rowKey;
        if (!season) {
            let list = teamWeeks;
            if (rowKey === 'luck') list = side === 'hi' ? teamWeeks.filter(r => r.pf < r.pa) : teamWeeks.filter(r => r.pf > r.pa);
            return list.filter(r => r[field] !== undefined).map(r => ({ house: r.house, value: r[field], week: r.week }));
        }
        const byHouse = {};
        teamWeeks.forEach(r => { (byHouse[r.house] = byHouse[r.house] || []).push(r); });
        return Object.entries(byHouse).map(([house, rows]) => {
            let list = rows.filter(r => r[field] !== undefined);
            if (rowKey === 'luck') list = side === 'hi' ? list.filter(r => r.pf < r.pa) : list.filter(r => r.pf > r.pa);
            if (!list.length) return null;
            return { house, value: list.reduce((s, r) => s + r[field], 0) / list.length };
        }).filter(Boolean);
    };
    const best = (list, side) => {
        if (!list.length) return [];
        const target = side === 'hi' ? Math.max(...list.map(c => c.value)) : Math.min(...list.map(c => c.value));
        return list.filter(c => Math.abs(c.value - target) < 1e-6);
    };
    const cell = (row, side) => {
        const winners = best(candidates(row.key, side), side);
        const note = row[side] ? `<div class="rb-note">${row[side]}</div>` : '';
        if (!winners.length) return `<td><div class="rb-cell"><div class="rb-who"><span class="dr-muted">&ndash;</span>${note}</div></div></td>`;
        const dp = season ? 1 : (row.dp !== undefined ? row.dp : 2);
        const value = `${winners[0].value.toFixed(dp)}${row.unit ? `<small>${row.unit}</small>` : ''}`;
        // A big tie (often zero touchdowns at a position) reads better as a count than a list
        const who = winners.length > 4
            ? `<span class="dr-muted">${winners.length} ${season ? 'houses' : 'team-weeks'} tied</span>`
            : winners.map(c => `<span class="rb-name">${formatNameWithBanner(c.house)}${c.week ? `<span class="rb-wk">Wk ${c.week}</span>` : ''}</span>`).join('');
        return `<td><div class="rb-cell"><div class="rb-who">${who}${note}</div><div class="rb-val">${value}</div></div></td>`;
    };
    const body = RECORD_BOOK_ROWS.map(row =>
        (row.group ? `<tr class="rb-group"><td colspan="3">${row.group}</td></tr>` : '') +
        `<tr><td class="rb-label-cell">${row.label}</td>${cell(row, 'hi')}${cell(row, 'lo')}</tr>`).join('');
    return `<div class="table-container"><table class="table-compact record-book-table">
        <colgroup><col class="rb-col-label"><col><col></colgroup>
        <thead><tr><th></th><th>Most${season ? ' &middot; per game' : ' &middot; single week'}</th><th>Least${season ? ' &middot; per game' : ' &middot; single week'}</th></tr></thead>
        <tbody>${body}</tbody>
    </table></div>
    <p class="dr-note">Starters only, regular season. Touchdowns are passing, rushing and receiving touchdowns; by position, they count for the starter's position (a flex player by his own). Yards count every starter, so a quarterback's rushing yards count as rushing. ${season ? 'Season averages are per game; luck averages only the games lost or won.' : 'Ties of more than four are shown as a count.'}</p>`;
}

// ---------------------------------------------------------------------------
// Scoreboard strip, league header line and the home-page dashboard
// ---------------------------------------------------------------------------

// Round house logo: the banner (with a thin white edge) on a circle in the house's colours.
function houseAvatar(name, size) {
    const house = HOUSES.find(h => h.name.toLowerCase() === String(name || '').trim().toLowerCase()) || {};
    const c = house.colors || { bg: '#222', stripe: '#c9a45c' };
    const dims = size ? `;width:${size}px;height:${size}px` : '';
    return `<span class="av" style="background:${c.bg};border-color:${c.stripe}${dims}">${house.banner ? `<img src="${house.banner}" alt="${house.name} Banner">` : ''}</span>`;
}

// The latest finished season's champion, for the header line.
function getDefendingChampion() {
    const years = Object.keys(realmData.pastSeasonDetails || {}).sort((a, b) => parseInt(b) - parseInt(a));
    for (const y of years) {
        const g = realmData.pastSeasonDetails[y].championship;
        if (g && (g.winner === 1 || g.winner === 2)) return g.winner === 2 ? g.t2 : g.t1;
    }
    return '';
}

function renderLeagueMeta() {
    const el = document.getElementById('league-meta');
    if (!el) return;
    const cs = realmData.currentSeason;
    const teams = cs && cs.standings && cs.standings.length ? cs.standings.length : 12;
    const champ = getDefendingChampion();
    el.innerHTML = `${teams}-Team PPR Re-Draft &middot; Est. 2019${champ ? ` &middot; Defending champ <b>${champ}</b>` : ''}`;
}

// The week to show: the week being played now, or the last week once the season is over.
function getScoreboardWeek(weeks, cs) {
    const done = getLiveCompletedWeek(cs);
    if (typeof done === 'number') return Math.max(1, Math.min(FINAL_WEEK, done + 1));
    let wk = weeks.length; // no NFL state: fall back to the last week that has scores
    while (wk > 1 && !(weeks[wk - 1] || []).some(m => m.matchup_id && m.points > 0)) wk--;
    return wk;
}

// The week's games as [{n, p}, {n, p}] pairs (playoff weeks: bracket games only, once known).
function getScoreboardGames(weeks, rosterHouse, wk) {
    const pairs = {};
    (weeks[wk - 1] || []).filter(m => m && m.matchup_id).forEach(m => {
        (pairs[m.matchup_id] = pairs[m.matchup_id] || []).push({ n: rosterHouse[m.roster_id] || '', p: Number(m.points) || 0 });
    });
    const bracket = wk > REG_SEASON_WEEKS ? getPlayoffGamesForWeek(wk) : null;
    if (bracket) {
        // Playoff weeks: pair houses from the bracket. Sleeper often leaves matchup_id empty
        // for playoff weeks until the games start, so don't rely on it here.
        const pts = {};
        (weeks[wk - 1] || []).forEach(m => { if (m) pts[String(rosterHouse[m.roster_id] || '').trim().toLowerCase()] = Number(m.points) || 0; });
        const nameOf = {};
        Object.values(rosterHouse).forEach(n => { nameOf[String(n).trim().toLowerCase()] = n; });
        const rank = k => { const i = (realmData.currentSeason.standings || []).findIndex(r => String(r.team).trim().toLowerCase() === k); return i < 0 ? 99 : i; };
        return bracket.map(key => key.split('|').sort((a, b) => rank(a) - rank(b)).map(k => ({ n: nameOf[k] || k, p: pts[k] || 0 })));
    }
    return Object.values(pairs).filter(g => g.length === 2);
}

// Game of the Week: the game whose two houses have the best (lowest) average seed going into the week.
// Tiebreak: the higher average of the two houses' scores the week before.
// Week 1 has no standings yet, so last season's final standings set the seeds.
// Championship week is the exception: the title game is always the Game of the Week.
function pickGameOfTheWeek(games, weeks, rosterHouse, wk, cs) {
    let order = getLiveRegularSeasonRows(cs).slice();
    sortStandingsArray(order);
    if (!order.some(r => (r.w || 0) + (r.l || 0) + (r.t || 0) > 0)) {
        const last = Object.keys(realmData.pastSeasonDetails || {}).sort((a, b) => parseInt(b) - parseInt(a))[0];
        order = last ? (realmData.pastSeasonDetails[last].standings || []).slice() : [];
    }
    const seedOf = {};
    order.forEach((r, i) => { seedOf[String(r.team).trim().toLowerCase()] = i + 1; });
    const seed = n => seedOf[String(n).trim().toLowerCase()] || 99;
    const prev = {};
    (weeks[wk - 2] || []).forEach(m => { if (m) prev[rosterHouse[m.roster_id]] = Number(m.points) || 0; });
    const avgSeed = g => (seed(g[0].n) + seed(g[1].n)) / 2;
    const avgPrev = g => ((prev[g[0].n] || 0) + (prev[g[1].n] || 0)) / 2;
    // Championship week: the title game, whatever the seeds
    const title = cs && cs.championship;
    if (wk === playoffStartWeek(cs && cs.year) + 2 && title && title.t1 && title.t2) {
        const key = [title.t1, title.t2].map(t => String(t).trim().toLowerCase()).sort().join('|');
        const final = games.find(g => [g[0].n, g[1].n].map(t => String(t).trim().toLowerCase()).sort().join('|') === key);
        if (final) return { game: final, seed };
    }
    const game = games.slice().sort((x, y) => avgSeed(x) - avgSeed(y) || avgPrev(y) - avgPrev(x))[0];
    return { game, seed };
}

function renderLiveHeader() {
    renderLeagueMeta();
    renderOverviewExtras();
    const sb = document.getElementById('scoreboard');
    const dash = document.getElementById('home-dash');
    const cs = realmData.currentSeason;
    const lw = liveWeekMatchups;
    const weeks = lw && Array.isArray(lw.weeks) ? lw.weeks : [];
    const rh = lw ? lw.rosterHouse || {} : {};
    const wk = cs ? getScoreboardWeek(weeks, cs) : 0;
    const games = wk ? getScoreboardGames(weeks, rh, wk) : [];
    if (!games.length) {
        if (sb) sb.hidden = true;
        if (dash) dash.hidden = true;
        return;
    }

    const done = getLiveCompletedWeek(cs);
    const final = typeof done === 'number' && wk <= done;
    const started = games.some(g => g[0].p > 0 || g[1].p > 0);
    const status = final ? 'FINAL' : started ? 'LIVE' : 'UPCOMING';
    const rows = cs.standings || [];
    const rec = n => { const s = rows.find(x => x.team === n); return s ? `${s.w || 0}-${s.l || 0}${s.t ? '-' + s.t : ''}` : ''; };
    const score = (t, o) => started || final ? t.p.toFixed(2) : rec(t.n);
    const won = (t, o) => (started || final) && t.p > o.p ? ' w' : '';
    const weekLabel = wk > REG_SEASON_WEEKS ? 'PLAYOFFS' : 'SCOREBOARD';
    const bowlOf = (a, b) => getBowlTitle(a.n, b.n);
    const jsq = t => String(t).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    // Championship week: tag the title game and the third-place game
    const pairKey = (x, y) => [x, y].map(t => String(t).trim().toLowerCase()).sort().join('|');
    const isTitleWeek = wk === playoffStartWeek(cs.year) + 2;
    const matchOf = (g, a, b) => isTitleWeek && g && g.t1 && g.t2 && pairKey(g.t1, g.t2) === pairKey(a.n, b.n);
    const isFinal = (a, b) => matchOf(cs.championship, a, b);
    const isThird = (a, b) => matchOf(cs.thirdPlaceGame, a, b);
    const tickTag = (a, b) => {
        const dot = status === 'LIVE' ? '&#9679; ' : '';
        if (isFinal(a, b)) return `${dot || '&#128081; '}CHAMPIONSHIP`;
        if (isThird(a, b)) return `${dot}3RD PLACE`;
        if (bowlOf(a, b)) return `${dot || '&#9876;&#65039; '}${bowlOf(a, b).replace(/^The /i, '').toUpperCase()}`;
        return status === 'LIVE' ? '&#9679; LIVE' : status;
    };

    if (sb) {
        sb.innerHTML = `<div class="sb-label"><small>${weekLabel}</small><b>WEEK ${wk}</b></div><div class="sb-games">` + games.map(([a, b]) => `
            <button class="sb-game${isFinal(a, b) ? ' sb-champ' : bowlOf(a, b) ? ' sb-bowl' : ''}" onclick="${bowlOf(a, b) ? `openMatchup('${jsq(a.n)}', '${jsq(b.n)}')` : `switchPage('current-season')`}">
                <span class="st ${status === 'LIVE' ? 'live' : ''}">${tickTag(a, b)}</span>
                ${houseAvatar(a.n, 16)}<span class="nm${won(a, b)}">${a.n}</span><span class="pt${won(a, b)}">${score(a, b)}</span>
                ${houseAvatar(b.n, 16)}<span class="nm${won(b, a)}">${b.n}</span><span class="pt${won(b, a)}">${score(b, a)}</span>
            </button>`).join('') + '</div>';
        sb.hidden = false;
    }

    if (dash) {
        const { game, seed } = pickGameOfTheWeek(games, weeks, rh, wk, cs);
        const [A, B] = game;
        const total = A.p + B.p;
        const share = total > 0 ? Math.round(100 * A.p / total) : 50;
        const champ = isFinal(A, B);
        const pill = (t, o) => !champ ? '' : final && t.p > o.p ? '<span class="champ-pill won">&#128081; Champion</span>' : '<span class="champ-pill">Finalist</span>';
        const team = (t, o) => `<div class="mu-team">${houseAvatar(t.n)}<span class="nm">${t.n}</span><span class="rec">${seed(t.n) < 99 ? `#${seed(t.n)} seed &middot; ` : ''}${rec(t.n)}</span>${pill(t, o)}</div>`;

        const allGames = collectAllGames();
        const series = (a, b) => bowlSeries(a, b, allGames, cs.year, wk, final);
        const lead = sr => sr.wA === sr.wB ? `Series tied ${sr.wA}&ndash;${sr.wB}` : `${sr.wA > sr.wB ? sr.a : sr.b} leads ${Math.max(sr.wA, sr.wB)}&ndash;${Math.min(sr.wA, sr.wB)}`;
        const lastMeet = sr => { const l = sr.last; if (!l) return 'First meeting'; return `Last time: ${l.win} ${l.ws.toFixed(2)}&ndash;${l.ls.toFixed(2)} (${l.year}, ${l.playoff ? 'playoffs' : 'Wk ' + l.week})`; };
        const gotwBowl = bowlOf(A, B);
        // Every bowl game this week, the Game of the Week first if it is one
        const rivals = [game, ...games.filter(g => g !== game)].filter(g => bowlOf(g[0], g[1]));
        const sc = (t, o) => `<i class="${won(t, o).trim()}">${started || final ? t.p.toFixed(2) : '&ndash;'}</i>`;

        dash.innerHTML = `
                <div class="card gotw${games.length - 1 <= 2 ? ' gotw-side' : ''}${champ ? ' gotw-champ' : ''}">
                    <div class="card-h"><h3>Game of the Week</h3><div class="gotw-h-r"><a class="ov-standings-link" href="#/current-season" onclick="switchPage('current-season'); return false;">Full standings &rarr;</a><span class="gotw-badge">WEEK ${wk} &middot; ${status}</span></div></div>
                    ${champ ? '<div class="champ-ban">&#128081; Championship &#128081;</div>' : ''}
                    ${gotwBowl ? `<button class="gotw-bowl" onclick="openMatchup('${jsq(A.n)}', '${jsq(B.n)}')">&#9876;&#65039; ${gotwBowl} <span>${lead(series(A.n, B.n))}</span></button>` : ''}
                    <div class="mu">
                        ${team(A, B)}
                        <div class="mu-score"><span class="${won(A, B).trim()}">${started || final ? A.p.toFixed(2) : '&ndash;'}</span>${champ ? '<span class="vs champ-vs"><b>&#127942;</b><small>FINAL</small></span>' : '<span class="vs">VS</span>'}<span class="${won(B, A).trim()}">${started || final ? B.p.toFixed(2) : '&ndash;'}</span></div>
                        ${team(B, A)}
                    </div>
                    ${total > 0 ? `<div class="wp"><span style="width:${share}%"></span><span style="width:${100 - share}%"></span></div>
                    <div class="wp-l"><span>${A.n} ${share}%</span><span>Share of points</span><span>${100 - share}% ${B.n}</span></div>` : ''}
                    ${games.length > 1 ? `<div class="mus">${games.filter(g => g !== game).map(([a, b]) => `
                        <button class="mini" onclick="switchPage('current-season')">${houseAvatar(a.n, 26)}<span class="nm${won(a, b)}">${a.n}</span><span class="pt${won(a, b)}">${score(a, b)}</span>${houseAvatar(b.n, 26)}<span class="nm${won(b, a)}">${b.n}</span><span class="pt${won(b, a)}">${score(b, a)}</span></button>`).join('')}
                    </div>` : ''}
                </div>
                ${rivals.length ? `<div class="card riv-week">
                    <div class="card-h"><h3>Rivalry Week</h3><span class="gotw-badge">${rivals.length} BOWL GAME${rivals.length > 1 ? 'S' : ''}</span></div>
                    ${rivals.map(([a, b]) => { const sr = series(a.n, b.n); return `
                    <button class="rw-row" onclick="openMatchup('${jsq(a.n)}', '${jsq(b.n)}')">
                        <span class="rw-name">&#9876;&#65039; ${bowlOf(a, b)}</span>
                        <span class="rw-game">
                            <span class="rw-t">${houseAvatar(a.n, 30)}<b class="${won(a, b).trim()}">${a.n}</b></span>
                            <span class="rw-s">${sc(a, b)}<small>${status}</small>${sc(b, a)}</span>
                            <span class="rw-t r"><b class="${won(b, a).trim()}">${b.n}</b>${houseAvatar(b.n, 30)}</span>
                        </span>
                        <span class="rw-meta"><span>${lead(sr)}</span><span>${lastMeet(sr)}</span></span>
                    </button>`; }).join('')}
                </div>` : ''}`;
        dash.hidden = false;
    }
    scheduleScoreboardRefresh(status === 'LIVE' || status === 'UPCOMING');
}

// While a week is being played, refresh just that week's scores every two minutes.
let scoreboardTimer = null;
function scheduleScoreboardRefresh(active) {
    clearTimeout(scoreboardTimer);
    if (!active) return;
    scoreboardTimer = setTimeout(async () => {
        const lw = liveWeekMatchups, cs = realmData.currentSeason;
        if (!lw || !cs) return;
        if (document.hidden) return scheduleScoreboardRefresh(true);
        const wk = getScoreboardWeek(lw.weeks, cs);
        try {
            const res = await fetch(`https://api.sleeper.app/v1/league/${lw.leagueId}/matchups/${wk}`);
            if (res.ok) lw.weeks[wk - 1] = await res.json();
        } catch (e) { /* keep the last scores */ }
        renderLiveHeader();
    }, 2 * 60 * 1000);
}

// Houses Directory and Prestige Rankings: clicking a house opens its House Profile.
function openHouseProfile(name) {
    if (name) switchPage(`team-profiles/${encodeURIComponent(name.toLowerCase())}`);
}
document.addEventListener('click', e => {
    const table = e.target.closest('#teams-body, #rankings-body');
    if (!table) return;
    const cell = e.target.closest('.house-link');
    if (cell) return openHouseProfile(cell.dataset.house);
    const banner = e.target.closest('.name-with-banner');
    const img = banner && banner.querySelector('.name-banner-icon');
    if (img) openHouseProfile(img.alt.replace(/ Banner$/, ''));
});

// Overview page: this season's leaders (the accolades so far), recent moves and the FAAB leaderboard.
// Uses finished weeks only. Ties list every house that shares the lead.
function renderOverviewExtras() {
    const box = document.getElementById('overview-extras');
    const cs = realmData.currentSeason;
    if (!box) return;
    const games = cs ? getLiveCompletedGames(cs) : [];
    if (!games.length) { box.innerHTML = ''; return; }

    const reg = games.filter(g => g.week <= REG_SEASON_WEEKS);
    const regWeeks = reg.reduce((m, g) => Math.max(m, g.week), 0);
    const rows = getLiveRegularSeasonRows(cs).slice();
    sortStandingsArray(rows);
    const fmt = n => Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const whole = n => Math.round(n).toLocaleString();
    const names = list => list.join(' & ');
    // Every house sharing the best value of fn (higher is better unless low is set)
    const best = (items, fn, low) => {
        if (!items.length) return null;
        const vals = items.map(fn);
        const top = low ? Math.min(...vals) : Math.max(...vals);
        return { items: items.filter((x, i) => vals[i] === top), val: top };
    };

    // One entry per house per game
    const perHouse = [];
    games.forEach(g => {
        if (!g.a || !g.b) return;
        perHouse.push({ n: g.a, pts: g.scoreA, opp: g.b, oppPts: g.scoreB, week: g.week });
        perHouse.push({ n: g.b, pts: g.scoreB, opp: g.a, oppPts: g.scoreA, week: g.week });
    });
    const regHouse = perHouse.filter(x => x.week <= REG_SEASON_WEEKS);

    // Weekly high scores ($50 each in the regular season)
    const weeklyWins = {};
    for (let w = 1; w <= regWeeks; w++) {
        const wk = regHouse.filter(x => x.week === w);
        const top = best(wk, x => x.pts);
        if (top) top.items.forEach(x => { weeklyWins[x.n] = (weeklyWins[x.n] || 0) + 1; });
    }
    const highWins = best(Object.keys(weeklyWins), n => weeklyWins[n]);

    const recordOf = r => `${r.w || 0}-${r.l || 0}${r.t ? '-' + r.t : ''}`;
    const winPct = r => ((r.w || 0) + (r.t || 0) / 2) / Math.max(1, (r.w || 0) + (r.l || 0) + (r.t || 0));
    const bestRec = best(rows, winPct);
    const mostPts = best(rows, r => Number(r.pts) || 0);
    const fewestPa = best(rows, r => Number(r.against) || 0, true);
    const mostPa = best(rows, r => Number(r.against) || 0);
    const hiGame = best(regHouse, x => x.pts);
    const loGame = best(regHouse, x => x.pts, true);

    const tile = (houses, label, value, sub) => houses && houses.length ? `
        <div class="leader">${houseAvatar(houses[0])}<div><div class="lb">${label}</div><div class="nm">${names(houses)}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div><span class="v">${value}</span></div>` : '';
    const weeksOf = items => 'Wk ' + [...new Set(items.map(x => x.week))].join(', ');

    const tiles = [
        bestRec && tile(bestRec.items.map(r => r.team), 'Best record', recordOf(bestRec.items[0])),
        mostPts && tile(mostPts.items.map(r => r.team), 'Most points', whole(mostPts.val)),
        hiGame && tile(hiGame.items.map(x => x.n), 'Highest score', fmt(hiGame.val), weeksOf(hiGame.items)),
        highWins && tile(highWins.items, 'Weekly high scores', `${highWins.val}&times;`, `$${highWins.val * 50} won`),
        fewestPa && tile(fewestPa.items.map(r => r.team), 'Easiest schedule', whole(fewestPa.val), 'Fewest points against'),
        mostPa && tile(mostPa.items.map(r => r.team), 'Toughest schedule', whole(mostPa.val), 'Most points against'),
        loGame && tile(loGame.items.map(x => x.n), 'Lowest score', fmt(loGame.val), weeksOf(loGame.items))
    ].filter(Boolean).join('');

    const through = regWeeks >= REG_SEASON_WEEKS ? 'Regular season' : `Through Week ${regWeeks}`;
    box.innerHTML = `
        <div class="section-heading"><h3>${cs.year} Season Leaders</h3><span>${through}</span></div>
        <div class="ov-leaders">${tiles}</div>
        <div id="ov-moves"></div>`;
    renderOverviewMoves();
}

// ---------------------------------------------------------------------------
// Season headlines: written automatically once a championship is final, from
// the whole league history (rematches, title droughts, head-to-head records,
// last year's finish, seeds). Seasons are written oldest first and no two use
// the same kind of headline, so each one reads differently.
// ---------------------------------------------------------------------------
const sameHouse = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

// Every game of a season as {week, a, b, sa, sb}, whatever shape it was stored in.
function getSeasonGamesForHeadline(year, details) {
    const out = [];
    const hist = typeof getHistoricalMatchups === 'function' ? getHistoricalMatchups(year) : null;
    const cs = realmData.currentSeason;
    const live = cs && String(cs.year) === String(year) ? getLiveCompletedGames(cs) : null;
    const rows = hist || (details && details.archivedMatchups) || [];
    const pending = {};
    rows.forEach(m => {
        if (m.owner && m.opponentOwner && m.score) {
            const [sa, sb] = String(m.score).split('-').map(x => parseFloat(x));
            out.push({ week: +m.week, a: m.owner, b: m.opponentOwner, sa, sb });
        } else if (m.team1House !== undefined) {
            out.push({ week: +m.week, a: m.team1House, b: m.team2House, sa: +m.score1 || 0, sb: +m.score2 || 0 });
        } else if (m.houseName && m.matchup_id) {
            const k = m.week + '|' + m.matchup_id;
            if (pending[k]) out.push({ week: +m.week, a: pending[k].houseName, b: m.houseName, sa: +pending[k].points || 0, sb: +m.points || 0 });
            else pending[k] = m;
        }
    });
    if (!rows.length && live) live.forEach(g => out.push({ week: g.week, a: g.a, b: g.b, sa: g.scoreA, sb: g.scoreB }));
    return out;
}

function getAllSeasonsForHeadlines() {
    const list = Object.keys(realmData.pastSeasonDetails || {}).map(y => ({ year: y, details: realmData.pastSeasonDetails[y] }));
    const live = getLiveSeasonHistory();
    if (live && !list.some(x => String(x.year) === String(live.year))) list.push({ year: String(live.year), details: live });
    return list.sort((a, b) => parseInt(a.year) - parseInt(b.year));
}

function championshipResult(details) {
    const g = details && details.championship;
    if (!g || !g.t1 || !g.t2 || (g.winner !== 1 && g.winner !== 2)) return null;
    const w = g.winner === 2;
    return { champ: w ? g.t2 : g.t1, runner: w ? g.t1 : g.t2,
             cs: Number(w ? g.score2 : g.score1) || 0, rs: Number(w ? g.score1 : g.score2) || 0 };
}

let seasonHeadlineCache = null;
function getSeasonHeadlines() {
    const seasons = getAllSeasonsForHeadlines();
    const sig = seasons.map(x => { const r = championshipResult(x.details); return x.year + (r ? r.champ + r.runner : ''); }).join(',');
    if (seasonHeadlineCache && seasonHeadlineCache.sig === sig) return seasonHeadlineCache.map;

    const word = n => ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][n] || String(n);
    const nth = n => ['', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth'][n] || `${n}th`;
    const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
    const map = {}, used = new Set(), finals = [];
    const allGames = {};

    seasons.forEach(({ year, details }, idx) => {
        const res = championshipResult(details);
        if (!res) return;
        const { champ: c, runner: r, cs, rs } = res;
        const standings = details.standings || [];
        const seedOf = t => { const i = standings.findIndex(s => sameHouse(s.team, t)); return i < 0 ? null : i + 1; };
        const cSeed = seedOf(c), rSeed = seedOf(r);
        const margin = cs + rs > 0 ? cs - rs : null;
        const prev = finals[finals.length - 1] || null;
        const prevDetails = idx > 0 ? seasons[idx - 1].details : null;
        const prevRank = t => { const st = prevDetails && prevDetails.standings; if (!st) return null; const i = st.findIndex(s => sameHouse(s.team, t)); return i < 0 ? null : { rank: i + 1, of: st.length }; };
        const titlesBefore = finals.filter(f => sameHouse(f.champ, c)).length;
        const lossesBefore = t => finals.filter(f => sameHouse(f.runner, t)).length;
        const streak = t => { let n = 1; for (let i = finals.length - 1; i >= 0 && (sameHouse(finals[i].champ, t) || sameHouse(finals[i].runner, t)); i--) n++; return n; };
        const ledPoints = standings.length && sameHouse(standings.slice().sort((a, b) => (b.pts || 0) - (a.pts || 0))[0].team, c);

        // Head-to-head before this final (all seasons), and this regular season
        allGames[year] = getSeasonGamesForHeadline(year, details);
        const champWeek = playoffStartWeek(year) + 2;
        let h2hW = 0, h2hL = 0, regLoss = null;
        Object.keys(allGames).forEach(y => allGames[y].forEach(g => {
            if (y === year && g.week >= champWeek) return;
            const cA = sameHouse(g.a, c) && sameHouse(g.b, r), cB = sameHouse(g.b, c) && sameHouse(g.a, r);
            if (!cA && !cB) return;
            const mine = cA ? g.sa : g.sb, theirs = cA ? g.sb : g.sa;
            if (mine > theirs) h2hW++; else if (mine < theirs) h2hL++;
            if (y === year && g.week <= regularSeasonWeeks(year) && mine < theirs) regLoss = theirs - mine;
        }));

        const cPrev = prevRank(c), rPrev = prevRank(r);
        const cStreak = streak(c), rStreak = streak(r);
        const cands = [
            ['first', !finals.length, `${c} Takes the First Iron Throne in League History`],
            ['rematch-revenge', prev && sameHouse(prev.champ, r) && sameHouse(prev.runner, c), `${c} Gets Revenge on ${r} in a Title-Game Rematch`],
            ['rematch-again', prev && sameHouse(prev.champ, c) && sameHouse(prev.runner, r), `${c} Beats ${r} in the Title Game Again`],
            ['repeat', prev && sameHouse(prev.champ, c), `${c} Goes Back-to-Back`],
            ['dethrone', prev && sameHouse(prev.champ, r), `${c} Dethrones Defending Champion ${r}`],
            ['h2h-breakthrough', h2hW === 0 && h2hL >= 3, `${c} Finally Beats ${r}, With the Throne on the Line`],
            ['streak-win', cStreak >= 3, `In a ${nth(cStreak)} Straight Title Game, ${c} Takes Crown No. ${titlesBefore + 1}`],
            ['runner-heartbreak', lossesBefore(r) >= 2, `${r} Falls Short Again as ${c} Takes the Throne`],
            ['last-to-first', cPrev && cPrev.rank === cPrev.of, `From Last Place to the Iron Throne: ${c}`],
            ['stop-last-to-final', rPrev && rPrev.rank === rPrev.of, `${c} Ends ${r}'s Last-to-Final Run`],
            ['avenge-close', regLoss !== null && regLoss < 5, `${c} Avenges a ${regLoss !== null ? regLoss.toFixed(2) : ''}-Point Loss to ${r} With the Crown`],
            ['avenge', regLoss !== null, `${c} Avenges a Regular-Season Loss to ${r}`],
            ['big-climb', cPrev && cPrev.rank - (cSeed || 99) >= 6, `${c} Climbs From ${cPrev ? nth(cPrev.rank) : ''} Place to the Throne`],
            ['h2h-owns', h2hW >= 3 && h2hL === 0, `${c} Stays Perfect Against ${r} and Takes the Throne`],
            ['topple-top', rSeed === 1, `${c} Topples Top Seed ${r}`],
            ['wire', cSeed === 1 && ledPoints, `${c} Goes Wire to Wire`],
            ['last-seed', cSeed && cSeed === PLAYOFF_TEAMS, `Last Seed In, ${c} Wins It All`],
            ['underdog', cSeed && cSeed >= 4, `${cap(word(cSeed))} Seed ${c} Storms the Throne`],
            ['thriller', margin !== null && margin < 5, `${c} Edges ${r} by ${margin !== null ? margin.toFixed(2) : ''}`],
            ['rout', margin !== null && margin >= 40, `${c} Routs ${r} for the Crown`],
            ['top-seed', cSeed === 1, `Top Seed ${c} Finishes the Job`],
            ['nth-title', titlesBefore >= 1, `${c} Adds Crown No. ${titlesBefore + 1}`],
            ['maiden', titlesBefore === 0, `${c} Wins the Throne at Last`],
        ];
        let pick = cands.find(([k, ok]) => ok && !used.has(k));
        if (!pick) pick = [null, true, `${c} Beats ${r} for the Iron Throne`];
        if (pick[0]) used.add(pick[0]);
        const own = typeof SEASON_HEADLINES === 'object' && SEASON_HEADLINES[year];
        map[year] = { title: own && String(own).trim() ? String(own).trim() : pick[2], champ: c };
        finals.push({ year, champ: c, runner: r });
    });
    seasonHeadlineCache = { sig, map };
    return map;
}

function renderSeasonHeadline(year) {
    const h = getSeasonHeadlines()[String(year)];
    if (!h) return '';
    const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    return `<div class="season-headline">
        ${houseAvatar(h.champ, 64)}
        <div><div class="sh-eyebrow">${year} Season &middot; Champion</div><h3 class="sh-title">${esc(h.title)}</h3></div>
    </div>`;
}

// ---------------------------------------------------------------------------
// Transactions: trades, waiver claims (with FAAB bids), free-agent moves and
// failed claims, from Sleeper. Used by the Transactions and Trade Tracker pages
// and the Overview. Player names come from data/players.js (SLEEPER_PLAYERS).
// ---------------------------------------------------------------------------
let leagueTxPromise = null, leagueTxFor = null;

function playerInfo(id) {
    const p = typeof SLEEPER_PLAYERS === 'object' && SLEEPER_PLAYERS[id];
    if (p) return { name: p[0], pos: p[1], team: p[2] };
    return { name: /^[A-Z]{2,3}$/.test(id) ? `${id} Defense` : `Player #${id}`, pos: /^[A-Z]{2,3}$/.test(id) ? 'DEF' : '', team: '' };
}
function playerLabel(id, withTeam = true) {
    const p = playerInfo(id);
    const meta = [p.pos, withTeam && p.pos !== 'DEF' ? p.team : ''].filter(Boolean).join(' &middot; ');
    return `<span class="tx-player">${p.name}${meta ? ` <small>${meta}</small>` : ''}</span>`;
}

// Points a player scored in the starting lineup for a roster, from one week through another.
function starterPoints(pid, rosterId, fromWeek, toWeek) {
    const weeks = liveWeekMatchups && liveWeekMatchups.weeks || [];
    let pts = 0, games = 0;
    for (let w = fromWeek; w <= toWeek; w++) {
        const m = (weeks[w - 1] || []).find(x => x && String(x.roster_id) === String(rosterId));
        if (!m || !(m.starters || []).includes(pid)) continue;
        pts += Number((m.players_points || {})[pid]) || 0;
        games++;
    }
    return { pts, games };
}

function getLeagueTransactions() {
    const leagueId = realmData.sleeperLeagueId;
    if (!leagueId || !liveWeekMatchups) return Promise.resolve(null);
    if (leagueTxPromise && leagueTxFor === leagueId) return leagueTxPromise;
    leagueTxFor = leagueId;
    leagueTxPromise = Promise.all([
        Promise.all(Array.from({ length: FINAL_WEEK + 1 }, (_, i) =>
            sleeperFetchOnce(`tx:${leagueId}:${i + 1}`, `https://api.sleeper.app/v1/league/${leagueId}/transactions/${i + 1}`, []))),
        sleeperFetchOnce(`league:${leagueId}`, `https://api.sleeper.app/v1/league/${leagueId}`, null),
        sleeperFetchOnce(`rosters:${leagueId}`, `https://api.sleeper.app/v1/league/${leagueId}/rosters`, [])
    ]).then(([byWeek, league, rosters]) => buildLeagueTransactions(byWeek.flat(), league, rosters))
      .catch(() => { leagueTxPromise = null; return null; });
    return leagueTxPromise;
}

function buildLeagueTransactions(raw, league, rosters) {
    const rh = (liveWeekMatchups && liveWeekMatchups.rosterHouse) || {};
    const house = rid => rh[rid] || rh[String(rid)] || `Roster ${rid}`;
    const done = getLiveCompletedWeek(realmData.currentSeason) || 0;
    const list = (raw || []).filter(t => t && t.type).map(t => ({
        id: t.transaction_id, type: t.type, status: t.status, week: Number(t.leg) || 0,
        time: Number(t.status_updated || t.created) || 0,
        rosters: (t.roster_ids || []).map(String),
        adds: Object.entries(t.adds || {}).map(([pid, rid]) => ({ pid, rid: String(rid) })),
        drops: Object.entries(t.drops || {}).map(([pid, rid]) => ({ pid, rid: String(rid) })),
        bid: t.settings && t.settings.waiver_bid !== undefined ? Number(t.settings.waiver_bid) : null,
        notes: t.metadata && t.metadata.notes || '',
        picks: t.draft_picks || [], faab: t.waiver_budget || []
    })).sort((a, b) => b.time - a.time);
    const done_ = list.filter(t => t.status === 'complete');

    // A commissioner move that sends a trade's players straight back reverses it
    const key = arr => arr.map(x => x.pid + '>' + x.rid).sort().join(',');
    done_.filter(t => t.type === 'trade').forEach(tr => {
        const back = done_.find(c => c.type === 'commissioner' && c.week >= tr.week && c.time >= tr.time && !c.reversal && key(c.adds) === key(tr.drops) && c.adds.length);
        if (back) { tr.reversed = true; back.reversal = tr; }
    });

    // Failed claims: who got the player instead
    list.filter(t => t.type === 'waiver' && t.status === 'failed').forEach(f => {
        const pid = f.adds[0] && f.adds[0].pid;
        const win = done_.find(w => w.type === 'waiver' && w.week === f.week && w.adds.some(a => a.pid === pid));
        if (win) f.lostTo = { house: house(win.rosters[0]), bid: win.bid };
    });

    // How long a player stayed: until the house next dropped him (or traded him away)
    const keptUntil = (pid, rid, t) => {
        const later = done_.filter(x => x.time > t.time && x.drops.some(d => d.pid === pid && d.rid === rid) && !(x.reversal || x.reversed));
        const next = later.reduce((m, x) => (!m || x.time < m.time ? x : m), null);
        return next ? Math.min(done, next.week - (next.week > t.week ? 1 : 0)) : done;
    };
    const valueOf = (pid, rid, t) => starterPoints(pid, rid, t.week || 1, keptUntil(pid, rid, t));

    // Pickups (waiver wins and free agents) with what they scored for their new house
    const pickups = done_.filter(t => t.type === 'waiver' || t.type === 'free_agent').flatMap(t =>
        t.adds.map(a => ({ t, pid: a.pid, house: house(a.rid), ...valueOf(a.pid, a.rid, t) })));

    // Trades: each side's haul and its points since
    const trades = done_.filter(t => t.type === 'trade').map(t => {
        const sides = t.rosters.map(rid => {
            const got = t.adds.filter(a => a.rid === rid).map(a => ({ pid: a.pid, ...(t.reversed ? { pts: 0, games: 0 } : valueOf(a.pid, rid, t)) }));
            const picks = t.picks.filter(p => String(p.owner_id) === rid);
            const faabIn = t.faab.filter(x => String(x.receiver) === rid).reduce((s, x) => s + Number(x.amount || 0), 0);
            return { rid, house: house(rid), got, picks, faabIn, pts: got.reduce((s, g) => s + g.pts, 0) };
        });
        return { t, sides };
    });

    // FAAB: Sleeper's own totals (what the Sleeper app shows)
    const budget = Number(league && league.settings && league.settings.waiver_budget) || 0;
    const wins = done_.filter(t => t.type === 'waiver');
    const faab = (rosters || []).map(r => {
        const rid = String(r.roster_id);
        const mine = wins.filter(w => w.rosters[0] === rid);
        const used = Number(r.settings && r.settings.waiver_budget_used) || 0;
        return { house: house(rid), used, left: Math.max(0, budget - used), claims: mine.length,
                 top: mine.reduce((m, w) => (w.bid || 0) > (m ? m.bid || 0 : -1) ? w : m, null) };
    }).sort((a, b) => b.used - a.used || a.house.localeCompare(b.house));

    return { list, house, pickups, trades, faab, budget, isFaab: Number(league && league.settings && league.settings.waiver_type) === 2 };
}

// ---- Overview: best pickup tile, recent moves, FAAB leaderboard
let ovMovesView = 'waivers';
function setOvMovesView(v) { ovMovesView = v; renderOverviewMoves(); }
function renderOverviewMoves() {
    const box = document.getElementById('ov-moves');
    if (!box) return;
    getLeagueTransactions().then(tx => {
        if (!tx || !document.getElementById('ov-moves')) return;
        const cs = realmData.currentSeason;
        const best = tx.pickups.filter(p => p.pts > 0).sort((a, b) => b.pts - a.pts)[0];
        const leaders = document.querySelector('#overview-extras .ov-leaders');
        if (best && leaders && !leaders.querySelector('.leader-pickup')) {
            const how = best.t.type === 'waiver' ? `Waivers${best.t.bid ? `, $${best.t.bid}` : ''}` : 'Free agent';
            leaders.insertAdjacentHTML('beforeend', `
                <div class="leader leader-pickup">${houseAvatar(best.house)}<div><div class="lb">Best pickup</div><div class="nm">${playerInfo(best.pid).name}</div><div class="sub">${best.house} &middot; ${how}, Wk ${best.t.week}</div></div><span class="v">${best.pts.toFixed(1)}</span></div>`);
        }

        const waivers = tx.list.filter(t => t.type === 'waiver' && t.status === 'complete').slice(0, 5);
        const trades = tx.trades.slice(0, 5);
        const waiverRow = t => `<li class="mv">${houseAvatar(tx.house(t.rosters[0]), 26)}<div class="mv-b"><div class="mv-h"><b>${tx.house(t.rosters[0])}</b><span>Wk ${t.week}</span></div>
            ${t.adds.map(a => `<div class="tx-add">+ ${playerLabel(a.pid)}</div>`).join('')}${t.drops.map(d => `<div class="tx-drop">&minus; ${playerLabel(d.pid)}</div>`).join('')}</div>
            ${t.bid !== null ? `<span class="mv-bid">$${t.bid}</span>` : ''}</li>`;
        const tradeRow = ({ t, sides }) => `<li class="mv mv-trade">${sides.map(s => houseAvatar(s.house, 26)).join('')}<div class="mv-b"><div class="mv-h"><b>${sides.map(s => s.house).join(' &harr; ')}</b><span>Wk ${t.week}${t.reversed ? ' &middot; reversed' : ''}</span></div>
            ${sides.map(s => `<div class="tx-sub">${s.house} gets ${s.got.map(g => playerInfo(g.pid).name).concat(s.faabIn ? [`$${s.faabIn} FAAB`] : []).join(', ') || 'nothing'}</div>`).join('')}</div></li>`;
        const faabRows = tx.faab.map(f => `<div class="fb-row" title="${f.claims} claim${f.claims === 1 ? '' : 's'} won${f.top ? ` · top bid $${f.top.bid} on ${playerInfo(f.top.adds[0].pid).name}` : ''}">${houseAvatar(f.house, 22)}<span class="fb-nm">${f.house}</span>
            <span class="fb-bar"><i style="width:${tx.budget ? Math.min(100, 100 * f.used / tx.budget) : 0}%"></i></span>
            <span class="fb-n">$${f.used}</span><span class="fb-n fb-left">$${f.left}</span></div>`).join('');
        const view = ovMovesView;
        const link = view === 'trades' ? `<a href="#/trade-tracker" onclick="switchPage('trade-tracker'); return false;">Trade tracker &rarr;</a>`
            : `<a href="#/transactions" onclick="switchPage('transactions'); return false;">All transactions &rarr;</a>`;

        box.innerHTML = `
            <div class="ov-moves-grid">
                <div class="card moves-card">
                    <div class="card-h"><div class="seg">
                        <button class="${view === 'waivers' ? 'active' : ''}" onclick="setOvMovesView('waivers')">Latest waiver wins</button>
                        <button class="${view === 'trades' ? 'active' : ''}" onclick="setOvMovesView('trades')">Latest trades</button>
                    </div>${link}</div>
                    ${view === 'trades'
                        ? (trades.length ? `<ul class="mv-list">${trades.map(tradeRow).join('')}</ul>` : '<p class="tx-empty">No trades yet.</p>')
                        : (waivers.length ? `<ul class="mv-list">${waivers.map(waiverRow).join('')}</ul>` : '<p class="tx-empty">No waiver claims yet.</p>')}
                </div>
                ${tx.isFaab && tx.budget ? `<div class="card faab-board">
                    <div class="card-h"><h3>FAAB</h3><span class="fb-head"><span>Spent</span><span>Left</span></span></div>
                    ${faabRows}
                    <p class="fb-foot">$${tx.budget} budget &middot; most spent first</p>
                </div>` : ''}
            </div>`;
    });
}

// ---- Transactions page
let txFilter = 'all';
function setTxFilter(f) { txFilter = f; renderTransactionsPage(); }
function renderTransactionsPage() {
    const box = document.getElementById('transactions-content');
    if (!box) return;
    if (!realmData.sleeperLeagueId) { box.innerHTML = '<p class="tx-empty">Transactions appear once the season is on Sleeper.</p>'; return; }
    if (!liveWeekMatchups) { box.innerHTML = '<p class="tx-empty">Loading transactions…</p>'; updateCurrentSeasonFromSleeper().then(() => renderTransactionsPage()); return; }
    getLeagueTransactions().then(tx => {
        if (!tx) { box.innerHTML = `<p class="tx-empty">Couldn't reach Sleeper. Try again in a moment.</p>`; return; }
        const kinds = [['all', 'All'], ['trade', 'Trades'], ['waiver', 'Waiver wins'], ['free_agent', 'Free agents'], ['failed', 'Failed claims'], ['commissioner', 'Commissioner']];
        const fits = (t, k) => (t.status === 'complete' || t.status === 'failed') && !t.reversal && (
            k === 'all' ? true
            : k === 'failed' ? t.type === 'waiver' && t.status === 'failed'
            : k === 'commissioner' ? t.type === 'commissioner'
            : t.type === k && t.status === 'complete');
        const shown = tx.list.filter(t => fits(t, txFilter));
        const count = k => tx.list.filter(t => fits(t, k)).length;
        const tag = t => t.type === 'trade' ? '<span class="tx-tag trade">Trade</span>'
            : t.type === 'waiver' ? (t.status === 'failed' ? '<span class="tx-tag fail">Failed claim</span>' : '<span class="tx-tag waiver">Waiver</span>')
            : t.type === 'free_agent' ? '<span class="tx-tag fa">Free agent</span>' : '<span class="tx-tag comm">Commissioner</span>';
        const date = t => t.time ? new Date(t.time).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
        const row = t => {
            if (t.type === 'trade') {
                return `<div class="tx-row">${tag(t)}<div class="tx-body"><div class="tx-houses">${t.rosters.map(r => `${houseAvatar(tx.house(r), 22)}<b>${tx.house(r)}</b>`).join('<span class="tx-x">&harr;</span>')}</div>
                    ${t.rosters.map(r => { const got = t.adds.filter(a => a.rid === r); const fa = t.faab.filter(x => String(x.receiver) === r).reduce((s, x) => s + Number(x.amount || 0), 0);
                        return `<div class="tx-side"><span>${tx.house(r)} gets</span>${got.map(a => `<div class="tx-add">+ ${playerLabel(a.pid)}</div>`).join('')}${fa ? `<div class="tx-add">+ $${fa} FAAB</div>` : ''}${!got.length && !fa ? '<div class="tx-sub">Nothing</div>' : ''}</div>`; }).join('')}
                    ${t.reversed ? '<div class="tx-note">Reversed by the commissioner</div>' : ''}
                    <a class="tx-link" href="#/trade-tracker" onclick="switchPage('trade-tracker'); return false;">See who won it &rarr;</a></div><span class="tx-when">${date(t)}</span></div>`;
            }
            const h = tx.house(t.rosters[0]);
            const note = t.status === 'failed' ? (t.lostTo ? `Bid $${t.bid} &middot; lost to <b>${t.lostTo.house}</b>${t.lostTo.bid !== null ? ` ($${t.lostTo.bid})` : ''}` : `Bid $${t.bid}${t.notes ? ` &middot; ${t.notes}` : ''}`) : '';
            return `<div class="tx-row${t.status === 'failed' ? ' failed' : ''}">${tag(t)}<div class="tx-body"><div class="tx-houses">${houseAvatar(h, 22)}<b>${h}</b></div>
                ${t.adds.map(a => `<div class="tx-add">+ ${playerLabel(a.pid)}</div>`).join('')}${t.status !== 'failed' ? t.drops.map(d => `<div class="tx-drop">&minus; ${playerLabel(d.pid)}</div>`).join('') : ''}
                ${note ? `<div class="tx-note">${note}</div>` : ''}</div>
                <span class="tx-when">${t.bid !== null && t.status !== 'failed' ? `<b class="tx-bid">$${t.bid}</b>` : ''}${date(t)}</span></div>`;
        };
        const weeks = [...new Set(shown.map(t => t.week))].sort((a, b) => b - a);
        box.innerHTML = `<div class="tx-filters">${kinds.map(([k, l]) => `<button class="tx-chip${txFilter === k ? ' active' : ''}" onclick="setTxFilter('${k}')">${l} <small>${count(k)}</small></button>`).join('')}</div>
            ${weeks.length ? weeks.map(w => `<div class="tx-week"><div class="tx-week-h">Week ${w}</div>${shown.filter(t => t.week === w).map(row).join('')}</div>`).join('') : '<p class="tx-empty">Nothing here yet.</p>'}`;
    });
}

// ---- Trade tracker page
function renderTradeTracker() {
    const box = document.getElementById('trade-tracker-content');
    if (!box) return;
    if (!realmData.sleeperLeagueId) { box.innerHTML = '<p class="tx-empty">Trades appear once the season is on Sleeper.</p>'; return; }
    if (!liveWeekMatchups) { box.innerHTML = '<p class="tx-empty">Loading trades…</p>'; updateCurrentSeasonFromSleeper().then(() => renderTradeTracker()); return; }
    getLeagueTransactions().then(tx => {
        if (!tx) { box.innerHTML = `<p class="tx-empty">Couldn't reach Sleeper. Try again in a moment.</p>`; return; }
        if (!tx.trades.length) { box.innerHTML = '<p class="tx-empty">No trades yet this season.</p>'; return; }
        box.innerHTML = tx.trades.map(({ t, sides }) => {
            const ranked = sides.slice().sort((a, b) => b.pts - a.pts);
            const lead = !t.reversed && ranked.length > 1 && ranked[0].pts > ranked[1].pts ? ranked[0] : null;
            const verdict = t.reversed ? 'Reversed by the commissioner: the players went back, so it doesn\u2019t count.'
                : lead ? `<b>${lead.house}</b> is winning this trade by ${(ranked[0].pts - ranked[1].pts).toFixed(1)} points.`
                : 'Dead even so far.';
            return `<div class="card tt-card${t.reversed ? ' reversed' : ''}">
                <div class="card-h"><h3>Week ${t.week} trade</h3><span class="tt-date">${t.time ? new Date(t.time).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : ''}</span></div>
                <div class="tt-sides">${sides.map(s => `<div class="tt-side${lead && lead === s ? ' win' : ''}">
                    <div class="tt-h">${houseAvatar(s.house, 34)}<div><b>${s.house}</b><small>received</small></div>${t.reversed ? '' : `<span class="tt-pts">${s.pts.toFixed(1)}<small>pts</small></span>`}</div>
                    ${s.got.map(g => `<div class="tt-p">${playerLabel(g.pid)}${t.reversed ? '' : `<span>${g.pts.toFixed(1)} <small>${g.games} start${g.games === 1 ? '' : 's'}</small></span>`}</div>`).join('')}
                    ${s.faabIn ? `<div class="tt-p"><span class="tx-player">$${s.faabIn} FAAB</span><span></span></div>` : ''}
                    ${s.picks.map(p => `<div class="tt-p"><span class="tx-player">${p.season} round ${p.round} pick</span><span></span></div>`).join('')}
                </div>`).join('')}</div>
                <p class="tt-verdict">${verdict}</p>
            </div>`;
        }).join('') + `<p class="dr-note">Points are what each player scored in the receiving house's starting lineup after the trade, until they were dropped or traded away.</p>`;
    });
}
