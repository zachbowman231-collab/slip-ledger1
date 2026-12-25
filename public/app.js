
// Paste your two values from Supabase (Project Settings, API)
const URL_ = 'https://ysvdautjixntgwjcrkgc.supabase.co', KEY = 'sb_publishable_J0oCCa4icOPa13RnsbB_rA_qwOJ3oXz';
const $ = s => document.querySelector(s), say = t => $('#msg').textContent = t;
if (URL_.startsWith('YOUR')) say('Setup needed: add your Supabase URL and key near the bottom of index.html.');
const sb = supabase.createClient(URL_.startsWith('YOUR') ? 'https://example.supabase.co' : URL_, KEY);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const SPORTS = ['NFL','NBA','MLB','NHL','NCAAF','NCAAB','WNBA','Soccer','Tennis','Golf','MMA','Multiple','Other'];
const PERIODS = ['Today', 'Yesterday','7 days','30 days','365 days','All time'], TABS = ['Home', 'Add bet','My stats','Leaderboard','Whiteboard','The TD Bar','Ladders'];
let me, people = [], bets = [], posts = [], period = 'All time', tab = TABS[0], editing = null;
const f = $('#bf');
f.sport.innerHTML = SPORTS.map(s => `<option>${s}`).join('');
const day = (back = 0) => { const d = new Date(); d.setDate(d.getDate() - back); return d.toLocaleDateString('en-CA'); };
const inPeriod = b => period === 'All time' || (period === 'Today' ? b.placed === day() : period === 'Yesterday' ? b.placed === day(1) : b.placed >= day(parseInt(period) - 1));
const parlay = () => f.elements.type.value !== 'Straight';
let payoutManuallyEdited = false;
function showLegs() {
  [...$('#legs').children].forEach((el, i) => el.hidden = i > 0 && !parlay());
  $('#addleg').hidden = !parlay(); calc();
}
function addLeg(v = '') {
  const el = document.createElement('input'); el.value = v;
  el.placeholder = `Leg ${$('#legs').children.length + 1}: pick, market, game`;
  $('#legs').append(el); showLegs();
}
function setLegs(list) {
  $('#legs').innerHTML = ''; list.forEach(addLeg);
  while (parlay() && $('#legs').children.length < 2) addLeg();
  showLegs();
}
function fill(data) {
  addBook(data.book);
  const legs = Array.isArray(data.legs) ? data.legs : String(data.legs || '').split('\n');
  const type = ['Parlay', 'Same game parlay'].includes(data.type) ? data.type : legs.length > 1 ? 'Parlay' : 'Straight';
  for (const el of f.elements) {
    const v = data[el.name]; if (!el.name || v == null || v === '') continue;
    if (el.type === 'radio') el.checked = el.value === String(el.name === 'type' ? type : v);
    else if (el.type === 'checkbox') el.checked = !!v;
    else el.value = v;
  }
  setLegs(legs);
}
const MARKETS = ['Moneyline', 'Spread / line', 'Total (over/under)', 'Player prop', 'Game prop', 'Anytime TD', 'First TD', '2+ TDs', 'Future', 'Other'];
const lines = v => esc(v).replace(/\n/g, '<br>');
const who = id => esc(people.find(p => p.id === id)?.name || 'Someone');
function extras() {
  const td = bets.filter(b => b.market.includes('TD')), mine = td.filter(b => b.user_id === me.id), s = stats(mine);
  $('#td').innerHTML = `<section><h2>My TD record</h2><div class="big ${cls(s.net)}">${money(s.net)}</div>${s.rec}, ROI ${s.roi}</section>
  <section><h2>Open TD picks in your group</h2>${td.filter(b => b.status === 'Open').map(card).join('') || '<p>No open TD bets.</p>'}</section>
  <section><h2>My settled TD bets</h2>${mine.filter(b => b.status !== 'Open').slice(0, 30).map(card).join('') || '<p>None yet.</p>'}</section>`;
  const g = {}; bets.filter(b => b.ladder && b.user_id === me.id).forEach(b => (g[b.ladder] ||= []).push(b));
  $('#ladders').innerHTML = Object.values(g).map(r => {
    r.sort((a, b) => a.odds - b.odds); let back = 0;
    return `<section><h2>Ladder, ${r[0].placed}</h2>$${r.reduce((a, b) => a + +b.stake, 0).toFixed(2)} staked, profit so far ${money(stats(r).net)}${r.map((b, i) => { back += +b.payout; return card(b) + `<small>If it reaches rung ${i + 1}, you get back $${back.toFixed(2)}</small>`; }).join('')}</section>`;
  }).join('');
  $('#posts').innerHTML = posts.map(p => `<div class="bet"><strong>${who(p.user_id)}</strong> <small>${new Date(p.created_at).toLocaleString()}</small><br>${lines(p.body)}${p.user_id === me.id ? `<br><button data-unpost="${p.id}">Delete</button>` : ''}</div>`).join('') || '<p>Nothing posted yet.</p>';
}
function addRung() {
  const d = document.createElement('div'); d.className = 'rung';
  d.innerHTML = '<input placeholder="Line (50+)" required><input type="number" placeholder="Odds" required><input type="number" step="0.01" min="0.01" placeholder="Stake $" required>';
  $('#rungs').append(d);
}
async function post(body) {
  const { error } = await sb.from('posts').insert({ body });
  if (error) say(error.message);
  return !error;
}
const profit = b => b.status === 'Open' || b.status === 'Push' ? 0 : b.status === 'Lost' ? (b.bonus ? 0 : -b.stake) : b.payout - (b.bonus ? 0 : b.stake);
const unitOf = id => +people.find(p => p.id === (id || me?.id))?.unit || 10;
const money = (n, u = unitOf()) => `${n < 0 ? '-' : '+'}${Math.abs(n / u).toFixed(2)}u ($${Math.abs(n).toFixed(2)})`;
const cls = n => n > 0 ? 'w' : n < 0 ? 'l' : '';
function stats(list) {
  const s = list.filter(b => b.status !== 'Open');
  const net = s.reduce((a, b) => a + profit(b), 0), risk = s.reduce((a, b) => a + (b.bonus ? 0 : +b.stake), 0);
  const n = k => s.filter(b => b.status === k).length;
  return { net, risk, rec: `${n('Won')}-${n('Lost')}-${n('Push')}`, roi: risk ? (100 * net / risk).toFixed(1) + '%' : 'n/a', open: list.length - s.length };
}
const table = (head, rows) => rows.length ? `<table><tr>${head.map(h => `<th>${h}`).join('')}</tr>${rows.join('')}</table>` : '<p>No bets in this period yet.</p>';
const row = (label, s, u = unitOf()) => `<tr><td>${esc(label)}<td>${s.rec}<td>${(s.risk / u).toFixed(2)}u<td class="${cls(s.net)}">${money(s.net, u)}<td>${s.roi}`;
const HEAD = ['', 'W-L-P', 'Staked', 'Profit', 'ROI'];
function breakdown(id, title, key, list) {
  const g = {}; list.forEach(b => (g[b[key]] ||= []).push(b));
  $(id).innerHTML = `<h2>${title}</h2>` + table(HEAD, Object.keys(g).map(k => row(k, stats(g[k]))));
}
function baseRender() {
  home(); extras();
  $('#nav').innerHTML = TABS.map((t, i) => `<button data-t="${t}" class="${t === tab ? 'on' : ''}"><b>${['🏠','➕','📈','🏆','📝','🏈','🪜','🎁','⚔️','🎯','🔬'][i]}</b>${t}</button>`).join('');
  document.querySelectorAll('[data-tab]').forEach(d => d.hidden = d.dataset.tab !== tab);
  for (const id of ['#periods', '#periods2']) $(id).innerHTML = PERIODS.map(p => `<button class="${p === period ? 'on' : ''}">${p}</button>`).join('');
  const shown = bets.filter(inPeriod), mine = shown.filter(b => b.user_id === me.id), s = stats(mine);
  $('#summary').innerHTML = `<div class="big ${cls(s.net)}">${money(s.net)}</div>Record ${s.rec}, ROI ${s.roi}, $${s.risk.toFixed(2)} staked, ${s.open} open`;
  breakdown('#bybook', 'By sportsbook', 'book', mine); breakdown('#bysport', 'By sport', 'sport', mine); breakdown('#bytype', 'By bet type', 'type', mine); breakdown('#bymarket', 'By category', 'market', mine);
  $('#hist').innerHTML = '<h2>History</h2>' + table(['Date', 'Bet', 'Stake / odds', 'Result', ''], mine.map(b =>
    `<tr><td>${b.placed}<td>${esc(b.book)}, ${esc(b.sport)}, ${esc(b.market)} ${'★'.repeat(b.stars || 0)}<br>${b.notes ? '<em>' + lines(b.notes) + '</em><br>' : ''}${esc(b.legs).replace(/\n/g, '<br>')}<td>$${b.stake}<br>${b.odds > 0 ? '+' : ''}${b.odds}<td class="${cls(profit(b))}">${b.status}<br>${money(profit(b))}<td><button data-edit="${b.id}">Edit</button> <button data-del="${b.id}">Delete</button>`));
  const ranked = people.map(p => ({ p, s: stats(shown.filter(b => b.user_id === p.id)) })).sort((a, b) => b.s.net - a.s.net);
  $('#board').innerHTML = '<h2>Leaderboard by profit</h2>' + table(HEAD, ranked.map((r, i) => row(`${i + 1}. ${r.p.name}`, r.s)));
  const rival = $('#rival').value;
  $('#rival').innerHTML = people.filter(p => p.id !== me.id).map(p => `<option value="${p.id}">${esc(p.name)}`).join('');
  if (rival && people.some(p => p.id === rival)) $('#rival').value = rival;
  const other = $('#rival').value;
  $('#h2h').innerHTML = other ? table(HEAD, [row('You', s), row(people.find(p => p.id === other).name, stats(shown.filter(b => b.user_id === other)), unitOf(other))]) : '<p>Invite a friend with your group code.</p>';
}
async function all(table_) {
  let out = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await sb.from(table_).select('*').order(table_ === 'bets' ? 'placed' : 'name', { ascending: table_ !== 'bets' }).order('id').range(i, i + 999);
    if (error) { say(error.message); return out; }
    out = out.concat(data); if (data.length < 1000) return out;
  }
}
async function load() {
  [people, bets] = await Promise.all([all('profiles'), all('bets')]);
  posts = (await sb.from('posts').select('*').order('id', { ascending: false }).limit(100)).data || [];
  crews = (await sb.from('crews').select('*')).data || [];
  tails = (await sb.from('tails').select('*')).data || [];
  const my = people.find(p => p.id === me.id); if (my) { $('#unit').value = my.unit; $('#goal').value = my.roi_goal; }
  $('#code').textContent = people.find(p => p.id === me.id)?.grp || '';
  render(); refreshSaved();
}
function reset() { editing = null; f.reset(); f.placed.value = day(); setLegs(['']); }
reset();
$('#addleg').onclick = () => addLeg();
f.addEventListener('change', e => { if (e.target.name === 'type') { while (parlay() && $('#legs').children.length < 2) addLeg(); showLegs(); } });
$('#clear').onclick = reset;
let authBooted = false, authEventVersion = 0, loadingUserId = null;
async function applySession(session, event = 'SESSION_CHECK') {
  const user = session?.user || null;
  // Ignore stale startup/session results that arrive after a newer auth event.
  if (event === 'SESSION_CHECK' && authEventVersion > 0) return;
  if (user?.id === me?.id && authBooted) return;
  me = user; authBooted = true;
  $('#auth').hidden = !!me;
  $('#app').hidden = $('#out').hidden = !me;
  if (me) {
    if (!f.placed.value) f.placed.value = day();
    if (loadingUserId === me.id) return;
    loadingUserId = me.id;
    say('Signed in. Loading your Slip Ledger…');
    try { await load(); say(''); }
    catch (err) { say('Signed in, but data failed to load: ' + (err?.message || err)); }
    finally { if (loadingUserId === me?.id) loadingUserId = null; }
  } else { loadingUserId = null; bets = []; people = []; reset(); }
}
sb.auth.onAuthStateChange((event, session) => {
  authEventVersion++;
  // Defer UI/data work until Supabase finishes its internal auth callback.
  setTimeout(() => applySession(session, event), 0);
});
// Startup session check is guarded so it cannot undo a newer SIGNED_IN event.
sb.auth.getSession().then(({data,error}) => {
  if(error) say('Session check failed: '+error.message);
  else applySession(data.session, 'SESSION_CHECK');
}).catch(err=>say('Could not restore login: '+err.message));
$('#af').onsubmit = async e => {
  e.preventDefault();
  const submit=e.submitter; if(submit)submit.disabled=true;
  const { email, password, name } = Object.fromEntries(new FormData(e.target));
  const up = submit?.value === 'up' || new FormData(e.target).get('action') === 'up';
  try {
    const { data, error } = up
      ? await sb.auth.signUp({ email, password, options: { data: { name } } })
      : await sb.auth.signInWithPassword({ email, password });
    if(error) say(error.message);
    else if(up && !data.session) say('Account created. Check your email to confirm, then log in.');
    else if(data.session) await applySession(data.session);
    else say('Authentication completed, but no session was returned. Check email confirmation settings.');
  } catch(err) { say('Login error: '+(err?.message || err)); }
  finally { if(submit)submit.disabled=false; }
};
$('#out').onclick = () => sb.auth.signOut();
f.onsubmit = async e => {
  e.preventDefault(); const b = Object.fromEntries(new FormData(f));
  const legs = [...$('#legs').children].filter(el => !el.hidden).map(el => el.value.trim()).filter(Boolean);
  if (legs.length < (parlay() ? 2 : 1)) return say(parlay() ? 'A parlay needs at least two legs.' : 'Enter your pick.');
  b.legs = legs.join('\n'); b.bonus = f.bonus.checked; b.stars = b.stars ? +b.stars : null;
  const share = b.post && b.notes.trim(); delete b.post; b.odds = +b.odds; b.stake = +b.stake;
  if (Math.abs(b.odds) < 100) return say('American odds are +100 or higher, or -100 or lower.');
  const win = b.stake * (b.odds > 0 ? b.odds / 100 : 100 / -b.odds);
  if (b.status === 'Cashed out' && b.payout === '') return say('Enter the cash-out amount as the payout.');
  b.payout = b.payout === '' ? +((b.bonus ? 0 : b.stake) + win).toFixed(2) : +b.payout;
  const { error } = editing ? await sb.from('bets').update(b).eq('id', editing) : await sb.from('bets').insert(b);
  if (error) return say(error.message);
  if (share && !await post(`${legs.join(', ')}${b.stars ? ' ' + '★'.repeat(b.stars) : ''}\n${b.notes}`.slice(0, 2000))) return;
  say('Bet saved.'); reset(); tab = 'Home'; load(); scrollTo(0, 0);
};
document.addEventListener('click', async e => {
  const t = e.target.closest('button') || e.target; if (t.tagName !== 'BUTTON' && !t.closest('#nav button')) return;
  const where = t.closest('#nav') ? 'nav' : t.parentElement?.id || '';
  if (where === 'nav') { tab = t.dataset.t; say(''); render(); scrollTo(0, 0); }
  if (t.dataset.go) { tab = t.dataset.go; render(); scrollTo(0, 0); }
  if (t.dataset.set && confirm(`Mark this bet as ${t.dataset.set}?`)) {
    const { error } = await sb.from('bets').update({ status: t.dataset.set }).eq('id', t.dataset.id);
    say(error ? error.message : 'Bet settled.'); load();
  }
  if (where.startsWith('periods')) { period = t.textContent; render(); }
  if (t.dataset.edit) {
    const b = bets.find(x => x.id == t.dataset.edit); reset(); editing = b.id;
    fill(b);
    tab = 'Add bet'; render(); scrollTo(0, 0);
  }
  if (t.dataset.del && confirm('Delete this bet?')) { await sb.from('bets').delete().eq('id', t.dataset.del); load(); }
});
$('#rival').onchange = render;
f.market.innerHTML = MARKETS.map(m => `<option${m === 'Other' ? ' selected' : ''}>${m}`).join('');
const lf = $('#lf'); lf.sport.innerHTML = f.sport.innerHTML; addRung(); addRung();
$('#addrung').onclick = addRung;
$('#addtd').onclick = () => { reset(); f.market.value = 'Anytime TD'; f.sport.value = 'NFL'; tab = 'Add bet'; render(); };
$('#postb').onclick = async () => {
  const body = $('#note').value.trim();
  if (body && await post(body)) { $('#note').value = ''; load(); }
};
document.addEventListener('click', async e => {
  const id = e.target.dataset.unpost;
  if (id && confirm('Delete this note?')) { await sb.from('posts').delete().eq('id', id); load(); }
});
lf.onsubmit = async e => {
  e.preventDefault();
  const rungs = [...$('#rungs').children].map(d => [...d.children].map(i => i.value));
  if (rungs.some(r => Math.abs(+r[1]) < 100)) return say('American odds are +100 or higher, or -100 or lower.');
  const ladder = crypto.randomUUID();
  const { error } = await sb.from('bets').insert(rungs.map(([line, o, st]) => ({
    placed: day(), book: lf.book.value, sport: lf.sport.value, type: 'Straight', market: 'Player prop',
    legs: `${lf.subject.value} ${line}`, odds: +o, stake: +st, status: 'Open', ladder,
    payout: +(+st * (1 + (+o > 0 ? o / 100 : 100 / -o))).toFixed(2)
  })));
  if (error) return say(error.message);
  say('Ladder saved.'); lf.reset(); $('#rungs').innerHTML = ''; addRung(); addRung(); load();
};
$('#joinb').onclick = async () => {
  const grp = $('#join').value.trim().toLowerCase(); if (!grp) return;
  const { error } = await sb.from('profiles').update({ grp }).eq('id', me.id);
  say(error ? error.message : 'Group joined.'); load();
};

// Saved leg sets are stored per signed-in user in this browser; no API or schema change required.
const savedKey = () => `slip-ledger-saved-${me?.id || 'guest'}`;
function savedSets(){ try{return JSON.parse(localStorage.getItem(savedKey())||'[]')}catch{return []} }
function refreshSaved(){
  const sel=$('#saved-select'); if(!sel)return;
  sel.innerHTML='<option value="">Choose saved legs or a previous bet…</option>';
  savedSets().forEach((x,i)=>sel.add(new Option(`☆ ${x.name} — ${x.legs.length} leg(s)`,String(i))));
  bets.filter(b=>b.user_id===me?.id).slice().reverse().slice(0,25).forEach(b=>{
    const opt=new Option(`↻ ${b.placed} · ${b.book} · ${String(b.legs).replace(/\n/g,' / ').slice(0,70)}`,`bet:${b.id}`);
    sel.add(opt);
  });
}
function selectedLegs(){
  return [...$('#legs').children].filter(el=>!el.hidden).map(el=>el.value.trim()).filter(Boolean);
}
$('#save-selections').onclick=()=>{
  const legs=selectedLegs(); if(!legs.length)return say('Enter at least one leg to save.');
  const name=prompt('Name this reusable selection set:',legs[0].slice(0,45)); if(!name)return;
  const arr=savedSets();arr.unshift({name,legs});localStorage.setItem(savedKey(),JSON.stringify(arr.slice(0,100)));
  refreshSaved();say('Selection set saved on this device.');
};
$('#reuse-selected').onclick=()=>{
  const val=$('#saved-select').value;if(!val)return say('Choose a saved selection or previous bet first.');
  let legs;
  if(val.startsWith('bet:')){const b=bets.find(x=>String(x.id)===val.slice(4));legs=String(b?.legs||'').split('\n');}
  else legs=savedSets()[+val]?.legs;
  if(!legs?.length)return say('Could not load those selections.');
  if(f.elements.type.value==='Straight'&&legs.length>1)f.elements.type.value='Parlay';
  setLegs(legs);say('Selections loaded. Review odds, stake, and details before saving.');
};
$('#autofill-last').onclick=()=>{
  const b=bets.filter(x=>x.user_id===me?.id).slice().sort((a,b)=>b.placed.localeCompare(a.placed)||b.id-a.id)[0];
  if(!b)return say('Save a bet first to use autofill.');
  reset();fill(b);f.placed.value=day();f.status.value='Open';f.payout.value='';
  say('Fields copied from your latest bet. Update details and save as a new bet.');
};

$('#shot').onchange = async e => {
 const file=e.target.files[0];if(!file)return;
 $('#reader-status').textContent='Reading screenshot… extracting sportsbook, date, odds, total stake, total payout and total profit only.';
 say('Reading bet slip…');
 try{
  if(!window.Tesseract)await new Promise((resolve,reject)=>{const sc=document.createElement('script');sc.src='https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';sc.onload=resolve;sc.onerror=()=>reject(new Error('OCR library could not load.'));document.head.appendChild(sc);});
  const bm=await createImageBitmap(file),scale=Math.min(2,2400/Math.max(bm.width,bm.height)),c=document.createElement('canvas');
  c.width=Math.round(bm.width*scale);c.height=Math.round(bm.height*scale);const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(bm,0,0,c.width,c.height);
  const result=await Tesseract.recognize(c,'eng',{logger:m=>{if(m.status==='recognizing text')$('#reader-status').textContent=`OCR progress ${Math.round((m.progress||0)*100)}%`;}});
  const text=result.data.text||'';if(!text.trim())throw new Error('No text detected. Try a sharper screenshot.');
  const money=str=>{let m=str.match(/(?:\$|USD\s*)\s*([\d,]+(?:\.\d{1,2})?)/i)||str.match(/\b([\d,]+\.\d{2})\b/);return m?Number(m[1].replace(/,/g,'')):null;};
  const labeled=labels=>{let m=text.match(new RegExp('(?:'+labels+')[^\\n]{0,40}','i'));return m?money(m[0]):null;};
  const books=['FanDuel','DraftKings','BetMGM','Caesars','Fanatics','BetRivers','bet365','theScore Bet','Hard Rock Bet','Fliff','PrizePicks','Underdog','Sleeper','Rebet','Kalshi','Polymarket'];
  const book=books.find(b=>text.toLowerCase().includes(b.toLowerCase()));
  const dateMatch=text.match(/\b(20\d{2}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/](?:20)?\d{2})\b/);
  const oddsMatch=text.match(/(?:total odds|parlay odds|odds|price)[^\n]{0,20}?([+-]\s?\d{2,5}|[\d.]+)\b/i);
  const stake=labeled('total stake|stake|wager|bet amount|risk');
  let payout=labeled('total payout|payout|potential payout|total return|returns');
  const profit=labeled('total profit|profit|to win|potential winnings|win amount');
  const generic=[...text.matchAll(/\$\s*([\d,]+(?:\.\d{1,2})?)/g)].map(m=>Number(m[1].replace(/,/g,'')));
  reset();payoutManuallyEdited=false;
  if(book){addBook(book);f.book.value=book;}
  if(dateMatch){let d=dateMatch[1].replaceAll('/','-');if(/^\d{1,2}-/.test(d)){let [mo,da,yr]=d.split('-');d=`${yr.length===2?'20'+yr:yr}-${mo.padStart(2,'0')}-${da.padStart(2,'0')}`;}if(!Number.isNaN(Date.parse(d)))f.placed.value=d;}
  if(oddsMatch)f.odds.value=Number(oddsMatch[1].replace(/\s/g,''));
  if(stake!=null)f.stake.value=stake.toFixed(2);
  if(payout!=null)f.payout.value=payout.toFixed(2);else if(profit!=null&&stake!=null)f.payout.value=(stake+profit).toFixed(2);
  else if(generic.length>=2){f.stake.value=generic[0].toFixed(2);f.payout.value=generic[generic.length-1].toFixed(2);}
  payoutManuallyEdited=f.payout.value!=='';
  $('#reader-status').textContent='Only sportsbook, bet placed, odds, total stake, total payout and total profit are targeted. Review OCR results before saving.';
  say('Screenshot read. Review the fields before saving.');
 }catch(err){$('#reader-status').textContent='Could not read screenshot reliably. Enter details manually.';say('Reader: '+err.message);}
 e.target.value='';
};
let crews = [], tails = [], crew = '', view = 'mine';
const BOOKS = ['FanDuel','DraftKings','BetMGM','Caesars','theScore Bet','Fanatics','bet365','BetRivers','Bally Bet','Hard Rock Bet','Fliff','Underdog','PrizePicks','Novig','ProphetX','Sleeper','Rebet','Kalshi','Polymarket'];
const inCrew = id => !crew || id === me.id || !!crews.find(c => c.id == crew)?.members.includes(id);
function addBook(n) {
  if (n) for (const s of [f.book, $('#lf').book]) if (![...s.options].some(o => o.value === n)) s.add(new Option(n, n), s.options.length - 1);
}
function calc() {
  const o=Number(f.odds.value), stake=Number(f.stake.value);
  if(!payoutManuallyEdited && Number.isFinite(o) && o!==0 && stake>0){
    const profit=Math.abs(o)>=100?stake*(o>0?o/100:100/Math.abs(o)):0;
    f.payout.value=(stake+profit).toFixed(2); // total payout = stake + winnings
  }
  $('#calc').textContent='';
}
f.odds.addEventListener('input',()=>{payoutManuallyEdited=false;calc()});
f.stake.addEventListener('input',()=>{payoutManuallyEdited=false;calc()});
f.payout.addEventListener('input',()=>{payoutManuallyEdited=true});
function chart(list) {
  let t = 0;
  const v = [0, ...list.filter(b => b.status !== 'Open').sort((a, b) => a.placed.localeCompare(b.placed) || a.id - b.id).map(b => t += profit(b))];
  if (v.length < 2) return '<p>Settle a bet to start your chart.</p>';
  const lo = Math.min(...v), range = Math.max(...v) - lo || 1, y = n => 76 - 72 * (n - lo) / range;
  return `<svg viewBox="0 0 300 80" preserveAspectRatio="none" role="img" aria-label="Profit over time"><path d="M0 ${y(0)}H300" stroke="#555d85" stroke-dasharray="4"/><polyline fill="none" stroke="${t < 0 ? '#ff5d7a' : '#2ee59d'}" stroke-width="3" vector-effect="non-scaling-stroke" points="${v.map((n, i) => `${i * 300 / (v.length - 1)},${y(n)}`).join(' ')}"/></svg>`;
}
const level = p => Math.floor(Math.sqrt(p / 100)) + 1;
const rank = p => `Lv ${level(p)} ${['🌱 Rookie', '🔥 Sharp', '💎 All-Pro', '👑 Legend'][Math.min(Math.floor((level(p) - 1) / 3), 3)]}`;
function home() {
  const mine = bets.filter(b => b.user_id === me.id), open = mine.filter(b => b.status === 'Open');
  const sum = fn => open.reduce((a, b) => a + fn(b), 0), risk = b => b.bonus ? 0 : +b.stake;
  const tile = (label, value, c = '') => `<section>${label}<div class="big ${c}">${value}</div></section>`;
  const today = stats(mine.filter(b => b.placed === day())).net, yest = stats(mine.filter(b => b.placed === day(1))).net;
  const list = view === 'mine' ? [...open, ...mine.filter(b => b.status !== 'Open').slice(0, 10)] : bets.filter(b => b.user_id !== me.id && inCrew(b.user_id)).slice(0, 30);
  $('#home').innerHTML = `<div class="acts"><button class="go" data-go="Add bet">＋ Add a bet</button><button data-go="Leaderboard">🏆 Leaderboard</button></div>
  <div class="tiles">${tile('Today', money(today), cls(today))}${tile('Yesterday', money(yest), cls(yest))}${tile('At stake', (sum(risk) / unitOf()).toFixed(2) + 'u')}${tile('Possible winnings', (sum(b => b.payout - risk(b)) / unitOf()).toFixed(2) + 'u', 'w')}</div>
  <section>${rank(points(mine))} · ${points(mine)} points${chart(mine)}</section>
  <nav><button data-view="mine" class="${view === 'mine' ? 'on' : ''}">My bets</button><button data-view="group" class="${view === 'group' ? 'on' : ''}">My group’s bets</button></nav>
  ${list.map(card).join('') || '<p>No bets here yet.</p>'}`;
}
function social() {
  const shown = bets.filter(inPeriod), mine = shown.filter(b => b.user_id === me.id), my = people.find(p => p.id === me.id) || { unit: 10, roi_goal: 5 };
  const crewList = people.filter(p => inCrew(p.id));
  $('#crew').innerHTML = '<option value="">Whole group</option>' + crews.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  $('#crew').value = crew;
  const s = stats(mine), roi = s.risk ? 100 * s.net / s.risk : 0;
  $('#goalstats').innerHTML = `<div class="big ${cls(s.net)}">${(s.net / my.unit).toFixed(2)} units</div>ROI ${s.roi} (goal ${my.roi_goal}%)<meter min="0" max="${Math.max(my.roi_goal, 1)}" value="${Math.max(roi, 0)}"></meter>${chart(mine)}`;
  $('#bybook').innerHTML = '<h2>My sportsbooks</h2>' + ([...new Set(mine.map(b => b.book))].map(k => {
    const l = mine.filter(b => b.book === k), x = stats(l);
    return `<div class="bet"><strong>${esc(k)}</strong> <span class="${cls(x.net)}">${money(x.net)}</span><br>${x.rec} · $${x.risk.toFixed(2)} staked · ROI ${x.roi} · ${(x.net / my.unit).toFixed(2)}u${chart(l)}</div>`;
  }).join('') || '<p>No bets in this period.</p>');
  const by = $('#metric').value;
  const rows = crewList.map(p => {
    const l = shown.filter(b => b.user_id === p.id), x = stats(l);
    const val = { Points: points(l), Profit: x.net, Units: x.net / p.unit, ROI: x.risk ? 100 * x.net / x.risk : 0 }[by];
    return { p, x, val };
  }).sort((a, b) => b.val - a.val);
  $('#board').innerHTML = `<h2>Rankings</h2>` + rows.map((r, i) => `<div class="bet">${['🥇', '🥈', '🥉'][i] || i + 1} <strong>${esc(r.p.name)}</strong> · ${by === 'Profit' ? money(r.val, r.p.unit) : by === 'ROI' ? r.val.toFixed(1) + '%' : +r.val.toFixed(2) + (by === 'Units' ? 'u' : ' pts')}<br><small>${rank(points(bets.filter(b => b.user_id === r.p.id)))} · ${r.x.rec}</small></div>`).join('');
  $('#members').innerHTML = people.filter(p => p.id !== me.id).map(p => `<label><input type="checkbox" value="${p.id}"> ${esc(p.name)} </label>`).join('') || 'Invite friends first.';
  $('#delcrew').hidden = !crews.some(c => c.id == crew && c.owner === me.id);
  $('#posts').innerHTML = crewList.map((p, i) => `<div class="wb" style="color:${['#1b2a8a', '#c0182b', '#0a7a3d', '#111'][i % 4]}"><h2>${esc(p.name)}’s board</h2>${posts.filter(x => x.user_id === p.id).map(x => `<p>• ${lines(x.body)} <button data-unpost="${x.id}" ${p.id === me.id ? '' : 'hidden'}>erase</button></p>`).join('') || '<p>Blank for now…</p>'}</div>`).join('');
}
function render() { baseRender(); social(); }
f.book.innerHTML = $('#lf').book.innerHTML = '<option value="">Sportsbook</option>' + BOOKS.map(b => `<option>${b}</option>`).join('') + '<option value="Other">Other…</option>';
document.addEventListener('change', e => {
  if (e.target.name === 'book' && e.target.value === 'Other') { const n = (prompt('Name of the book or site') || '').trim(); addBook(n); e.target.value = n; }
});
f.addEventListener('input', calc);
$('#crew').onchange = e => { crew = e.target.value; render(); };
$('#metric').onchange = render;
$('#savegoal').onclick = async () => {
  const { error } = await sb.from('profiles').update({ unit: +$('#unit').value, roi_goal: +$('#goal').value }).eq('id', me.id);
  say(error ? error.message : 'Goals saved.'); load();
};
$('#addcrew').onclick = async () => {
  const name = $('#crewname').value.trim(), members = [...document.querySelectorAll('#members input:checked')].map(i => i.value);
  if (!name || !members.length) return say('Name the subgroup and pick at least one friend.');
  const { error } = await sb.from('crews').insert({ name, members: [me.id, ...members] });
  say(error ? error.message : 'Subgroup created.'); $('#crewname').value = ''; load();
};
$('#delcrew').onclick = async () => { if (confirm('Delete this subgroup?')) { await sb.from('crews').delete().eq('id', crew); crew = ''; load(); } };
document.addEventListener('click', async e => {
  const d = e.target.dataset;
  if (d.view) { view = d.view; render(); }
  if (d.tail) {
    const on = tails.some(t => t.bet_id == d.tail && t.user_id === me.id);
    const { error } = on ? await sb.from('tails').delete().eq('bet_id', d.tail).eq('user_id', me.id) : await sb.from('tails').insert({ bet_id: +d.tail });
    if (error) say(error.message); load();
  }
  if (d.match) {
    const b = bets.find(x => x.id == d.match); reset();
    fill({ ...b, notes: '', stars: '', status: 'Open', placed: day(), bonus: false, payout: '' });
    tab = 'Add bet'; render(); scrollTo(0, 0);
    if (!tails.some(t => t.bet_id === b.id && t.user_id === me.id)) { await sb.from('tails').insert({ bet_id: b.id }); load(); }
  }
});

/* Upgrade: tickets, boards, TD singles/parlays, leg odds, round robins */
let reacts = [], comms = [], tdType = 'all';
const dec = o => o > 0 ? 1 + o / 100 : 1 + 100 / -o;
const amer = d => Math.round(d >= 2 ? (d - 1) * 100 : -100 / (d - 1));
const split = l => { const m = l.match(/^(.*?) @ ([+-]?\d+)$/); return m ? [m[1], m[2]] : [l, '']; };
const legEls = () => [...$('#legs').children].filter(x => !x.hidden);
addLeg = (v = '') => {
  const el = document.createElement('div'); el.className = 'leg';
  el.innerHTML = `<input placeholder="Leg ${$('#legs').children.length + 1}: pick, market, game" aria-label="Pick"><input inputmode="numeric" placeholder="Odds (opt.)" aria-label="Leg odds">`;
  const [a, b] = el.children;
  Object.defineProperty(el, 'value', { get: () => a.value.trim() ? a.value.trim() + (+b.value && Math.abs(+b.value) >= 100 ? ` @ ${+b.value > 0 ? '+' : ''}${+b.value}` : '') : '', set: x => { [a.value, b.value] = split(String(x)); } });
  el.value = v; $('#legs').append(el); showLegs();
};
reset();
$('#legs').addEventListener('input', () => {
  const o = legEls().map(el => +split(el.value)[1]);
  if (f.elements.type.value === 'Parlay' && o.length > 1 && o.every(Boolean)) { f.odds.value = amer(o.reduce((a, x) => a * dec(x), 1)); payoutManuallyEdited = false; calc(); }
});
$('#addleg').insertAdjacentHTML('afterend', '<select id="rr" aria-label="Round robin" hidden><option value="">No round robin</option><option value="2">Round robin by 2s</option><option value="3">Round robin by 3s</option><option value="4">Round robin by 4s</option><option value="5">Round robin by 5s</option></select>');
const oldShow = showLegs;
showLegs = () => { oldShow(); const r = $('#rr'); if (r) { r.hidden = f.elements.type.value !== 'Parlay' || !!editing; if (r.hidden) r.value = ''; } };
const combos = (a, k) => k === 0 ? [[]] : a.flatMap((x, i) => combos(a.slice(i + 1), k - 1).map(c => [x, ...c]));
const oldSubmit = f.onsubmit;
f.onsubmit = async e => {
  const k = +$('#rr').value;
  if (!k) return oldSubmit(e);
  e.preventDefault();
  const legs = legEls().map(el => el.value).filter(Boolean), stake = +f.stake.value;
  if (legs.length <= k || legs.length > 8 || !legs.every(l => +split(l)[1]) || !(stake > 0)) return say(`Round robin by ${k}s needs ${k + 1} to 8 legs, odds on every leg, and a stake per parlay.`);
  const list = combos(legs, k);
  if (!confirm(`Save ${list.length} parlays at $${stake} each ($${(list.length * stake).toFixed(2)} total)?`)) return;
  const b = Object.fromEntries(['placed', 'book', 'sport', 'market', 'category', 'subcategory', 'notes'].map(n => [n, f[n].value]));
  b.subcategory ||= `Round robin by ${k}`;
  const bonus = f.bonus.checked, stars = +f.elements.stars.value || null;
  const { error } = await sb.from('bets').insert(list.map(c => { const d = c.reduce((a, l) => a * dec(+split(l)[1]), 1); return { ...b, bonus, stars, type: 'Parlay', status: 'Open', stake, odds: amer(d), payout: +(stake * (bonus ? d - 1 : d)).toFixed(2), legs: c.join('\n') }; }));
  if (error) return say(error.message);
  reset(); tab = 'Home'; say(`${list.length} parlays saved.`); load();
};
card = b => {
  const own = b.user_id === me.id, t = tails.filter(x => x.bet_id === b.id), r = reacts.filter(x => x.bet_id === b.id), c = comms.filter(x => x.bet_id === b.id);
  const share = `${b.status === 'Won' ? 'Cashed ✅' : 'My pick'}: ${b.legs.split('\n').join(' + ')} (${b.odds > 0 ? '+' : ''}${b.odds}, ${b.book})`.slice(0, 250);
  return `<article class="bet ${esc(b.status.split(' ')[0])}"><div class="top"><span>${own ? 'You' : who(b.user_id)} · ${esc(b.book)}</span><span class="stamp">${esc(b.status)}</span></div>
  <small>${esc(b.type)} · ${esc(b.market)} · ${b.placed} ${'★'.repeat(b.stars || 0)}</small>
  ${legRows(b, own)}
  ${b.category ? `<span class="chip">${esc(b.category)}${b.subcategory ? ' › ' + esc(b.subcategory) : ''}</span>` : ''}${b.notes ? `<p><em>${lines(b.notes)}</em></p>` : ''}
  <div class="perf"></div><div class="money"><span>Stake<b>${ustr(b.stake, b.user_id)}</b><small>$${b.stake}</small></span><span>Odds<b>${b.odds > 0 ? '+' : ''}${b.odds}</b></span><span>Payout<b class="${cls(profit(b))}">$${b.payout}</b></span></div>
  ${t.length ? `<small>🤝 Tailing: ${t.map(x => who(x.user_id)).join(', ')}</small>` : ''}
  <div>${own ? (b.status === 'Open' ? ['Won', 'Lost', 'Push'].map(s => `<button data-id="${b.id}" data-set="${s}">${s}</button>`).join('') : '') + `<button data-edit="${b.id}">Edit</button>` : `<button data-tailu="${b.id}">${t.some(x => x.user_id === me.id) ? '✓ Tailing' : '🤝 Tail'}</button><button data-match="${b.id}">Copy bet</button>`}<a target="_blank" rel="noopener" href="https://twitter.com/intent/tweet?text=${encodeURIComponent(share)}">Share on X</a></div>
  <div>${['🔥', '💰', '😂', '💀'].map(x => { const l = r.filter(y => y.emoji === x); return `<button class="${l.some(y => y.user_id === me.id) ? 'on' : ''}" data-react="${x}" data-bet="${b.id}">${x} ${l.length || ''}</button>`; }).join('')}</div>
  <details ${c.length ? 'open' : ''}><summary>💬 ${c.length} comments</summary>${c.map(x => `<p><b>${who(x.user_id)}</b> ${lines(x.body)} ${x.user_id === me.id ? `<button data-uncomment="${x.id}">✕</button>` : ''}</p>`).join('')}<input maxlength="500" placeholder="Comment" aria-label="Comment"><button data-comment="${b.id}">Send</button></details></article>`;
};
const oldExtras = extras;
extras = () => {
  oldExtras();
  const list = bets.filter(b => b.market.includes('TD') && inCrew(b.user_id) && (tdType === 'all' || (tdType === 'singles') === (b.type === 'Straight')));
  const s = stats(list.filter(b => b.user_id === me.id));
  $('#td').innerHTML = `<nav>${[['all', 'All'], ['singles', 'Singles'], ['parlays', 'Parlays']].map(([k, n]) => `<button data-td="${k}" class="${tdType === k ? 'on' : ''}">${n}</button>`).join('')}</nav>
  <section><h2>My TD record</h2><div class="big ${cls(s.net)}">${money(s.net)}</div>${s.rec}, ROI ${s.roi}</section>
  <h2>Open TD tickets</h2>${list.filter(b => b.status === 'Open').map(card).join('') || '<p>None open.</p>'}<h2>Settled</h2>${list.filter(b => b.status !== 'Open').slice(0, 30).map(card).join('') || '<p>None yet.</p>'}`;
};
$('#addtdp').onclick = () => { $('#addtd').onclick(); f.elements.type.value = 'Parlay'; setLegs(['']); };
$('#note').insertAdjacentHTML('beforebegin', '<select id="boardsel" aria-label="Which board"></select>');
const oldSocial = social;
social = () => {
  oldSocial();
  const boards = [['group', 'Whole group board'], ...crews.map(c => [String(c.id), c.name + ' board'])];
  const sel = $('#boardsel').value;
  $('#boardsel').innerHTML = '<option value="">My board</option>' + boards.map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join('');
  $('#boardsel').value = boards.some(x => x[0] === sel) ? sel : '';
  const all = [...boards.map(([k, n]) => [n, posts.filter(p => p.board === k)]), ...people.filter(p => inCrew(p.id)).map(p => [p.name + '’s board', posts.filter(x => !x.board && x.user_id === p.id)])];
  $('#posts').innerHTML = all.map(([n, l], i) => `<div class="wb" style="color:${['#1b2a8a', '#c0182b', '#0a7a3d', '#111'][i % 4]}"><h2>${esc(n)}</h2>${l.map(x => `<p>• ${lines(x.body)} <small>${who(x.user_id)}</small> ${x.user_id === me.id ? `<button data-unpost="${x.id}">erase</button>` : ''}</p>`).join('') || '<p>Blank for now…</p>'}<button data-shareboard="1">📤 Share board</button></div>`).join('');
  const mine = bets.filter(b => b.user_id === me.id && inPeriod(b));
  const group = (keys) => { const g = {}; mine.forEach(b => keys(b).forEach(k => (g[k] ||= []).push(b))); return table(HEAD, Object.entries(g).map(([k, l]) => row(k, stats(l)))); };
  $('#catbox').innerHTML = `<h2>Categories</h2>${group(b => [(b.category || 'Uncategorized') + (b.subcategory ? ' › ' + b.subcategory : '')])}<h2>Selections</h2><small>Results of bets containing each pick</small>${group(b => b.legs.split('\n').map(l => split(l)[0]))}`;
};
$('#postb').onclick = async () => {
  const body = $('#note').value.trim(); if (!body) return;
  const { error } = await sb.from('posts').insert({ body, board: $('#boardsel').value });
  if (error) return say(error.message);
  $('#note').value = ''; load();
};
const oldLoad = load;
load = async () => {
  [reacts, comms] = await Promise.all(['reactions', 'comments'].map(async n => (await sb.from(n).select('*')).data || []));
  await oldLoad();
};
document.addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return;
  const d = t.dataset, done = ({ error }) => { if (error) say(error.message); load(); };
  if (d.td) { tdType = d.td; render(); }
  if (d.react) done(reacts.some(r => r.bet_id == d.bet && r.user_id === me.id && r.emoji === d.react) ? await sb.from('reactions').delete().eq('bet_id', d.bet).eq('user_id', me.id).eq('emoji', d.react) : await sb.from('reactions').insert({ bet_id: +d.bet, emoji: d.react }));
  if (d.comment) { const body = t.previousElementSibling.value.trim(); if (body) done(await sb.from('comments').insert({ bet_id: +d.comment, body })); }
  if (d.uncomment) done(await sb.from('comments').delete().eq('id', d.uncomment));
  if (d.shareboard) { const text = t.parentElement.innerText.replace(/\berase\b|📤 Share board/gi, '').trim(); try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); say('Board copied. Paste it anywhere.'); } } catch {} }
});
let hold;
const stop = () => clearTimeout(hold);
document.addEventListener('pointerup', stop); document.addEventListener('pointercancel', stop);
document.addEventListener('contextmenu', e => { if (e.target.closest('[data-t="Home"]')) e.preventDefault(); });

/* Upgrade 5: legs, unit tails, calendar, levels, home feed, field goal */
const ustr = (n, id) => `${(n / unitOf(id)).toFixed(2)}u`;
const legKey = l => split(l)[0];
function legRows(b, own) {
  const legs = b.legs.split('\n'), res = b.legres || {}, multi = legs.length > 1;
  const count = v => legs.filter(l => res[legKey(l)] === v).length;
  return legs.map((l, i) => { const [n, o] = split(l), v = res[n];
    return `<div class="pick"><span>${{ W: '✅ ', L: '❌ ', V: '⚪ ' }[v] || ''}${esc(n)}</span><span>${esc(o)}</span></div>${multi && own && b.status === 'Open' ? `<div>${[['W', 'Won'], ['L', 'Lost'], ['V', 'Void']].map(([k, t]) => `<button class="${v === k ? 'on' : ''}" data-mark="${k}" data-bet="${b.id}" data-i="${i}">${t}</button>`).join('')}</div>` : ''}`; }).join('') +
    (multi ? `<meter min="0" max="${legs.length - count('V') || 1}" value="${count('W')}"></meter><small>${count('W')} won · ${count('L')} lost · ${count('V')} void · ${legs.length - count('W') - count('L') - count('V')} live</small>` : '');
}
async function markLeg(id, i, k) {
  const b = bets.find(x => x.id == id), legs = b.legs.split('\n'), res = { ...b.legres, [legKey(legs[i])]: k }, up = { legres: res };
  const all = legs.map(l => res[legKey(l)]);
  if (all.includes('L')) { if (confirm('A leg lost. Settle this parlay as Lost?')) up.status = 'Lost'; }
  else if (all.every(Boolean) && confirm('All legs are graded. Settle the parlay?')) {
    up.status = all.includes('W') ? 'Won' : 'Push';
    if (up.status === 'Won' && all.includes('V')) {
      const live = legs.filter((l, j) => all[j] === 'W'), auto = b.type === 'Parlay' && live.every(l => split(l)[1]);
      const pay = auto ? b.stake * live.reduce((a, l) => a * dec(+split(l)[1]), 1) - (b.bonus ? b.stake : 0) : +prompt('A leg was voided. Enter the payout your sportsbook shows:', b.payout);
      if (!(pay > 0)) return say('Not settled: enter a valid payout.');
      up.payout = +pay.toFixed(2);
    }
  }
  const { error } = await sb.from('bets').update(up).eq('id', id);
  if (error) say(error.message); load();
}
async function tailBet(id) {
  const b = bets.find(x => x.id == id);
  if (tails.some(t => t.bet_id == id && t.user_id === me.id)) {
    if (confirm('Stop tailing? Your copied bet stays in your history.')) { await sb.from('tails').delete().eq('bet_id', id).eq('user_id', me.id); load(); }
    return;
  }
  const v = (prompt(`Tail for how much? Enter units (1.5) or dollars ($25). Your unit is $${unitOf()}.`, '1') || '').trim();
  if (!v) return;
  const stake = +(v.startsWith('$') ? +v.slice(1) : +v.replace(/u$/i, '') * unitOf()).toFixed(2);
  if (!(stake > 0)) return say('Enter a number like 1.5 or $25.');
  const { placed, book, sport, type, market, category, subcategory, legs, odds, picks = '' } = b;
  const { error } = await sb.from('bets').insert({ placed: day(), book, sport, type, market, category, subcategory, legs, odds, picks, stake, payout: +(stake * dec(odds)).toFixed(2), status: 'Open', notes: 'Tailed from ' + (people.find(p => p.id === b.user_id)?.name || 'a friend') });
  if (error) return say(error.message);
  await sb.from('tails').insert({ bet_id: b.id }); say(`Tailed for ${ustr(stake)}.`); load();
}
const winPts = o => o >= 2000 ? Math.min(150 + Math.floor((o - 2000) / 1000) * 25, 300) : o >= 1000 ? 100 : o >= 600 ? 75 : o >= 300 ? 50 : o >= 100 ? 20 : 15;
points = list => {
  const perDay = {};
  return Math.round(list.reduce((a, b) => {
    const key = b.user_id + b.placed; perDay[key] = (perDay[key] || 0) + 1;
    const mult = { Parlay: 1.2, 'Same game parlay': 1.1 }[b.type] || 1;
    return a + (perDay[key] <= 5 ? 10 : 0) + (b.status === 'Won' ? winPts(b.odds) * mult : 0) + tails.filter(t => t.bet_id === b.id).length * 3;
  }, 0));
};
function progress(mine) {
  const p = points(mine), lv = level(p), base = 100 * (lv - 1) ** 2, next = 100 * lv ** 2, won = mine.filter(b => b.status === 'Won');
  const badges = [['🎟️ First ticket', mine.length], ['✅ First win', won.length], ['🔟 Ten wins', won.length >= 10], ['🧩 Parlay hit', won.some(b => b.type !== 'Straight')], ['🚀 +600 hit', won.some(b => b.odds >= 600)], ['🌕 +2000 hit', won.some(b => b.odds >= 2000)]];
  return `<section><h2>${rank(p)}</h2>${p} points · ${next - p} to level ${lv + 1}<meter min="${base}" max="${next}" value="${p}"></meter>${badges.map(([n, ok]) => `<span class="chip" style="opacity:${ok ? 1 : .35}">${n}</span> `).join('')}</section>`;
}
let month = day().slice(0, 7), metric = 'Units', span = 'Daily';
function heat(v, full) {
  const t = Math.min(Math.abs(v) / full, 1);
  return v > 0 ? `background:hsl(145 ${50 + 50 * t}% ${82 - 47 * t}%);color:#071b10` : v < 0 ? `background:hsl(350 70% ${78 - 53 * t}%);color:${t > .4 ? '#fff' : '#300'}` : '';
}
function calendar(mine) {
  const [y, m] = month.split('-').map(Number), first = new Date(y, m - 1, 1).getDay(), days = new Date(y, m, 0).getDate();
  const cells = Array.from({ length: days }, (_, i) => {
    const d = `${month}-${String(i + 1).padStart(2, '0')}`, s = stats(mine.filter(b => b.placed === d));
    const has = s.rec !== '0-0-0', v = metric === 'ROI' ? parseFloat(s.roi) || 0 : metric === 'Units' ? s.net / unitOf() : s.net;
    return `<div data-day="${d}" style="${has ? heat(v, { ROI: 100, Units: 5, Dollars: 5 * unitOf() }[metric]) : ''}">${i + 1}<b>${has ? v.toFixed(metric === 'ROI' ? 0 : 1) + { ROI: '%', Units: 'u', Dollars: '$' }[metric] : ''}</b></div>`;
  });
  const keyOf = d => { if (span === 'Monthly') return d.slice(0, 7); if (span === 'Yearly') return d.slice(0, 4); if (span === 'Daily') return d; const x = new Date(d + 'T12:00'); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return 'Week of ' + x.toLocaleDateString('en-CA'); };
  const g = {}; mine.forEach(b => (g[keyOf(b.placed)] ||= []).push(b));
  const pick = (id, list, cur) => `<select id="${id}" aria-label="${id}">${list.map(x => `<option ${x === cur ? 'selected' : ''}>${x}</option>`).join('')}</select>`;
  return `<h2>Calendar</h2><nav><button data-month="-1">‹</button><button disabled>${new Date(y, m - 1).toLocaleString('en-US', { month: 'long', year: 'numeric' })}</button><button data-month="1">›</button></nav>${pick('metric2', ['Units', 'ROI', 'Dollars'], metric)}
  <div class="cal">${[...'SMTWTFS'].map(x => `<small>${x}</small>`).join('')}${'<i></i>'.repeat(first)}${cells.join('')}</div>
  <h2>Breakdown</h2>${pick('span', ['Daily', 'Weekly', 'Monthly', 'Yearly'], span)}${table(HEAD, Object.keys(g).sort().reverse().slice(0, 31).map(k => row(k, stats(g[k]))))}`;
}
$('#summary').insertAdjacentHTML('afterend', '<section id="cal"></section><div id="levels"></div>');
const social4 = social;
social = () => { social4(); const mine = bets.filter(b => b.user_id === me.id); $('#cal').innerHTML = calendar(mine); $('#levels').innerHTML = progress(mine); };
const home4 = home;
home = () => {
  home4();
  const mine = bets.filter(b => b.user_id === me.id), s = stats(mine.filter(inPeriod)), today = mine.filter(b => b.placed === day());
  const live = bets.filter(b => b.user_id !== me.id && b.status === 'Open' && inCrew(b.user_id)).slice(0, 15);
  $('#home .acts').insertAdjacentHTML('afterend', `<section><h2>Performance</h2><nav id="periods3">${PERIODS.map(p => `<button class="${p === period ? 'on' : ''}">${p}</button>`).join('')}</nav><div class="big ${cls(s.net)}">${money(s.net)}</div>${s.rec} · ROI ${s.roi}</section>
  <section><h2>Live in your group</h2>${live.map(b => `<details class="feed"><summary>${who(b.user_id)} · ${esc(legKey(b.legs.split('\n')[0]))}${b.legs.includes('\n') ? ` +${b.legs.split('\n').length - 1}` : ''} · ${b.odds > 0 ? '+' : ''}${b.odds} · ${ustr(b.stake, b.user_id)}</summary>${card(b)}</details>`).join('') || '<p>No live wagers right now.</p>'}</section>
  <h2>Today’s wagers</h2>${today.map(card).join('') || '<p>Nothing yet today.</p>'}`);
};
document.addEventListener('change', e => {
  if (e.target.id === 'metric2') { metric = e.target.value; render(); }
  if (e.target.id === 'span') { span = e.target.value; render(); }
});
document.addEventListener('click', e => {
  const d = e.target.closest('button')?.dataset; if (!d) return;
  if (d.mark) markLeg(d.bet, +d.i, d.mark);
  if (d.tailu) tailBet(+d.tailu);
  if (d.month) { const [y, m] = month.split('-').map(Number); month = new Date(y, m - 1 + +d.month, 15).toLocaleDateString('en-CA').slice(0, 7); render(); }
});
function fieldGoal() {
  if ($('.egg')) return;
  const o = document.createElement('div'); o.className = 'egg';
  o.innerHTML = '<div id="hud"></div><canvas width="320" height="440" aria-label="Field goal game"></canvas><p>Swipe up from the ball to kick. Aim against the wind.</p><button>Close</button>';
  document.body.append(o);
  const cv = o.querySelector('canvas'), c = cv.getContext('2d');
  let made = 0, tries = 0, yards = 25, wind, ball, from, msg = '';
  const next = () => { wind = Math.round(Math.random() * 16 - 8); ball = { x: 160, y: 400, z: 0 }; };
  const line = (a, b, d, e, col, w) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(a, b); c.lineTo(d, e); c.stroke(); };
  const draw = () => {
    c.clearRect(0, 0, 320, 440); const half = 1900 / (yards + 20);
    for (let y = 230; y < 440; y += 40) line(0, y, 320, y, '#fff5', 2);
    line(160, 235, 160, 160, '#ffd21f', 8); line(160 - half, 160, 160 + half, 160, '#ffd21f', 7);
    for (const x of [160 - half, 160 + half]) line(x, 162, x, 40, '#ffd21f', 7);
    c.font = `${34 - ball.z * 16}px serif`; c.textAlign = 'center'; c.fillText('🏈', ball.x, ball.y);
    o.querySelector('#hud').textContent = `${yards} yds · wind ${wind > 0 ? '→' : '←'} ${Math.abs(wind)} · ${made}/${tries} ${msg}`;
  };
  const kick = (dx, power) => {
    const need = .35 + (yards - 25) / 100, endX = 160 + dx * 1.3 + wind * yards / 10, start = performance.now();
    const half = 1900 / (yards + 20), off = Math.abs(endX - 160), short = power < need;
    const good = !short && off < half - 6, post = !short && Math.abs(off - half) <= 6;
    msg = '';
    const fly = now => {
      if (!o.isConnected) return;
      const t = Math.min((now - start) / 1100, 1), endY = short ? 250 : 100;
      ball = { x: 160 + (endX - 160) * t, y: 400 + (endY - 400) * t - Math.sin(Math.PI * t) * 90, z: t };
      draw();
      if (t < 1) return requestAnimationFrame(fly);
      tries++; if (good) { made++; yards += 5; } else yards = 25;
      msg = good ? 'IT’S GOOD!' : post ? 'DOINK off the upright!' : short ? 'Short.' : 'Wide.';
      draw(); setTimeout(() => { next(); draw(); }, 900);
    };
    requestAnimationFrame(fly);
  };
  cv.onpointerdown = e => { if (ball.y === 400) { from = e; cv.setPointerCapture(e.pointerId); } };
  cv.onpointerup = e => { if (!from) return; const up = from.clientY - e.clientY, dx = e.clientX - from.clientX; from = null; if (up > 30) { ball.y = 399; kick(dx, Math.min(up / 250, 1)); } };
  o.querySelector('button').onclick = () => o.remove();
  next(); draw();
}
document.addEventListener('pointerdown', e => { if (e.target.closest('[data-t="Home"]')) hold = setTimeout(fieldGoal, 900); });

/* Upgrade 6: promos, fades, private goals, friend ratings */
let ratings = [], gd = { start: 0, withdrawn: 0, list: [] }, hasGoals = false;
const std = b => !b.bonus && !b.promo;
const oldStats = stats; stats = l => ({ ...oldStats(l.filter(std)), open: l.filter(b => b.status === 'Open').length });
const oldChart = chart; chart = l => oldChart(l.filter(std));
const promoNet = b => (b.status === 'Open' ? 0 : profit(b) + +(b.promoval || 0));
const oldSubmit6 = f.onsubmit;
f.onsubmit = async e => {
  e.preventDefault();
  f.boost.value ||= 0; f.promoval.value ||= 0;
  const pct = +f.boost.value, o = +f.odds.value, s = +f.stake.value;
  if (/^(Profit|Percentage)/.test(f.promo.value) && pct > 0 && (!f.payout.value || !payoutManuallyEdited) && Math.abs(o) >= 100 && s > 0) f.payout.value = (s * ((dec(o) - 1) * (1 + pct / 100) + (f.bonus.checked || f.promo.value === 'Bonus bet' ? 0 : 1))).toFixed(2);
  if (f.promo.value === 'Bonus bet') f.bonus.checked = true;
  return oldSubmit6(e);
};
const oldCard6 = card;
card = b => {
  const r = ratings.filter(x => x.bet_id === b.id), mine = r.find(x => x.user_id === me.id)?.stars, own = b.user_id === me.id;
  return oldCard6(b).replace(/<\/article>$/, `<div>${b.promo ? `<span class="chip">🎁 ${esc(b.promo)}${+b.boost ? ' ' + b.boost + '%' : ''}</span> ` : ''}${r.length ? `<small>Friends rate it ${(r.reduce((a, x) => a + x.stars, 0) / r.length).toFixed(1)}★ (${r.length})</small>` : ''}</div>${own ? '' : `<div>${[1, 2, 3, 4, 5].map(n => `<button aria-label="Rate ${n} stars" data-rate="${n}" data-bet="${b.id}">${n <= (mine || 0) ? '★' : '☆'}</button>`).join('')}${b.status === 'Open' ? `<button data-fade="${b.id}">⚔️ Take other side</button>` : ''}</div>`}</article>`);
};
async function fade(id) {
  const b = bets.find(x => x.id == id);
  const pick = (prompt(`Your pick against: ${b.legs.split('\n').join(' + ')}`) || '').trim(); if (!pick) return;
  const odds = Math.round(+prompt('Your odds (like -110 or +150)', '-110')); if (!(Math.abs(odds) >= 100)) return say('Enter American odds.');
  const units = +prompt('How many units?', '1'); if (!(units > 0)) return;
  const stake = +(units * unitOf()).toFixed(2);
  const { error } = await sb.from('bets').insert({ placed: day(), book: b.book, sport: b.sport, type: 'Straight', market: b.market, legs: pick, odds, stake, payout: +(stake * dec(odds)).toFixed(2), status: 'Open', vs: b.id });
  say(error ? error.message : 'Head-to-head is on.'); load();
}
const settledAll = () => bets.filter(b => b.user_id === me.id && b.status !== 'Open');
function goalValue(m) {
  const s = stats(bets.filter(b => b.user_id === me.id)), total = settledAll().reduce((a, b) => a + profit(b) + +(b.promoval || 0), 0);
  return { Units: s.net / unitOf(), ROI: s.risk ? 100 * s.net / s.risk : 0, Profit: s.net, Bankroll: +gd.start + total - gd.withdrawn, Savings: +gd.withdrawn }[m];
}
async function saveGoals() {
  const q = sb.from('goals');
  const { error } = hasGoals ? await q.update({ data: gd }).eq('user_id', me.id) : await q.insert({ data: gd });
  if (error) say(error.message); load();
}
const social6 = social;
social = () => {
  social6();
  const promos = bets.filter(b => b.user_id === me.id && (b.promo || b.bonus) && inPeriod(b)), g = {};
  promos.forEach(b => (g[b.promo || 'Bonus bet'] ||= []).push(b));
  const sum = (l, fn) => l.reduce((a, b) => a + fn(b), 0);
  $('#promobox').innerHTML = `<section><h2>Promo profit</h2><div class="big ${cls(sum(promos, promoNet))}">${money(sum(promos, promoNet))}</div>Kept separate from your regular ROI and units.${table(['Promo', 'Bets', 'Wagered', 'Bonus received', 'Net'], Object.entries(g).map(([k, l]) => `<tr><td>${esc(k)}<td>${l.length}<td>$${sum(l, b => +b.stake).toFixed(2)}<td>$${sum(l, b => +(b.promoval || 0)).toFixed(2)}<td>${money(sum(l, promoNet))}`))}</section>${promos.slice(0, 20).map(card).join('')}`;
  const pairs = bets.filter(b => b.vs).map(b => [bets.find(x => x.id === b.vs), b]).filter(([a, b]) => a && (a.user_id === me.id || b.user_id === me.id));
  const rec = {};
  pairs.forEach(([a, b]) => { const [m, t] = a.user_id === me.id ? [a, b] : [b, a], r = rec[t.user_id] ||= [0, 0]; if (m.status === 'Won' && t.status === 'Lost') r[0]++; if (m.status === 'Lost' && t.status === 'Won') r[1]++; });
  $('#vsbox').innerHTML = `<section><h2>Opposite-side record</h2>${Object.entries(rec).map(([id, r]) => `<p>You ${r[0]} – ${r[1]} ${who(id)}</p>`).join('') || '<p>Tap “Take other side” on a friend’s open bet to start one.</p>'}</section>${pairs.map(([a, b]) => `<section><h2>${who(a.user_id)} vs ${who(b.user_id)}</h2>${card(a)}${card(b)}</section>`).join('')}`;
  const fmt = (m, v) => m === 'Units' ? v.toFixed(2) + 'u' : m === 'ROI' ? v.toFixed(1) + '%' : '$' + v.toFixed(2);
  const rows = gd.list.map((x, i) => ({ ...x, i, now: goalValue(x.metric) })), hit = rows.filter(x => x.now >= x.target);
  $('#goalbox').innerHTML = `<section><h2>Bankroll</h2><div class="big">$${goalValue('Bankroll').toFixed(2)}</div>Withdrawn to savings: $${(+gd.withdrawn).toFixed(2)}</section>` + rows.map(x => `<section><b>${x.metric} goal: ${fmt(x.metric, x.target)}</b><meter min="0" max="${x.target}" value="${Math.max(x.now, 0)}"></meter>${fmt(x.metric, x.now)} now ${x.now >= x.target ? '🎉 Reached!' : ''} <button data-delgoal="${x.i}">Remove</button></section>`).join('');
  $('#alerts').innerHTML = hit.map(x => `<section>🎯 <b>${x.metric} goal of ${fmt(x.metric, x.target)} reached!</b>${x.withdraw ? '<br>💸 Reminder: consider withdrawing some of it, then log it under Goals.' : ''}</section>`).join('');
};
const oldLoad6 = load;
load = async () => {
  const [r, g] = await Promise.all([sb.from('ratings').select('*'), sb.from('goals').select('*')]);
  if (r.error || g.error) say('Run update6.sql in Supabase.');
  ratings = r.data || []; const row6 = (g.data || []).find(x => x.user_id === me.id); hasGoals = !!row6; gd = row6?.data || { start: 0, withdrawn: 0, list: [] };
  await oldLoad6();
};
$('#addgoal').onclick = () => { const target = +$('#gtarget').value; if (!(target > 0)) return say('Enter a target above zero.'); gd.list.push({ metric: $('#gmetric').value, target, withdraw: $('#gwd').checked }); saveGoals(); };
$('#setstart').onclick = () => { gd.start = +$('#gstart').value || 0; saveGoals(); };
$('#logwd').onclick = () => { const v = +$('#gamt').value; if (!(v > 0)) return say('Enter the amount you withdrew.'); gd.withdrawn = +gd.withdrawn + v; $('#gamt').value = ''; saveGoals(); };
document.addEventListener('click', async e => {
  const d = e.target.closest('button')?.dataset; if (!d) return;
  if (d.fade) fade(d.fade);
  if (d.delgoal) { gd.list.splice(+d.delgoal, 1); saveGoals(); }
  if (d.rate) {
    await sb.from('ratings').delete().eq('bet_id', d.bet).eq('user_id', me.id);
    const { error } = await sb.from('ratings').insert({ bet_id: +d.bet, stars: +d.rate });
    if (error) say(error.message); load();
  }
});
TABS.push('Promos', 'Versus', 'Goals');

/* Upgrade 7: Me/Group slider, tap chips, team helper, sport icons */
let mode = 'me';
const ICON = { NFL: '🏈', NCAAF: '🏈', NBA: '🏀', NCAAB: '🏀', WNBA: '🏀', NHL: '🏒', MLB: '⚾', Soccer: '⚽', Tennis: '🎾', Golf: '⛳', MMA: '🥊', Multiple: '🎯', Other: '🎲' };
const TEAMS = Object.fromEntries(Object.entries({
  NFL: 'Arizona Cardinals,Atlanta Falcons,Baltimore Ravens,Buffalo Bills,Carolina Panthers,Chicago Bears,Cincinnati Bengals,Cleveland Browns,Dallas Cowboys,Denver Broncos,Detroit Lions,Green Bay Packers,Houston Texans,Indianapolis Colts,Jacksonville Jaguars,Kansas City Chiefs,Las Vegas Raiders,Los Angeles Chargers,Los Angeles Rams,Miami Dolphins,Minnesota Vikings,New England Patriots,New Orleans Saints,New York Giants,New York Jets,Philadelphia Eagles,Pittsburgh Steelers,San Francisco 49ers,Seattle Seahawks,Tampa Bay Buccaneers,Tennessee Titans,Washington Commanders',
  NBA: 'Atlanta Hawks,Boston Celtics,Brooklyn Nets,Charlotte Hornets,Chicago Bulls,Cleveland Cavaliers,Dallas Mavericks,Denver Nuggets,Detroit Pistons,Golden State Warriors,Houston Rockets,Indiana Pacers,LA Clippers,Los Angeles Lakers,Memphis Grizzlies,Miami Heat,Milwaukee Bucks,Minnesota Timberwolves,New Orleans Pelicans,New York Knicks,Oklahoma City Thunder,Orlando Magic,Philadelphia 76ers,Phoenix Suns,Portland Trail Blazers,Sacramento Kings,San Antonio Spurs,Toronto Raptors,Utah Jazz,Washington Wizards',
  NHL: 'Anaheim Ducks,Boston Bruins,Buffalo Sabres,Calgary Flames,Carolina Hurricanes,Chicago Blackhawks,Colorado Avalanche,Columbus Blue Jackets,Dallas Stars,Detroit Red Wings,Edmonton Oilers,Florida Panthers,Los Angeles Kings,Minnesota Wild,Montreal Canadiens,Nashville Predators,New Jersey Devils,New York Islanders,New York Rangers,Ottawa Senators,Philadelphia Flyers,Pittsburgh Penguins,San Jose Sharks,Seattle Kraken,St. Louis Blues,Tampa Bay Lightning,Toronto Maple Leafs,Utah Mammoth,Vancouver Canucks,Vegas Golden Knights,Washington Capitals,Winnipeg Jets'
}).map(([k, v]) => [k, v.split(',')]));
const chips = (name, values) => values.map(v => `<button type="button" data-pickchip="${name}" data-v="${v}">${name === 'sport' ? ICON[v] || '🎲' : ''} ${v}</button>`).join('');
for (const name of ['sport', 'status']) {
  f[name].insertAdjacentHTML('beforebegin', `<div class="chips" id="c-${name}">${chips(name, [...f[name].options].map(o => o.value))}</div>`);
  f[name].classList.add('gone');
}
f.odds.insertAdjacentHTML('beforebegin', '<div class="chips"><button type="button" id="flip">± Flip odds sign</button></div>');
f.stake.insertAdjacentHTML('beforebegin', `<div class="chips">${[.5, 1, 2, 5].map(u => `<button type="button" data-u="${u}">${u}u</button>`).join('')}</div>`);
$('#legs').insertAdjacentHTML('afterend', '<div class="chips" id="helper"></div>');
let leg;
function sync() { for (const n of ['sport', 'status']) document.querySelectorAll(`#c-${n} button`).forEach(x => x.classList.toggle('on', x.dataset.v === f[n].value)); }
f.addEventListener('focusin', e => { if (e.target.closest('#legs')) { const [a, o] = e.target.closest('.leg').children; o.inputMode = 'text'; if (e.target === a) { leg = a; helper(); } } });
f.addEventListener('input', e => { if (e.target === leg) helper(); });
const oldFill7 = fill; fill = d => { oldFill7(d); sync(); };
const oldHome7 = home;
home = () => {
  view = mode === 'me' ? 'mine' : 'group';
  oldHome7();
  document.querySelector('#home [data-view]')?.parentElement.remove();
  for (const h of document.querySelectorAll('#home h2')) {
    const groupOnly = h.textContent === 'Live in your group', box = h.closest('section');
    if (mode === 'me' ? groupOnly : h.textContent === 'Performance') box.remove();
    if (mode === 'group' && h.textContent === 'Today’s wagers') { while (h.nextElementSibling?.matches('article, p')) { const n = h.nextElementSibling; const next = n.nextElementSibling; if (next?.matches('article, p')) n.remove(); else { n.remove(); break; } } h.textContent = 'Group bets'; }
  }
  if (mode === 'group') { $('#home .tiles')?.remove(); $('#home .tiles + section')?.remove(); }
  $('#alerts').hidden = mode === 'group';
};
const oldRender7 = render;
render = () => {
  oldRender7();
  $('#crew').hidden = mode === 'me';
  sync();
};
const oldCard7 = card;
card = b => oldCard7(b).replace('<div class="top"><span>', `<div class="top"><span><i class="sport">${ICON[b.sport] || '🎲'}</i>`);
document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  const d = t.dataset;
  if (d.mode) { mode = d.mode; render(); }
  if (d.pickchip) { f[d.pickchip].value = d.v; f[d.pickchip].dispatchEvent(new Event('change', { bubbles: true })); helper(); }
  if (d.u) { f.stake.value = (d.u * unitOf()).toFixed(2); f.stake.dispatchEvent(new Event('input', { bubbles: true })); }
  if (t.id === 'flip' && f.odds.value) { f.odds.value = -f.odds.value; f.odds.dispatchEvent(new Event('input', { bubbles: true })); }
  if (d.fillleg) { leg.value = d.fillleg; leg.focus(); helper(); }
  setTimeout(sync);
});
sync();

/* Upgrade 8: NFL/NBA players and college teams from ESPN's unofficial feed */
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/';
const FEEDS = { NFL: 'football/nfl', NBA: 'basketball/nba', NCAAF: 'football/college-football', NCAAB: 'basketball/mens-college-basketball' };
const PROPS = { NFL: ['Anytime TD', 'First TD', 'passing yards', 'passing TDs', 'rushing yards', 'receiving yards', 'receptions'], NBA: ['points', 'rebounds', 'assists', '3-pointers made', 'points + rebounds + assists'] };
const PL = {}, state = {};
const getJson = async url => { const r = await fetch(url); if (!r.ok) throw new Error(r.status); return r.json(); };
const norm = v => v.toLowerCase().replace(/[.'’]/g, '');
helper = () => {
  if (!leg?.isConnected) { $('#helper').innerHTML = ''; return; }
  const sport = f.sport.value, q = norm(leg.value.trim()), teams = TEAMS[sport] || [], players = PL[sport] || [];
  const chip = (label, v, market) => `<button type="button" data-fillleg="${esc(v)}" data-market="${market || ''}">${esc(label)}</button>`;
  const starts = name => q === norm(name) || q.startsWith(norm(name) + ' ');
  const player = players.find(p => starts(p[0])), team = !player && teams.find(starts);
  let out = '';
  if (player) out = PROPS[sport].flatMap(x => / TD$/.test(x) ? [chip(x, `${player[0]} ${x}`, x)] : ['over', 'under'].map(side => chip(`${side === 'over' ? 'O' : 'U'} ${x}`, `${player[0]} ${x} ${side} `, 'Player prop'))).join('');
  else if (team) out = [['Moneyline', 'Moneyline'], ['Spread -', 'Spread / line'], ['Spread +', 'Spread / line'], ['Team total over ', 'Total (over/under)'], ['Team total under ', 'Total (over/under)']].map(([x, m]) => chip(x, `${team} ${x}`, m)).join('');
  else if (q.length > 1) out = players.filter(p => norm(p[0]).includes(q)).slice(0, 8).map(p => chip(`${p[0]} · ${p[1]} ${p[2]}`, p[0])).join('') + teams.filter(t => norm(t).includes(q)).slice(0, 5).map(t => chip(t, t)).join('');
  const note = { loading: 'Loading names…', failed: 'Name list unavailable. You can still type it.' }[state[sport]];
  $('#helper').innerHTML = (note ? `<small>${note}</small>` : '') + out;
};
f.addEventListener('focusin', e => { if (e.target.closest('#legs')) loadSport(f.sport.value); });
document.addEventListener('click', e => {
  const d = e.target.closest('button')?.dataset; if (!d) return;
  if (d.pickchip === 'sport') loadSport(f.sport.value);
  if (d.market) f.market.value = d.market;
});

/* Upgrade 9: team color badges, stat charts, streaks */
const CLUBS = {
  NFL: 'ARI97233f ATLa71930 BAL241773 BUF00338d CAR0085ca CHI0b162a CINfb4f14 CLE311d00 DAL003594 DENfb4f14 DET0076b6 GB203731 HOU03202f IND002c5f JAX006778 KCe31837 LV222222 LAC0080c6 LAR003594 MIA008e97 MIN4f2683 NE002244 NO8a7443 NYG0b2265 NYJ125740 PHI004c54 PIT101820 SFaa0000 SEA002244 TBd50a0a TEN0c2340 WSH5a1414',
  NBA: 'ATLe03a3e BOS007a33 BKN222222 CHA1d1160 CHIce1141 CLE860038 DAL00538c DEN0e2240 DETc8102e GS1d428a HOUce1141 IND002d62 LACc8102e LAL552583 MEM5d76a9 MIA98002e MIL00471b MIN0c2340 NO0c2340 NY006bb6 OKC007ac1 ORL0077c0 PHI006bb6 PHX1d1160 PORe03a3e SAC5a2d81 SA222222 TORce1141 UTAH002b5c WSH002b5c',
  NHL: 'ANAf47a38 BOS111111 BUF003087 CGYc8102e CARcc0000 CHIcf0a2c COL6f263d CBJ002654 DAL006847 DETce1126 EDM041e42 FLA041e42 LA222222 MIN154734 MTLaf1e2d NSH041e42 NJce1126 NYI00539b NYR0038a8 OTTc52032 PHIf74902 PIT111111 SJ006d75 SEA001628 STL002f87 TB002868 TOR00205b UTAH010101 VAN00205b VGK333f42 WSH041e42 WPG041e42'
};
const CLUB = {}, BY_ABBR = {};
for (const [sport, str] of Object.entries(CLUBS)) str.split(' ').forEach((c, i) => { const club = [c.slice(0, -6), '#' + c.slice(-6)]; CLUB[sport + TEAMS[sport][i]] = club; BY_ABBR[sport + club[0]] = club; });
function badge(text, sport) {
  const known = Object.keys(CLUB).find(k => k.startsWith(sport) && text.includes(k.slice(sport.length)));
  const team = known ? known.slice(sport.length) : TEAMS[sport]?.find(t => text.includes(t)), player = PL[sport]?.find(p => text.includes(p[0]));
  let club = team ? CLUB[sport + team] : player && BY_ABBR[sport + player[1]];
  if (!club && team) club = [team.split(' ').map(w => w[0]).join('').slice(0, 3), `hsl(${[...team].reduce((a, c) => a + c.charCodeAt(0), 0) % 360} 55% 32%)`];
  return club ? `<i class="club" style="background:${club[1]}">${club[0]}</i>` : '';
}
const oldCard9 = card;
card = b => oldCard9(b).replace(/<div class="pick"><span>([^<]*)/g, (m, text) => `<div class="pick"><span>${badge(text, b.sport)}${text}`);
function streak(list) {
  const done = list.filter(b => b.status === 'Won' || b.status === 'Lost').sort((a, b) => b.placed.localeCompare(a.placed) || b.id - a.id);
  const n = done.findIndex(b => b.status !== done[0].status);
  return done.length ? { n: n < 0 ? done.length : n, won: done[0].status === 'Won' } : null;
}
function viz(all) {
  const list = all.filter(inPeriod), s = stats(list), [w, l, p] = s.rec.split('-').map(Number), total = w + l + p || 1;
  const bars = key => {
    const rows = uniqKeys(list, key).map(k => [k, stats(list.filter(b => b[key] === k))]).filter(r => r[1].rec !== '0-0-0').sort((a, b) => b[1].net - a[1].net);
    const max = Math.max(1, ...rows.map(r => Math.abs(r[1].net)));
    return rows.map(([k, x]) => `<div class="hbar"><span>${key === 'sport' ? ICON[k] || '🎲' : ''} ${esc(k)}</span><div><i style="width:${Math.max(4, 100 * Math.abs(x.net) / max)}%;${heat(x.net, max)}"></i></div><b class="${cls(x.net)}">${(x.net / unitOf()).toFixed(1)}u</b></div>`).join('') || '<p>Settle a bet to see this.</p>';
  };
  const days = Array.from({ length: 14 }, (_, i) => { const d = day(13 - i); return [d, stats(all.filter(b => b.placed === d)).net]; });
  const top = Math.max(1, ...days.map(d => Math.abs(d[1])));
  return `<section><h2>Win rate</h2><div class="donut" style="background:conic-gradient(var(--win) 0 ${100 * w / total}%,var(--loss) 0 ${100 * (w + l) / total}%,var(--line) 0)"><b>${w + l ? Math.round(100 * w / (w + l)) : 0}%</b></div><p class="mid">${w} won · ${l} lost · ${p} push</p></section>
  <section><h2>Last 14 days</h2><div class="cols">${days.map(([d, v]) => `<div title="${d}: ${(v / unitOf()).toFixed(2)}u"><i style="height:${v ? Math.max(8, 100 * Math.abs(v) / top) : 3}%;${v ? heat(v, top) : 'background:var(--line)'}"></i><small>${+d.slice(8)}</small></div>`).join('')}</div></section>
  <section><h2>Units by sport</h2>${bars('sport')}</section><section><h2>Units by sportsbook</h2>${bars('book')}</section>`;
}
const uniqKeys = (list, key) => [...new Set(list.map(b => b[key]))];
$('#cal').insertAdjacentHTML('beforebegin', '<div id="viz"></div>');
const social9 = social;
social = () => { social9(); $('#viz').innerHTML = viz(bets.filter(b => b.user_id === me.id)); };
const oldHome9 = home;
home = () => {
  oldHome9();
  const tiles = $('#home .tiles'); if (tiles) $('#home .acts').after(tiles);
  const s = mode === 'me' && streak(bets.filter(b => b.user_id === me.id));
  if (s) $('#home').insertAdjacentHTML('afterbegin', `<div class="streak ${s.won ? 'hot' : 'cold'}">${s.won ? '🔥' : '🧊'} ${s.n} ${s.won ? (s.n > 1 ? 'wins' : 'win') : (s.n > 1 ? 'losses' : 'loss')} in a row</div>`);
};

/* Upgrade 10: names come from this site's own rosters.json */
let rosterFile;
loadSport = async sport => {
  if (!FEEDS[sport] || state[sport] === 'loading' || state[sport] === 'ok') return;
  state[sport] = 'loading'; helper();
  try {
    rosterFile ||= await getJson('/rosters.json');
    TEAMS[sport] = rosterFile[sport].teams; PL[sport] = rosterFile[sport].players; state[sport] = 'ok';
  } catch { rosterFile = null; state[sport] = 'failed'; }
  helper();
};

/* Upgrade 11: structured pick builder */
FEEDS.NHL = 'hockey/nhl';
$('#legs').insertAdjacentHTML('beforebegin', `<details id="builder"><summary>🎯 Build a trackable pick</summary><div class="grid"><select id="pg" aria-label="Game"></select><select id="ps" aria-label="Team or player"></select><select id="pt" aria-label="Bet type"></select><select id="pd" aria-label="Over or under"><option>Over</option><option>Under</option></select><input id="pl" type="number" step="0.5" placeholder="Line" aria-label="Line"><button type="button" class="go" id="padd">Add pick</button></div><small id="pnote"></small></details><textarea name="picks" hidden></textarea>`);
const opt = (value, label) => `<option value="${esc(value)}">${esc(label)}</option>`;
const sportData = () => rosterFile?.[f.sport.value];
const game = () => sportData()?.games?.find(g => g[0] === $('#pg').value);
function showGames() {
  const games = (sportData()?.games || []).filter(g => new Date(g[1]) > Date.now() - 5 * 36e5).sort((a, b) => a[1].localeCompare(b[1]));
  $('#pg').innerHTML = opt('', 'Choose a game') + games.map(g => opt(g[0], `${g[2]} at ${g[3]} · ${new Date(g[1]).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}`)).join('');
  $('#pnote').textContent = games.length ? '' : 'No upcoming games saved for this sport. Run “Update rosters” in GitHub, or type the pick below.';
  showSubjects();
}
function showSubjects() {
  const g = game();
  $('#ps').innerHTML = g ? opt('game', 'Game total') + opt('away', g[2]) + opt('home', g[3]) + (sportData().players || []).filter(p => p[1] === g[4] || p[1] === g[5]).sort((a, b) => a[0].localeCompare(b[0])).map(p => opt('p:' + p[0], `${p[0]} · ${p[1]} ${p[2]}`)).join('') : opt('', 'Team or player');
  showTypes();
}
function showTypes() {
  const v = $('#ps').value;
  const types = !v ? [] : v === 'game' ? ['Total'] : v.startsWith('p:') ? PROPS[f.sport.value] || [] : ['Moneyline', 'Spread', 'Team total'];
  $('#pt').innerHTML = types.map(t => opt(t, t)).join(''); showLine();
}
function showLine() {
  const t = $('#pt').value, noLine = !t || t === 'Moneyline' || / TD$/.test(t);
  $('#pl').hidden = noLine; $('#pd').hidden = noLine || t === 'Spread';
}
async function openBuilder() {
  const sport = f.sport.value;
  if (!FEEDS[sport]) { $('#pnote').textContent = 'The builder covers NFL, NBA, NHL and college. Type other picks below.'; rosterFile && showGames(); return; }
  await loadSport(sport); showGames();
}
function addPick() {
  const g = game(), v = $('#ps').value, t = $('#pt').value, line = $('#pl').value;
  if (!g || !t) return say('Choose a game, a team or player and a bet type.');
  if (!$('#pl').hidden && line === '') return say('Enter the line.');
  const player = v.startsWith('p:') ? sportData().players.find(p => p[0] === v.slice(2)) : null;
  const who2 = player ? player[0] : v === 'away' ? g[2] : v === 'home' ? g[3] : `${g[2]} at ${g[3]}`;
  const side = $('#pd').hidden ? '' : $('#pd').value.toLowerCase();
  const text = t === 'Spread' ? `${who2} ${+line > 0 ? '+' : ''}${line}` : side ? `${who2} ${t === 'Total' ? '' : t.toLowerCase() === 'team total' ? 'team total ' : t + ' '}${side} ${line}` : `${who2} ${t}`;
  let box = [...$('#legs').children].find(el => !el.hidden && !el.value);
  if (!box) { if (!parlay()) f.elements.type.value = 'Parlay'; addLeg(); box = $('#legs').lastElementChild; }
  box.value = text; showLegs();
  const picks = JSON.parse(f.picks.value || '[]');
  picks.push({ text, sport: f.sport.value, game: g[0], start: g[1], subject: who2, playerId: player?.[3] || null, team: player ? player[1] : v === 'away' ? g[4] : v === 'home' ? g[5] : null, type: t, side, line: line === '' ? null : +line });
  f.picks.value = JSON.stringify(picks);
  f.market.value = player ? (/ TD$/.test(t) ? t : 'Player prop') : t === 'Moneyline' ? 'Moneyline' : t === 'Spread' ? 'Spread / line' : 'Total (over/under)';
  $('#pl').value = ''; say('Pick added. Enter your odds and stake.');
}
$('#builder').addEventListener('toggle', () => { if ($('#builder').open) openBuilder(); });
$('#pg').onchange = showSubjects; $('#ps').onchange = showTypes; $('#pt').onchange = showLine; $('#padd').onclick = addPick;
document.addEventListener('click', e => { if (e.target.closest('[data-pickchip="sport"]') && $('#builder').open) openBuilder(); });
const oldSubmit11 = f.onsubmit;
f.onsubmit = e => {
  const legs = [...$('#legs').children].filter(el => !el.hidden).map(el => split(el.value)[0]);
  let picks = []; try { picks = JSON.parse(f.picks.value || '[]'); } catch {}
  const keep = [...new Map(picks.filter(p => legs.includes(p.text)).map(p => [p.text, p])).values()];
  f.picks.value = keep.length ? JSON.stringify(keep) : '';
  return oldSubmit11(e);
};

/* Upgrade 12: odds in the pick builder, original artwork, avatars, visual pick builder */
const hue = s => [...String(s)].reduce((a, c) => a + c.charCodeAt(0) * 7, 0) % 360;
const color = (abbr, sport) => BY_ABBR[sport + abbr]?.[1] || `hsl(${hue(abbr)} 60% 36%)`;
const jersey = (abbr, sport, c = color(abbr, sport)) => `<svg class="jersey" viewBox="0 0 48 44" aria-hidden="true"><path d="M15 3 3 11l5 11 5-3v22h22V19l5 3 5-11-12-8c-2 7-16 7-18 0z" fill="${c}" stroke="#fff" stroke-width="2"/><text x="24" y="31" text-anchor="middle" fill="#fff" font-size="10" font-weight="800">${esc(abbr)}</text></svg>`;
badge = (text, sport) => {
  const known = Object.keys(CLUB).find(k => k.startsWith(sport) && text.includes(k.slice(sport.length)));
  const player = PL[sport]?.find(p => text.includes(p[0]));
  const abbr = known ? CLUB[known][0] : player?.[1];
  return abbr ? jersey(abbr, sport) : '';
};
function art(sport) {
  const svg = (bg, shapes) => `<svg viewBox="0 0 320 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="320" height="120" fill="${bg}"/><g fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="2">${shapes}</g></svg>`;
  const x = n => Array.from({ length: n }, (_, i) => `M${(i + 1) * 320 / (n + 1)} 0V120`).join('');
  if (/NFL|NCAAF/.test(sport)) return svg('#157a3d', `<path d="${x(9)}"/><path d="M0 34H320M0 86H320" stroke-dasharray="3 13"/>`);
  if (/NBA|NCAAB|WNBA/.test(sport)) return svg('#c4761f', '<path d="M160 0V120M0 14Q130 60 0 106M320 14Q190 60 320 106"/><circle cx="160" cy="60" r="30"/><rect x="0" y="36" width="54" height="48"/><rect x="266" y="36" width="54" height="48"/>');
  if (sport === 'NHL') return svg('#5aa7d8', '<path d="M160 0V120" stroke="#d52b3f" stroke-width="5"/><path d="M95 0V120M225 0V120" stroke="#1746a2" stroke-width="5"/><circle cx="160" cy="60" r="28"/><circle cx="42" cy="60" r="22"/><circle cx="278" cy="60" r="22"/>');
  if (sport === 'MLB') return svg('#2f7d3a', '<path d="M160 112 100 62 160 14 220 62Z"/><path d="M160 112 30 0M160 112 290 0"/><circle cx="160" cy="62" r="9"/>');
  if (sport === 'Soccer') return svg('#1f8a4c', '<path d="M160 0V120"/><circle cx="160" cy="60" r="30"/><rect x="0" y="28" width="48" height="64"/><rect x="272" y="28" width="48" height="64"/>');
  return svg('#4b2bbd', '<circle cx="50" cy="20" r="60"/><circle cx="280" cy="110" r="80"/><circle cx="190" cy="30" r="25"/>');
}
const ava = id => {
  const p = people.find(x => x.id === id), name = p?.name || '?';
  return /^data:image\/jpeg;base64,[\w+/=]+$/.test(p?.avatar || '') ? `<img class="ava" src="${p.avatar}" alt="">` : `<i class="ava" style="background:hsl(${hue(name)} 65% 45%)">${esc(name.slice(0, 2).toUpperCase())}</i>`;
};
const oldCard12 = card;
card = b => oldCard12(b).replace(/<i class="sport">.*?<\/i>/, ava(b.user_id)).replace(/(<article class="bet[^>]*>)/, `$1<div class="art">${art(b.sport)}<span>${ICON[b.sport] || '🎲'} ${esc(b.sport)}</span></div>`);

/* Home banner and avatar upload */
const oldHome12 = home;
home = () => {
  oldHome12();
  const mine = bets.filter(b => b.user_id === me.id), count = {};
  mine.forEach(b => count[b.sport] = (count[b.sport] || 0) + 1);
  const fav = Object.keys(count).sort((a, b) => count[b] - count[a])[0] || 'NFL', open = mine.filter(b => b.status === 'Open').length;
  $('#home').insertAdjacentHTML('afterbegin', `<div class="hero">${art(fav)}<label title="Change your photo">${ava(me.id)}<input type="file" id="avafile" accept="image/*" hidden><small>📷</small></label><div><b>${mode === 'me' ? `Let’s go, ${who(me.id)}` : 'The group locker room'}</b><span>${open} live ticket${open === 1 ? '' : 's'}</span></div><em>${ICON[fav] || '🎲'}</em></div>`);
};
document.addEventListener('change', async e => {
  if (e.target.id !== 'avafile' || !e.target.files[0]) return;
  try {
    const img = await createImageBitmap(e.target.files[0]), c = document.createElement('canvas'), side = Math.min(img.width, img.height);
    c.width = c.height = 96; c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 96, 96);
    const { error } = await sb.from('profiles').update({ avatar: c.toDataURL('image/jpeg', .8) }).eq('id', me.id);
    say(error ? 'Run update8.sql in Supabase first: ' + error.message : 'Photo updated.'); load();
  } catch { say('Use a JPG or PNG photo.'); }
});

/* Visual pick builder with odds */
$('#padd').insertAdjacentHTML('beforebegin', '<div class="oddsrow"><button type="button" id="pflip">±</button><input id="po" inputmode="numeric" placeholder="Odds for this pick (-110)" aria-label="Pick odds"></div><div class="chips">' + [-120, -110, 100, 150, 250].map(o => `<button type="button" data-po="${o}">${o > 0 ? '+' : ''}${o}</button>`).join('') + '</div>');
$('#pg').insertAdjacentHTML('beforebegin', '<div id="vg" class="games"></div><input id="psearch" type="search" placeholder="Search players" aria-label="Search players" hidden><div id="vs" class="subjects"></div><div id="vt" class="chips"></div><div id="vd" class="chips"></div>');
for (const id of ['pg', 'ps', 'pt', 'pd']) $('#' + id).classList.add('gone');
function paint() {
  const sport = f.sport.value, list = sportData()?.games || [], g = game();
  $('#vg').innerHTML = [...$('#pg').options].slice(1).map(o => { const x = list.find(y => y[0] === o.value); return `<button type="button" class="${$('#pg').value === o.value ? 'on' : ''}" data-set12="pg" data-v="${o.value}"><span>${jersey(x[4], sport)}<i>@</i>${jersey(x[5], sport)}</span><b>${esc(x[4])} · ${esc(x[5])}</b><small>${new Date(x[1]).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}</small></button>`; }).join('');
  const q = $('#psearch').value.toLowerCase(), options = g ? [...$('#ps').options] : [];
  $('#psearch').hidden = options.length < 4;
  $('#vs').innerHTML = options.filter(o => !o.value.startsWith('p:') || o.text.toLowerCase().includes(q)).slice(0, 30).map(o => {
    const p = o.value.startsWith('p:') && sportData().players.find(x => x[0] === o.value.slice(2));
    const icon = o.value === 'game' ? '<i>🎯</i>' : jersey(p ? p[1] : o.value === 'away' ? g[4] : g[5], sport);
    return `<button type="button" class="${$('#ps').value === o.value ? 'on' : ''}" data-set12="ps" data-v="${esc(o.value)}">${icon}<span>${esc(p ? p[0] : o.text)}<small>${p ? esc(p[2]) + (p[4] ? ' · ★ starter' : '') : ''}</small></span></button>`;
  }).join('') + (g && options.length > 18 && !q ? '<small>Search to find more players.</small>' : '');
  const chipRow = id => [...$('#' + id).options].map(o => `<button type="button" class="${$('#' + id).value === o.value ? 'on' : ''}" data-set12="${id}" data-v="${esc(o.value)}">${esc(o.text)}</button>`).join('');
  $('#vt').innerHTML = chipRow('pt'); $('#vd').innerHTML = $('#pd').hidden ? '' : chipRow('pd');
}
const oldLine = showLine; showLine = () => { oldLine(); paint(); }; $('#pt').onchange = showLine;
$('#psearch').oninput = paint;
const oldAdd = addPick;
$('#padd').onclick = () => {
  const raw = $('#po').value.trim(), o = +raw;
  if (raw && !(Math.abs(o) >= 100)) return say('Odds are +100 or higher, or -100 or lower.');
  const before = (JSON.parse(f.picks.value || '[]')).length;
  oldAdd();
  const picks = JSON.parse(f.picks.value || '[]');
  if (picks.length === before || !raw) return;
  const last = picks.at(-1), box = legEls().find(el => el.value === last.text);
  last.odds = o; f.picks.value = JSON.stringify(picks);
  box.value = `${last.text} @ ${o > 0 ? '+' : ''}${o}`;
  const all = legEls().filter(el => el.value).map(el => +split(el.value)[1]);
  if (all.length === 1) f.odds.value = o;
  else if (f.elements.type.value === 'Parlay' && all.every(Boolean)) f.odds.value = amer(all.reduce((a, x) => a * dec(x), 1));
  else say('Added. For this parlay, check the total odds yourself.');
  payoutManuallyEdited = false; f.odds.dispatchEvent(new Event('input', { bubbles: true })); $('#po').value = '';
  f.stake.scrollIntoView({ behavior: 'smooth', block: 'center' });
};
document.addEventListener('click', e => {
  const d = e.target.closest('button')?.dataset; if (!d) return;
  if (d.set12) { const s = $('#' + d.set12); s.value = d.v; if (s.onchange) s.onchange(); else paint(); if (d.set12 === 'pd') paint(); }
  if (d.po) $('#po').value = d.po;
  if (e.target.id === 'pflip' && $('#po').value) $('#po').value = -$('#po').value;
});

document.querySelector('#bf .seg').after($('#builder'));

/* Floating add button, toasts, win confetti */
document.body.insertAdjacentHTML('beforeend', '<button id="fab" aria-label="Add a bet" hidden>＋</button>');
$('#fab').onclick = () => { tab = 'Add bet'; render(); scrollTo({ top: 0, behavior: 'smooth' }); };
const oldRender12 = render;
render = () => { oldRender12(); $('#fab').hidden = !me || tab === 'Add bet'; };
$('#out').addEventListener('click', () => $('#fab').hidden = true);
let toast; new MutationObserver(() => { clearTimeout(toast); toast = setTimeout(() => say(''), 6000); }).observe($('#msg'), { childList: true });
let wins;
function confetti() {
  const box = document.createElement('div'); box.className = 'confetti';
  box.innerHTML = Array.from({ length: 50 }, (_, i) => `<i style="left:${Math.random() * 100}%;background:hsl(${i * 47} 90% 55%);animation-delay:${Math.random() * .6}s"></i>`).join('');
  document.body.append(box); setTimeout(() => box.remove(), 3000);
}
const oldLoad12 = load;
load = async () => {
  await oldLoad12();
  if (!me) return;
  const now = bets.filter(b => b.user_id === me.id && b.status === 'Won').map(b => b.id);
  if (wins && now.some(id => !wins.has(id))) confetti();
  wins = new Set(now);
};

/* Upgrade 13: tidy bet form, odds formats, starters first, whiteboard up front */
const UNIT = [['QB', 'RB', 'FB', 'WR', 'TE'], ['PK', 'K'], ['DE', 'DT', 'NT', 'DL', 'EDGE', 'LB', 'ILB', 'OLB', 'MLB', 'CB', 'S', 'FS', 'SS', 'DB']];
function playerKey(name) {
  const p = sportData()?.players.find(x => x[0] === name);
  if (!p) return [0];
  if (f.sport.value !== 'NFL') return [p[4] ? 0 : 1, 0, 0];
  const unit = UNIT.findIndex(u => u.includes(p[2]));
  return [p[4] ? 0 : 1, unit < 0 ? 3 : unit, unit < 0 ? 0 : UNIT[unit].indexOf(p[2])];
}
const oldPaint = paint;
paint = () => {
  const list = [...$('#ps').options], players = list.filter(o => o.value.startsWith('p:')), chosen = $('#ps').value;
  players.map(o => [o, [...playerKey(o.value.slice(2)), o.value]]).sort((a, b) => { for (let i = 0; i < 4; i++) { if (a[1][i] < b[1][i]) return -1; if (a[1][i] > b[1][i]) return 1; } return 0; }).forEach(([o]) => $('#ps').append(o));
  $('#ps').value = chosen; oldPaint();
  if (chosen.startsWith('p:')) f.market.value = / TD$/.test($('#pt').value) ? $('#pt').value : 'Player prop';
};
function toAmerican(raw) {
  const t = String(raw).trim().toLowerCase();
  if (/^\d+\/\d+$/.test(t)) { const [a, b] = t.split('/').map(Number); return a && b ? amer(1 + a / b) : null; }
  if (/^(\d*\.\d+x?|\d+x)$/.test(t)) { const d = parseFloat(t); return d > 1 ? amer(d) : null; }
  const o = Number(t); return Math.abs(o) >= 100 ? Math.round(o) : null;
}
const oldCard13 = card;
card = b => oldCard13(b).replace(/Odds<b>([+-]?\d+)<\/b>/, (m, o) => `${m}<small>${dec(+o).toFixed(2)} dec · ${Math.round(100 / dec(+o))}%</small>`);

/* Form grouped into cards */
const group = (title, nodes, more) => {
  const el = document.createElement(more ? 'details' : 'div'); el.className = 'card13';
  el.innerHTML = `<${more ? 'summary' : 'h3'}>${title}</${more ? 'summary' : 'h3'}><div class="grid"></div>`;
  el.lastElementChild.append(...nodes.filter(Boolean)); return el;
};
const field = (label, input) => { const l = document.createElement('label'); l.className = 'field'; l.textContent = label; l.append(input); return l; };
const oddsChips = f.odds.previousElementSibling, stakeChips = f.stake.previousElementSibling;
f.market.options[0] && (f.market.ariaLabel = 'Type of bet');
const convert = document.createElement('input'); convert.placeholder = 'Decimal 2.50, fraction 5/2, or 3x'; convert.setAttribute('aria-label', 'Convert other odds');
convert.oninput = () => { const o = toAmerican(convert.value); if (o === null) return; f.odds.value = o; payoutManuallyEdited = false; f.odds.dispatchEvent(new Event('input', { bubbles: true })); };
$('#po').placeholder = 'Odds: -110, 2.5, 5/2, 3x'; $('#po').inputMode = 'text';
$('#po').onchange = () => { const o = toAmerican($('#po').value); if (o !== null) $('#po').value = o; };
const top13 = f.querySelector('.seg'), save = f.querySelector('button.go:not(#padd):not([type=button])');
top13.after(
  group('🎯 Your pick', [$('#builder'), $('#legs'), $('#helper'), $('#addleg'), $('#rr')]),
  group('🏟️ Game and book', [$('#c-sport'), f.sport, field('Sportsbook', f.book), field('Date', f.placed), field('Type of bet', f.market)]),
  group('💵 Odds and stake', [field('Odds (American)', f.odds), field('Other odds format', convert), oddsChips, stakeChips, field('Stake $', f.stake), field('Total payout $', f.payout), $('#calc')]),
  group('⚙️ More: result, promo, notes', [$('#c-status'), f.status, f.promo, f.boost, f.promoval, f.bonus.parentElement, field('Category', f.category), field('Subcategory', f.subcategory), $('#saved-select')?.parentElement, f.querySelector('[aria-label="Confidence"]'), f.notes, f.post.parentElement], true));
const oldFill13 = fill; fill = d => { oldFill13(d); if (d.status && d.status !== 'Open' || d.notes || d.promo) f.querySelector('details.card13').open = true; };

/* Whiteboard front and center */
const oldHome13 = home;
home = () => {
  oldHome13();
  const notes = posts.filter(p => p.board === 'group').slice(0, 4);
  $('#home .hero').insertAdjacentHTML('afterend', `<div class="wb home-wb"><h2>📝 Group whiteboard</h2>${notes.map((p, i) => `<p style="color:${['#1b2a8a', '#c0182b', '#0a7a3d', '#111'][i % 4]}">• ${lines(p.body)} <small>${who(p.user_id)}</small></p>`).join('') || '<p>Blank board. Drop the first take!</p>'}<div class="write"><input id="qnote" maxlength="500" placeholder="Write on the board" aria-label="Write on the group board"><button id="qpost">✏️ Post</button></div><button data-go="Whiteboard">Open all boards →</button></div>`);
};
document.addEventListener('click', async e => {
  if (e.target.closest('#qpost')) {
    const body = $('#qnote').value.trim(); if (!body) return;
    const { error } = await sb.from('posts').insert({ body, board: 'group' });
    if (error) return say(error.message); load();
  }
});

/* Upgrade 14: position props, default builder, editable notes, podium and side feed */
const NFL_PROPS = {
  QB: ['passing yards', 'passing TDs', 'completions', 'pass attempts', 'interceptions thrown', 'longest completion', 'rushing yards', 'Anytime TD', 'First TD'],
  RB: ['rushing yards', 'rushing attempts', 'rushing + receiving yards', 'receptions', 'receiving yards', 'longest rush', 'Anytime TD', 'First TD'],
  WR: ['receiving yards', 'receptions', 'longest reception', 'rushing yards', 'Anytime TD', 'First TD'],
  K: ['field goals made', 'extra points made', 'total kicking points', 'longest field goal'],
  D: ['tackles + assists', 'sacks', 'interceptions', 'Anytime TD']
};
PROPS.NBA = ['points', 'rebounds', 'assists', '3-pointers made', 'points + rebounds + assists', 'points + rebounds', 'points + assists', 'rebounds + assists', 'steals', 'blocks', 'double-double'];
const propsFor = p => f.sport.value !== 'NFL' ? PROPS[f.sport.value] || [] : NFL_PROPS[{ FB: 'RB', TE: 'WR', PK: 'K' }[p?.[2]] || p?.[2]] || (UNIT[2].includes(p?.[2]) ? NFL_PROPS.D : PROPS.NFL);
const oldTypes = showTypes;
showTypes = () => {
  const v = $('#ps').value;
  if (!v.startsWith('p:')) return oldTypes();
  $('#pt').innerHTML = propsFor(sportData().players.find(p => p[0] === v.slice(2))).map(t => opt(t, t)).join(''); showLine();
};
$('#ps').onchange = showTypes;
const oldLine14 = showLine;
showLine = () => { oldLine14(); if ($('#pt').value === 'double-double') { $('#pl').hidden = $('#pd').hidden = true; paint(); } };
$('#pt').onchange = showLine;
const oldReset14 = reset; reset = () => { oldReset14(); if ($('#builder').open) openBuilder(); }; $('#clear').onclick = reset;

let editNote = null;
const INK = ['#1b2a8a', '#c0182b', '#0a7a3d', '#111111', '#7b2ccf'];
function note(p) {
  const ink = INK.includes(p.color) ? p.color : INK[hue(p.user_id) % 4], own = p.user_id === me.id;
  if (editNote === p.id && own) return `<div class="note" data-note="${p.id}"><textarea rows="3" maxlength="2000" aria-label="Edit note">${esc(p.body)}</textarea><div class="inks">${INK.map(c => `<button data-ink="${c}" class="${c === ink ? 'on' : ''}" style="background:${c}" aria-label="Marker color"></button>`).join('')}</div><button data-notesave="${p.id}">💾 Save</button><button data-notecancel="1">Cancel</button></div>`;
  return `<div class="note" style="color:${ink}"><p>${lines(p.body)}</p><footer>${ava(p.user_id)}${who(p.user_id)} · ${new Date(p.created_at).toLocaleDateString([], { month: 'short', day: 'numeric' })}${p.edited ? ' · edited' : ''}${own ? `<button data-noteedit="${p.id}">✏️ Edit</button><button data-unpost="${p.id}">🧽 Erase</button>` : ''}</footer></div>`;
}
const oldSocial14 = social;
social = () => {
  oldSocial14();
  const boards = [['group', '📣 Whole group'], ...crews.map(c => [String(c.id), '🤝 ' + c.name])];
  const all = [...boards.map(([k, n]) => [n, posts.filter(p => p.board === k)]), ...people.filter(p => inCrew(p.id)).map(p => [p.name + '’s board', posts.filter(x => !x.board && x.user_id === p.id)])];
  $('#posts').innerHTML = all.map(([n, l]) => `<div class="wb"><h2>${esc(n)} <small>${l.length} note${l.length === 1 ? '' : 's'}</small></h2><div class="notes">${l.map(note).join('') || '<p>Blank for now…</p>'}</div><button data-shareboard="1">📤 Share board</button></div>`).join('');
  side();
};
const standings = () => people.filter(p => inCrew(p.id)).map(p => ({ p, s: stats(bets.filter(b => b.user_id === p.id && inPeriod(b))) })).map(r => ({ ...r, u: r.s.net / (+r.p.unit || 10) })).sort((a, b) => b.u - a.u);
function podium() {
  const rows = standings();
  return `<div class="podium-card"><h2>🏆 Leaderboard <small>${period}</small></h2><div class="podium">${[1, 0, 2].map(i => rows[i] ? `<div class="p${i + 1}">${ava(rows[i].p.id)}<b>${esc(rows[i].p.name)}</b><span>${rows[i].u > 0 ? '+' : ''}${rows[i].u.toFixed(2)}u</span><i>${['🥇', '🥈', '🥉'][i]}<small>${rows[i].s.rec}</small></i></div>` : '<div></div>').join('')}</div>${rows.slice(3, 8).map((r, i) => `<p>${i + 4}. ${esc(r.p.name)} <b>${r.u.toFixed(2)}u</b></p>`).join('')}<button data-go="Leaderboard">Full rankings →</button></div>`;
}
document.body.insertAdjacentHTML('beforeend', '<button id="sidetab" hidden>👥 Feed</button>');
$('#app').insertAdjacentHTML('beforeend', '<aside id="side" aria-label="Group leaderboard and feed"></aside>');
function side() {
  const open = new Set([...document.querySelectorAll('#side details.feed[open]')].map(d => d.dataset.id));
  const feed = bets.filter(b => b.user_id !== me.id && inCrew(b.user_id)).sort((a, b) => b.id - a.id).slice(0, 12);
  $('#side').innerHTML = `<button id="sideclose">✕ Close</button>${podium()}<div class="feed-card"><h2><span class="dot"></span> Group feed</h2>${feed.map(b => `<details class="feed" data-id="${b.id}" ${open.has(String(b.id)) ? 'open' : ''}><summary>${ava(b.user_id)}<span><b>${who(b.user_id)}</b> ${esc(split(b.legs.split('\n')[0])[0])}${b.legs.includes('\n') ? ` +${b.legs.split('\n').length - 1}` : ''}<small>${b.odds > 0 ? '+' : ''}${b.odds} · ${ustr(b.stake, b.user_id)} · ${esc(b.status)}</small></span></summary>${card(b)}</details>`).join('') || '<p>No friends’ bets yet. Share your group code from the Leaderboard.</p>'}</div>`;
}
const oldHome14 = home;
home = () => {
  oldHome14();
  const notes = posts.filter(p => p.board === 'group').slice(0, 4), wb = $('#home .home-wb');
  wb.querySelectorAll(':scope > p').forEach(p => p.remove());
  wb.querySelector('h2').insertAdjacentHTML('afterend', `<div class="notes">${notes.map(note).join('') || '<p>Blank board. Drop the first take!</p>'}</div>`);
  $('#home .hero').insertAdjacentHTML('afterend', `<div class="home-podium">${podium()}</div>`);
};
const oldRender14 = render;
render = () => { oldRender14(); $('#sidetab').hidden = !me; };
$('#sidetab').onclick = () => $('#side').classList.add('show');
$('#out').addEventListener('click', () => { $('#sidetab').hidden = true; $('#side').classList.remove('show'); });
document.addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return;
  const d = t.dataset;
  if (t.id === 'sideclose' || d.go || d.match || d.edit) $('#side').classList.remove('show');
  if (d.noteedit) { editNote = +d.noteedit; render(); }
  if (d.notecancel) { editNote = null; render(); }
  if (d.ink) t.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === t));
  if (d.notesave) {
    const box = t.closest('.note'), body = box.querySelector('textarea').value.trim();
    if (!body) return say('A note can’t be empty. Use Erase to remove it.');
    const { error } = await sb.from('posts').update({ body, color: box.querySelector('.inks .on')?.dataset.ink || '', edited: true }).eq('id', d.notesave);
    if (error) return say('Run update9.sql in Supabase first: ' + error.message);
    editNote = null; load();
  }
});

/* Upgrade 15: one search bar, round robin and ladder tickets, calendar days, cleaner home */
const TD_TYPES = ['Anytime TD', 'First TD', '2+ TDs'], NO_LINE = t => t === 'Moneyline' || t === 'double-double' || TD_TYPES.includes(t);
const signed = o => (o > 0 ? '+' : '') + o;
function picker(box, cfg) {
  let sel = null, type = '', side = 'over';
  box.className = 'picker';
  box.innerHTML = `<div class="searchbar">🔍<input type="search" placeholder="${cfg.hint}" aria-label="${cfg.hint}"></div><div class="results"></div><div class="slip"></div>`;
  const input = box.querySelector('input'), results = box.querySelector('.results'), slip = box.querySelector('.slip');
  const data = () => rosterFile?.[cfg.sport()];
  const nextGame = abbr => (data()?.games || []).filter(g => (g[4] === abbr || g[5] === abbr) && new Date(g[1]) > Date.now() - 5 * 36e5).sort((a, b) => a[1].localeCompare(b[1]))[0];
  const abbrOf = team => { const g = (data()?.games || []).find(x => x[2] === team || x[3] === team); return g ? (g[2] === team ? g[4] : g[5]) : CLUB[cfg.sport() + team]?.[0] || team.slice(0, 3).toUpperCase(); };
  function search() {
    const q = norm(input.value.trim()), sport = cfg.sport(); sel = null; slip.innerHTML = '';
    if (q.length < 2) { results.innerHTML = state[sport] === 'loading' ? '<small>Loading names…</small>' : ''; return; }
    const players = (data()?.players || []).filter(p => norm(p[0]).includes(q)).sort((a, b) => (b[4] || 0) - (a[4] || 0)).slice(0, 8);
    const teams = cfg.playersOnly ? [] : (TEAMS[sport] || []).filter(t => norm(t).includes(q)).slice(0, 4);
    results.innerHTML = players.map(p => `<button type="button" data-p="${esc(p[0])}">${jersey(p[1], sport)}<span>${esc(p[0])}<small>${esc(p[1])} ${esc(p[2])}${p[4] ? ' · ★ starter' : ''}</small></span></button>`).join('') +
      teams.map(t => `<button type="button" data-team="${esc(t)}">${jersey(abbrOf(t), sport)}<span>${esc(t)}<small>Team bet</small></span></button>`).join('') +
      (cfg.typed ? `<button type="button" data-typed="1">✏️<span>Use “${esc(input.value.trim())}”<small>Add exactly as typed</small></span></button>` : '');
  }
  function show() {
    const sport = cfg.sport(), g = nextGame(sel.abbr), types = cfg.types(sel);
    if (!types.includes(type)) type = types[0];
    const chips = (attr, list, on) => `<div class="chips">${list.map(x => `<button type="button" data-${attr}="${x}" class="${x === on ? 'on' : ''}">${x}</button>`).join('')}</div>`;
    const lineless = NO_LINE(type);
    slip.innerHTML = `<div class="who">${jersey(sel.abbr, sport)}<span><b>${esc(sel.name)}</b><small>${g ? `${esc(g[4])} at ${esc(g[5])} · ${new Date(g[1]).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` : 'No game saved'}</small></span></div>${chips('type', types, type)}${lineless || type === 'Spread' || cfg.noSide ? '' : chips('side', ['over', 'under'], side)}
    <div class="addrow">${lineless || cfg.noSide ? '' : '<input class="pline" type="number" step="0.5" placeholder="Line" aria-label="Line">'}${cfg.noSide ? '' : '<input class="podds" placeholder="Odds (opt.)" aria-label="Odds">'}<button type="button" class="go" data-add="1">${cfg.button}</button></div>`;
  }
  input.addEventListener('focus', async () => { await loadSport(cfg.sport()); if (!sel) search(); });
  input.addEventListener('input', search);
  input.addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
  box.addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return; e.preventDefault();
    const d = t.dataset;
    if (d.p) { const p = data().players.find(x => x[0] === d.p); sel = { name: p[0], abbr: p[1], player: p }; }
    if (d.team) sel = { name: d.team, abbr: abbrOf(d.team) };
    if (d.p || d.team) { results.innerHTML = ''; type = ''; return show(); }
    if (d.typed) { cfg.add({ text: input.value.trim() }); input.value = ''; results.innerHTML = ''; return; }
    if (d.type) { type = d.type; return show(); }
    if (d.side) { side = d.side; return show(); }
    if (d.add) {
      const lineEl = slip.querySelector('.pline'), raw = slip.querySelector('.podds')?.value.trim(), line = lineEl ? lineEl.value : '';
      const odds = raw ? toAmerican(raw) : null;
      if (lineEl && line === '') return say('Enter the line.');
      if (raw && odds === null) return say('Check the odds, for example -110, 2.5 or 5/2.');
      const g = nextGame(sel.abbr), s = lineEl && type !== 'Spread' ? side : '';
      const text = type === 'Spread' ? `${sel.name} ${signed(+line)}` : s ? `${sel.name} ${type.toLowerCase() === 'team total' ? 'team total' : type} ${s} ${line}` : `${sel.name} ${type}`;
      const ok = cfg.add({ text, sport: cfg.sport(), game: g?.[0] || null, start: g?.[1] || null, subject: sel.name, playerId: sel.player?.[3] || null, team: sel.abbr, isPlayer: !!sel.player, type, side: s, line: line === '' ? null : +line, odds });
      if (ok !== false) { sel = null; slip.innerHTML = ''; input.value = ''; }
    }
  });
}
const typesFor = sel => sel.player ? propsFor(sel.player) : ['Moneyline', 'Spread', 'Team total'];
function addToSlip(p) {
  let box = [...$('#legs').children].find(el => !el.hidden && !el.value);
  if (!box) { if (!parlay()) f.elements.type.value = 'Parlay'; addLeg(); box = $('#legs').lastElementChild; }
  box.value = p.text + (p.odds ? ` @ ${signed(p.odds)}` : ''); showLegs();
  if (p.subject) {
    const picks = JSON.parse(f.picks.value || '[]'); picks.push(p); f.picks.value = JSON.stringify(picks);
    f.market.value = TD_TYPES.includes(p.type) ? (p.type === '2+ TDs' ? '2+ TDs' : p.type) : p.isPlayer ? 'Player prop' : p.type === 'Moneyline' ? 'Moneyline' : p.type === 'Spread' ? 'Spread / line' : 'Total (over/under)';
  }
  const all = legEls().filter(el => el.value).map(el => +split(el.value)[1]);
  if (all.length && all.every(Boolean) && f.elements.type.value !== 'Same game parlay') { f.odds.value = all.length === 1 ? all[0] : amer(all.reduce((a, o) => a * dec(o), 1)); payoutManuallyEdited = false; f.odds.dispatchEvent(new Event('input', { bubbles: true })); }
  preview(); say('Pick added.');
}
$('#builder').insertAdjacentHTML('beforebegin', '<div id="mainpick"></div>');
picker($('#mainpick'), { sport: () => f.sport.value, types: typesFor, add: addToSlip, hint: 'Search a player or team, or type any pick', button: 'Add pick', typed: true });

$('#mainpick').before($('#c-sport'));

/* TD Bar */
$('#td').insertAdjacentHTML('beforebegin', '<section class="tdfind"><h2>Find a TD scorer</h2><div id="tdpick"></div><div id="tdslip"></div></section>');
const tdLegs = () => legEls().map(el => split(el.value)[0]).filter(x => / TDs?$/.test(x));
function tdSlip() { const l = tdLegs(); $('#tdslip').innerHTML = l.length ? `${l.map(x => `<p>🏈 ${esc(x)}</p>`).join('')}<button class="go" data-finish="1">Finish ${l.length > 1 ? 'parlay' : 'bet'} →</button>` : ''; }
picker($('#tdpick'), { sport: () => 'NFL', types: () => TD_TYPES, playersOnly: true, hint: 'Search an NFL player', button: 'Add to TD slip', add: p => { f.sport.value = 'NFL'; addToSlip(p); tdSlip(); } });

/* Round robin: several sizes, live preview, one graded ticket */
$('#rr').insertAdjacentHTML('afterend', '<div id="rrbox"><b>Round robin</b><small>Pick one or more sizes. Every leg needs odds.</small><div class="chips" id="rrsizes"></div><p id="rrprev"></p></div>');
let sizes = new Set();
const rrLegs = () => legEls().map(el => el.value).filter(Boolean);
const rrList = () => [...sizes].sort().flatMap(k => combos(rrLegs(), k));
const ret = (c, stake, bonus) => { const d = c.reduce((a, l) => a * dec(+split(l)[1]), 1); return stake * (bonus ? d - 1 : d); };
function preview() {
  const legs = rrLegs(), on = f.elements.type.value === 'Parlay' && !editing && legs.length >= 3 && legs.length <= 8;
  $('#rrbox').hidden = !on; if (!on) sizes.clear();
  for (const k of sizes) if (k >= legs.length) sizes.delete(k);
  $('#rrsizes').innerHTML = on ? Array.from({ length: legs.length - 2 }, (_, i) => i + 2).map(k => `<button type="button" data-size="${k}" class="${sizes.has(k) ? 'on' : ''}">By ${k}s (${combos(legs, k).length})</button>`).join('') : '';
  const list = on ? rrList() : [], stake = +f.stake.value || 0, priced = legs.every(l => +split(l)[1]);
  $('#rrprev').innerHTML = !list.length ? '' : !priced ? 'Add odds to every leg to see returns.' : `<b>${list.length} parlays × $${stake.toFixed(2)} = $${(list.length * stake).toFixed(2)} total risk</b><br>Returns $${list.reduce((a, c) => a + ret(c, stake, f.bonus.checked), 0).toFixed(2)} if every leg hits. Stake is per parlay.`;
}
f.addEventListener('input', preview); f.addEventListener('change', preview);
const oldSubmit15 = f.onsubmit;
f.onsubmit = async e => {
  if (!sizes.size || f.elements.type.value !== 'Parlay') return oldSubmit15(e);
  e.preventDefault();
  const list = rrList(), stake = +f.stake.value, bonus = f.bonus.checked;
  if (!rrLegs().every(l => +split(l)[1]) || !(stake > 0) || !f.book.value) return say('A round robin needs a book, a stake and odds on every leg.');
  if (!confirm(`Save round robin: ${list.length} parlays, $${(list.length * stake).toFixed(2)} total?`)) return;
  const b = Object.fromEntries(['placed', 'book', 'sport', 'market', 'category', 'notes', 'picks'].map(n => [n, f[n].value]));
  const id = 'rr-' + crypto.randomUUID(), label = `Round robin by ${[...sizes].sort().join('s, ')}s`, stars = +f.elements.stars.value || null;
  const { error } = await sb.from('bets').insert(list.map(c => ({ ...b, subcategory: label, bonus, stars, ladder: id, type: 'Parlay', status: 'Open', stake, odds: amer(c.reduce((a, l) => a * dec(+split(l)[1]), 1)), payout: +ret(c, stake, bonus).toFixed(2), legs: c.join('\n') })));
  if (error) return say(error.message);
  sizes.clear(); reset(); tab = 'Home'; say('Round robin saved.'); load();
};
const rrGroup = id => bets.filter(b => b.ladder === id).sort((a, b) => a.id - b.id);
const oldCard15 = card;
card = b => {
  if (!b.ladder?.startsWith('rr-')) return oldCard15(b);
  const g = rrGroup(b.ladder), rep = g.find(x => x.status === 'Open') || g[0];
  if (rep.id !== b.id) return '';
  const own = b.user_id === me.id, legs = [...new Set(g.flatMap(x => x.legs.split('\n')))], res = Object.assign({}, ...g.map(x => x.legres || {}));
  const stake = g.reduce((a, x) => a + +x.stake, 0), back = g.reduce((a, x) => a + (x.status === 'Open' ? 0 : x.status === 'Lost' ? 0 : +x.payout), 0), live = g.filter(x => x.status === 'Open');
  return `<article class="bet rrt"><div class="top"><span>${ava(b.user_id)}${who(b.user_id)} · ${esc(b.book)}</span><span class="stamp">${live.length ? 'Live' : 'Final'}</span></div><small>${esc(b.subcategory)} · ${g.length} parlays · ${b.placed}</small>
  ${legs.map(l => { const [n, o] = split(l), v = res[n]; return `<div class="pick"><span>${{ W: '✅ ', L: '❌ ', V: '⚪ ' }[v] || ''}${esc(n)}</span><span>${esc(o)}</span></div>${own ? `<div>${[['W', 'Won'], ['L', 'Lost'], ['V', 'Void']].map(([k, t]) => `<button class="${v === k ? 'on' : ''}" data-rrmark="${k}" data-group="${b.ladder}" data-leg15="${esc(n)}">${t}</button>`).join('')}</div>` : ''}`; }).join('')}
  <div class="money"><span>Total risk<b>$${stake.toFixed(2)}</b></span><span>Returned<b>$${back.toFixed(2)}</b></span><span>Max now<b>$${(back + live.reduce((a, x) => a + +x.payout, 0)).toFixed(2)}</b></span></div>
  <details><summary>See all ${g.length} parlays</summary>${g.map(x => `<p><b>${esc(x.status)}</b> · ${signed(x.odds)} · $${x.payout}<br><small>${x.legs.split('\n').map(l => esc(split(l)[0])).join(' + ')}</small></p>`).join('')}</details></article>`;
};
async function gradeRR(group, leg, mark) {
  for (const b of rrGroup(group).filter(x => x.legs.split('\n').some(l => split(l)[0] === leg))) {
    const res = { ...b.legres }; if (res[leg] === mark) delete res[leg]; else res[leg] = mark;
    const legs = b.legs.split('\n'), marks = legs.map(l => res[split(l)[0]]), live = legs.filter((l, i) => marks[i] !== 'V');
    const status = marks.includes('L') ? 'Lost' : marks.every(Boolean) ? (marks.includes('W') ? 'Won' : 'Push') : 'Open';
    const { error } = await sb.from('bets').update({ legres: res, status, payout: +ret(live, +b.stake, b.bonus).toFixed(2) }).eq('id', b.id);
    if (error) { say(error.message); break; }
  }
  load();
}

/* Ladders: player search, N+ rungs, settle from the final stat */
$('#lf').closest('section').hidden = true;
$('#ladders').insertAdjacentHTML('beforebegin', `<section><h2>Build a ladder</h2><div class="grid"><select id="lsport" aria-label="Sport"><option>NFL</option><option>NBA</option></select><select id="lbook" aria-label="Sportsbook">${f.book.innerHTML}</select></div><div id="lpick"></div><div id="lrungs"></div></section>`);
let lad = null;
function drawRungs() {
  if (!lad) return $('#lrungs').innerHTML = '';
  $('#lrungs').innerHTML = `<h3>${esc(lad.subject)} · ${esc(lad.type)}</h3>${lad.rungs.map((r, i) => `<div class="rung" data-i="${i}">${['line:At least', 'odds:Odds', 'stake:Stake $'].map(x => { const [k, p] = x.split(':'); return `<input data-k="${k}" value="${r[k] ?? ''}" placeholder="${p}" aria-label="${p}" inputmode="${k === 'odds' ? 'text' : 'decimal'}">`; }).join('')}<button type="button" data-delrung="${i}" aria-label="Remove rung">✕</button></div>`).join('')}<button type="button" data-addrung="1">＋ Rung</button><p id="lprev"></p><button type="button" class="go" data-saveladder="1">Save ladder</button>`;
  ladPreview();
}
const rungData = () => lad.rungs.map(r => ({ line: +r.line, odds: toAmerican(r.odds || ''), stake: +r.stake })).filter(r => r.line > 0 && r.odds !== null && r.stake > 0).sort((a, b) => a.line - b.line);
function ladPreview() {
  const r = rungData(), risk = r.reduce((a, x) => a + x.stake, 0); let back = 0;
  $('#lprev').innerHTML = r.length ? `<b>Total risk $${risk.toFixed(2)}</b><br>` + r.map(x => { back += x.stake * dec(x.odds); return `${x.line}+ → net ${money(back - risk)}`; }).join('<br>') : 'Fill in each rung to see what you make at every level.';
}
picker($('#lpick'), { sport: () => $('#lsport').value, types: s => propsFor(s.player).filter(t => !NO_LINE(t)), playersOnly: true, noSide: true, hint: 'Search a player for your ladder', button: 'Start ladder', add: p => { lad = { ...p, rungs: [{}, {}, {}] }; drawRungs(); } });
$('#lrungs').addEventListener('input', e => { const row = e.target.closest('.rung'); if (row) { lad.rungs[row.dataset.i][e.target.dataset.k] = e.target.value; ladPreview(); } });
async function saveLadder() {
  const r = rungData(), book = $('#lbook').value;
  if (!book || book === 'Other' || r.length < 2 || r.length !== lad.rungs.length) return say('Choose a book and complete at least two rungs.');
  const id = crypto.randomUUID();
  const { error } = await sb.from('bets').insert(r.map(x => { const text = `${lad.subject} ${x.line}+ ${lad.type}`; return { placed: day(), book, sport: lad.sport, type: 'Straight', market: 'Player prop', legs: text, odds: x.odds, stake: x.stake, payout: +(x.stake * dec(x.odds)).toFixed(2), status: 'Open', ladder: id, picks: JSON.stringify([{ ...lad, rungs: undefined, text, side: 'over', line: x.line }]) }; }));
  if (error) return say(error.message);
  lad = null; drawRungs(); say('Ladder saved.'); load();
}
const lineOf = b => { try { const l = JSON.parse(b.picks)[0].line; if (l != null) return +l; } catch {} return parseFloat((b.legs.match(/(\d+(\.\d+)?)\+?(?!.*\d)/) || [])[1]); };
function ladderCards() {
  const g = {}; bets.filter(b => b.ladder && !b.ladder.startsWith('rr-') && b.user_id === me.id).forEach(b => (g[b.ladder] ||= []).push(b));
  $('#ladders').innerHTML = Object.entries(g).map(([id, r]) => {
    r.sort((a, b) => lineOf(a) - lineOf(b));
    const risk = r.reduce((a, b) => a + +b.stake, 0);
    return `<section class="ladder"><h2>🪜 ${esc(r[0].legs.replace(/ [\d.]+\+?/, ''))}</h2><small>${esc(r[0].book)} · ${r[0].placed} · $${risk.toFixed(2)} risked · net ${money(stats(r).net)}</small><ol>${r.slice().reverse().map(b => `<li class="${esc(b.status)}"><b>${lineOf(b)}+</b><span>${signed(b.odds)} · $${b.stake} → $${b.payout}</span><em>${esc(b.status)}</em></li>`).join('')}</ol><div class="addrow"><input type="number" step="0.5" placeholder="Final stat" aria-label="Final stat"><button data-settle="${id}">Settle all rungs</button><button data-dnp="${id}">Didn’t play</button></div></section>`;
  }).join('') || '<p>No ladders yet.</p>';
}
async function settleLadder(id, value) {
  for (const b of bets.filter(x => x.ladder === id)) {
    const { error } = await sb.from('bets').update({ status: value === null ? 'Push' : value >= lineOf(b) ? 'Won' : 'Lost' }).eq('id', b.id);
    if (error) { say(error.message); break; }
  }
  load();
}

/* Calendar day details */
let dayPick = null;
const oldSocial15 = social;
social = () => {
  oldSocial15(); ladderCards(); tdSlip();
  $('#daybox')?.remove();
  if (dayPick) {
    const list = bets.filter(b => b.user_id === me.id && b.placed === dayPick), s = stats(list);
    $('#cal .cal').insertAdjacentHTML('afterend', `<div id="daybox"><h3>${new Date(dayPick + 'T12:00').toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })}</h3><p>${list.length} bet${list.length === 1 ? '' : 's'} · ${s.rec} · <span class="${cls(s.net)}">${money(s.net)}</span></p>${list.map(card).join('') || '<p>Nothing placed this day.</p>'}<button data-closeday="1">Close day</button></div>`);
    document.querySelector(`[data-day="${dayPick}"]`)?.classList.add('sel');
  }
};

/* Clear section headings on Home */
const oldHome15 = home;
home = () => {
  oldHome15();
  const head = (sel, text) => $('#home ' + sel)?.insertAdjacentHTML('beforebegin', `<h4 class="zone">${text}</h4>`);
  head('.tiles', 'Your numbers'); head('.home-wb', 'Whiteboard'); head('.home-podium', 'Standings');
  for (const h of document.querySelectorAll('#home > h2')) { h.className = 'zone'; }
  const rankBox = [...document.querySelectorAll('#home > section')].find(x => x.textContent.includes(' points'));
  if (rankBox && mode === 'me') {
    rankBox.insertAdjacentHTML('afterend', '<h4 class="zone">Earlier and still open</h4>');
    for (let n = rankBox.nextElementSibling.nextElementSibling, next; n; n = next) { next = n.nextElementSibling; if (n.matches('article') && n.textContent.includes(day())) n.remove(); }
  }
};
document.addEventListener('click', e => {
  const day15 = e.target.closest('[data-day]'); if (day15) { dayPick = day15.dataset.day; render(); $('#daybox')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
  const t = e.target.closest('button'); if (!t) return;
  const d = t.dataset;
  if (d.closeday) { dayPick = null; render(); }
  if (d.size) { const k = +d.size; sizes.has(k) ? sizes.delete(k) : sizes.add(k); preview(); }
  if (d.rrmark) gradeRR(d.group, d.leg15, d.rrmark);
  if (d.finish) { tab = 'Add bet'; render(); scrollTo(0, 0); }
  if (d.addrung) { lad.rungs.push({}); drawRungs(); }
  if (d.delrung) { lad.rungs.splice(+d.delrung, 1); drawRungs(); }
  if (d.saveladder) saveLadder();
  if (d.settle) { const v = t.parentElement.querySelector('input').value; if (v === '') return say('Enter the final stat.'); settleLadder(d.settle, +v); }
  if (d.dnp && confirm('Mark every rung as a push?')) settleLadder(d.dnp, null);
});
$('#clear').addEventListener('click', () => { sizes.clear(); preview(); });
preview();

/* Upgrade 16: research wheel and pick slip */
const CATS = {
  NFL: [['passing yards', ['passingYards'], 'QB'], ['passing TDs', ['passingTouchdowns'], 'QB'], ['completions', ['completions'], 'QB'], ['pass attempts', ['passingAttempts'], 'QB'], ['interceptions thrown', ['interceptions'], 'QB'], ['rushing yards', ['rushingYards'], 'QB RB WR'], ['rushing attempts', ['rushingAttempts'], 'RB'], ['receiving yards', ['receivingYards'], 'WR TE RB'], ['receptions', ['receptions'], 'WR TE RB'], ['Anytime TD', ['rushingTouchdowns', 'receivingTouchdowns'], 'QB RB WR TE'], ['field goals made', ['fieldGoalsMade'], 'PK K'], ['extra points made', ['extraPointsMade'], 'PK K'], ['total kicking points', ['totalKickingPoints'], 'PK K'], ['tackles + assists', ['totalTackles'], 'LB DE CB S'], ['sacks', ['sacks'], 'LB DE']],
  NBA: [['points', ['points']], ['rebounds', ['totalRebounds', 'rebounds']], ['assists', ['assists']], ['3-pointers made', ['threePointFieldGoalsMade']], ['points + rebounds + assists', ['points', 'totalRebounds', 'assists']], ['points + rebounds', ['points', 'totalRebounds']], ['points + assists', ['points', 'assists']], ['steals', ['steals']], ['blocks', ['blocks']]]
};
const R = { sport: 'NFL', date: '', game: '', cat: '', span: 10, side: 'over', lines: {} };
let research = null, researchError = '', views = {};
const localDay = d => new Date(d).toLocaleDateString('en-CA');
$('#app').insertAdjacentHTML('afterbegin', '<div data-tab="Research" hidden><div id="research"></div></div>');
$('#nav').after(document.querySelector('[data-tab="Research"]'));
TABS.push('Research');
async function openResearch() {
  await loadSport(R.sport);
  if (!research) try { research = await getJson('/research.json'); researchError = ''; } catch { researchError = 'No research data yet. In GitHub, run the “Update research” workflow.'; }
  drawResearch();
}
function values(log, keys) {
  if (!keys.some(k => k in log[2])) return null;
  return keys.reduce((a, k) => a + (log[2][k] || 0), 0);
}
// Estimate: half recency-weighted average, half median of up to 12 games, set to a .5 line
function estimate(v) {
  const w = v.map((x, i) => .85 ** i), avg = v.reduce((a, x, i) => a + x * w[i], 0) / w.reduce((a, b) => a + b, 0);
  const s = [...v].sort((a, b) => a - b), m = (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2;
  return Math.floor((avg + m) / 2) + .5;
}
function drawResearch() {
  const box = $('#research'), games = (rosterFile?.[R.sport]?.games || []).slice().sort((a, b) => a[1].localeCompare(b[1]));
  const dates = [...new Set(games.map(g => localDay(g[1])))].filter(d => d >= day());
  if (!dates.includes(R.date)) R.date = dates[0] || '';
  const todays = games.filter(g => localDay(g[1]) === R.date);
  if (!todays.some(g => g[0] === R.game)) R.game = todays[0]?.[0] || '';
  const cats = CATS[R.sport];
  if (!cats.some(c => c[0] === R.cat)) R.cat = cats[0][0];
  const game = todays.find(g => g[0] === R.game), [, keys, pos] = cats.find(c => c[0] === R.cat), td = R.cat === 'Anytime TD';
  views = {};
  const cards = !game ? [] : rosterFile[R.sport].players.filter(p => (p[1] === game[4] || p[1] === game[5]) && (!pos || pos.split(' ').includes(p[2]))).map(p => {
    const all = (research?.[R.sport]?.[p[3]] || []).filter(l => new Date(l[0]) < new Date(game[1]) && values(l, keys) !== null), logs = all.slice(0, R.span);
    return { p, logs, v: logs.map(l => values(l, keys)), est: all.length ? estimate(all.map(l => values(l, keys))) : 0 };
  }).filter(c => c.v.length).sort((a, b) => (b.p[4] || 0) - (a.p[4] || 0) || b.v.reduce((x, y) => x + y, 0) / b.v.length - a.v.reduce((x, y) => x + y, 0) / a.v.length);
  const chips = (attr, list, on) => `<div class="rchips">${list.map(([v, label]) => `<button data-r="${attr}" data-v="${esc(v)}" class="${String(v) === String(on) ? 'on' : ''}">${label}</button>`).join('')}</div>`;
  const wheel = cards.map(({ p, logs, v, est }) => {
    const id = p[3] + R.cat, sorted = [...v].sort((a, b) => a - b), line = td ? .5 : R.lines[id] ?? est;
    const hits = v.filter(x => R.side === 'over' || td ? x > line : x < line).length, pct = Math.round(100 * hits / v.length), avg = v.reduce((a, b) => a + b, 0) / v.length, top = Math.max(line, ...v, 1);
    views[id] = { p, game, line, note: `L${v.length}: ${hits}/${v.length}, avg ${avg.toFixed(1)} (vs ${p[1] === game[4] ? game[5] : game[4]} ${new Date(game[1]).toLocaleDateString([], { month: 'short', day: 'numeric' })})` };
    return `<article class="pcard" data-id="${id}"><header style="background:linear-gradient(135deg,${color(p[1], R.sport)},#10131c)">${jersey(p[1], R.sport)}<div><b>${esc(p[0])}</b><small>${esc(p[2])}${p[4] ? ' · ★ starter' : ''} · ${p[1] === game[4] ? '@ ' + esc(game[5]) : 'vs ' + esc(game[4])}</small></div><span class="ring ${pct >= 60 ? 'hot' : pct <= 40 ? 'cold' : ''}">${pct}%</span></header>
    <div class="stats"><span>Average<b>${avg.toFixed(1)}</b></span><span>High<b>${sorted.at(-1)}</b></span><span>Low<b>${sorted[0]}</b></span><span>Hit<b>${hits}/${v.length}</b></span></div>
    <div class="bars"><u style="bottom:${18 + 100 * line / top}px"></u>${v.map((x, i) => `<div><em>${x}</em><i class="${R.side === 'over' || td ? (x > line ? 'y' : 'n') : (x < line ? 'y' : 'n')}" style="height:${Math.max(3, 100 * x / top)}px"></i><small>${esc(logs[i][1])}</small></div>`).reverse().join('')}</div>
    ${td ? '<p class="linebar">To score a touchdown</p>' : `<div class="linebar"><button data-step="-1" aria-label="Lower line">−</button><span>${R.side} <b>${line}</b><small style="display:block;font-size:11px;opacity:.6;text-align:center">${R.lines[id] === undefined ? 'estimated line' : 'your line'}</small></span><button data-step="1" aria-label="Raise line">＋</button></div>`}
    <div class="acts16"><button data-act="bet">Add to bet</button><button data-act="slip" class="neon">＋ SGP</button><button data-act="board">📝 Board</button></div></article>`;
  }).join('');
  const scroll = $('.wheel')?.scrollLeft || 0;
  box.innerHTML = `<div class="rpanel"><h2>🔬 Research</h2>${chips('sport', [['NFL', '🏈 NFL'], ['NBA', '🏀 NBA']], R.sport)}${chips('date', dates.map(d => [d, new Date(d + 'T12:00').toLocaleDateString([], { weekday: 'short', month: 'numeric', day: 'numeric' })]), R.date)}${chips('game', todays.map(g => [g[0], `${esc(g[4])} @ ${esc(g[5])}<small>${new Date(g[1]).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</small>`]), R.game)}${chips('cat', cats.map(c => [c[0], c[0]]), R.cat)}${chips('span', [[5, 'Last 5'], [10, 'Last 10']], R.span)}${td ? '' : chips('side', [['over', 'Over'], ['under', 'Under']], R.side)}
  ${researchError ? `<p>${researchError}</p>` : !game ? '<p>No upcoming games saved. Run “Update rosters” in GitHub.</p>' : !cards.length ? '<p>No game logs for this category in this game.</p>' : `<div class="wheel">${wheel}</div><div class="arrows"><button data-spin="-1" aria-label="Previous player">‹</button><small>${cards.length} players · swipe</small><button data-spin="1" aria-label="Next player">›</button></div>`}</div>`;
  const w = $('.wheel'); if (w) { w.scrollLeft = scroll; w.onscroll = focusCard; focusCard(); }
}
function focusCard() {
  const w = $('.wheel'), mid = w.getBoundingClientRect().left + w.clientWidth / 2;
  for (const c of w.children) { const r = c.getBoundingClientRect(); c.classList.toggle('mid', Math.abs(r.left + r.width / 2 - mid) < r.width / 2 + 6); }
}
const pickOf = id => {
  const { p, game, line, note } = views[id], td = R.cat === 'Anytime TD';
  return { id: `${game[0]}-${id}-${R.side}-${line}`, note: '', stats: note, on: true, odds: '', pick: { text: td ? `${p[0]} Anytime TD` : `${p[0]} ${R.cat} ${R.side} ${line}`, sport: R.sport, game: game[0], start: game[1], subject: p[0], playerId: p[3], team: p[1], isPlayer: true, type: R.cat, side: td ? '' : R.side, line: td ? null : line, odds: null } };
};
/* Slip kept on this device */
const slipKey = () => 'slip16-' + me.id;
const getSlip = () => { try { return JSON.parse(localStorage.getItem(slipKey())) || []; } catch { return []; } };
const putSlip = s => { try { localStorage.setItem(slipKey(), JSON.stringify(s)); } catch { say('This browser can’t save the slip.'); } };
document.body.insertAdjacentHTML('beforeend', '<button id="sliptab" hidden></button><aside id="slip16" aria-label="Pick slip"></aside>');
function drawSlip() {
  if (!me) { $('#sliptab').hidden = true; return $('#slip16').classList.remove('show'); }
  const s = getSlip(), on = s.filter(x => x.on), same = new Set(on.map(x => x.pick.game)).size === 1;
  $('#sliptab').hidden = false; $('#sliptab').textContent = `🧾 Picks ${s.length}`;
  $('#slip16').innerHTML = `<div class="shead"><h2>Your picks</h2><button data-slip="close">✕</button></div>${s.map((x, i) => `<div class="sitem"><label><input type="checkbox" data-sel="${i}" ${x.on ? 'checked' : ''}><b>${esc(x.pick.text)}</b></label><small>${esc(x.stats)}</small><textarea rows="2" data-note16="${i}" placeholder="Your notes" aria-label="Notes">${esc(x.note)}</textarea><div><input data-odds="${i}" value="${esc(x.odds)}" placeholder="Odds (opt.)" aria-label="Odds"><button data-slip="remove" data-i="${i}">Remove</button></div></div>`).join('') || '<p>Tap ＋ SGP on a research card to collect picks.</p>'}
  ${on.length ? `<button class="neon big16" data-slip="build">Build ${on.length === 1 ? 'straight bet' : same ? 'same game parlay' : 'parlay'} (${on.length}) →</button><button data-slip="post">📝 Post to whiteboard</button>` : ''}`;
}
function toForm(items) {
  reset(); f.sport.value = items[0].pick.sport;
  f.elements.type.value = items.length === 1 ? 'Straight' : new Set(items.map(x => x.pick.game)).size === 1 ? 'Same game parlay' : 'Parlay';
  setLegs(['']);
  items.forEach(x => { const o = toAmerican(x.odds || ''); addToSlip({ ...x.pick, odds: o }); });
  f.notes.value = items.filter(x => x.note).map(x => `${x.pick.subject}: ${x.note}`).join('\n');
  tab = 'Add bet'; render(); scrollTo(0, 0); say('Added to your bet. Enter the book, odds and stake.');
}
async function toBoard(items) {
  for (const x of items) {
    const { error } = await sb.from('posts').insert({ body: `${x.pick.text}${x.odds ? ' (' + x.odds + ')' : ''}\n${x.stats}${x.note ? '\n' + x.note : ''}`.slice(0, 2000), board: 'group' });
    if (error) return say(error.message);
  }
  say('Posted to the group whiteboard.'); load();
}
const oldRender16 = render;
let lastTab = '';
render = () => { oldRender16(); drawSlip(); if (tab === 'Research' && lastTab !== tab) openResearch(); lastTab = tab; };
$('#out').addEventListener('click', () => { $('#sliptab').hidden = true; $('#slip16').classList.remove('show'); });
$('#sliptab').onclick = () => { drawSlip(); $('#slip16').classList.add('show'); };
$('#slip16').addEventListener('input', e => {
  const s = getSlip(), d = e.target.dataset, i = d.sel ?? d.note16 ?? d.odds; if (i === undefined) return;
  if (d.sel !== undefined) s[i].on = e.target.checked; else if (d.note16 !== undefined) s[i].note = e.target.value; else s[i].odds = e.target.value;
  putSlip(s); if (d.sel !== undefined) drawSlip();
});
document.addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return;
  const d = t.dataset, id = t.closest('.pcard')?.dataset.id;
  if (d.r) { R[d.r] = d.r === 'span' ? +d.v : d.v; if (d.r === 'sport') await openResearch(); else drawResearch(); }
  if (d.step) { R.lines[id] = Math.max(.5, views[id].line + +d.step); drawResearch(); }
  if (d.spin) { const w = $('.wheel'); w.scrollBy({ left: +d.spin * (w.firstElementChild.offsetWidth + 14), behavior: 'smooth' }); }
  if (d.act === 'bet') { const x = pickOf(id); if (editing || !legEls().some(el => el.value)) { toForm([x]); } else { f.sport.value = x.pick.sport; addToSlip(x.pick); tab = 'Add bet'; render(); } }
  if (d.act === 'slip') { const x = pickOf(id), s = getSlip(); if (!s.some(y => y.id === x.id)) { s.push(x); putSlip(s); } drawSlip(); say('Added to your picks.'); }
  if (d.act === 'board') toBoard([pickOf(id)]);
  if (d.slip === 'close') $('#slip16').classList.remove('show');
  if (d.slip === 'remove') { const s = getSlip(); s.splice(+d.i, 1); putSlip(s); drawSlip(); }
  if (d.slip === 'build') { $('#slip16').classList.remove('show'); toForm(getSlip().filter(x => x.on)); }
  if (d.slip === 'post') toBoard(getSlip().filter(x => x.on));
});
const oldCard16 = card;
card = b => {
  let when = '';
  try { const starts = [...new Set(JSON.parse(b.picks).map(p => p.start).filter(Boolean).map(s => new Date(s).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })))]; when = starts.length ? `<span class="chip">📅 Game ${starts.join(', ')}</span>` : ''; } catch {}
  return oldCard16(b).replace('<div class="perf"></div>', `${when}<div class="perf"></div>`);
};

/* Upgrade 17: matchup rankings by position */
const MCOLS = {
  NFL: { QB: [['passingYards', 'Pass yds'], ['completions', 'Comp'], ['passingAttempts', 'Att'], ['passingTouchdowns', 'Pass TD'], ['interceptions', 'INT'], ['rushingYards', 'Rush yds']], RB: [['rushingYards', 'Rush yds'], ['rushingAttempts', 'Rush att'], ['rushingTouchdowns', 'Rush TD'], ['receptions', 'Rec'], ['receivingYards', 'Rec yds'], ['receivingTargets', 'Tgt']], WR: [['receivingYards', 'Rec yds'], ['receptions', 'Rec'], ['receivingTargets', 'Tgt'], ['receivingTouchdowns', 'Rec TD'], ['rushingYards', 'Rush yds']], TE: [['receivingYards', 'Rec yds'], ['receptions', 'Rec'], ['receivingTargets', 'Tgt'], ['receivingTouchdowns', 'Rec TD']], K: [['fieldGoalsMade', 'FG'], ['extraPointsMade', 'XP'], ['totalKickingPoints', 'Points']] },
  NBA: Object.fromEntries(['G', 'F', 'C'].map(p => [p, [['points', 'Pts'], ['rebounds', 'Reb'], ['assists', 'Ast'], ['threePointFieldGoalsMade', '3PM'], ['steals', 'Stl'], ['blocks', 'Blk']]]))
};
const M = { pos: '', team: '', stat: '' };
let matchups = null, matchupsAsked = false;
$('#research').insertAdjacentHTML('afterend', '<div id="matchups"></div>');
const ordinal = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const upcoming = () => (rosterFile?.[R.sport]?.games || []).find(g => g[0] === R.game);
const playedBefore = () => { const g = upcoming(); return (matchups?.[R.sport] || []).filter(x => !g || new Date(x[1]) < new Date(g[1])); };
function ranks(rows, pos, stat) {
  const by = {};
  rows.forEach(r => (by[r[2]] ||= []).push(r[4][pos]?.[stat] || 0));
  return Object.entries(by).map(([team, v]) => ({ team, avg: v.reduce((a, b) => a + b, 0) / v.length, games: v.length })).sort((a, b) => b.avg - a.avg);
}
function drawMatchups() {
  const box = $('#matchups');
  if (!matchups) return box.innerHTML = matchupsAsked ? '<section><h2>Matchup rankings</h2><p>No data yet. Run “Update matchups” in GitHub.</p></section>' : '';
  const cols = MCOLS[R.sport], rows = playedBefore(), g = upcoming();
  if (!cols[M.pos]) M.pos = Object.keys(cols)[R.sport === 'NFL' ? 2 : 0];
  if (!cols[M.pos].some(c => c[0] === M.stat)) M.stat = cols[M.pos][0][0];
  const teams = [...new Set(rows.map(r => r[2]))].sort();
  if (!teams.includes(M.team)) M.team = g && teams.includes(g[5]) ? g[5] : teams[0] || '';
  const list = rows.filter(r => r[2] === M.team), rank = ranks(rows, M.pos, M.stat);
  const select = (key, options) => `<select data-m="${key}" aria-label="${key}">${options.map(([v, l]) => `<option value="${esc(v)}" ${v === M[key] ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const cells = s => cols[M.pos].map(c => `<td>${+(s?.[c[0]] || 0).toFixed(1)}`).join('');
  const average = Object.fromEntries(cols[M.pos].map(([k]) => [k, list.reduce((a, r) => a + (r[4][M.pos]?.[k] || 0), 0) / (list.length || 1)]));
  const place = rank.findIndex(x => x.team === M.team) + 1;
  box.innerHTML = `<section class="mtable"><h2>🛡️ Allowed to ${M.pos}s</h2><div class="grid">${select('pos', Object.keys(cols).map(p => [p, p]))}${select('team', teams.map(t => [t, 'vs ' + t]))}${select('stat', cols[M.pos].map(c => [c[0], 'Rank by ' + c[1]]))}</div>
  <p><b>${esc(M.team)}</b> allows the <b>${ordinal(place)} most</b> of ${rank.length} teams. 1st is the softest matchup.</p>
  <div class="scroll"><table><tr><th>${R.sport === 'NFL' ? 'Week' : 'Date'}<th>Opponent${cols[M.pos].map(c => `<th>${c[1]}`).join('')}</tr>${list.map(r => `<tr><td>${R.sport === 'NFL' ? r[0] : new Date(r[1]).toLocaleDateString([], { month: 'numeric', day: 'numeric' })}<td>${esc(r[3])} ${M.pos}${cells(r[4][M.pos])}`).join('')}<tr class="avg"><td><td>Average${cells(average)}</table></div>
  <details><summary>All teams ranked</summary>${rank.map((x, i) => `<button data-mteam="${esc(x.team)}" class="${x.team === M.team ? 'on' : ''}">${i + 1}. ${esc(x.team)} <b>${x.avg.toFixed(1)}</b></button>`).join('')}</details></section>`;
}
const CATPOS = { 'passing yards': 'QB', 'passing TDs': 'QB', completions: 'QB', 'pass attempts': 'QB', 'interceptions thrown': 'QB' };
function matchupTags() {
  const g = upcoming(), keys = CATS[R.sport].find(c => c[0] === R.cat)?.[1];
  if (!g || !matchups || !keys) return;
  const rows = playedBefore();
  for (const el of document.querySelectorAll('.pcard')) {
    const v = views[el.dataset.id]; if (!v) continue;
    const raw = { FB: 'RB', PK: 'K', PG: 'G', SG: 'G', SF: 'F', PF: 'F' }[v.p[2]] || v.p[2];
    if (!MCOLS[R.sport][raw] || keys.length > 1) continue;
    const key = keys[0] === 'totalRebounds' ? 'rebounds' : keys[0], opp = v.p[1] === g[4] ? g[5] : g[4], rank = ranks(rows, raw, key), at = rank.findIndex(x => x.team === opp);
    if (at >= 0 && rank[0].avg > 0) el.querySelector('.stats').insertAdjacentHTML('beforebegin', `<p class="mtag ${at < rank.length / 3 ? 'soft' : at >= rank.length * 2 / 3 ? 'tough' : ''}">${esc(opp)}: ${ordinal(at + 1)} most to ${raw}s (${rank[at].avg.toFixed(1)}/game)</p>`);
  }
}
const oldDraw17 = drawResearch;
drawResearch = () => {
  oldDraw17();
  if (CATPOS[R.cat] && M.cat !== R.cat) M.pos = CATPOS[R.cat];
  if (M.game !== R.game || M.sport !== R.sport) M.team = '';
  Object.assign(M, { game: R.game, sport: R.sport, cat: R.cat });
  matchupTags(); drawMatchups(); focusCard17();
};
const focusCard17 = () => $('.wheel') && focusCard();
const oldOpen17 = openResearch;
openResearch = async () => {
  if (!matchups) try { matchups = await getJson('/matchups.json'); } catch {}
  matchupsAsked = true;
  await oldOpen17();
};
$('#matchups').addEventListener('change', e => { const k = e.target.dataset.m; if (k) { M[k] = e.target.value; drawMatchups(); } });
$('#matchups').addEventListener('click', e => { const t = e.target.closest('[data-mteam]'); if (t) { M.team = t.dataset.mteam; drawMatchups(); } });

/* Upgrade 18: full stat lines, research factors, injuries, gametime weather */
for (const [c, pos] of [['rushing yards', 'QB RB WR TE'], ['rushing attempts', 'QB RB WR'], ['receiving yards', 'WR TE RB'], ['receptions', 'WR TE RB']]) { const x = CATS.NFL.find(y => y[0] === c); if (x) x[2] = pos; }
CATS.NFL.splice(8, 0, ['rushing + receiving yards', ['rushingYards', 'receivingYards'], 'RB WR TE']);
const rush = [['rushingAttempts', 'Rush att'], ['rushingYards', 'Rush yds'], ['rushingTouchdowns', 'Rush TD']], rec = [['receivingTargets', 'Tgt'], ['receptions', 'Rec'], ['receivingYards', 'Rec yds'], ['receivingTouchdowns', 'Rec TD']];
Object.assign(MCOLS.NFL, { QB: [['passingYards', 'Pass yds'], ['completions', 'Comp'], ['passingAttempts', 'Att'], ['passingTouchdowns', 'Pass TD'], ['interceptions', 'INT'], ...rush], RB: [...rush, ...rec], WR: [...rec, ...rush], TE: [...rec, ...rush] });
const LINE_STATS = p => R.sport === 'NBA' ? [['points', 'Points'], ['totalRebounds', 'Rebounds'], ['assists', 'Assists'], ['threePointFieldGoalsMade', '3PM'], ['steals', 'Steals'], ['blocks', 'Blocks'], ['minutes', 'Minutes']]
  : p === 'QB' ? MCOLS.NFL.QB : ['RB', 'FB', 'WR', 'TE'].includes(p) ? MCOLS.NFL[p === 'FB' ? 'RB' : p] : MCOLS.NFL.K;
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
function extras18() {
  const g = upcoming(), keys = CATS[R.sport].find(c => c[0] === R.cat)?.[1];
  if (!g || !keys) return;
  for (const el of document.querySelectorAll('.pcard')) {
    const v = views[el.dataset.id]; if (!v) continue;
    const logs = (research?.[R.sport]?.[v.p[3]] || []).filter(l => new Date(l[0]) < new Date(g[1])), vals = logs.map(l => values(l, keys)).filter(x => x !== null);
    const opp = v.p[1] === g[4] ? g[5] : g[4], hurt = research?.[R.sport + '_injuries']?.[v.p[0]];
    const rest = logs.length ? Math.round((new Date(g[1]) - new Date(logs[0][0])) / 864e5) : null, last3 = mean(vals.slice(0, 3)), all = mean(vals), vs = logs.filter(l => l[1] === opp).map(l => values(l, keys));
    const over = x => R.side === 'under' && R.cat !== 'Anytime TD' ? x < v.line : x > v.line, miss = vals.findIndex(x => !over(x)), streak = miss < 0 ? vals.length : miss;
    const facts = [hurt ? `🚑 ${esc(hurt)}` : '', `${last3 > all * 1.1 ? '📈 Trending up' : last3 < all * .9 ? '📉 Trending down' : '➖ Steady'}: L3 ${last3.toFixed(1)}`, rest !== null ? `😴 ${rest > 30 ? '30+' : rest} days since last game` : '', vs.length ? `🆚 ${esc(opp)} this season: ${vs.join(', ')}` : '', streak > 1 ? `🔥 ${streak} straight hits` : ''].filter(Boolean);
    const rows = LINE_STATS(v.p[2]).filter(([k]) => logs.some(l => k in l[2])).map(([k, label]) => { const a = logs.map(l => l[2][k] || 0); return `<tr><td>${label}<td>${mean(a.slice(0, 5)).toFixed(1)}<td>${mean(a.slice(0, 10)).toFixed(1)}<td>${mean(a).toFixed(1)}`; }).join('');
    el.querySelector('.acts16').insertAdjacentHTML('beforebegin', `<div class="facts">${facts.map(x => `<span>${x}</span>`).join('')}</div><table class="avgs"><tr><th>Averages<th>L5<th>L10<th>All ${logs.length}</tr>${rows}</table>`);
  }
}
/* Weather: Open-Meteo forecast at the home stadium, around kickoff */
const SPOTS = Object.fromEntries('ARI,33.528,-112.263,1 ATL,33.755,-84.401,1 BAL,39.278,-76.623 BUF,42.774,-78.787 CAR,35.226,-80.853 CHI,41.862,-87.617 CIN,39.095,-84.516 CLE,41.506,-81.699 DAL,32.747,-97.093,1 DEN,39.744,-105.02 DET,42.34,-83.046,1 GB,44.501,-88.062 HOU,29.685,-95.411,1 IND,39.76,-86.164,1 JAX,30.324,-81.638 KC,39.049,-94.484 LV,36.091,-115.184,1 LAC,33.953,-118.339,1 LAR,33.953,-118.339,1 MIA,25.958,-80.239 MIN,44.974,-93.258,1 NE,42.091,-71.264 NO,29.951,-90.081,1 NYG,40.814,-74.074 NYJ,40.814,-74.074 PHI,39.901,-75.168 PIT,40.447,-80.016 SF,37.403,-121.97 SEA,47.595,-122.332 TB,27.976,-82.503 TEN,36.166,-86.771 WSH,38.908,-76.864'.split(' ').map(x => { const [k, ...v] = x.split(','); return [k, v.map(Number)]; }));
const wx = {};
const sky = c => c >= 95 ? '⛈️' : c >= 71 && c <= 86 && !(c >= 80 && c <= 82) ? '❄️' : c >= 51 ? '🌧️' : c >= 45 ? '🌫️' : c >= 2 ? '⛅' : '☀️';
async function weather() {
  const g = upcoming(), box = $('#wx'); if (!g || !box) return;
  const spot = SPOTS[g[5]];
  if (R.sport !== 'NFL' || spot?.[2]) return box.innerHTML = `<div class="wxhead">🏟️ ${R.sport === 'NFL' ? 'Dome or covered stadium' : 'Indoor arena'}: weather shouldn’t be a factor.</div>`;
  if (!spot) return;
  try {
    wx[g[5]] ||= getJson(`https://api.open-meteo.com/v1/forecast?latitude=${spot[0]}&longitude=${spot[1]}&hourly=temperature_2m,precipitation_probability,wind_speed_10m,wind_gusts_10m,wind_direction_10m,weather_code&temperature_unit=fahrenheit&wind_speed_unit=mph&forecast_days=16&timezone=UTC`);
    const h = (await wx[g[5]]).hourly, start = h.time.indexOf(new Date(g[1]).toISOString().slice(0, 13) + ':00');
    if (upcoming()?.[0] !== g[0] || !$('#wx')) return;
    if (start < 0) return $('#wx').innerHTML = '<div class="wxhead">Forecast not available for this date yet.</div>';
    const hours = [0, 1, 2, 3].map(n => start + n).filter(i => i < h.time.length), most = k => Math.max(...hours.map(i => h[k][i] ?? 0));
    const wind = most('wind_speed_10m'), wet = most('precipitation_probability'), cold = h.temperature_2m[start];
    const level = wind >= 20 || (wet >= 60 && wind >= 12) ? ['bad', 'High impact: passing and kicking may suffer'] : wind >= 13 || wet >= 50 || cold <= 25 ? ['mid', 'Some impact: watch deep passes and long kicks'] : ['good', 'Low impact'];
    $('#wx').innerHTML = `<div class="wxhead ${level[0]}">${sky(h.weather_code[start])} <b>${esc(g[5])} gametime</b> · ${level[1]}</div><div class="wxrow">${hours.map((i, n) => `<div><small>${n ? '+' + n + 'h' : 'Kickoff'}</small><span>${sky(h.weather_code[i])}</span><b>${Math.round(h.temperature_2m[i])}°</b><small>💧 ${h.precipitation_probability[i] ?? 0}%</small><i style="transform:rotate(${h.wind_direction_10m[i] + 180}deg)">↑</i><small>${Math.round(h.wind_speed_10m[i])} mph<br>gust ${Math.round(h.wind_gusts_10m[i])}</small></div>`).join('')}</div><small><a href="https://open-meteo.com/" target="_blank" rel="noopener">Weather data by Open-Meteo.com</a></small>`;
  } catch { delete wx[g[5]]; if ($('#wx')) $('#wx').innerHTML = '<div class="wxhead">Weather couldn’t be loaded.</div>'; }
}
const oldDraw18 = drawResearch;
drawResearch = () => {
  oldDraw18();
  const chips = document.querySelector('#research [data-r="game"]')?.parentElement;
  chips?.insertAdjacentHTML('afterend', '<div id="wx"></div>');
  extras18(); weather(); focusCard17();
};

/* Navigation: five sections, with sub-tabs where needed */
const NAV = [['Home', '🏠', ['Home']], ['Research', '🔬', ['Research']], ['Add bet', '➕', ['Add bet', 'The TD Bar', 'Ladders']], ['Group', '👥', ['Leaderboard', 'Whiteboard', 'Versus']], ['Me', '👤', ['My stats', 'Promos', 'Goals', 'Check']]];
const LABEL = { 'Add bet': 'Bet slip', 'The TD Bar': '🏈 TD Bar', Check: '🩺 Health check' }, lastSub = {};
const sectionOf = t => NAV.find(n => n[2].includes(t)) || NAV[0];
$('#nav').insertAdjacentHTML('beforebegin', '<div id="nav5"></div>');
$('#app').insertAdjacentHTML('beforeend', '<div data-tab="Check" hidden><section><h2>Health check</h2><p>Reads your live database and data files. It changes nothing.</p><button class="go" id="runcheck">Run check</button><div id="checkout"></div></section></div>');
const renderBeforeNav = render;
render = () => {
  mode = sectionOf(tab)[0] === 'Group' ? 'group' : 'me';
  renderBeforeNav();
  const [name, , subs] = sectionOf(tab); lastSub[name] = tab;
  $('#nav5').innerHTML = `<div class="main5">${NAV.map(n => `<button data-nav="${lastSub[n[0]] || n[2][0]}" class="${n[0] === name ? 'on' : ''}"><b>${n[1]}</b>${n[0]}</button>`).join('')}</div>${subs.length > 1 ? `<div class="sub5">${subs.map(s => `<button data-nav="${s}" class="${s === tab ? 'on' : ''}">${LABEL[s] || s}</button>`).join('')}</div>` : ''}`;
};
const CHECKS = [['profiles', 'unit,roi_goal', 'update2.sql'], ['profiles', 'avatar', 'update8.sql'], ['bets', 'market,notes,stars,ladder', 'update.sql'], ['bets', 'category,subcategory', 'update4.sql'], ['bets', 'legres', 'update5.sql'], ['bets', 'promo,boost,promoval,vs', 'update6.sql'], ['bets', 'picks', 'update7.sql'], ['posts', 'board', 'update4.sql'], ['posts', 'color,edited', 'update9.sql'], ['tails', 'bet_id', 'update2.sql'], ['crews', 'id', 'update2.sql'], ['reactions', 'bet_id', 'update4.sql'], ['comments', 'id', 'update4.sql'], ['ratings', 'bet_id', 'update6.sql'], ['goals', 'user_id', 'update6.sql']];
async function healthCheck() {
  const out = $('#checkout'); out.innerHTML = '<p>Checking…</p>';
  const lines_ = await Promise.all(CHECKS.map(async ([t, cols, file]) => {
    const { error } = await sb.from(t).select(cols).limit(1);
    return error ? `❌ Database: ${t} (${cols}). Run ${file}. ${error.message}` : null;
  }));
  const report = lines_.filter(Boolean); if (!report.length) report.push('✅ Database: all tables and columns found');
  const count = (label, n) => report.push(`${n ? '✅' : '❌'} ${label}: ${n}`);
  for (const [file, read] of [['rosters.json', d => { for (const s of ['NFL', 'NBA']) { count(s + ' players', d[s]?.players?.length || 0); count(s + ' starters', d[s]?.players?.filter(p => p[4]).length || 0); count(s + ' upcoming games', d[s]?.games?.filter(g => new Date(g[1]) > Date.now()).length || 0); } }],
    ['research.json', d => { for (const s of ['NFL', 'NBA']) { count(s + ' players with game logs', Object.keys(d[s] || {}).length); count(s + ' injury listings', Object.keys(d[s + '_injuries'] || {}).length); } }],
    ['matchups.json', d => { for (const s of ['NFL', 'NBA']) { const g = d[s] || []; count(s + ' matchup rows', g.length); if (g.length) report.push(`ℹ️ ${s} latest game: ${new Date(g.at(-1)[1]).toLocaleDateString()}`); } }]]) {
    try { read(await getJson('/' + file + '?t=' + Date.now())); } catch { report.push(`❌ ${file} didn’t load. Run its workflow in GitHub.`); }
  }
  try { await getJson('https://api.open-meteo.com/v1/forecast?latitude=42.77&longitude=-78.79&hourly=temperature_2m&forecast_days=1'); report.push('✅ Weather service reachable'); } catch { report.push('❌ Weather service unreachable'); }
  out.innerHTML = report.map(x => `<p>${esc(x)}</p>`).join('');
}
document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.nav) { tab = t.dataset.nav; say(''); render(); scrollTo(0, 0); }
  if (t.id === 'runcheck') healthCheck();
});

(()=>{const b=document.createElement('button');b.id='theme-toggle';b.type='button';b.textContent='🌙 Dark mode';const h=document.querySelector('header');if(!h)return;h.appendChild(b);if(localStorage.getItem('slip-ledger-theme')==='dark')document.body.classList.add('dark');const sync=()=>b.textContent=document.body.classList.contains('dark')?'☀️ Light mode':'🌙 Dark mode';sync();b.onclick=()=>{document.body.classList.toggle('dark');localStorage.setItem('slip-ledger-theme',document.body.classList.contains('dark')?'dark':'light');sync();};})();

(()=>{let taps=0,timer;const brand=document.querySelector('header h1');if(!brand)return;brand.style.cursor='default';brand.addEventListener('click',()=>{taps++;clearTimeout(timer);timer=setTimeout(()=>taps=0,1500);if(taps>=5){taps=0;const d=document.createElement('div');d.className='easter-toast';d.textContent='🎰 The house always loses… in your spreadsheet. +1 luck';document.body.appendChild(d);setTimeout(()=>d.remove(),3500);}})})();
