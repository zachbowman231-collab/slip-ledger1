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
      if ((sport === 'NFL' || sport === 'NBA') && (type.state === 'in' || done)) Object.assign(game, boxscore(await espn(`${BASE}${path}/summary?event=${id}`, done ? 120 : 15)));
      games[id] = game;
    } catch (err) { failed++; console.log(sport, id, err.message); }
  }));
  return { games, failed };
}

// Home screen app: name, colors and icons
const ICONS = { '/icon-192.png': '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', '/icon-512.png': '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' };
const MANIFEST = { name: 'Slip Ledger', short_name: 'Slip Ledger', id: '/', start_url: '/', scope: '/', display: 'standalone', background_color: '#17103f', theme_color: '#17103f', icons: [192, 512].map(n => ({ src: `/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose: 'any maskable' })) };

// Real sportsbook prices from The Odds API. The key lives only here, as a Cloudflare secret named ODDS_KEY.
const ODDS = 'https://api.the-odds-api.com/v4/sports';
const ODDS_SPORT = { NFL: 'americanfootball_nfl', NBA: 'basketball_nba', NHL: 'icehockey_nhl', NCAAF: 'americanfootball_ncaaf', NCAAB: 'basketball_ncaab' };
const ODDS_BOOKS = { fanduel: 'FanDuel', draftkings: 'DraftKings', betmgm: 'BetMGM', espnbet: 'theScore Bet', betrivers: 'BetRivers', ballybet: 'Bally Bet', hardrockbet: 'Hard Rock Bet', fliff: 'Fliff', williamhill_us: 'Caesars', fanatics: 'Fanatics' };
const PAID_BOOKS = ['williamhill_us', 'fanatics']; // only on paid plans
const PROP_MARKETS = {
  NFL: { 'passing yards': 'player_pass_yds', 'passing TDs': 'player_pass_tds', completions: 'player_pass_completions', 'pass attempts': 'player_pass_attempts', 'interceptions thrown': 'player_pass_interceptions', 'rushing yards': 'player_rush_yds', 'rushing attempts': 'player_rush_attempts', 'longest rush': 'player_rush_longest', 'receiving yards': 'player_reception_yds', receptions: 'player_receptions', 'longest reception': 'player_reception_longest', 'rushing + receiving yards': 'player_rush_reception_yds', 'Anytime TD': 'player_anytime_td', 'field goals made': 'player_field_goals', 'extra points made': 'player_pats', 'total kicking points': 'player_kicking_points', 'tackles + assists': 'player_tackles_assists', sacks: 'player_sacks', 'defensive interceptions': 'player_defensive_interceptions' },
  NBA: { points: 'player_points', rebounds: 'player_rebounds', assists: 'player_assists', '3-pointers made': 'player_threes', 'points + rebounds + assists': 'player_points_rebounds_assists', 'points + rebounds': 'player_points_rebounds', 'points + assists': 'player_points_assists', 'rebounds + assists': 'player_rebounds_assists', steals: 'player_steals', blocks: 'player_blocks', 'double-double': 'player_double_double' }
};
const SUPABASE = ['https://ysvdautjixntgwjcrkgc.supabase.co', 'sb_publishable_J0oCCa4icOPa13RnsbB_rA_qwOJ3oXz']; // both public
const kept = new Map(); // recent answers, so friends looking at the same game share one lookup
let paid = true; // until the service says this plan can’t use them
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

async function odds(request, url, env) {
  if (!env.ODDS_KEY) return json({ ready: false });
  // Only people logged in to the app can spend price checks
  const token = (request.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (!token) return json({ ready: true, error: 'Log in first.' }, 401);
  const who = await fetch(SUPABASE[0] + '/auth/v1/user', { headers: { apikey: SUPABASE[1], authorization: 'Bearer ' + token } });
  if (!who.ok) return json({ ready: true, error: 'Log in again to see prices.' }, 401);
  const sport = url.searchParams.get('sport'), market = url.searchParams.get('m') || '';
  if (url.searchParams.has('status')) { const { left } = await askOdds('', {}, env); return json({ ready: true, left }); }
  if (!Object.hasOwn(ODDS_SPORT, sport)) return json({ ready: true, error: 'Unknown sport.' }, 400);
  const lines = market === 'lines', key = lines ? '' : Object.hasOwn(PROP_MARKETS, sport) && Object.hasOwn(PROP_MARKETS[sport], market) ? PROP_MARKETS[sport][market] : '';
  if (!lines && !key) return json({ ready: true, error: 'Sportsbook prices aren’t available for this prop.' }, 400);
  const home = nick(url.searchParams.get('home') || ''), away = nick(url.searchParams.get('away') || ''), start = Date.parse(url.searchParams.get('start') || '');
  if (!lines && (!home || !away || !start)) return json({ ready: true, error: 'Pick a game first.' }, 400);
  const id = lines ? sport : [sport, market, away, home, start].join('|'), old = kept.get(id);
  if (old && Date.now() - old.at < 6e5) return json(old);
  let out;
  if (lines) {
    const { data, left } = await askOdds(`/${ODDS_SPORT[sport]}/odds`, { markets: 'h2h,spreads,totals' }, env, true);
    out = { games: data.map(e => ({ away: e.away_team, home: e.home_team, start: e.commence_time, books: Object.fromEntries(e.bookmakers.map(b => {
      const m = Object.fromEntries(b.markets.map(x => [x.key, x.outcomes])), side = (k, name) => m[k]?.find(o => o.name === name), o = side('totals', 'Over'), u = side('totals', 'Under'), pair = n => { const x = side('spreads', n); return x ? [x.point, x.price] : null; };
      return [ODDS_BOOKS[b.key] || b.title, { ml: [side('h2h', e.away_team)?.price ?? null, side('h2h', e.home_team)?.price ?? null], sp: [pair(e.away_team), pair(e.home_team)], tot: o && u ? [o.point, o.price, u.price] : null }];
    })) })), left };
  } else {
    const list = await askOdds(`/${ODDS_SPORT[sport]}/events`, {}, env); // free lookup
    const event = list.data.find(e => nick(e.home_team) === home && nick(e.away_team) === away && Math.abs(Date.parse(e.commence_time) - start) < 18 * 36e5);
    if (!event) return json({ ready: true, error: 'No sportsbook has posted this game yet.', left: list.left }, 404);
    const { data, left } = await askOdds(`/${ODDS_SPORT[sport]}/events/${event.id}/odds`, { markets: key }, env, true), rows = {};
    for (const b of data.bookmakers || []) for (const m of b.markets || []) for (const o of m.outcomes || []) {
      if (!o.description && !/^(yes|no|over|under)$/i.test(o.name)) continue;
      const line = o.point ?? .5, r = rows[[b.key, o.description, line].join('|')] ||= [o.description, ODDS_BOOKS[b.key] || b.title, line, null, null];
      r[/^(under|no)$/i.test(o.name) ? 4 : 3] = o.price;
    }
    out = { lines: Object.values(rows), left };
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
    if (url.pathname === '/api/injuries') {
      // Passed straight through; the browser picks out the names
      const sport = url.searchParams.get('sport'); if (sport !== 'NFL' && sport !== 'NBA') return json({ error: 'unknown sport' }, 400);
      try {
        const r = await fetch(`${BASE}${PATHS[sport]}/injuries`, { headers: { 'User-Agent': 'Mozilla/5.0' }, cf: { cacheTtl: 300, cacheEverything: true } });
        return r.ok ? new Response(r.body, { headers: { 'content-type': 'application/json', 'cache-control': 'max-age=300' } }) : json({ error: 'ESPN answered ' + r.status }, 502);
      } catch (err) { return json({ error: err.message }, 502); }
    }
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
