// Slip Ledger: serves the app, plus /api/live for in-game scores and player stats from ESPN.
// The browser can't ask ESPN directly, so this small relay does. It only accepts a sport, a game number and a date.
const PATHS = { NFL: 'football/nfl', NBA: 'basketball/nba', NHL: 'hockey/nhl', NCAAF: 'football/college-football', NCAAB: 'basketball/mens-college-basketball' };
const PERIODS = { NFL: [4, 900], NBA: [4, 720], NHL: [3, 1200], NCAAF: [4, 900], NCAAB: [2, 1200] };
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
      if ((sport === 'NFL' || sport === 'NBA') && (type.state === 'in' || done)) { const full = await espn(`${BASE}${path}/summary?event=${id}`, done ? 120 : 15); Object.assign(game, boxscore(full)); if (sport === 'NFL') try { const tds = touchdowns(full); if (tds.length) game.tds = tds; } catch {} }
      games[id] = game;
    } catch (err) { failed++; console.log(sport, id, err.message); }
  }));
  return { games, failed };
}

// Home screen app: name, colors and icons
const ICONS = { '/icon-192.png': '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', '/icon-512.png': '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' };
const MANIFEST = { name: 'Slip Ledger', short_name: 'Slip Ledger', id: '/', start_url: '/', scope: '/', display: 'standalone', background_color: '#07141f', theme_color: '#07141f', icons: [192, 512].map(n => ({ src: `/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose: 'any maskable' })) };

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
  NBA: ['points', 'rebounds', 'assists', 'threePointersMade', 'points+rebounds+assists', 'points+rebounds', 'points+assists', 'rebounds+assists', 'steals', 'blocks', 'blocks+steals']
};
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
  const key = game ? 'g|' + game : 'l|' + sport, old = sgoKept.get(key);
  // The numbers are passed along as they came. The browser picks out what it needs, which keeps this quick
  const send = (x, fresh) => new Response(x.text, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-at': String(x.at), 'x-fresh': fresh ? '1' : '0' } });
  if (old && Date.now() - old.at < 6e5) return send(old, false);
  const now = Date.now(), props = game && ['touchdowns-PLAYER_ID-game-yn-yes', 'touchdowns-PLAYER_ID-game-yn-no'].filter(() => sport === 'NFL').concat(SGO_PROPS[sport].flatMap(k => [`${k}-PLAYER_ID-game-ou-over`, `${k}-PLAYER_ID-game-ou-under`]));
  try {
    const text = await askSgo('/events', game ? { eventIDs: game, oddIDs: props.join(',') } : { leagueID: sport, oddsAvailable: 'true', startsAfter: new Date(now).toISOString(), startsBefore: new Date(now + SGO_HOURS[sport] * 36e5).toISOString(), limit: '50', oddIDs: SGO_LINES.join(',') }, env), x = { at: now, text };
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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/app.webmanifest') return new Response(JSON.stringify(MANIFEST), { headers: { 'content-type': 'application/manifest+json', 'cache-control': 'max-age=3600' } });
    if (Object.hasOwn(ICONS, url.pathname)) return new Response(Uint8Array.from(atob(ICONS[url.pathname]), c => c.charCodeAt(0)), { headers: { 'content-type': 'image/png', 'cache-control': 'max-age=604800' } });
    if (url.pathname === '/api/news') {
      // Only used if the browser can't reach ESPN itself
      const path = { ...PATHS, MLB: 'baseball/mlb' }[url.searchParams.get('sport')]; if (!path) return json({ error: 'unknown sport' }, 400);
      try {
        const r = await fetch(`${BASE}${path}/news?limit=40`, { headers: { 'User-Agent': 'Mozilla/5.0' }, cf: { cacheTtl: 300, cacheEverything: true } });
        return r.ok ? new Response(r.body, { headers: { 'content-type': 'application/json', 'cache-control': 'max-age=300' } }) : json({ error: 'ESPN answered ' + r.status }, 502);
      } catch (err) { return json({ error: err.message }, 502); }
    }
    if (url.pathname === '/api/injuries') {
      // Passed straight through; the browser picks out the names
      const sport = url.searchParams.get('sport'); if (sport !== 'NFL' && sport !== 'NBA') return json({ error: 'unknown sport' }, 400);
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
