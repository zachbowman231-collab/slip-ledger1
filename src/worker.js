// Slip Ledger: serves the app, plus /api/live for in-game scores and player stats from ESPN.
// The browser can't ask ESPN directly, so this small relay does. It only accepts a sport, a game number and a date.
const PATHS = { NFL: 'football/nfl', NBA: 'basketball/nba', NHL: 'hockey/nhl', MLB: 'baseball/mlb', NCAAF: 'football/college-football', NCAAB: 'basketball/mens-college-basketball' };
const PERIODS = { NFL: [4, 900], NBA: [4, 720], NHL: [3, 1200], MLB: [9, 1], NCAAF: [4, 900], NCAAB: [2, 1200] };
const EXTRA = { NCAAF: '&groups=80&limit=300', NCAAB: '&groups=50&limit=400' };
const BASE = 'https://site.api.espn.com/apis/site/v2/sports/';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

// Everyone watching the same game shares one ESPN request every few seconds
async function espn(url, seconds) {
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, cf: { cacheTtl: seconds, cacheEverything: true } });
  if (!r.ok) throw new Error('ESPN answered ' + r.status);
  return r.json();
}

function boxscore(data) {
  const players = {}, keys = new Set();
  for (const team of data.boxscore?.players || []) for (const cat of team.statistics || []) {
    const name = cat.name || 'box';
    // "completions/passingAttempts" holds two stats in one column
    const split = (cat.keys || []).map(k => k.split(k.includes('/') ? '/' : '-'));
    for (const parts of split) for (const k of parts) keys.add(name + '.' + k);
    for (const a of cat.athletes || []) {
      if (a.didNotPlay || !a.stats?.length) continue;
      const line = players[a.athlete.id] ||= {};
      split.forEach((parts, i) => {
        const value = String(a.stats[i]), values = parts.length === 1 ? [value] : value.split(value.includes('/') ? '/' : '-');
        parts.forEach((k, j) => { const n = Number(String(values[j]).replace(/,/g, '')); if (values[j] !== undefined && values[j] !== '' && Number.isFinite(n)) line[name + '.' + k] = n; });
      });
    }
  }
  return { players, keys: [...keys].sort() };
}

// ESPN files skaters under forwards and defenses. The app wants one name for each stat
function hockeyBox({ players }) {
  const out = {}, seen = new Set(); for (const [id, line] of Object.entries(players)) { const x = out[id] = {}; for (const [k, v] of Object.entries(line)) x['box.' + k.split('.').pop()] = v; if ('box.shotsTotal' in x || 'box.goals' in x) x['box.points'] = (x['box.goals'] || 0) + (x['box.assists'] || 0); for (const k in x) seen.add(k); }
  return { players: out, keys: [...seen].sort() };
}

// Baseball files hitters and pitchers under the same stat names, so each gets its own. Innings like 6.2 become outs.
// Total bases and steals aren't in the live box score. The app fills those in from its daily file
function baseballBox(data) {
  const players = {}, keys = new Set(); for (const team of data.boxscore?.players || []) for (const cat of team.statistics || []) {
    const kind = { batting: 'bat', pitching: 'pit' }[cat.type || cat.name]; if (!kind) continue; for (const a of cat.athletes || []) { if (!a.stats?.length || !a.athlete?.id) continue; const line = players[a.athlete.id] ||= {};
      (cat.keys || []).forEach((k, i) => { const v = String(a.stats[i] ?? ''), n = Number(v); if (v === '' || !Number.isFinite(n)) return; if (/innings/i.test(k)) { line['pit.outs'] = Math.trunc(n) * 3 + Math.round((n % 1) * 10); keys.add('pit.outs'); } else if (/^\w+$/.test(k)) { line[`${kind}.${k}`] = n; keys.add(`${kind}.${k}`); } }); } }
  return { players, keys: [...keys].sort() };
}

// One game's line score, team totals and latest plays. Only fetched when someone opens that game
const TEAMSTATS = { NFL: ['totalYards', 'netPassingYards', 'rushingYards', 'firstDowns', 'thirdDownEff', 'turnovers', 'sacksYardsLost', 'totalPenaltiesYards', 'possessionTime'], NBA: ['fieldGoalsMade-fieldGoalsAttempted', 'threePointFieldGoalsMade-threePointFieldGoalsAttempted', 'freeThrowsMade-freeThrowsAttempted', 'totalRebounds', 'offensiveRebounds', 'assists', 'steals', 'blocks', 'turnovers', 'pointsInPaint', 'fastBreakPoints', 'largestLead'], NHL: ['shotsTotal', 'powerPlayGoals', 'powerPlayOpportunities', 'faceoffPercent', 'hits', 'blockedShots', 'takeaways', 'giveaways', 'penaltyMinutes'], MLB: [] };
function gameDetail(data, sport) {
  const comp = data.header?.competitions?.[0] || {}, sides = comp.competitors || [], away = sides.find(c => c.homeAway === 'away') || {}, home = sides.find(c => c.homeAway === 'home') || {}, abbr = Object.fromEntries(sides.map(c => [String(c.team?.id || c.id), c.team?.abbreviation || '']));
  const parts = c => (c.linescores || []).map(x => Number(x.displayValue ?? x.value) || 0), want = TEAMSTATS[sport] || [], box = data.boxscore?.teams || [], of = c => box.find(t => String(t.team?.id) === String(c.team?.id || c.id))?.statistics || [], sa = of(away), sh = of(home);
  const team = want.map(n => [sa.find(x => x.name === n), sh.find(x => x.name === n)]).filter(x => x[0] && x[1]).map(([a, h]) => [String(a.label || a.name).slice(0, 40), String(a.displayValue), String(h.displayValue)]);
  const drives = data.drives || data.gameInfo?.drives, all = data.plays?.length ? data.plays : [...(drives?.previous || []), ...(drives?.current ? [drives.current] : [])].flatMap(d => (d.plays || []).map(x => ({ ...x, team: x.team || d.team })));
  const seen = new Set(), row = x => ({ t: String(x.text || '').slice(0, 260), c: x.clock?.displayValue || '', p: x.period?.displayValue || (x.period?.number ? String(x.period.number) : ''), n: x.period?.number || 0, a: Number(x.awayScore) || 0, h: Number(x.homeScore) || 0, s: x.scoringPlay ? 1 : 0, w: abbr[String(x.team?.id)] || x.team?.abbreviation || '' });
  const plays = all.filter(x => x.text && !(x.id && seen.has(x.id)) && (seen.add(x.id), true)).map(row), scoring = plays.filter(x => x.s);
  return { away: away.team?.abbreviation || '', home: home.team?.abbreviation || '', as: Number(away.score) || 0, hs: Number(home.score) || 0, detail: comp.status?.type?.shortDetail || '', state: comp.status?.type?.state || '', aq: parts(away), hq: parts(home), team, plays: plays.slice(-50).reverse(), scoring: scoring.slice(-40).reverse(), n: plays.length };
}

// Every touchdown with who scored it and how far it went, for the longest-touchdown promos: [team, name, yards, how]
function touchdowns(data) {
  const out = [], how = t => /pass/i.test(t) ? 'Catch' : /rush/i.test(t) ? 'Run' : 'Return';
  for (const x of data.scoringPlays || []) { const m = String(x.text || '').match(/^(.+?) (\d+) Yds? /i), kind = x.type?.text || ''; if (m && /touchdown/i.test(kind + ' ' + (x.scoringType?.name || ''))) out.push([x.team?.abbreviation || '', m[1], Number(m[2]), how(kind)]); }
  if (out.length) return out;
  for (const d of [...(data.drives?.previous || []), ...(data.drives?.current ? [data.drives.current] : [])]) for (const x of d.plays || []) {
    const kind = x.type?.text || '', text = String(x.text || ''); if (!x.scoringPlay || !/touchdown/i.test(kind)) continue;
    const yards = text.match(/for (\d+) yards?, TOUCHDOWN/), names = [...text.split(/, TOUCHDOWN/)[0].matchAll(/\b([A-Z][A-Za-z]*\.[A-Z][A-Za-z'’-]+(?: (?:Jr|Sr|II|III|IV)\b\.?)?)/g)].map(m => m[1]), name = how(kind) === 'Run' ? names[0] : how(kind) === 'Catch' ? text.match(/ to ([A-Z][A-Za-z]*\.[A-Z][A-Za-z'’-]+)/)?.[1] : names[names.length - 1];
    if (yards && name) out.push([d.team?.abbreviation || '', name, Number(yards[1]), how(kind)]);
  }
  return out;
}

// Betting headlines from public RSS feeds. Only the title, link and time are passed on, so people read the story on the site itself
const FEEDS = [
  ['DraftKings Network', 'https://dknetwork.draftkings.com/feed/', x => /sports betting picks|sportsbook/i.test(x.cats)],
  ['Legal Sports Report', 'https://www.legalsportsreport.com/feed/', () => true],
  ['CBS Sports', 'https://www.cbssports.com/rss/headlines/', x => /cbssports\.com\/betting\//.test(x.url)]
];
const unxml = t => String(t || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]*>/g, '').replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim();
function readFeed(xml, src, keep) {
  return [...String(xml).matchAll(/<item[\s>]([\s\S]*?)<\/item>/g)].map(m => { const one = t => unxml(m[1].match(new RegExp(`<${t}(?: [^>]*)?>([\\s\\S]*?)</${t}>`))?.[1]), when = Date.parse(one('pubDate')); return { src, title: one('title'), url: one('link'), at: when ? new Date(when).toISOString() : '', cats: [...m[1].matchAll(/<category[^>]*>([\s\S]*?)<\/category>/g)].map(c => unxml(c[1])).join(', ') }; })
    // Sign-up code ads aren't news
    .filter(x => x.title && /^https:\/\//.test(x.url) && keep(x) && !/promo code|bonus code|betting promos|sportsbook promos/i.test(x.title)).slice(0, 25).map(({ cats, ...x }) => ({ ...x, promo: /king of the|profit boost|odds boost|jackpot/i.test(x.title) }));
}
async function betNews() {
  const got = await Promise.all(FEEDS.map(async ([src, url, keep]) => { try { const r = await fetch(url, { headers: { 'User-Agent': 'SlipLedger/1.0 (headline reader)', accept: 'application/rss+xml, application/xml, text/xml' }, cf: { cacheTtl: 900, cacheEverything: true }, signal: AbortSignal.timeout(8000) }); return r.ok ? readFeed(await r.text(), src, keep) : []; } catch (err) { console.log(src, err.message); return []; } }));
  return got.flat().sort((a, b) => b.at.localeCompare(a.at));
}

async function live(wanted) {
  const boards = {}, games = {};
  let failed = 0;
  await Promise.all(wanted.map(async ([sport, id, date]) => {
    try {
      const path = PATHS[sport];
      const board = await (boards[sport + date] ||= espn(`${BASE}${path}/scoreboard?dates=${date}${EXTRA[sport] || ''}`, 15));
      const e = (board.events || []).find(x => x.id === id);
      if (!e) return;
      const status = e.status || {}, type = status.type || {}, sides = e.competitions[0].competitors;
      const away = sides.find(c => c.homeAway === 'away'), home = sides.find(c => c.homeAway === 'home');
      const off = ['STATUS_POSTPONED', 'STATUS_CANCELED'].includes(type.name);
      const [count, length] = PERIODS[sport], done = !!type.completed && !off;
      const elapsed = done ? 1 : type.state === 'in' ? Math.min(1, Math.max(0, ((status.period || 1) - 1) * length + length - (status.clock || 0)) / (count * length)) : 0;
      const game = { sport, away: away.team.abbreviation || '', home: home.team.abbreviation || '', as: Number(away.score) || 0, hs: Number(home.score) || 0, state: off ? 'off' : type.state || 'pre', done, detail: type.shortDetail || '', elapsed };
      // Points by quarter or half, for period bets
      const parts = c => (c.linescores || []).map(x => Number(x.value ?? x.displayValue) || 0);
      if (away.linescores?.length && home.linescores?.length) Object.assign(game, { aq: parts(away), hq: parts(home) });
      if ((sport === 'NFL' || sport === 'NBA' || sport === 'NHL' || sport === 'MLB') && (type.state === 'in' || done)) { const full = await espn(`${BASE}${path}/summary?event=${id}`, done ? 120 : 15); Object.assign(game, sport === 'NHL' ? hockeyBox(boxscore(full)) : sport === 'MLB' ? baseballBox(full) : boxscore(full)); if (sport === 'NFL') try { const tds = touchdowns(full); if (tds.length) game.tds = tds; } catch {} }
      games[id] = game;
    } catch (err) { failed++; console.log(sport, id, err.message); }
  }));
  return { games, failed };
}

// Home screen app: name, colors and icons
const ICONS = { '/icon-192.png': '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', '/icon-512.png': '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' };
const MANIFEST = { name: 'Slip Ledger', short_name: 'Slip Ledger', id: '/', start_url: '/', scope: '/', display: 'standalone', background_color: '#07141f', theme_color: '#07141f', icons: [192, 512].map(n => ({ src: `/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose: 'any maskable' })), shortcuts: [['Add a bet', 'Add bet'], ['Research', 'Research'], ['My bets', 'Bets'], ['My rank', 'Rank']].map(([name, go]) => ({ name, url: '/?go=' + encodeURIComponent(go), icons: [{ src: '/icon-192.png', sizes: '192x192' }] })) };

// Real sportsbook prices from The Odds API. The key lives only here, as a Cloudflare secret named ODDS_KEY.
const ODDS = 'https://api.the-odds-api.com/v4/sports';
const ODDS_SPORT = { NFL: 'americanfootball_nfl', NBA: 'basketball_nba', NHL: 'icehockey_nhl', NCAAF: 'americanfootball_ncaaf', NCAAB: 'basketball_ncaab' };
const ODDS_BOOKS = { fanduel: 'FanDuel', draftkings: 'DraftKings', betmgm: 'BetMGM', espnbet: 'theScore Bet', betrivers: 'BetRivers', ballybet: 'Bally Bet', hardrockbet: 'Hard Rock Bet', fliff: 'Fliff', williamhill_us: 'Caesars', fanatics: 'Fanatics' };
const PAID_BOOKS = ['williamhill_us', 'fanatics']; // only on paid plans
const PROP_MARKETS = {
  NFL: { 'passing yards': 'player_pass_yds', 'passing TDs': 'player_pass_tds', completions: 'player_pass_completions', 'longest completion': 'player_pass_longest_completion', 'passing + rushing yards': 'player_pass_rush_yds', 'pass attempts': 'player_pass_attempts', 'interceptions thrown': 'player_pass_interceptions', 'rushing yards': 'player_rush_yds', 'rushing attempts': 'player_rush_attempts', 'longest rush': 'player_rush_longest', 'receiving yards': 'player_reception_yds', receptions: 'player_receptions', 'longest reception': 'player_reception_longest', 'rushing + receiving yards': 'player_rush_reception_yds', 'Anytime TD': 'player_anytime_td', 'field goals made': 'player_field_goals', 'extra points made': 'player_pats', 'total kicking points': 'player_kicking_points', 'tackles + assists': 'player_tackles_assists', sacks: 'player_sacks', 'defensive interceptions': 'player_defensive_interceptions' },
  NBA: { points: 'player_points', rebounds: 'player_rebounds', assists: 'player_assists', '3-pointers made': 'player_threes', 'points + rebounds + assists': 'player_points_rebounds_assists', 'points + rebounds': 'player_points_rebounds', 'points + assists': 'player_points_assists', 'rebounds + assists': 'player_rebounds_assists', steals: 'player_steals', blocks: 'player_blocks', 'steals + blocks': 'player_blocks_steals', 'double-double': 'player_double_double' }
};
const SUPABASE = ['https://ysvdautjixntgwjcrkgc.supabase.co', 'sb_publishable_J0oCCa4icOPa13RnsbB_rA_qwOJ3oXz']; // both public
const kept = new Map(); // recent answers, so friends looking at the same game share one lookup
let paid = true; // until the service says this plan can’t use them
const PERIOD_KEYS = { '1H': 'h1', '2H': 'h2', '1Q': 'q1', '2Q': 'q2', '3Q': 'q3', '4Q': 'q4' }; // halves and quarters are sold one game at a time
const nick = name => String(name).toLowerCase().trim().split(/\s+/).pop();

async function askOdds(path, params, env, books) {
  const ask = list => fetch(`${ODDS}${path}?${new URLSearchParams({ apiKey: env.ODDS_KEY, ...params, ...(list ? { bookmakers: list.join(','), oddsFormat: 'american' } : {}) })}`);
  let r = await ask(books && Object.keys(ODDS_BOOKS).filter(b => paid || !PAID_BOOKS.includes(b)));
  if (books && (r.status === 401 || r.status === 422)) { const why = await r.clone().text(); if (!/OUT_OF_USAGE|INVALID_KEY|MISSING_KEY|DEACTIVATED/i.test(why) && paid) { paid = false; r = await ask(Object.keys(ODDS_BOOKS).filter(b => !PAID_BOOKS.includes(b))); } }
  const left = r.headers.get('x-requests-remaining');
  if (!r.ok) {
    const why = await r.text();
    throw Object.assign(new Error(r.status === 429 ? 'Too many price checks at once. Try again in a minute.' : /OUT_OF_USAGE|quota/i.test(why) ? 'This month’s free price checks are used up.' : r.status === 401 ? 'The odds key wasn’t accepted. Check the ODDS_KEY secret in Cloudflare.' : `The odds service answered ${r.status}.`), { status: r.status });
  }
  return { data: await r.json(), left: left === null ? null : Number(left) };
}

// Only people logged in to the app can spend price checks
async function notMember(request) {
  const token = (request.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (!token) return json({ ready: true, error: 'Log in first.' }, 401);
  const who = await fetch(SUPABASE[0] + '/auth/v1/user', { headers: { apikey: SUPABASE[1], authorization: 'Bearer ' + token } });
  return who.ok ? null : json({ ready: true, error: 'Log in again to see prices.' }, 401);
}

// SportsGameOdds: one check covers one game, with every market and sportsbook in it. The key lives only here, as a Cloudflare secret named SGO_KEY.
const SGO = 'https://api.sportsgameodds.com/v2', SGO_HOURS = { NFL: 192, NCAAF: 192, NBA: 48, NHL: 48, NCAAB: 24 };
const SGO_LINES = ['game', '1h', '2h', '1q', '2q', '3q', '4q'].flatMap(p => ['points-away-P-ml-away', 'points-home-P-ml-home', 'points-away-P-sp-away', 'points-home-P-sp-home', 'points-all-P-ou-over', 'points-all-P-ou-under'].map(x => x.replace('P', p)));
const SGO_PROPS = {
  NFL: ['passing_yards', 'passing_touchdowns', 'passing_completions', 'passing_longestCompletion', 'passing+rushing_yards', 'passing_attempts', 'passing_interceptions', 'rushing_yards', 'rushing_attempts', 'rushing_longestRush', 'receiving_yards', 'receiving_receptions', 'receiving_longestReception', 'rushing+receiving_yards', 'fieldGoals_made', 'extraPoints_kicksMade', 'kicking_totalPoints', 'defense_combinedTackles', 'defense_sacks', 'defense_interceptions'],
  NBA: ['points', 'rebounds', 'assists', 'threePointersMade', 'points+rebounds+assists', 'points+rebounds', 'points+assists', 'rebounds+assists', 'steals', 'blocks', 'blocks+steals'],
  NHL: ['points', 'assists', 'goals+assists', 'shots_onGoal', 'goalie_saves'] // here "points" means goals
};
// Safe/Risky asks for every alternate number on these
const SGO_ALT = { NFL: ['passing_yards', 'rushing_yards', 'receiving_yards', 'receiving_receptions'], NBA: ['points', 'rebounds', 'assists', 'points+rebounds+assists'], NHL: ['shots_onGoal', 'goals+assists', 'points', 'assists', 'goalie_saves'] };
const sgoKept = new Map();
async function askSgo(path, params, env) {
  const r = await fetch(`${SGO}${path}?${new URLSearchParams(params)}`, { headers: { 'x-api-key': env.SGO_KEY } }), text = await r.text(); if (r.ok) return text;
  let why = ''; try { why = String(JSON.parse(text).error || ''); } catch {}
  throw Object.assign(new Error(r.status === 401 || r.status === 403 ? 'The SportsGameOdds key wasn’t accepted. Check the SGO_KEY secret in Cloudflare.' : r.status === 429 ? 'SportsGameOdds says you’ve reached a limit. Wait a minute. If it keeps happening, this month’s free checks are used up.' : `SportsGameOdds answered ${r.status}${why ? ': ' + why.slice(0, 120) : ''}.`), { status: r.status });
}
async function sgoLeft(env) {
  const old = sgoKept.get('usage'); if (old && Date.now() - old.at < 6e5) return old.left;
  const m = JSON.parse(await askSgo('/account/usage', {}, env)).data?.rateLimits?.['per-month'] || {}, left = Number(m['max-entities']) - Number(m['current-entities']), out = Number.isFinite(left) ? Math.max(0, left) : null;
  sgoKept.set('usage', { at: Date.now(), left: out }); return out;
}
async function sgo(request, url, env) {
  if (!env.SGO_KEY) return json({ ready: false, error: 'SportsGameOdds isn’t set up yet.' }, 400);
  const no = await notMember(request); if (no) return no;
  const sport = url.searchParams.get('sport'), game = url.searchParams.get('id') || ''; if (!Object.hasOwn(SGO_HOURS, sport)) return json({ ready: true, error: 'Unknown sport.' }, 400);
  if (game && (!/^[\w-]{6,80}$/.test(game) || !Object.hasOwn(SGO_PROPS, sport))) return json({ ready: true, error: 'Unknown game.' }, 400);
  const alt = game && url.searchParams.get('alt') === '1' && Object.hasOwn(SGO_ALT, sport), key = game ? (alt ? 'a|' : 'g|') + game : 'l|' + sport, old = sgoKept.get(key);
  // The numbers are passed along as they came. The browser picks out what it needs, which keeps this quick
  const send = (x, fresh) => new Response(x.text, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-at': String(x.at), 'x-fresh': fresh ? '1' : '0' } });
  if (old && Date.now() - old.at < 6e5) return send(old, false);
  const now = Date.now(), props = alt ? SGO_ALT[sport].map(k => `${k}-PLAYER_ID-game-ou-over`) : game && ['touchdowns-PLAYER_ID-game-yn-yes', 'touchdowns-PLAYER_ID-game-yn-no'].filter(() => sport === 'NFL').concat(SGO_PROPS[sport].flatMap(k => [`${k}-PLAYER_ID-game-ou-over`, `${k}-PLAYER_ID-game-ou-under`]));
  try {
    const text = await askSgo('/events', game ? { eventIDs: game, oddIDs: props.join(','), ...(alt ? { includeAltLines: 'true' } : {}) } : { leagueID: sport, oddsAvailable: 'true', startsAfter: new Date(now).toISOString(), startsBefore: new Date(now + SGO_HOURS[sport] * 36e5).toISOString(), limit: '50', oddIDs: SGO_LINES.join(',') }, env), x = { at: now, text };
    sgoKept.delete('usage'); for (const [k, v] of sgoKept) if (now - v.at > 6e5) sgoKept.delete(k); if (sgoKept.size > 12) sgoKept.clear(); sgoKept.set(key, x); return send(x, true);
  } catch (err) { return json({ ready: true, error: err.status ? err.message : 'Couldn’t reach SportsGameOdds. Try again soon.' }, 502); }
}

async function odds(request, url, env) {
  if (!env.ODDS_KEY && !env.SGO_KEY) return json({ ready: false });
  const no = await notMember(request); if (no) return no;
  const sport = url.searchParams.get('sport'), market = url.searchParams.get('m') || '';
  if (url.searchParams.has('status')) {
    if (!env.SGO_KEY) { const { left } = await askOdds('', {}, env); return json({ ready: true, left }); }
    try { return json({ ready: true, sgo: true, backup: !!env.ODDS_KEY, left: await sgoLeft(env) }); } catch (err) { return json({ ready: true, sgo: true, backup: !!env.ODDS_KEY, error: err.message }); }
  }
  if (!env.ODDS_KEY) return json({ ready: true, error: 'That price isn’t available from your odds source.' }, 400);
  if (!Object.hasOwn(ODDS_SPORT, sport)) return json({ ready: true, error: 'Unknown sport.' }, 400);
  const lines = market === 'lines', per = url.searchParams.get('per') || '', part = lines && Object.hasOwn(PERIOD_KEYS, per) ? PERIOD_KEYS[per] : '';
  if (lines && per && !part) return json({ ready: true, error: 'Unknown half or quarter.' }, 400);
  const key = lines ? '' : Object.hasOwn(PROP_MARKETS, sport) && Object.hasOwn(PROP_MARKETS[sport], market) ? PROP_MARKETS[sport][market] : '';
  if (!lines && !key) return json({ ready: true, error: 'Sportsbook prices aren’t available for this prop.' }, 400);
  const home = nick(url.searchParams.get('home') || ''), away = nick(url.searchParams.get('away') || ''), start = Date.parse(url.searchParams.get('start') || '');
  if ((!lines || part) && (!home || !away || !start)) return json({ ready: true, error: 'Pick a game first.' }, 400);
  const id = lines && !part ? sport : [sport, market, part, away, home, start].join('|'), old = kept.get(id);
  if (old && Date.now() - old.at < 6e5) return json(old);
  const table = (data, end) => data.map(e => ({ away: e.away_team, home: e.home_team, start: e.commence_time, books: Object.fromEntries((e.bookmakers || []).map(b => {
      const m = Object.fromEntries(b.markets.map(x => [end ? x.key.replace(end, '') : x.key, x.outcomes])), side = (k, name) => m[k]?.find(o => o.name === name), o = side('totals', 'Over'), u = side('totals', 'Under'), pair = n => { const x = side('spreads', n); return x ? [x.point, x.price] : null; };
      return [ODDS_BOOKS[b.key] || b.title, { ml: [side('h2h', e.away_team)?.price ?? null, side('h2h', e.home_team)?.price ?? null], sp: [pair(e.away_team), pair(e.home_team)], tot: o && u ? [o.point, o.price, u.price] : null }];
    })) }));
  let out;
  if (lines && !part) {
    const { data, left } = await askOdds(`/${ODDS_SPORT[sport]}/odds`, { markets: 'h2h,spreads,totals' }, env, true);
    out = { games: table(data), left };
  } else {
    const list = await askOdds(`/${ODDS_SPORT[sport]}/events`, {}, env); // free lookup
    const event = list.data.find(e => nick(e.home_team) === home && nick(e.away_team) === away && Math.abs(Date.parse(e.commence_time) - start) < 18 * 36e5);
    if (!event) return json({ ready: true, error: 'No sportsbook has posted this game yet.', left: list.left }, 404);
    const { data, left } = await askOdds(`/${ODDS_SPORT[sport]}/events/${event.id}/odds`, { markets: part ? ['h2h', 'spreads', 'totals'].map(k => `${k}_${part}`).join(',') : key }, env, true), rows = {};
    if (part) out = { games: table([data], '_' + part), left };
    else {
    for (const b of data.bookmakers || []) for (const m of b.markets || []) for (const o of m.outcomes || []) {
      if (!o.description && !/^(yes|no|over|under)$/i.test(o.name)) continue;
      const line = o.point ?? .5, r = rows[[b.key, o.description, line].join('|')] ||= [o.description, ODDS_BOOKS[b.key] || b.title, line, null, null];
      r[/^(under|no)$/i.test(o.name) ? 4 : 3] = o.price;
    }
    out = { lines: Object.values(rows), left };
    }
  }
  out.ready = true; out.at = Date.now();
  if (kept.size > 200) kept.clear();
  kept.set(id, out);
  return json(out);
}

// Scores: every game on one day, across every sport the app follows. Everyone looking shares one ESPN request every few seconds
const BOARDS = { NFL: '', NBA: '', NHL: '', MLB: '', NCAAF: '&groups=80&limit=200', NCAAB: '&groups=50&limit=400' };
function boardGames(sp, data) {
  const out = []; for (const e of data?.events || []) { try {
    const c = e.competitions[0], side = Object.fromEntries(c.competitors.map(x => [x.homeAway, x])), st = e.status?.type || {}, odds = c.odds?.[0], name = x => x?.team?.abbreviation || x?.team?.shortDisplayName || ''; if (!name(side.away) || !name(side.home) || /all-star/i.test(e.name || '')) continue;
    const off = /POSTPONED|CANCELED|SUSPENDED|FORFEIT/.test(st.name || ''), state = off ? 'off' : ['pre', 'in', 'post'].includes(st.state) ? st.state : 'pre', g = { sp, id: String(e.id), start: e.date, away: name(side.away), home: name(side.home), state };
    if (state !== 'pre') { g.detail = String(st.shortDetail || st.detail || '').slice(0, 24); if (!off) { g.as = +side.away.score || 0; g.hs = +side.home.score || 0; } } else { if (odds?.details) g.line = String(odds.details).slice(0, 20); if (Number.isFinite(odds?.overUnder)) g.total = odds.overUnder; }
    const tv = (c.broadcasts || []).flatMap(b => b.names || [])[0]; if (tv) g.tv = String(tv).slice(0, 14); out.push(g);
  } catch {} } return out;
}
// One sport at a time keeps each request small
const scoreboard = async (sp, d) => ({ games: boardGames(sp, await espn(`${BASE}${PATHS[sp]}/scoreboard?dates=${d}${BOARDS[sp]}`, 15)) });
// A line somebody is waiting for. The app sends the list along with the alert settings: [sport, player, stat, side, number, name]
function numbersHit(subs, props, now) {
  const out = []; for (const x of subs) if (x.p?.num !== false) for (const n of Array.isArray(x.p?.nm) ? x.p.nm.slice(0, 20) : []) {
    if (!Array.isArray(n) || typeof n[2] !== 'string' || !Number.isFinite(+n[4])) continue; for (const [game, l] of Object.entries(props?.[n[0]] || {})) { const row = l?.[n[1]]?.[n[2]], at = Date.parse(props.when?.[game]); if (!Array.isArray(row) || !Number.isFinite(row[0]) || !(at > now)) continue;
      if (n[3] === 'under' ? row[0] < n[4] : row[0] > n[4]) continue; out.push([x.u, 'num', `vq${n[1]}-${game}-${n[2].replace(/[^a-z0-9]/gi, '').slice(0, 14)}-${n[3] === 'under' ? 'u' : 'o'}${n[4]}`, `${String(n[5]).slice(0, 40)} is at ${row[0]}`, `${n[2].charAt(0).toUpperCase() + n[2].slice(1, 40)}. You wanted the ${n[3] === 'under' ? 'under' : 'over'} at ${n[4]} or ${n[3] === 'under' ? 'higher' : 'lower'}.`]); }
  } return out;
}

/* alerts */
// A followed player's posted line has moved well off where it opened. One notice per player, game and stat
const MOVE = { points: 2, rebounds: 1, assists: 1, 'passing yards': 10, 'rushing yards': 5, 'receiving yards': 5, receptions: 1 };
function followMoved(subs, props, now) {
  const out = []; for (const x of subs) if (x.p?.num !== false) for (const n of Array.isArray(x.p?.fw) ? x.p.fw.slice(0, 12) : []) {
    if (!Array.isArray(n) || typeof n[2] !== 'string') continue; for (const [game, l] of Object.entries(props?.[n[0]] || {})) { const row = l?.[n[1]], at = Date.parse(props.when?.[game]); if (!row || !(at > now)) continue;
      for (const [cat, by] of Object.entries(MOVE)) { const v = row[cat]; if (!Array.isArray(v) || !Number.isFinite(v[0]) || !Number.isFinite(v[1]) || Math.abs(v[0] - v[1]) < by) continue; out.push([x.u, 'num', `qf${n[1]}-${game}-${cat.replace(/[^a-z]/g, '').slice(0, 14)}`, `${n[2].slice(0, 30)}: line ${v[0] > v[1] ? 'up' : 'down'}`, `${cat.charAt(0).toUpperCase() + cat.slice(1)} is ${v[0]}, opened ${v[1]}.`]); break; } }
  } return out;
}
// A followed player ruled out, unless the same run already says so about a bet of yours
const followOut = (l, gone, out) => l.flatMap(([u, n]) => { const s = gone[String(n[2]).toLowerCase()], t = `${n[2]}: ${s}`; return s && !out.some(x => x[0] === u && x[1] === 'out' && x[3] === t) ? [[u, 'out', `qo${n[1]}-${s.replace(/[^a-z]/gi, '')}`, t, 'A player you follow']] : []; });
// Phone alerts. The grading rules below are the same ones the app uses. This part only reads bets and sends notices
const NOBACK = /yards|longest|TD|double/i, TD_TYPES = ['Anytime TD', 'First TD', '2+ TDs'];
const YD = 'rushing.rushingYards', RY = 'receiving.receivingYards';
const STATS = {
  NFL: { 'passing yards': ['passing.passingYards'], 'passing TDs': ['passing.passingTouchdowns'], completions: ['passing.completions'], 'pass attempts': ['passing.passingAttempts'], 'interceptions thrown': ['passing.interceptions'],
    'rushing yards': [YD], 'rushing attempts': ['rushing.rushingAttempts'], 'longest rush': ['rushing.longRushing'], 'passing + rushing yards': ['passing.passingYards', YD], 'receiving yards': [RY], receptions: ['receiving.receptions'], 'longest reception': ['receiving.longReception'], 'rushing + receiving yards': [YD, RY],
    'field goals made': ['kicking.fieldGoalsMade'], 'extra points made': ['kicking.extraPointsMade'], 'total kicking points': ['kicking.totalKickingPoints'], 'longest field goal': ['kicking.longFieldGoalMade'],
    'tackles + assists': ['defensive.totalTackles'], sacks: ['defensive.sacks'], interceptions: ['interceptions.interceptions'], 'defensive interceptions': ['interceptions.interceptions'] },
  MLB: { hits: ['bat.hits'], 'total bases': ['bat.totalBases'], 'home runs': ['bat.homeRuns'], RBIs: ['bat.RBIs'], runs: ['bat.runs'], 'hits + runs + RBIs': ['bat.hits', 'bat.runs', 'bat.RBIs'], 'stolen bases': ['bat.stolenBases'], 'batter strikeouts': ['bat.strikeouts'], 'batter walks': ['bat.walks'], strikeouts: ['pit.strikeouts'], 'outs recorded': ['pit.outs'], 'hits allowed': ['pit.hits'], 'walks allowed': ['pit.walks'], 'earned runs': ['pit.earnedRuns'] },
  NHL: { 'shots on goal': ['box.shotsTotal'], points: ['box.points'], goals: ['box.goals'], assists: ['box.assists'], saves: ['box.saves'] },
  NBA: Object.fromEntries(Object.entries({ points: 'points', rebounds: 'rebounds', assists: 'assists', '3-pointers made': 'threePointFieldGoalsMade', steals: 'steals', blocks: 'blocks', 'points + rebounds + assists': 'points rebounds assists', 'points + rebounds': 'points rebounds', 'points + assists': 'points assists', 'rebounds + assists': 'rebounds assists', 'steals + blocks': 'steals blocks' }).map(([k, v]) => [k, v.split(' ').map(x => 'box.' + x)]))
};
const PER = { FG: [0, 99], '1H': [0, 2], '2H': [2, 99], '1Q': [0, 1], '2Q': [1, 2], '3Q': [2, 3], '4Q': [3, 4] };
const PERNAME = { FG: 'Full game', '1H': '1st half', '2H': '2nd half', '1Q': '1st quarter', '2Q': '2nd quarter', '3Q': '3rd quarter', '4Q': '4th quarter' };
const partSum = (list, per) => list.slice(...PER[per]).reduce((a, b) => a + (+b || 0), 0);
function periodGame(g, per) {
  if (!PER[per] || !g.aq || !g.hq || !['NFL', 'NBA'].includes(g.sport)) return null;
  const from = PER[per][0] / 4, to = Math.min(4, PER[per][1]) / 4, late = to === 1, over = g.done === undefined || g.done, full = g.aq.length >= 4 && g.hq.length >= 4;
  // Books differ on whether a 2nd half bet counts overtime, so those are left for you to grade
  const settled = over && full && !(per === '2H' && g.aq.length > 4), done = settled || (!late && !over && g.elapsed > to);
  return { ...g, as: partSum(g.aq, per), hs: partSum(g.hq, per), elapsed: over ? 1 : Math.max(0, Math.min(1, (g.elapsed - from) / (to - from))), done, settled, share: to - from, detail: `${PERNAME[per]} · ${g.detail || ''}` };
}
const tdCount = line => ['rushing.rushingTouchdowns', 'receiving.receivingTouchdowns', 'kickReturns.kickReturnTouchdowns', 'puntReturns.puntReturnTouchdowns'].reduce((a, k) => a + (line[k] || 0), 0) + Math.max(line['defensive.defensiveTouchdowns'] || 0, line['interceptions.interceptionTouchdowns'] || 0);
const TEAM_TYPES = ['Total', 'Moneyline', 'Spread', 'Team total'], DOUBLES = ['points', 'rebounds', 'assists', 'steals', 'blocks'].map(x => 'box.' + x);
const canGrade = p => !!p && !!p.game && !String(p.game).startsWith('n') && (p.isPlayer ? (TD_TYPES.includes(p.type) && p.type !== 'First TD') || (p.type === 'double-double' && p.sport === 'NBA') || (!!STATS[p.sport]?.[p.type] && p.line != null) : TEAM_TYPES.includes(p.type) && (p.type === 'Moneyline' || p.line != null));
function gradePick(p, games, ladder) {
  const g = games[p.game]; if (!canGrade(p) || !g || g.sport !== p.sport) return null;
  if (p.period) { const part = periodGame(g, p.period); if (!part?.settled) return null; return gradePick({ ...p, period: '' }, { [p.game]: part }, ladder); }
  const versus = (value, line, side) => value === line ? 'V' : (value > line) === (side !== 'under') ? 'W' : 'L';
  if (!p.isPlayer) {
    if (p.type === 'Total') return versus(g.as + g.hs, p.line, p.side);
    if (p.team !== g.away && p.team !== g.home) return null;
    const own = p.team === g.home ? g.hs : g.as, other = p.team === g.home ? g.as : g.hs;
    if (p.type === 'Team total') return versus(own, p.line, p.side);
    return versus(own + (p.type === 'Spread' ? p.line : 0), other, 'over');
  }
  const line = g.players?.[p.playerId]; if (!line) return null;
  const total = keys => keys.every(k => g.keys.includes(k)) ? keys.reduce((a, k) => a + (line[k] || 0), 0) : null;
  if (TD_TYPES.includes(p.type)) {
    if (tdCount(line) >= (p.type === '2+ TDs' ? 2 : 1)) return 'W'; if (total(['rushing.rushingTouchdowns', 'receiving.receivingTouchdowns']) === null) return null;
    return tdCount(line) >= (p.type === '2+ TDs' ? 2 : 1) ? 'W' : 'L';
  }
  if (p.type === 'double-double') return DOUBLES.every(k => g.keys.includes(k)) ? (DOUBLES.filter(k => line[k] >= 10).length >= 2 ? 'W' : 'L') : null;
  const value = total(STATS[p.sport][p.type]); if (value === null) return null;
  return ladder ? (value >= p.line ? 'W' : 'L') : versus(value, p.line, p.side);
}
const split = l => { const m = l.match(/^(.*?) @ ([+-]?\d+)$/); return m ? [m[1], m[2]] : [l, '']; };
const rpc = async (env, fn, args) => {
  const r = await fetch(`${SUPABASE[0]}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: SUPABASE[1], 'content-type': 'application/json' }, body: JSON.stringify({ s: env.PUSH_SECRET, ...args }) });
  const text = await r.text(); if (!r.ok) throw new Error(/not allowed/.test(text) ? 'PUSH_SECRET doesn’t match the database.' : /PGRST202|does not exist/.test(text) ? 'The database setup hasn’t been run yet.' : `Database answered ${r.status}`); return text ? JSON.parse(text) : null;
};
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), unb64 = s => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const join = (...l) => { const o = new Uint8Array(l.reduce((a, x) => a + x.length, 0)); let i = 0; for (const x of l) { o.set(x, i); i += x.length; } return o; }, utf = t => new TextEncoder().encode(t);
// The signing key is made here once and kept in the database, so nobody has to copy it around
async function pushKeys(env, have) {
  if (have?.d) return have; const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']), j = await crypto.subtle.exportKey('jwk', k.privateKey);
  return rpc(env, 'push_keys', { v: { kty: j.kty, crv: j.crv, x: j.x, y: j.y, d: j.d } });
}
const publicKey = j => b64(join(new Uint8Array([4]), unb64(j.x), unb64(j.y)));
const PUSH_HOSTS = /(^|\.)(googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
async function hkdf(salt, key, info, len) { const k = await crypto.subtle.importKey('raw', key, 'HKDF', false, ['deriveBits']); return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8)); }
// Encrypted so that only the phone can read it (RFC 8291)
async function sealed(sub, text) {
  const theirs = unb64(sub.k.p256dh), auth = unb64(sub.k.auth), me_ = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']), mine = new Uint8Array(await crypto.subtle.exportKey('raw', me_.publicKey));
  const them = await crypto.subtle.importKey('raw', theirs, { name: 'ECDH', namedCurve: 'P-256' }, false, []), shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: them }, me_.privateKey, 256));
  const ikm = await hkdf(auth, shared, join(utf('WebPush: info\0'), theirs, mine), 32), salt = crypto.getRandomValues(new Uint8Array(16)), key = await hkdf(salt, ikm, utf('Content-Encoding: aes128gcm\0'), 16), nonce = await hkdf(salt, ikm, utf('Content-Encoding: nonce\0'), 12);
  const box = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']), join(utf(text), new Uint8Array([2])));
  return join(salt, new Uint8Array([0, 0, 16, 0, mine.length]), mine, new Uint8Array(box));
}
async function pushTo(env, keys, sub, note) {
  const to = new URL(sub.e); if (to.protocol !== 'https:' || !PUSH_HOSTS.test(to.hostname)) return 0;
  const head = b64(utf(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))) + '.' + b64(utf(JSON.stringify({ aud: to.origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'https://github.com/zachbowman231-collab/slip-ledger1' })));
  const sk = await crypto.subtle.importKey('jwk', { ...keys, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']), sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, sk, utf(head));
  const r = await fetch(sub.e, { method: 'POST', headers: { authorization: `vapid t=${head}.${b64(sig)}, k=${publicKey(keys)}`, 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '7200', urgency: 'high' }, body: await sealed(sub, JSON.stringify(note)) });
  if (r.status === 404 || r.status === 410) await rpc(env, 'push_drop', { e: sub.e }).catch(() => {}); return r.status;
}
// /api/push tells the app whether alerts are set up. A POST sends a test to your own devices
async function pushApi(request, env) {
  if (!env.PUSH_SECRET) return json({ ready: false }); const work = await rpc(env, 'push_work', {}), keys = await pushKeys(env, work.vapid); if (request.method !== 'POST') return json({ ready: true, key: publicKey(keys), more: await rpc(env, 'push_week', { a: '9999-01-01', z: '9999-01-02' }).then(() => true, () => false), talk: await rpc(env, 'push_talk', { peek: true }).then(() => true, () => false), coop: await rpc(env, 'push_coop', {}).then(() => true, () => false), settle: await rpc(env, 'push_settle', {}).then(() => true, () => false) });
  const token = (request.headers.get('authorization') || '').replace(/^Bearer /, ''), w = token && await fetch(SUPABASE[0] + '/auth/v1/user', { headers: { apikey: SUPABASE[1], authorization: 'Bearer ' + token } }); if (!w || !w.ok) return json({ error: 'Log in first.' }, 401);
  const id = (await w.json()).id, mine = work.subs.filter(x => x.u === id); if (!mine.length) return json({ error: 'This phone isn’t signed up yet.' }, 404);
  const got = await Promise.all(mine.map(x => pushTo(env, keys, x, { t: 'Alerts are on', b: 'This is what one looks like.', g: 'test' }).catch(() => 0))); return json({ ok: got.some(x => x >= 200 && x < 300), got });
}
const etDate = t => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(t));
// How a leg stands: W, L or V once it's settled, or once it can't change any more
function legMark(p, g, ladder) {
  if (!g || g.state === 'off' || g.state === 'pre') return null; if (g.done) return gradePick(p, { [p.game]: g }, ladder); if (p.period || g.sport !== p.sport || !canGrade(p)) return null;
  if (!p.isPlayer) return p.type === 'Total' && g.as + g.hs > p.line ? (p.side === 'under' ? 'L' : 'W') : null;
  const line = g.players?.[p.playerId]; if (!line) return null; if (TD_TYPES.includes(p.type)) return tdCount(line) >= (p.type === '2+ TDs' ? 2 : 1) ? 'W' : null;
  const keys = STATS[p.sport]?.[p.type]; if (!keys || NOBACK.test(p.type)) return null; const v = keys.reduce((a, k) => a + (line[k] || 0), 0); return ladder ? (v >= p.line ? 'W' : null) : v > p.line ? (p.side === 'under' ? 'L' : 'W') : null;
}
const picksIn = b => { try { const l = typeof b.picks === 'string' ? JSON.parse(b.picks) : b.picks; return Array.isArray(l) ? l.filter(p => p && p.text) : []; } catch { return []; } };
const mkey = (p, ladder) => `${p.game}|${ladder ? 'L' : ''}${p.text}`;
// Turns the marks into things worth a notification: [user, kind, key, title, body]
function alertsFrom(bets, marks) {
  const out = [], rr = {};
  for (const b of bets) {
    const picks = picksIn(b), legs = String(b.legs || '').split('\n').filter(Boolean), ladder = !!b.ladder && !b.ladder.startsWith('rr-'), l = legs.map(x => { const n = split(x)[0], p = picks.find(y => y.text === n); return [n, b.legres?.[n] || (p && marks[mkey(p, ladder)]) || null, p]; }); if (!l.length) continue;
    const lost = l.find(x => x[1] === 'L'), open = l.filter(x => !x[1]), name = l.length > 1 ? `${l.length}-leg parlay` : l[0][0], res = lost ? 'lost' : open.length ? '' : l.some(x => x[1] === 'W') ? 'won' : 'push';
    if (res) { if (b.ladder) { const k = b.u + b.ladder; (rr[k] ||= { u: b.u, id: b.ladder, l: [], n: bets.filter(x => x.u === b.u && x.ladder === b.ladder).length }).l.push(res); } else out.push([b.u, 'result', 'r' + b.id, res === 'won' ? 'Bet won' : res === 'lost' ? 'Bet lost' : 'Bet pushed', lost && l.length > 1 ? `${name}. Missed: ${lost[0]}` : name]); }
    else if (l.length > 1 && open.length === 1 && !b.ladder && l.some(x => x[1] === 'W')) out.push([b.u, 'last', 'l' + b.id, 'One leg left', `${name}. Still needs ${open[0][0]}`]);
  }
  for (const x of Object.values(rr)) if (x.l.length === x.n) { const w = x.l.filter(y => y === 'won').length; out.push([x.u, 'result', 'r' + x.id, x.id.startsWith('rr-') ? 'Round robin finished' : 'Ladder finished', `${w} of ${x.n} hit`]); }
  return out;
}
// Quiet hours are midnight to 8 AM where that phone is, unless it chose its own. Anything held is still unsent, so it goes out in the morning if it still matters
const asleep = (x, now) => { if (!x.p?.quiet) return false; let h; try { h = +new Intl.DateTimeFormat('en-US', { timeZone: x.p.tz || 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(new Date(now)); } catch { h = +new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(new Date(now)); } const ok = n => Number.isInteger(n) && n >= 0 && n < 24, a = ok(x.p.qs) ? x.p.qs : 0, b = ok(x.p.qe) ? x.p.qe : 8; return a === b ? false : a < b ? h >= a && h < b : h >= a || h < b; };
const dayPlus = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
// Last week's matchups, with the same pairs and scoring the app shows
function weekResults(groups, a) {
  const z = dayPlus(a, 7), out = [], pt = v => (v < 0 ? '−' : '+') + Math.abs(v).toFixed(1); for (const g of groups || []) {
    const l = (g.people || []).filter(p => p.first && p.first < z).sort((x, y) => String(x.id).localeCompare(String(y.id))); if (l.length < 2) continue; if (l.length % 2) l.push(null);
    const n = l.length, w = Math.round((Date.parse(a + 'T00:00:00Z') - Date.UTC(2026, 0, 5)) / 6048e5), t = ((w % (n - 1)) + n - 1) % (n - 1), rest = l.slice(1), seats = [l[0], ...rest.slice(t), ...rest.slice(0, t)];
    const score = p => { const done = g.bets.filter(b => b.u === p.id && b.placed >= a && b.placed < z && !b.bonus && !b.promo && +b.stake > 0).sort((x, y) => x.placed.localeCompare(y.placed) || x.id - y.id).slice(0, 10).filter(b => b.status !== 'Open'); return { n: done.length, pts: done.reduce((t_, b) => t_ + Math.max(-1, Math.min(5, (b.status === 'Push' ? 0 : b.status === 'Lost' ? -b.stake : b.payout - b.stake) / b.stake)), 0) }; };
    for (let i = 0; i < n / 2; i++) { const x = seats[i], y = seats[n - 1 - i]; if (!x || !y) continue; const A = score(x), B = score(y), okA = A.n >= 3, okB = B.n >= 3; if (!okA && !okB) continue; const win = okA && !okB ? 1 : okB && !okA ? -1 : Math.abs(A.pts - B.pts) < .005 ? 0 : A.pts > B.pts ? 1 : -1;
      for (const [me_, foe, r, m, f] of [[x, y, win, A, B], [y, x, -win, B, A]]) out.push([me_.id, 'week', 'w' + a, r > 0 ? `You beat ${foe.name} last week` : r < 0 ? `${foe.name} beat you last week` : `You tied ${foe.name} last week`, f.n < 3 || m.n < 3 ? `${m.n < 3 ? 'You' : foe.name} didn’t finish 3 bets. A new matchup starts today.` : `${pt(m.pts)} to ${pt(f.pts)}. A new matchup starts today.`]); } }
  return out;
}
// Boosts and bonus bets in somebody's wallet that are about to run out. The app sends the end times along with the alert settings
const BOOST_SOON = 4 * 3600;
function boostsEnding(subs, now) {
  const out = []; for (const x of subs) for (const b of Array.isArray(x.p?.bx) ? x.p.bx.slice(0, 5) : []) { const left = Array.isArray(b) ? +b[0] - now / 1000 : 0; if (!(left > 300 && left <= BOOST_SOON) || typeof b[1] !== 'string') continue; const m = Math.round(left / 60); out.push([x.u, 'boost', `x${b[0]}${b[1].replace(/[^a-z0-9]/gi, '').slice(0, 24)}`, 'Use it or lose it', `Your ${b[1].slice(0, 60)} ends in ${m >= 90 ? `about ${Math.round(m / 60)} hours` : m >= 55 ? 'about an hour' : `${m} minutes`}.`]); } return out;
}
// Friends' new bets, one notice per friend however many they add
function friendNews(more, work, today) {
  const out = [], by = {}; for (const b of more.bets || []) if (b.placed >= dayPlus(today, -1)) (by[b.u] ||= []).push(b);
  for (const [f, l] of Object.entries(by)) for (const u of new Set(work.subs.map(x => x.u))) {
    if (u === f || !more.groups?.[u] || more.groups[u] !== l[0].grp) continue; const tag = u + 'f' + f.slice(0, 8) + '-', last = Math.max(0, ...(work.sent || []).filter(k => k.startsWith(tag)).map(k => +k.slice(tag.length) || 0)), fresh = l.filter(b => b.id > last); if (!fresh.length) continue;
    const slips = new Map(fresh.map(b => [b.ladder || b.id, b])), one = [...slips.values()][0], legs = String(one.legs || '').split('\n').filter(Boolean), what = one.ladder ? (one.ladder.startsWith('rr-') ? 'A round robin' : 'A ladder') + (legs[0] ? ` with ${split(legs[0])[0]}` : '') : legs.length > 1 ? `${legs.length}-leg parlay with ${split(legs[0])[0]}` : split(legs[0] || 'A bet')[0];
    out.push([u, 'friend', 'f' + f.slice(0, 8) + '-' + Math.max(...fresh.map(b => b.id)), slips.size > 1 ? `${l[0].name || 'A friend'} added ${slips.size} bets` : `${l[0].name || 'A friend'} added a bet`, slips.size > 1 ? `Including ${what}` : what + (one.odds && !one.ladder ? ` at ${one.odds > 0 ? '+' : ''}${one.odds}` : '')]); }
  return out;
}
// A posted number that has moved well off where it opened, for players you liked
function lineMoves(likes, props) {
  const out = []; for (const { u, p } of likes || []) { const x = p && p.isPlayer && props?.[p.sport]?.[p.game]?.[p.playerId]?.[p.type]; if (!Array.isArray(x) || !Number.isFinite(x[0]) || !Number.isFinite(x[1]) || p.type === 'Anytime TD') continue; const d = x[0] - x[1]; if (Math.abs(d) < Math.max(1, x[1] * .06)) continue; out.push([u, 'move', `v${p.playerId}-${p.game}-${p.type}`, `${p.subject}’s line moved ${d > 0 ? 'up' : 'down'}`, `${p.type.charAt(0).toUpperCase() + p.type.slice(1)} is ${x[0]} now, opened at ${x[1]}. You liked the ${p.side || 'over'}.`]); }
  return out;
}
// Replies, tags and comments. One notice for what's new, however many there are. The same name rules as the app
const nameKey = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''), firstName = n => String(n || '').trim().split(/\s+/)[0] || '';
function talkNews(d, work, now) {
  const out = [], people = d.people || [], by = new Map(people.map(p => [p.id, p])), subs = new Set(work.subs.filter(x => x.p?.talk).map(x => x.u)), short = t => { const x = String(t).replace(/\s+/g, ' ').trim(); return x.length > 110 ? x.slice(0, 108) + '…' : x; };
  for (const u of subs) {
    const me_ = by.get(u); if (!me_) continue; const mates = people.filter(p => p.grp === me_.grp), same = mates.filter(p => nameKey(firstName(p.name)) === nameKey(firstName(me_.name))).length > 1, mine = nameKey(same ? me_.name : firstName(me_.name)), tagged = t => !!mine && (String(t).match(/@[\p{L}\p{N}_.'’-]+/gu) || []).some(x => nameKey(x) === mine), last = k => Math.max(0, ...(work.sent || []).filter(x => x.startsWith(u + k)).map(x => +x.slice((u + k).length) || 0));
    const tell = (k, l) => { if (!l.length) return; const top = l.at(-1), who = firstName(by.get(top.u)?.name) || 'A friend', names = [...new Set(l.map(x => firstName(by.get(x.u)?.name) || 'A friend'))]; out.push([u, 'talk', k + Math.max(...l.map(x => x.id)), l.length > 1 ? `${l.length} new from ${names.length > 2 ? 'your group' : names.join(' and ')}` : `${who} ${top.say}`, (l.length > 1 ? `${who}: ` : '') + short(top.text)]); }, friend = x => x.u !== u && by.get(x.u)?.grp === me_.grp;
    const at = last('yp'), l = []; for (const x of d.posts || []) {
      if (x.id <= at || !friend(x)) continue; const m = /^(\w+)>([\s\S]+)$/.exec(x.body || '');
      if (x.board === '~reply') { if (!m || !x.on) continue; const open = ['group', '~research', '~daily', '~talk'].includes(x.on); if (open && tagged(m[2])) l.push({ ...x, say: 'tagged you', text: m[2] }); else if (x.to === u) l.push({ ...x, say: 'replied to you', text: m[2] }); }
      else if (x.board === '~talk') { if (m && tagged(m[2])) l.push({ ...x, say: 'tagged you in a game', text: m[2] }); }
      else if (x.board === '~daily') { let b; try { b = JSON.parse(x.body); } catch { continue; } if (tagged(b?.w || '')) l.push({ ...x, say: 'tagged you', text: Date.parse(b.p?.start) > now ? 'It’s in their daily pick. Make yours to see it.' : b.w }); }
      else if (x.board === 'group' && !/^(poll:|sketch:)/.test(x.body || '') && tagged(x.body)) l.push({ ...x, say: 'tagged you', text: x.body }); }
    tell('yp', l); const ca = last('yc'); tell('yc', (d.comments || []).filter(x => x.id > ca && friend(x) && (x.to === u || tagged(x.body))).map(x => ({ ...x, say: x.to === u ? 'commented on your bet' : 'tagged you', text: x.body })));
  } return out;
}
let talkOff = 0;
async function talkRun(env, work, now) { if (now < talkOff || !work.subs.some(x => x.p?.talk)) return []; try { return talkNews(await rpc(env, 'push_talk', { peek: false }) || {}, work, now); } catch (err) { if (/setup hasn/.test(err.message)) talkOff = now + 36e5; console.log('talk', err.message); return []; } }
// The group parlay locks when its first leg's game starts. Anyone still out hears about it once, in the last half hour. Same leg rules as cpRead in the app
const coopDay = t => etDate(Date.parse(t) - 4 * 36e5);
function coopNews(d, work, now) {
  const out = [], people = d.people || [], subs = new Set(work.subs.filter(x => x.p?.coop).map(x => x.u)), grp = new Map(people.map(p => [p.id, p.grp])), posts = [...d.posts || []].sort((a, b) => a.id - b.id).flatMap(r => { try { const x = JSON.parse(r.body); return x && typeof x.d === 'string' ? [{ u: r.u, at: Date.parse(r.at), x }] : []; } catch { return []; } });
  for (const g of new Set([...subs].map(u => grp.get(u)).filter(Boolean))) for (const day of new Set(posts.map(r => r.x.d))) {
    const by = new Map(), lock = () => Math.min(Infinity, ...by.values());
    for (const { u, at, x } of posts) {
      if (x.d !== day || grp.get(u) !== g || at >= lock()) continue; if (x.t === 'x') by.delete(u); if (x.t !== 'l') continue;
      const p = x.p, start = Date.parse(p?.start); if (PATHS[p?.sport] && ['text', 'subject', 'game', 'type'].every(k => typeof p[k] === 'string') && (p.line === null || Number.isFinite(p.line)) && start > at && coopDay(p.start) === day) by.set(u, start); }
    const left = lock() - now; if (!(left > 0 && left <= 18e5)) continue; const m = Math.max(1, Math.round(left / 6e4));
    for (const u of subs) if (grp.get(u) === g && !by.has(u)) out.push([u, 'coop', 'cp' + day, 'The group parlay locks soon', `${by.size === 1 ? '1 leg is' : by.size + ' legs are'} in and yours isn’t. About ${m} minute${m === 1 ? '' : 's'} left.`]);
  } return out;
}
let coopOff = 0;
async function coopRun(env, work, now) { if (now < coopOff || !work.subs.some(x => x.p?.coop)) return []; try { return coopNews(await rpc(env, 'push_coop', {}) || {}, work, now); } catch (err) { if (/setup hasn/.test(err.message)) coopOff = now + 36e5; console.log('coop', err.message); return []; } }
let extrasOff = 0; // when the add-on hasn't been run in the database, look again in an hour
async function extras(env, work, now, slot, weekday, hour) {
  if (now < extrasOff) return []; const wants = k => work.subs.some(x => x.p?.[k]), out = [], today = etDate(now);
  try {
    if (wants('friend') || wants('move')) { const more = await rpc(env, 'push_more', {}); if (wants('friend')) out.push(...friendNews(more, work, today)); if (slot % 15 === 4 && more.likes?.length && env.ASSETS) { const r = await env.ASSETS.fetch(new Request('https://app/props.json')); if (r.ok) out.push(...lineMoves(more.likes, await r.json())); } }
    if (weekday === 'Mon' && hour >= 9 && hour < 21 && slot % 15 === 1 && wants('week')) { const a = dayPlus(today, -7); if (work.subs.some(x => x.p?.week && !(work.sent || []).includes(x.u + 'w' + a))) out.push(...weekResults(await rpc(env, 'push_week', { a, z: today }), a)); }
  } catch (err) { if (/setup hasn/.test(err.message)) extrasOff = now + 36e5; console.log('extras', err.message); }
  return out;
}
// Just after tip-off: a usual starter on somebody's bet who isn't in the starting five. The app works out who usually starts and sends the list with the alert settings
const startersIn = d => { const l = (d?.boxscore?.players || []).flatMap(t => (t.statistics || []).flatMap(c => c.athletes || [])), on = l.filter(a => a.starter).map(a => String(a.athlete?.id)); return on.length === 10 ? { on: new Set(on), all: new Set(l.map(a => String(a.athlete?.id))) } : null; };
async function benched(work, now, slot) {
  const want = {}, by = {}; for (const x of work.subs) if (x.p?.bench && Array.isArray(x.p.st)) for (const id of x.p.st.slice(0, 12)) (want[x.u] ||= new Set()).add(String(id)); if (!Object.keys(want).length) return null; const sent = new Set(work.sent || []);
  for (const b of work.bets) for (const p of picksIn(b)) { const at = Date.parse(p.start); if (p.sport !== 'NBA' || !p.isPlayer || !(now - at > 12e4 && now - at < 28 * 6e4) || !/^\d+$/.test(p.game || '') || !want[b.u]?.has(String(p.playerId)) || sent.has(`${b.u}n${p.playerId}-${p.game}`)) continue; (by[p.game] ||= []).push([b.u, p]); }
  const ids = Object.keys(by).sort(); if (!ids.length) return null; const id = ids[Math.floor(slot / 3) % ids.length], five = startersIn(await espn(`${BASE}${PATHS.NBA}/summary?event=${id}`, 60)), out = []; if (!five) return out;
  for (const [u, p] of by[id]) if (!five.on.has(String(p.playerId))) out.push([u, 'bench', `n${p.playerId}-${id}`, `${p.subject} isn’t starting`, `${five.all.has(String(p.playerId)) ? 'He’s coming off the bench' : 'He isn’t in the lineup'}. You have ${p.text}.`]); return out;
}
// Settling bets while the app is closed. Only clear results count: every game has to be final for 15 minutes and is checked a second time.
// Anything odd, like a push inside a parlay or a player who sat out, is left for the app
const SETTLE_WAIT = 9e5;
function settlePlan(work, marks, now) {
  const sent = new Set(work.sent || []), by = {}, ask = new Map(), ready = [], prefs = u => work.subs.filter(x => x.u === u && x.p?.settle);
  for (const b of work.bets) { const p = prefs(b.u); if (!p.length || p.some(x => (x.p.ns || []).map(String).includes(String(b.id)))) continue; (by[b.ladder ? b.u + b.ladder : 'b' + b.id] ||= []).push(b); }
  for (const l of Object.values(by)) {
    const done = l.map(b => {
      const picks = picksIn(b), ladder = !!b.ladder && !b.ladder.startsWith('rr-'), legs = String(b.legs || '').split('\n').filter(Boolean).map(x => { const n = split(x)[0], p = picks.find(y => y.text === n), k = p && mkey(p, ladder), had = b.legres?.[n]; return { n, p, k, ladder, r: had || (k && marks[k]) || null, sure: !!had || !!(k && marks['!' + k]), at: p ? marks['#' + p.game] || 0 : 0 }; });
      for (const x of legs) if (!x.sure && x.p && /^\d+$/.test(x.p.game || '') && PATHS[x.p.sport] && canGrade(x.p) && Date.parse(x.p.start) < now - (x.at ? 0 : 2 * 36e5) && now - Date.parse(x.p.start) < 4 * 864e5 && (!x.at || now - x.at >= SETTLE_WAIT)) (ask.get(x.p.game) || ask.set(x.p.game, { p: x.p, l: [] }).get(x.p.game)).l.push([x.p, x.ladder, x.k]);
      const lost = legs.find(x => x.r === 'L' && x.sure), all = legs.every(x => x.r && x.sure), lr = Object.fromEntries([...Object.entries(b.legres || {}), ...legs.filter(x => x.sure && x.r).map(x => [x.n, x.r])]);
      // A lost parlay waits a while for its other games, so near misses can be counted
      if (lost && (all || now - (lost.at || now) > 3 * 36e5 || !lost.p)) return { b, st: 'Lost', lr }; if (all && legs.every(x => x.r === 'W')) return { b, st: 'Won', lr }; if (all && legs.length === 1 && legs[0].r === 'V') return { b, st: 'Push', lr }; return null; });
    if (!done.length || done.some(x => !x)) continue;
    // The alert about a result goes out first, since it's worked out from open bets
    const b = l[0], key = b.u + 'r' + (b.ladder || b.id), at = Math.max(0, ...picksIn(b).map(p => marks['#' + p.game] || 0)); if (work.subs.some(x => x.u === b.u && x.p?.result) && !sent.has(key) && now - at < 11 * 36e5) continue; ready.push(...done);
  }
  return { ask, ready };
}
let settleOff = 0;
async function settleRun(env, work, marks, now, slot) {
  if (now < settleOff || !work.subs.some(x => x.p?.settle)) return 0;
  const { ask, ready } = settlePlan(work, marks, now), ids = [...ask.keys()].sort(), turn = ids.length <= 2 ? ids : [0, 1].map(i => ids[(Math.floor(slot / 3) * 2 + i) % ids.length]); let n = 0;
  try { for (const { b, st, lr } of ready.slice(0, 10)) if (await rpc(env, 'push_settle', { b: b.id, u: b.u, st, lr })) n++; } catch (err) { if (/setup hasn/.test(err.message)) { settleOff = now + 36e5; return 0; } console.log('settle', err.message); }
  if (turn.length) { const { games } = await live(turn.map(id => { const p = ask.get(id).p; return [p.sport, id, etDate(p.start).replace(/-/g, '')]; })); for (const id of turn) { const g = games[id]; if (!g?.done) continue; const at = marks['#' + id]; marks['#' + id] = at || now; if (!at || now - at < SETTLE_WAIT) continue; for (const [p, ladder, k] of ask.get(id).l) { const r = gradePick(p, { [id]: g }, ladder); if (r) { marks[k] = r; marks['!' + k] = r; } } } }
  return n;
}
async function alertRun(env, ctx, now) {
  if (!env.PUSH_SECRET) return 0; const work = await rpc(env, 'push_work', {}); if (!work?.subs?.length) return 0;
  const marks = {}, need = new Map(), soon = new Map(), old = work.marks || {}, slot = Math.floor(now / 12e4);
  for (const b of work.bets) { const ladder = !!b.ladder && !b.ladder.startsWith('rr-'); for (const p of picksIn(b)) { const at = Date.parse(p.start), k = mkey(p, ladder); if (old['#' + p.game]) marks['#' + p.game] = old['#' + p.game]; if (old['!' + k]) marks['!' + k] = old['!' + k]; if (old[k]) { marks[k] = old[k]; continue; } if (!at || !/^\d+$/.test(p.game || '') || !PATHS[p.sport] || b.legres?.[p.text]) continue; if (at < now && now - at < 14 * 36e5) (need.get(p.game) || need.set(p.game, { p, l: [] }).get(p.game)).l.push([p, ladder, k]); else if (at > now && at - now < 20 * 36e5 && p.isPlayer) soon.set(p.subject + '|' + p.game + '|' + b.u, [b.u, p]); } }
  // Two games a turn keeps each run small. Every game comes around again within a few minutes
  const ids = [...need.keys()].sort(), extra = slot % 3 === 1, nth = Math.floor(slot / 3) * 2 + (slot % 3 ? 1 : 0), turn = extra ? [] : ids.length <= 2 ? ids : [0, 1].map(i => ids[(nth * 2 + i) % ids.length]), out = []; // nth counts only the turns that look at games, so none is skipped
  if (turn.length) { const { games } = await live(turn.map(id => { const p = need.get(id).p; return [p.sport, id, etDate(p.start).replace(/-/g, '')]; })); for (const id of turn) if (games[id]?.done) marks['#' + id] ||= now; for (const id of turn) for (const [p, ladder, k] of need.get(id).l) { const m = legMark(p, games[id], ladder); if (m) marks[k] = m; } }
  out.push(...alertsFrom(work.bets, marks));
  out.push(...boostsEnding(work.subs, now));
  // Every 20 minutes or so, once the app's own lines file could have changed
  if (slot % 9 === 1 && !turn.length && env.ASSETS && work.subs.some(x => x.p?.num !== false && (x.p?.nm?.length || x.p?.fw?.length))) try { const r = await env.ASSETS.fetch(new Request('https://app/props.json')); if (r.ok) { const p = await r.json(); out.push(...numbersHit(work.subs, p, now), ...followMoved(work.subs, p, now)); } } catch (err) { console.log('numbers', err.message); }
  // Every half hour, on a turn that never looks at live games: anyone on an upcoming bet who has been ruled out
  if (slot % 15 === 7 && soon.size) for (const sp of ['NFL', 'NBA', 'NHL', 'MLB']) { const l = [...soon.values()].filter(x => x[1].sport === sp); if (!l.length) continue; try { const d = await espn(`${BASE}${PATHS[sp]}/injuries`, 300), gone = {}; for (const t of d.injuries || []) for (const i of t.injuries || []) if (/^(out|doubtful|injured reserve)/i.test(i.status || '')) gone[String(i.athlete?.displayName || '').toLowerCase()] = i.status; for (const [u, p] of l) { const s = gone[String(p.subject).toLowerCase()]; if (s) out.push([u, 'out', `o${p.playerId}-${p.game}`, `${p.subject}: ${s}`, `You have ${p.text}`]); } } catch (err) { console.log('injuries', err.message); } }
  // Followed players who've been ruled out, once for each status
  if (slot % 15 === 7) for (const sp of ['NFL', 'NBA', 'NHL', 'MLB']) { const l = work.subs.filter(x => x.p?.out).flatMap(x => (Array.isArray(x.p.fw) ? x.p.fw.slice(0, 12) : []).filter(n => Array.isArray(n) && n[0] === sp).map(n => [x.u, n])); if (!l.length) continue; try { const d = await espn(`${BASE}${PATHS[sp]}/injuries`, 300), gone = {}; for (const t of d.injuries || []) for (const i of t.injuries || []) if (/^(out|doubtful|injured reserve)/i.test(i.status || '')) gone[String(i.athlete?.displayName || '').toLowerCase()] = i.status; out.push(...followOut(l, gone, out)); } catch (err) { console.log('injuries', err.message); } }
  // Tuesdays, about 90 minutes before the first NBA game
  const et = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', hour12: false }).formatToParts(new Date(now)), part = t => et.find(x => x.type === t)?.value;
  if (part('weekday') === 'Tue' && +part('hour') >= 12 && slot % 5 === 0 && !turn.length && work.subs.some(x => x.p?.king)) try { const d = etDate(now), b = await espn(`${BASE}${PATHS.NBA}/scoreboard?dates=${d.replace(/-/g, '')}`, 600), first = Math.min(...(b.events || []).map(e => Date.parse(e.date))); if (first > now && first - now < 95 * 6e4) for (const u of new Set(work.subs.map(x => x.u))) out.push([u, 'king', 'k' + d, 'King of the Court', 'Opt in at DraftKings before tip-off, if you want in tonight.']); } catch {}
  // Every third turn looks at friends, matchups and moving lines instead of live games
  if (extra) { let five = null; try { five = await benched(work, now, slot); } catch (err) { console.log('starters', err.message); } out.push(...(five || await extras(env, work, now, slot, part('weekday'), +part('hour') % 24))); }
  if (extra) out.push(...await talkRun(env, work, now), ...await coopRun(env, work, now));
  if (extra) try { await settleRun(env, work, marks, now, slot); } catch (err) { console.log('settle', err.message); }
  if (JSON.stringify(marks) !== JSON.stringify(old)) await rpc(env, 'push_marks', { m: marks });
  // Each notice goes out once. A pile of results at the same moment becomes one message. Past five for one person, the rest stay unclaimed for a later turn
  const done = new Set(work.sent || []), fresh = {}, count = l => { const r = l.filter(x => x[0] === 'result').length; return l.length - r + (r > 3 ? 1 : r); }; out.sort((a, b) => (b[1] === 'result') - (a[1] === 'result')); for (const [u, kind, key, t, b] of out) { if (kind !== 'result' && count(fresh[u] || []) >= 5) continue; if (done.has(u + key) || !work.subs.some(x => x.u === u && x.p?.[kind] && !asleep(x, now))) continue; if (await rpc(env, 'push_claim', { u, key })) (fresh[u] ||= []).push([kind, key, t, b]); if (Object.values(fresh).flat().length >= 12) break; }
  let keys, sent = 0;
  for (const [u, l] of Object.entries(fresh)) { const r = l.filter(x => x[0] === 'result'), n = t => r.filter(x => x[2] === t).length, notes = r.length > 3 ? [['result', 'many' + r[0][1], `${r.length} bets finished`, [`${n('Bet won')} won`, `${n('Bet lost')} lost`, n('Bet pushed') ? `${n('Bet pushed')} pushed` : ''].filter(Boolean).join(', ')], ...l.filter(x => x[0] !== 'result')] : l;
    keys ||= await pushKeys(env, work.vapid); for (const [kind, key, t, b] of notes) for (const x of work.subs.filter(y => y.u === u && y.p?.[kind] && !asleep(y, now))) try { const s = await pushTo(env, keys, x, { t, b, g: key }); if (s >= 200 && s < 300) sent++; } catch (err) { console.log('push', err.message); } }
  return sent;
}

/* end alerts */

export default {
  async scheduled(event, env, ctx) { ctx.waitUntil(alertRun(env, ctx, event.scheduledTime || Date.now()).catch(err => console.log('alerts', err.message))); },
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/app.webmanifest') return new Response(JSON.stringify(MANIFEST), { headers: { 'content-type': 'application/manifest+json', 'cache-control': 'max-age=3600' } });
    if (Object.hasOwn(ICONS, url.pathname)) return new Response(Uint8Array.from(atob(ICONS[url.pathname]), c => c.charCodeAt(0)), { headers: { 'content-type': 'image/png', 'cache-control': 'max-age=604800' } });
    if (url.pathname === '/api/news') {
      // Only used if the browser can't reach ESPN itself
      const path = { ...PATHS, WNBA: 'basketball/wnba', Soccer: 'soccer/eng.1', Golf: 'golf/pga', Tennis: 'tennis/atp', UFC: 'mma/ufc', F1: 'racing/f1' }[url.searchParams.get('sport')]; if (!path) return json({ error: 'unknown sport' }, 400);
      try {
        const r = await fetch(`${BASE}${path}/news?limit=40`, { headers: { 'User-Agent': 'Mozilla/5.0' }, cf: { cacheTtl: 300, cacheEverything: true } });
        return r.ok ? new Response(r.body, { headers: { 'content-type': 'application/json', 'cache-control': 'max-age=300' } }) : json({ error: 'ESPN answered ' + r.status }, 502);
      } catch (err) { return json({ error: err.message }, 502); }
    }
    if (url.pathname === '/api/betnews') { const items = await betNews(); return new Response(JSON.stringify({ items }), { status: items.length ? 200 : 502, headers: { 'content-type': 'application/json', 'cache-control': items.length ? 'max-age=300' : 'no-store' } }); }
    if (url.pathname === '/api/push') { try { return await pushApi(request, env); } catch (err) { return json({ ready: false, error: err.message }, 502); } }
    if (url.pathname === '/api/scores') { const d = url.searchParams.get('d') || '', sp = url.searchParams.get('s') || ''; if (!/^20\d{6}$/.test(d) || !Object.hasOwn(BOARDS, sp)) return json({ error: 'bad request' }, 400); try { const x = await scoreboard(sp, d); return new Response(JSON.stringify(x), { headers: { 'content-type': 'application/json', 'cache-control': 'max-age=10' } }); } catch (err) { return json({ error: err.message }, 502); } }
    if (url.pathname === '/api/game') {
      const sp = url.searchParams.get('s') || '', id = url.searchParams.get('e') || ''; if (!Object.hasOwn(TEAMSTATS, sp) || !/^\d{1,12}$/.test(id)) return json({ error: 'bad request' }, 400);
      try { return new Response(JSON.stringify(gameDetail(await espn(`${BASE}${PATHS[sp]}/summary?event=${id}`, 15), sp)), { headers: { 'content-type': 'application/json', 'cache-control': 'max-age=10' } }); } catch (err) { return json({ error: err.message }, 502); }
    }
    if (url.pathname === '/api/injuries') {
      // Passed straight through; the browser picks out the names
      const sport = url.searchParams.get('sport'); if (!['NFL', 'NBA', 'NHL', 'MLB'].includes(sport)) return json({ error: 'unknown sport' }, 400);
      try {
        const r = await fetch(`${BASE}${PATHS[sport]}/injuries`, { headers: { 'User-Agent': 'Mozilla/5.0' }, cf: { cacheTtl: 300, cacheEverything: true } });
        return r.ok ? new Response(r.body, { headers: { 'content-type': 'application/json', 'cache-control': 'max-age=300' } }) : json({ error: 'ESPN answered ' + r.status }, 502);
      } catch (err) { return json({ error: err.message }, 502); }
    }
    if (url.pathname === '/api/sgo') return sgo(request, url, env);
    if (url.pathname === '/api/odds') { try { return await odds(request, url, env); } catch (err) { return json({ ready: true, error: err.status ? err.message : 'Couldn’t reach the odds service. Try again soon.' }, 502); } }
    if (url.pathname !== '/api/live') return env.ASSETS.fetch(request);
    if (url.searchParams.has('check')) {
      try { const d = await espn(`${BASE}${PATHS.NFL}/scoreboard`, 15); return json({ ok: true, events: (d.events || []).length }); }
      catch (err) { return json({ ok: false, error: err.message }, 502); }
    }
    const wanted = (url.searchParams.get('g') || '').split(',').map(x => x.split('-')).filter(x => x.length === 3 && Object.hasOwn(PATHS, x[0]) && /^\d{1,12}$/.test(x[1]) && /^\d{8}$/.test(x[2])).slice(0, 20);
    const out = await live(wanted);
    return json(out, wanted.length && out.failed === wanted.length ? 502 : 200);
  }
};
