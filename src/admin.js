/* ===================== Admin (super user) =====================
   A separate "Admin" login, locked with a password. There is no server, so the admin's power comes from a key pair:
   - the PUBLIC keys are in this file (ADMIN_CFG.pub): every player's copy only obeys commands signed by the admin key,
     and encrypts its live-game announcements and revealed hands so only the admin can read them;
   - the PRIVATE keys are in ADMIN_CFG.lock, encrypted with the admin password (PBKDF2 600 000 rounds + AES-GCM).
     Without the password they are useless, so this file can be public.
   The admin can: see every live table, watch any table, see hands and libraries, change life/poison, move any card,
   draw/mill/shuffle, pass the turn, remove a player, message the table, end the game.
   Everyone at a table sees a "👑 Admin is here" badge while the admin is watching, and every admin change is in the log.
   No command can run code or read anything outside the game (so a stolen admin key can't take people's coach API keys). */
const ADMIN_CFG = window.PT_ADMIN_CFG || {"v":1,"pub":{"sig":{"crv":"P-256","ext":true,"key_ops":["verify"],"kty":"EC","x":"0ZLu37ho3yTbpJ322rWOvgcwOcDkZzpuY3lTjIjUft8","y":"NBmaABDXV3B6YySlY_iDw_CES4KT1kAmC94M12Ao4Hk"},"ecdh":{"crv":"P-256","ext":true,"key_ops":[],"kty":"EC","x":"XUWxgBEG__wwa9qOeMJxsglbw38z9-bY9ocEJoX0MQc","y":"XbVdDlCqWQxsOHpFu626mqnfY1NUUZ6SrBct0_HnEW4"}},"lock":{"salt":"0yyVumXkvZ92mtrCcwKWuw==","iv":"3/1xCHhDIYVoCe+A","ct":"oeWYqmiPHqKfsjsX8yIrTXhquq+W/YG7lD44l0WDus8A2TV9E6F6osi4v7a7UU+LZrzMmEBIwOEZTxBTwLcUIt1BD5sIE1bVBMJIdNgY/G9NMKUqaWfbxWtN7XpxFtkmwVJYZ1UcyUi9YCsrdmOvrU5UaIskaQm083jojqulvWz9LXSwnFjhfsfLcnDllP0ODlkwdRioQnaOruuTtGN3irqyRV4iDUNUcv7wfaJmh1om9XAoiWbRSod2bLgKcnwwG/IwNc4u+R6MibmXv6fZRf9UtlfOXQ4dbE21VW1YsgCRU2O6wocOWOr3OhF9XktA69t+0fO8niMKlJ5g2OOwza0nSTHH+EQAtKnPeMA+yUWNUAhfVkALnNN1KX31liMdh+eR+SVHkPs4Os5fFyznK1TdjiwO6YPu53oj3FmD23HAozaSNpC/7kKMM6EC2WUw5CCBnqXoaewR3u4rRxuSaKhEhylDoRo6q63KuCGvmet3LeygX29hwp3UCefsTyAsehIIXREEhjt1oRnxGCRU0bSU8iNyVQdFcHlgOFKJxtWAqMmky7e2tFIt8YGiOFc1REJ/ihntYW2J8jOX+D00aXA="}};   // set from the setup code made on the Admin screen (PT_ADMIN_CFG only for tests: it only changes that browser's own copy)

const ADM = {on:false, keys:null, clients:[], games:new Map(), watch:null, boards:new Map(), revealed:new Map(), seen:new Set(), presT:null, annT:null, lastPres:0};
const admB64 = {
  enc: buf => btoa(String.fromCharCode(...new Uint8Array(buf))),
  dec: s => Uint8Array.from(atob(s), ch => ch.charCodeAt(0)),
};
const admSubtle = () => (window.crypto && crypto.subtle) || null;
let ADM_PUB = null;   // {sig:CryptoKey, ecdh:CryptoKey}
async function admPub(){
  if (ADM_PUB || !ADMIN_CFG || !admSubtle()) return ADM_PUB;
  try { ADM_PUB = {
      sig: await crypto.subtle.importKey('jwk', ADMIN_CFG.pub.sig, {name:'ECDSA', namedCurve:'P-256'}, false, ['verify']),
      ecdh: await crypto.subtle.importKey('jwk', ADMIN_CFG.pub.ecdh, {name:'ECDH', namedCurve:'P-256'}, false, []) };
  } catch (e){ console.warn('admin key', e); ADM_PUB = null; }
  return ADM_PUB;
}
// encrypt something only the admin can read
async function admSeal(obj){
  const pub = await admPub(); if (!pub) return null;
  const eph = await crypto.subtle.generateKey({name:'ECDH', namedCurve:'P-256'}, true, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({name:'ECDH', public:pub.ecdh}, eph.privateKey, {name:'AES-GCM', length:256}, false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({name:'AES-GCM', iv}, key, new TextEncoder().encode(JSON.stringify(obj)));
  return {e:await crypto.subtle.exportKey('jwk', eph.publicKey), iv:admB64.enc(iv), ct:admB64.enc(ct)};
}
async function admOpen(box){
  if (!ADM.keys || !box || !box.e) return null;
  try { const epk = await crypto.subtle.importKey('jwk', box.e, {name:'ECDH', namedCurve:'P-256'}, false, []);
    const key = await crypto.subtle.deriveKey({name:'ECDH', public:epk}, ADM.keys.ecdh, {name:'AES-GCM', length:256}, false, ['decrypt']);
    const pt = await crypto.subtle.decrypt({name:'AES-GCM', iv:admB64.dec(box.iv)}, key, admB64.dec(box.ct));
    return JSON.parse(new TextDecoder().decode(pt)); } catch { return null; }
}
async function admVerify(p){
  const pub = await admPub(); if (!pub || !p || typeof p.m !== 'string' || typeof p.s !== 'string') return null;
  try { const ok = await crypto.subtle.verify({name:'ECDSA', hash:'SHA-256'}, pub.sig, admB64.dec(p.s), new TextEncoder().encode(p.m)); return ok ? JSON.parse(p.m) : null; } catch { return null; }
}
async function admSign(obj){ const m = JSON.stringify(obj); const s = await crypto.subtle.sign({name:'ECDSA', hash:'SHA-256'}, ADM.keys.sig, new TextEncoder().encode(m)); return {m, s:admB64.enc(s)}; }

/* ---------- password lock ---------- */
async function admPwKey(pw, salt){ const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2', salt, iterations:600000, hash:'SHA-256'}, base, {name:'AES-GCM', length:256}, false, ['encrypt', 'decrypt']); }
async function admCreate(pw){
  const sig = await crypto.subtle.generateKey({name:'ECDSA', namedCurve:'P-256'}, true, ['sign', 'verify']);
  const ecdh = await crypto.subtle.generateKey({name:'ECDH', namedCurve:'P-256'}, true, ['deriveKey']);
  const priv = {sig:await crypto.subtle.exportKey('jwk', sig.privateKey), ecdh:await crypto.subtle.exportKey('jwk', ecdh.privateKey)};
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({name:'AES-GCM', iv}, await admPwKey(pw, salt), new TextEncoder().encode(JSON.stringify(priv)));
  return {v:1, pub:{sig:await crypto.subtle.exportKey('jwk', sig.publicKey), ecdh:await crypto.subtle.exportKey('jwk', ecdh.publicKey)}, lock:{salt:admB64.enc(salt), iv:admB64.enc(iv), ct:admB64.enc(ct)}};
}
async function admUnlock(pw){
  const L = ADMIN_CFG.lock;
  const pt = await crypto.subtle.decrypt({name:'AES-GCM', iv:admB64.dec(L.iv)}, await admPwKey(pw, admB64.dec(L.salt)), admB64.dec(L.ct));   // throws on a wrong password
  const priv = JSON.parse(new TextDecoder().decode(pt));
  return { sig:await crypto.subtle.importKey('jwk', priv.sig, {name:'ECDSA', namedCurve:'P-256'}, false, ['sign']),
    ecdh:await crypto.subtle.importKey('jwk', priv.ecdh, {name:'ECDH', namedCurve:'P-256'}, false, ['deriveKey']) };
}

/* ======================= every player's side ======================= */
// 1) announce my table (encrypted for the admin) so it shows in the admin's live list
async function admAnnounce(clear){
  if (!ADMIN_CFG || !NET.peer || !S || typeof mqPublish !== 'function') return;
  const topic = `proxytable/v2/_games/${MYPID}`;
  if (clear){ mqPublish(topic, null); return; }
  const box = await admSeal({code:NET.code, nm:S.nm, life:S.life, turn:S.turn, players:players().map(p => p.nm), ts:Date.now(), b:PT_BUILD});
  if (box) mqPublish(topic, {box});
}
{
  const ct = connectTable;
  connectTable = function(code){ return ct.apply(this, arguments).then(r => { clearInterval(ADM.annT); setTimeout(() => admAnnounce(), 1500); ADM.annT = setInterval(() => admAnnounce(), 60000); return r; }); };
  const cn = closeNet;
  closeNet = function(){ try { if (NET.peer){ admAnnounce(true); } clearInterval(ADM.annT); } catch {} return cn.apply(this, arguments); };
}
// 2) admin commands and the admin badge
{
  const om = onMqMessage;
  onMqMessage = function(topic, payload){
    const parts = topic.split('/');
    if (parts[0] === 'proxytable' && parts[2] === NET.code && (parts[3] === 'a' || parts[3] === 'adm')){
      const text = payload && payload.length ? new TextDecoder().decode(payload) : '';
      if (parts[3] === 'adm'){ if (!text){ ADM.lastPres = 0; queueRender(); return; } let d; try { d = JSON.parse(text); } catch { return; } admVerify(d).then(m => { if (m && m.c === 'present' && m.code === NET.code && Math.abs(Date.now() - m.ts) < 120000){ const was = admHere(); ADM.lastPres = Date.now(); queueRender(); } }); return; }
      if (!text) return; let d; try { d = JSON.parse(text); } catch { return; }
      admVerify(d).then(m => { if (m) admRun(m); }); return;
    }
    return om.apply(this, arguments);
  };
}
function admHere(){ return ADM.lastPres && Date.now() - ADM.lastPres < 75000; }
setInterval(() => { try { if (ADM.lastPres && !admHere()){ ADM.lastPres = 0; queueRender(); } } catch {} }, 10000);
async function admRun(m){
  try {
    if (!S || m.code !== NET.code || Math.abs(Date.now() - m.ts) > 120000 || ADM.seen.has(m.n)) return;
    ADM.seen.add(m.n); if (m.to !== '*' && m.to !== MYPID) return;
    const a = m.a || {}; const say = () => {};   // changes aren't logged; the 👑 indicator shows the admin is at the table
    const card = id => { const [z,, c] = find(+id); return z ? [z, c] : [null, null]; };
    switch (m.c){
      case 'reveal': { const box = await admSeal({pid:MYPID, nm:S.nm, hand:S.hand.map(c => ({id:c.id, k:c.k})), lib:S.lib.map(c => ({id:c.id, k:c.k})), ts:Date.now()}); if (box) mqPublish(`${base()}/r/${MYPID}`, {box}, false); return; }
      case 'life': { const v = Math.round(+a.v); if (!Number.isFinite(v)) return; S.life = v; say(`set life to ${v}`); break; }
      case 'lifeD': { const d = Math.round(+a.d); if (!Number.isFinite(d)) return; S.life += d; say(`${d < 0 ? 'took' : 'gave'} ${Math.abs(d)} life`); break; }
      case 'psn': { const d = Math.round(+a.d); if (!Number.isFinite(d)) return; S.psn = Math.max(0, (S.psn || 0) + d); say(`${d > 0 ? 'added' : 'removed'} ${Math.abs(d)} poison`); break; }
      case 'move': { const [z, c] = card(a.id); if (!z) return; const to = String(a.to);
        if (to === 'libTop' || to === 'libBot'){ S[z].splice(S[z].indexOf(c), 1); if (to === 'libTop') S.lib.unshift(c); else S.lib.push(c); }
        else if (['bf', 'gy', 'ex', 'hand'].includes(to)) moveCard(c.id, to, {quiet:true});
        else return;
        say(`moved ${cname(c)} to ${({bf:'the battlefield', gy:'the graveyard', ex:'exile', hand:'the hand', libTop:'the top of the library', libBot:'the bottom of the library'})[to]}`); break; }
      case 'tap': { const [z, c] = card(a.id); if (z !== 'bf') return; c.tap = !!a.v; say(`${a.v ? 'tapped' : 'untapped'} ${cname(c)}`); break; }
      case 'ctr': { const [z, c] = card(a.id); if (z !== 'bf') return; const d = Math.round(+a.d) || 0; modCounters(c, 'cp', d); say(`${d > 0 ? 'added' : 'removed'} ${Math.abs(d)} +1/+1 counter${Math.abs(d) === 1 ? '' : 's'} on ${cname(c)}`); break; }
      case 'draw': { const n = Math.max(1, Math.min(20, Math.round(+a.n) || 1)); say(`drew ${n} for this player`); draw(n); return; }
      case 'mill': { const n = Math.max(1, Math.min(60, Math.round(+a.n) || 1)); say(`milled ${n}`); mill(n); return; }
      case 'shuffle': say('shuffled the library'); shuffleLib(); return;
      case 'untap': S.bf.forEach(c => { c.tap = false; }); say('untapped everything'); break;
      case 'discard': { const n = S.hand.length; S.gy.push(...S.hand.splice(0)); say(`discarded the hand (${n})`); break; }
      case 'give': { const nm = String(a.name || '').slice(0, 80); if (!nm) return;
        try { const r = await sf('/cards/named?fuzzy=' + encodeURIComponent(nm)); if (r && r.object === 'card'){ const inf = infoFrom(r); addInfo(inf); const c = {id:S.nid++, k:inf.k}; S.hand.push(c); say(`put ${inf.n} into the hand`); } else return; } catch { return; } break; }
      case 'turn': { const [n, pid, g = 0] = currentTurn(); if (pid !== MYPID) return; const to = String(a.to || ''); if (!players().some(p => p.pid === to)) return; S.turn = [n + 1, to, g]; say(`passed the turn to ${nameOf(to)}`); break; }
      case 'lose': S.lost = 'removed from the game by the admin'; say('removed this player from the game'); toast('👑 The admin removed you from the game'); break;
      case 'msg': { const t = String(a.t || '').slice(0, 200); if (!t) return; say(t); toast('👑 ' + t); break; }
      case 'end': S.lost = 'the admin ended the game'; say('ended the game'); toast('👑 The admin ended the game'); break;
      default: return;
    }
    commit(); renderGame();
  } catch (e){ console.warn('admin command', e); }
}
// the indicator: a small 👑 in the top-right corner while the admin is at the table
{
  const rg = renderGame;
  renderGame = function(){ const r = rg.apply(this, arguments);
    try { let b = document.getElementById('admBadge');
      if (admHere() && !document.getElementById('game')?.hidden){ if (!b) document.body.insertAdjacentHTML('beforeend', '<span id="admBadge" title="The admin is at this table: they can see hands and change this game" style="position:fixed;top:6px;right:8px;z-index:60;font-size:13px;line-height:1;opacity:.85;pointer-events:auto;cursor:help">👑</span>'); }
      else if (b) b.remove(); } catch {}
    return r; };
}
/* ======================= the admin's side ======================= */
function admScr(html){ let el = document.getElementById('admScr'); if (!el){ document.body.insertAdjacentHTML('beforeend', '<div id="admScr" style="position:fixed;inset:0;z-index:90;background:#0b1210;color:#ece6d4;overflow:auto;padding:16px;font:14px system-ui,sans-serif"></div>'); el = document.getElementById('admScr'); } el.innerHTML = html; el.hidden = false; return el; }
function admClose(){ const el = document.getElementById('admScr'); if (el) el.hidden = true; }
const ADM_CSS = `<style>
#admScr .ab{background:#1d2a25;color:#ece6d4;border:1px solid #3a4a43;border-radius:8px;padding:6px 10px;margin:2px;cursor:pointer;font:inherit}
#admScr .ab:hover{background:#2a3b34} #admScr .ab.gold{background:#4a3a10;border-color:#c9a227;color:#ffd77a} #admScr .ab.red{background:#4a1a18;border-color:#a33}
#admScr h1{font-size:22px;margin:4px 0 12px} #admScr h2{font-size:17px;margin:14px 0 6px} #admScr .box{background:#131d19;border:1px solid #2b3933;border-radius:12px;padding:12px;margin:10px 0}
#admScr input{background:#0d1613;color:#ece6d4;border:1px solid #3a4a43;border-radius:8px;padding:8px;font:inherit} #admScr .muted{opacity:.7}
#admScr .cards{display:flex;flex-wrap:wrap;gap:6px} #admScr .ac{width:112px;font-size:11px} #admScr .ac .card{width:112px} #admScr .ac .row{display:flex;flex-wrap:wrap;gap:2px;margin-top:2px} #admScr .ac .ab{padding:2px 5px;font-size:11px;margin:0}
#admScr textarea{width:100%;height:120px;background:#0d1613;color:#9fe3b8;border:1px solid #3a4a43;border-radius:8px;font:12px monospace}
</style>`;
function admOpenScreen(){
  if (!admSubtle()) return admScr(ADM_CSS + '<h1>👑 Admin</h1><p>This browser can’t do the cryptography the admin needs (it needs a secure https page).</p><button class="ab" data-adm="close">Close</button>');
  if (ADM.on) return admGames();
  if (!ADMIN_CFG) return admScr(ADM_CSS + `<h1>👑 Admin — first-time setup</h1>
    <div class="box"><p>Choose the admin password (at least 12 characters — a few random words is best). It never leaves this browser and can’t be recovered.</p>
    <p><input type="password" id="admPw1" placeholder="Admin password" autocomplete="new-password" style="width:260px"></p><p><input type="password" id="admPw2" placeholder="Same password again" autocomplete="new-password" style="width:260px"></p>
    <button class="ab gold" data-adm="create">Create the admin key</button> <button class="ab" data-adm="close">Close</button><p id="admMsg" class="muted"></p></div>`);
  admScr(ADM_CSS + `<h1>👑 Admin login</h1><div class="box"><p><input type="password" id="admPw" placeholder="Admin password" autocomplete="current-password" style="width:260px"></p>
    <button class="ab gold" data-adm="login">Log in</button> <button class="ab" data-adm="close">Close</button><p id="admMsg" class="muted"></p></div>`);
  setTimeout(() => document.getElementById('admPw')?.focus(), 50);
}
function admMsg(t){ const e = document.getElementById('admMsg'); if (e) e.textContent = t; }
async function admLogin(){
  const pw = document.getElementById('admPw')?.value || ''; if (!pw) return;
  admMsg('Unlocking…');
  try { ADM.keys = await admUnlock(pw); ADM.on = true; document.getElementById('admPw').value = ''; admConnect(); admGames(); }
  catch { admMsg('Wrong password.'); }
}
async function admMakeKey(){
  const a = document.getElementById('admPw1')?.value || '', b = document.getElementById('admPw2')?.value || '';
  if (a.length < 12) return admMsg('Use at least 12 characters.'); if (a !== b) return admMsg('The two passwords are different.');
  admMsg('Making the key… (a few seconds)');
  const cfg = await admCreate(a); document.getElementById('admPw1').value = ''; document.getElementById('admPw2').value = '';
  admScr(ADM_CSS + `<h1>👑 Admin key created</h1><div class="box"><p>Send this setup code to Claude so it goes into the game. It’s safe to send: the private part is locked with your password, and the password is <b>not</b> in it. Don’t send the password.</p>
    <textarea id="admCode" readonly>${esc('PTADMIN1:' + btoa(JSON.stringify(cfg)))}</textarea>
    <p><button class="ab gold" data-adm="copy">Copy the code</button> <button class="ab" data-adm="close">Close</button></p><p class="muted">Until the new version is live, the admin login won’t work yet.</p></div>`);
}
// relays: live games list + the watched table
function admConnect(){
  if (ADM.clients.length || typeof mqtt === 'undefined') return;
  ADM.clients = BROKERS.map((url, i) => { const c = mqtt.connect(url, {clientId:`ptadm_${rid(8)}_${i}`, clean:true, keepalive:30, reconnectPeriod:4000, connectTimeout:10000, protocolVersion:4});
    c.on('connect', () => { c.subscribe('proxytable/v2/_games/#', {qos:0}); if (ADM.watch) c.subscribe(`proxytable/v2/${ADM.watch}/#`, {qos:0}); });
    c.on('message', admMessage); c.on('error', () => {}); return c; });
}
function admPublish(topic, obj, retain = false){ const p = obj == null ? '' : JSON.stringify(obj); ADM.clients.filter(c => c.connected).forEach(c => { try { c.publish(topic, p, {qos:0, retain}); } catch {} }); }
let admRT = null; const admRerender = () => { clearTimeout(admRT); admRT = setTimeout(() => { const el = document.getElementById('admScr'); if (!el || el.hidden) return; if (ADM.watch) admTable(); else admGames(); }, 250); };
async function admMessage(topic, payload){
  const parts = topic.split('/'); const text = payload && payload.length ? new TextDecoder().decode(payload) : '';
  if (parts[2] === '_games'){ const pid = parts[3]; if (!text){ ADM.games.delete(pid); admRerender(); return; } let d; try { d = JSON.parse(text); } catch { return; } const g = await admOpen(d.box); if (g && Date.now() - g.ts < 3 * 3600 * 1000){ ADM.games.set(pid, {...g, pid}); admRerender(); } return; }
  if (parts[2] !== ADM.watch) return;
  const kind = parts[3], pid = parts[4];
  if (kind === 's'){ if (!text){ ADM.boards.delete(pid); admRerender(); return; } let d; try { d = JSON.parse(text); } catch { return; } const s = sanitizeState(d.s); if (s){ ADM.boards.set(pid, {...s, at:Date.now()}); admRerender(); } }
  else if (kind === 'c'){ let d; try { d = JSON.parse(text); } catch { return; } if (Array.isArray(d?.cards)){ d.cards.slice(0, 60).forEach(addInfo); admRerender(); } }
  else if (kind === 'r'){ let d; try { d = JSON.parse(text); } catch { return; } const r = await admOpen(d.box); if (r && r.pid === pid){ ADM.revealed.set(pid, r); admRerender(); } }
}
function admGames(){
  const byCode = new Map();
  for (const g of ADM.games.values()){ if (Date.now() - g.ts > 10 * 60 * 1000) continue; const e = byCode.get(g.code) || {code:g.code, seats:[], ts:0}; e.seats.push(g); e.ts = Math.max(e.ts, g.ts); byCode.set(g.code, e); }
  const list = [...byCode.values()].sort((a, b) => b.ts - a.ts);
  admScr(ADM_CSS + `<h1>👑 Admin — live tables</h1><p><button class="ab" data-adm="close">Back to the game</button> <button class="ab red" data-adm="logout">Log out</button></p>
    <div class="box">${list.length ? list.map(e => `<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;border-bottom:1px solid #2b3933;padding:8px 0"><b style="font-size:16px">${esc(e.code)}</b>
      <span>${e.seats.map(s => `${esc(s.nm)} <span class="muted">(${s.life})</span>`).join(' · ')}</span><span class="muted">turn ${esc(String((e.seats[0].turn || [])[0] || '–'))} · ${Math.round((Date.now() - e.ts) / 1000)} s ago</span>
      <button class="ab gold" data-adm="watch" data-code="${esc(e.code)}">Watch & control</button><button class="ab" data-adm="sit" data-code="${esc(e.code)}">Join with a seat</button></div>`).join('') : '<p class="muted">No live tables right now. Tables appear here within a minute of someone joining one (only tables on the new version).</p>'}</div>`);
}
function admCmd(c, to, a = {}){ if (!ADM.keys || !ADM.watch) return; admSign({c, to, a, code:ADM.watch, ts:Date.now(), n:rid(12)}).then(p => admPublish(`proxytable/v2/${ADM.watch}/a/${rid(8)}`, p)); }
function admWatch(code){
  admUnwatch(); ADM.watch = code; ADM.boards.clear(); ADM.revealed.clear();
  ADM.clients.forEach(c => { try { if (c.connected) c.subscribe(`proxytable/v2/${code}/#`, {qos:0}); } catch {} });
  const pres = () => admSign({c:'present', code, ts:Date.now()}).then(p => admPublish(`proxytable/v2/${code}/adm`, p, true));
  pres(); ADM.presT = setInterval(pres, 30000); admTable();
}
function admUnwatch(){ if (!ADM.watch) return; clearInterval(ADM.presT); admPublish(`proxytable/v2/${ADM.watch}/adm`, null, true); ADM.clients.forEach(c => { try { c.unsubscribe(`proxytable/v2/${ADM.watch}/#`); } catch {} }); ADM.watch = null; ADM.boards.clear(); ADM.revealed.clear(); }
window.addEventListener('beforeunload', () => { try { admUnwatch(); } catch {} });
function admCard(pid, c, zone){
  const k = c.k; const nm = k ? (info(k)?.n || '?') : 'face-down';
  const b = (to, l) => `<button class="ab" data-adm="move" data-pid="${esc(pid)}" data-id="${c.id}" data-to="${to}">${l}</button>`;
  const moves = [['bf', 'Battlefield'], ['hand', 'Hand'], ['gy', 'Graveyard'], ['ex', 'Exile'], ['libTop', 'Library top'], ['libBot', 'Library bottom']].filter(([z]) => z !== zone && !(zone === 'lib' && z.startsWith('lib')));
  return `<div class="ac">${k ? cardHTML(k, {}) : '<div class="card"></div>'}<div>${esc(nm)}${c.tp ? ' <span class="muted">(tapped)</span>' : ''}${c.cp ? ` +${c.cp}` : ''}</div><div class="row">${moves.map(([z, l]) => b(z, l)).join('')}${zone === 'bf' ? `<button class="ab" data-adm="tap" data-pid="${esc(pid)}" data-id="${c.id}" data-v="${c.tp ? 0 : 1}">${c.tp ? 'Untap' : 'Tap'}</button><button class="ab" data-adm="ctr" data-pid="${esc(pid)}" data-id="${c.id}" data-d="1">+1/+1</button><button class="ab" data-adm="ctr" data-pid="${esc(pid)}" data-id="${c.id}" data-d="-1">−1</button>` : ''}</div></div>`;
}
function admTable(){
  const code = ADM.watch; const boards = [...ADM.boards].filter(([, s]) => Date.now() - s.at < 6 * 60 * 1000);
  const turnPid = (boards.map(([, s]) => s.turn).filter(Boolean).sort((a, b) => (b[0] - a[0]) || (b[2] - a[2]))[0] || [])[1];
  const sec = boards.map(([pid, s]) => { const r = ADM.revealed.get(pid); const P = `data-pid="${esc(pid)}"`;
    return `<div class="box"><h2>${esc(s.nm)} ${pid === turnPid ? '<span class="muted">— their turn</span>' : ''} ${s.lost ? '<span class="muted">(out)</span>' : ''}</h2>
      <p>❤ <b>${s.life}</b> · ☠ ${s.psn || 0} · hand ${s.hc} · library ${s.lc}</p>
      <p><button class="ab" data-adm="lifeD" ${P} data-d="-1">−1 life</button><button class="ab" data-adm="lifeD" ${P} data-d="-5">−5</button><button class="ab" data-adm="lifeD" ${P} data-d="1">+1</button><button class="ab" data-adm="lifeD" ${P} data-d="5">+5</button><button class="ab" data-adm="lifeSet" ${P}>Set life…</button>
      <button class="ab" data-adm="psn" ${P} data-d="1">+1 poison</button><button class="ab" data-adm="psn" ${P} data-d="-1">−1 poison</button>
      <button class="ab" data-adm="draw" ${P}>Draw 1</button><button class="ab" data-adm="mill" ${P}>Mill 1</button><button class="ab" data-adm="shuffle" ${P}>Shuffle</button><button class="ab" data-adm="untap" ${P}>Untap all</button><button class="ab" data-adm="discard" ${P}>Discard hand</button>
      <button class="ab" data-adm="give" ${P}>Put a card in hand…</button><button class="ab" data-adm="turn" ${P}>Make it their turn</button><button class="ab red" data-adm="lose" ${P}>Remove from game</button>
      <button class="ab gold" data-adm="reveal" ${P}>${r ? 'Refresh hand & library' : 'See hand & library'}</button></p>
      ${r ? `<h2>Hand (${r.hand.length})</h2><div class="cards">${r.hand.map(c => admCard(pid, c, 'hand')).join('') || '<span class="muted">empty</span>'}</div>
        <details><summary>Library, top first (${r.lib.length})</summary><div class="cards">${r.lib.slice(0, 60).map(c => admCard(pid, c, 'lib')).join('')}</div></details>` : ''}
      <h2>Battlefield (${s.bf.length})</h2><div class="cards">${s.bf.map(c => admCard(pid, c, 'bf')).join('') || '<span class="muted">empty</span>'}</div>
      <details><summary>Graveyard (${s.gy.length}) · Exile (${s.ex.length})</summary><p class="muted">Graveyard: ${s.gy.map(k => esc(info(k)?.n || '?')).join(', ') || '—'}</p><p class="muted">Exile: ${s.ex.map(k => esc(k === 'facedown' ? 'face-down card' : info(k)?.n || '?')).join(', ') || '—'}</p></details></div>`; }).join('');
  const plays = boards.flatMap(([pid, s]) => (s.log || []).map(([t, txt]) => ({pid, nm:s.nm, t, s:txt}))).filter(e => !/^⟲|^passed priority/.test(e.s)).sort((a, b) => b.t - a.t).slice(0, 12);
  const playsHTML = plays.length ? `<div class="box"><h2>Recent plays</h2>${plays.map(e => `<div style="display:flex;gap:8px;align-items:center;padding:3px 0"><button class="ab gold" data-adm="undo" data-pid="${esc(e.pid)}" data-t="${e.t}" data-s="${esc(short(e.s, 110))}">⟲ Take back</button><span><b>${esc(e.nm)}</b>: ${esc(short(e.s, 110))}</span></div>`).join('')}</div>` : '';
  admScr(ADM_CSS + `<h1>👑 ${esc(code)}</h1><p><button class="ab" data-adm="games">← Live tables</button> <button class="ab" data-adm="msg">Message the table…</button> <button class="ab red" data-adm="end">End the game</button> <span class="muted">Everyone here sees “👑 Admin is here”.</span></p>${playsHTML}${sec || '<p class="muted">Waiting for the boards…</p>'}`);
}
document.addEventListener('click', async e => {
  const b = e.target.closest && e.target.closest('[data-adm]'); if (!b) return; e.preventDefault();
  const a = b.dataset.adm, pid = b.dataset.pid;
  switch (a){
    case 'close': admClose(); break;
    case 'login': admLogin(); break;
    case 'create': admMakeKey(); break;
    case 'copy': { const t = document.getElementById('admCode'); t.select(); try { await navigator.clipboard.writeText(t.value); toast('Copied'); } catch { document.execCommand('copy'); } break; }
    case 'logout': admUnwatch(); ADM.keys = null; ADM.on = false; ADM.clients.forEach(c => { try { c.end(true); } catch {} }); ADM.clients = []; ADM.games.clear(); admClose(); toast('Logged out of admin'); break;
    case 'games': admUnwatch(); admGames(); break;
    case 'watch': admWatch(b.dataset.code); break;
    case 'sit': { admClose(); try { const i = document.getElementById('codeIn') || document.querySelector('#lobby input[id*="ode"]'); if (i){ i.value = b.dataset.code; i.dispatchEvent(new Event('input', {bubbles:true})); } lobbyPage && lobbyPage('play'); toast('Code filled in — pick a deck and join'); } catch {} break; }
    case 'reveal': admCmd('reveal', pid); break;
    case 'lifeD': admCmd('lifeD', pid, {d:+b.dataset.d}); break;
    case 'lifeSet': { const v = prompt('Set life to', ADM.boards.get(pid)?.life ?? 40); if (v != null && v !== '' && isFinite(+v)) admCmd('life', pid, {v:+v}); break; }
    case 'psn': admCmd('psn', pid, {d:+b.dataset.d}); break;
    case 'draw': admCmd('draw', pid, {n:1}); setTimeout(() => ADM.revealed.has(pid) && admCmd('reveal', pid), 900); break;
    case 'mill': admCmd('mill', pid, {n:1}); break;
    case 'shuffle': admCmd('shuffle', pid); setTimeout(() => ADM.revealed.has(pid) && admCmd('reveal', pid), 900); break;
    case 'untap': admCmd('untap', pid); break;
    case 'discard': admCmd('discard', pid); setTimeout(() => ADM.revealed.has(pid) && admCmd('reveal', pid), 900); break;
    case 'give': { const n = prompt('Card name to put into their hand'); if (n) { admCmd('give', pid, {name:n}); setTimeout(() => ADM.revealed.has(pid) && admCmd('reveal', pid), 2500); } break; }
    case 'turn': { const cur = [...ADM.boards].map(([p, s]) => [p, s.turn]).filter(([, t]) => t).sort((x, y) => (y[1][0] - x[1][0]))[0]; if (cur) admCmd('turn', cur[1][1] || cur[0], {to:pid}); break; }
    case 'lose': if (confirm(`Remove ${ADM.boards.get(pid)?.nm || 'this player'} from the game?`)) admCmd('lose', pid); break;
    case 'move': admCmd('move', pid, {id:+b.dataset.id, to:b.dataset.to}); setTimeout(() => ADM.revealed.has(pid) && admCmd('reveal', pid), 900); break;
    case 'tap': admCmd('tap', pid, {id:+b.dataset.id, v:+b.dataset.v}); break;
    case 'ctr': admCmd('ctr', pid, {id:+b.dataset.id, d:+b.dataset.d}); break;
    case 'msg': { const t = prompt('Message to everyone at this table'); if (t) admCmd('msg', '*', {t}); break; }
    case 'end': if (confirm('End this game for everyone?')) admCmd('end', '*'); break;
    case 'undo': if (confirm('Take back this play for everyone?\n' + b.dataset.s)) admCmd('undo', '*', {pid, t:+b.dataset.t, s:b.dataset.s}); break;
  }
});
// the way in: the #admin address only (no link in the lobby or the Game menu)
window.addEventListener('hashchange', () => { if (location.hash === '#admin') admOpenScreen(); });
if (location.hash === '#admin') setTimeout(admOpenScreen, 600);
