// =====================================================================
//  LEAGUE CONFIG — the one place to edit when the league changes.
//
//  Adding a new owner?  Add one entry to HOUSES below and put their
//  banner image in the repo folder.  That's it: names from Sleeper,
//  old team names, banners, H2H and standings all read from here.
//
//  Fields:
//    name     How the house is shown everywhere on the site.
//    banner   Banner image file (shown next to the name). Optional.
//    sleeper  Their Sleeper username, used to match live Sleeper rosters. Optional.
//    aliases  Lower-case bits of old team names / usernames found in past
//             seasons' data.  If any appears inside a name, it's this house.
//             Checked top to bottom, so order matters for short aliases.
//    colors   Hall of Champions card colours, taken from the banner. Optional.
//             bg = card background, stripe = left edge and border,
//             text = name and year.  Leave out for the default gold card.
// =====================================================================

const HOUSES = [
    { name: "Aaron",         banner: "Aaron_banner.PNG",   sleeper: "adiaz410",        aliases: ["adiaz410", "aaron", "barkley and me", "ramily matters", "taylor-swift", "amon ra doggin"],
                             colors: { bg: "#0a1b3d", stripe: "#ebb11d", text: "#ebb11d" } },
    { name: "Andrew",        banner: "Andrew_banner.PNG",  sleeper: "AndrewOjeda",     aliases: ["andrew", "brady gaga"],
                             colors: { bg: "#900203", stripe: "#042647", text: "#ffffff" } },
    { name: "Luna",          banner: "Luna_banner.PNG",    sleeper: "Luna29",          aliases: ["luna", "winner is coming", "double homicide", "blood sweat and beers", "remember her tight end"],
                             colors: { bg: "#012858", stripe: "#ad0c15", text: "#ffffff" } },
    { name: "Mario",         banner: "Mario_banner.PNG",   sleeper: "masi7177",        aliases: ["masi7177", "mario", "tittsburg feelers", "dick butt-kiss", "keep my team name", "run cmc"],
                             colors: { bg: "#0c4811", stripe: "#0d0b0c", text: "#ffffff" } },
    { name: "Justin",        banner: "Justin_banner.PNG",  sleeper: "Jcastellano725",  aliases: ["justin", "jcastellano725", "dracarys"],
                             colors: { bg: "#072864", stripe: "#ea5002", text: "#ff7a2e" } },
    { name: "Diego",         banner: "Diego_banner.png",                               aliases: ["diego", "papi_no_mas_d"],
                             colors: { bg: "#417602", stripe: "#e4671b", text: "#ffffff" } },
    { name: "Junior",        banner: "Junior_banner.png",                              aliases: ["junior", "breakin u con todo"],
                             colors: { bg: "#890102", stripe: "#fdfdfd", text: "#ffffff" } },
    { name: "Ruck",          banner: "Ruck_banner.PNG",    sleeper: "BoraRuckster",    aliases: ["ruck", "team's team", "in her endzone"],
                             colors: { bg: "#0132b1", stripe: "#9a9a9c", text: "#e2e2e4" } },
    { name: "Matt",          banner: "Matt_banner.PNG",    sleeper: "Msierra",         aliases: ["matt", "msierra", "matthew's", "darnold trump", "goff ball", "ceedeez nuts"],
                             colors: { bg: "#910205", stripe: "#111312", text: "#ffffff" } },
    { name: "Couple (JM/G)", banner: "couple_banner.png",                              aliases: ["couple", "2 guys", "2 guys 1 trophy"],
                             colors: { bg: "#bb1418", stripe: "#0286d7", text: "#ffffff" } },
    { name: "Finkle",        banner: "Finkle_banner.png",  sleeper: "RayFcukenFinkle", aliases: ["finkle", "ray"],
                             colors: { bg: "#015b77", stripe: "#bb2c2e", text: "#ffffff" } },
    { name: "Jean",          banner: "Jean_banner.png",    sleeper: "ayoj3an",         aliases: ["jean", "brown baggin"],
                             colors: { bg: "#087c6a", stripe: "#977b01", text: "#e8c43a" } },
    { name: "Abner",         banner: "Abner_banner.PNG",   sleeper: "ABWavy973",       aliases: ["abner", "abwavy973", "patrick mojon", "cut to the chase"],
                             colors: { bg: "#003cc1", stripe: "#971a37", text: "#ffffff" } },
    { name: "Nelson",        banner: "Nelson_banner.png",                              aliases: ["nelson", "baltiwhore", "ya diggs"],
                             colors: { bg: "#3f0274", stripe: "#0b090c", text: "#c9a2e6" } },
    { name: "Angel",         banner: "Angel banner.png",                               aliases: ["angel", "sucking"],
                             colors: { bg: "#121212", stripe: "#fed903", text: "#fed903" } },
    { name: "Edgar",         banner: "Edgar_banner.PNG",   sleeper: "Edgar79",         aliases: ["edgar", "pitts and giggles"],
                             colors: { bg: "#264229", stripe: "#fbfbfb", text: "#ffffff" } },
    { name: "Mike",          banner: "Mike_banner.PNG",    sleeper: "mgersten",        aliases: ["mike", "mgersten"],
                             colors: { bg: "#026818", stripe: "#042f44", text: "#ffffff" } },
    { name: "Scott",         banner: "Scott_banner.png",   sleeper: "sgersten07",      aliases: ["scott", "sgersten07"],
                             colors: { bg: "#121212", stripe: "#ae6b16", text: "#d08a2c" } },
    { name: "EJ",            banner: "EJ_banner.png",                                  aliases: [],
                             colors: { bg: "#4b0e6e", stripe: "#fed202", text: "#fed202" } },
];

// Named rivalries shown on H2H cards. Order of the two houses doesn't matter.
const BOWL_GAMES = [
    ["Aaron",  "Andrew", "The '95 Bowl"],
    ["Mario",  "Abner",  "The Pupusa Bowl"],
    ["Ruck",   "Edgar",  "The Porkchop Bowl"],
    ["Justin", "Matt",   "The Half Bowl"],
    ["Aaron",  "Luna",   "The Mangu Bowl"],
    ["Mike",   "Scott",  "The Gersten Bowl"],
    ["Mario",  "Finkle", "The PAR Bowl"],
    ["Justin", "Aaron",  "The Brawl Bowl"],
    ["Andrew", "Justin", "The Mofongo Bowl"],
    ["Matt",   "Mario",  "The Sierra Bowl"],
    ["Finkle", "Andrew", "The Andrew Bowl"],
    ["Ruck",   "Luna",   "The Jose Bowl"],
    ["Ruck",   "Mario",  "The Ruckus Bowl"],
];

// Past seasons' matchups, filled in by the files in /data (one per season).
const HISTORICAL_MATCHUPS = {};


// ---------------------------------------------------------------------
//  Helpers built from the config above (no need to edit below here).
// ---------------------------------------------------------------------

// Sleeper username -> house name
const SLEEPER_AUTO_HOUSE_MAP = Object.fromEntries(
    HOUSES.filter(h => h.sleeper).map(h => [h.sleeper, h.name])
);

// Turns any team name / username from past data into a house name.
function getOwnerName(name) {
    if (!name) return "";
    const n = name.trim().toLowerCase();
    for (const house of HOUSES) {
        if (house.aliases.some(alias => n.includes(alias))) return house.name;
    }
    if (SLEEPER_AUTO_HOUSE_MAP[name]) return SLEEPER_AUTO_HOUSE_MAP[name];
    return name.trim();
}

// Works out which house a Sleeper roster belongs to.
function resolveSleeperHouse(roster, userMap) {
    const ownerName = userMap[roster.owner_id] || `Roster #${roster.roster_id}`;
    return SLEEPER_AUTO_HOUSE_MAP[roster.owner_id] ||
           SLEEPER_AUTO_HOUSE_MAP[ownerName] ||
           (realmData.sleeperMappings ? realmData.sleeperMappings[roster.roster_id] : null) ||
           ownerName;
}

// Rivalry name for two houses, or "" if they don't have one.
function getBowlTitle(houseA, houseB) {
    const key = [houseA, houseB].map(h => String(h).toLowerCase()).sort().join('|');
    const match = BOWL_GAMES.find(([a, b]) => [a, b].map(h => h.toLowerCase()).sort().join('|') === key);
    return match ? match[2] : "";
}

// A past season's built-in matchup list, or null if there isn't one.
function getHistoricalMatchups(year) {
    return Object.prototype.hasOwnProperty.call(HISTORICAL_MATCHUPS, String(year)) ? HISTORICAL_MATCHUPS[String(year)] : null;
}

// A house's colour set from HOUSES (or null), from any name/team text.
function getHouseColors(nameStr) {
    if (!nameStr) return null;
    const owner = getOwnerName(nameStr).toLowerCase();
    const house = HOUSES.find(h => h.name.toLowerCase() === owner);
    return house && house.colors ? house.colors : null;
}

// Name with the house banner next to it (if the house has one).
function formatNameWithBanner(nameStr) {
    if (!nameStr) return "";
    const lower = nameStr.trim().toLowerCase();
    const house = HOUSES.find(h => h.banner && h.name.toLowerCase() === lower);
    if (!house || nameStr.includes(house.banner)) return nameStr;
    // The wrapper is invisible on most pages; on Home, Current Season and Past Seasons
    // it becomes a round logo in the house's colours (see css/sports.css).
    const c = house.colors || { bg: '#222', stripe: '#c9a45c' };
    return `<span class="name-with-banner">${nameStr} <span class="house-av" style="--av-bg:${c.bg};--av-ring:${c.stripe}"><img src="${house.banner}" class="name-banner-icon" alt="${house.name} Banner"></span></span>`;
}
