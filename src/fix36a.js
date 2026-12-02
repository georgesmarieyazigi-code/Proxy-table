/* ===================== v36: "enters with N <kind> counters" for every kind of counter =====================
   The core enter code only knew +1/+1 and -1/-1 with a fixed number. This adds
   - named counters (ice, charge, mining, wish, page, film, fire, hope, revival, shield, time, …)
   - "… for each <thing>" (Golgari Grave-Troll, Diregraf Colossus, Dawn of a New Age) for every kind
   - "… if you cast it" (Nine-Lives Familiar)
   Lines handled elsewhere (kicker, loyalty, finality via other cards, "additional" from other permanents) are left alone. */
const F36_RX = /^~ enters(?: the battlefield)? with (an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|x|\d+) ([a-z+\/0-9\-]+) counters? on it( for each [^.]+?)?( if you cast it)?\.?$/i;
function f36EnterCounters(c, from, o){
  const f = faceOf(c); if (!f) return;
  const lines = tname(f.o || '', f.n || cname(c)).split('\n').map(l => l.trim());
  for (const l of lines){
    const m = l.match(F36_RX); if (!m) continue;
    const kind = m[2].toLowerCase(), each = m[3], ifCast = m[4];
    if (/^(?:\+1\/\+1|-1\/-1)$/.test(kind) && !each) continue;          // the core code does these
    if (kind === 'loyalty' || /for each time it was kicked/.test(each || '')) continue;
    if (ifCast && !o.cast && !['stack', 'stk', 'cast'].includes(from)) continue;
    let n = wn(m[1], o.x || 0); if (n == null) n = 1;
    if (each){ let k = 0; const ph = each.replace(/^ for each /, '').trim();
      try { k = countOf(ph, {it:{srcId:c.id}, srcId:c.id}); } catch {}
      if (!(k >= 0)) k = 0; n *= k; }
    if (!n) continue;
    if (kind === '+1/+1') modCounters(c, 'cp', n);
    else if (kind === '-1/-1'){ if (typeof f24cmAdd === 'function' && S.bf.includes(c)) f24cmAdd(c, n); else c.cm = (c.cm || 0) + n; }
    else addNamed(c, kind, n);
    log(`${cname(c)} enters with ${n} ${kind} counter${n === 1 ? '' : 's'}`);
  }
}
{
  const oe = onEnter;
  onEnter = function(c, from, o = {}){
    const r = oe.apply(this, arguments);
    try { if (c && from !== 'bf' && !c.fd && S && S.bf.includes(c) && !UI.dry) f36EnterCounters(c, from, o || {}); } catch (e){ console.warn('f36', e); }
    return r;
  };
}

/* ---------- "a creature with power N or less" (Ezuri, Mentor-style triggers): the core description check ignored power/toughness ---------- */
{
  const dk = descOk;
  descOk = function(k, desc, o = {}){
    const d = String(desc || ''); const pm = d.match(/\bwith (power|toughness) (\d+) or (less|greater|more)\b/i);
    if (!pm || !S) return dk(k, desc, o);
    const rest = d.replace(pm[0], '').replace(/\s+/g, ' ').trim();
    if (!dk(k, rest, o)) return false;
    let c = o.card || null;
    let pid = MYPID;
    if (!c){ for (const b of boardsAll()){ const l = (b.bf || []).filter(x => x.k === k && !x.fd && (o.tok == null || !!x.tok === !!o.tok)); if (l.length){ c = l[l.length - 1]; pid = b.pid; } } }
    let v = null; try { const st = c ? stats(c, pid) : null; if (st) v = st[pm[1].toLowerCase() === 'power' ? 0 : 1]; } catch {}
    if (v == null){ const a = info(k); v = parseInt(pm[1].toLowerCase() === 'power' ? a?.p : a?.tg, 10); if (isNaN(v)) return true; }
    return pm[3].toLowerCase() === 'less' ? v <= +pm[2] : v >= +pm[2];
  };
}

/* ---------- Graveyard / exile / library viewers: the card reader sits beside the window, readable, instead of dimmed behind it ---------- */
document.head.insertAdjacentHTML('beforeend', `<style id="f36css">
@media (min-width:1100px){
  body:has(#modal:not([hidden]) .box) #modal{padding-right:340px}
  body:has(#modal:not([hidden]) .box) #insp{position:fixed;right:14px;top:70px;width:310px;max-height:calc(100vh - 90px);z-index:75;background:#0d1613;border:1px solid rgba(236,230,212,.25);border-radius:14px;box-shadow:0 20px 60px rgba(0,0,0,.6)}
  body:has(#modal:not([hidden]) .box) #insp .empty{padding:30px 10px}
}
</style>`);

/* ---------- Picking cards in graveyards: one section per player's graveyard, with type tabs (Creatures, Instants, …) and a name search ---------- */
const F36_TYPES = [['all', 'All'], ['Creature', 'Creatures'], ['Instant', 'Instants'], ['Sorcery', 'Sorceries'], ['Artifact', 'Artifacts'], ['Enchantment', 'Enchantments'], ['Planeswalker', 'Planeswalkers'], ['Land', 'Lands'], ['Battle', 'Battles']];
{
  const rt = renderTargetModal;
  renderTargetModal = function(m){
    const r = rt(m);
    try {
      const gy = m.cands.filter(c => c.t === 'gy');
      if (!gy.length || gy.length !== m.cands.length) return r;
      const ty = k => (info(k)?.t || '');
      const f = m.f36 || 'all', q = (m.f36q || '').toLowerCase();
      const tabs = F36_TYPES.map(([v, l]) => [v, l, v === 'all' ? gy.length : gy.filter(c => new RegExp('\\b' + v + '\\b').test(ty(c.k))).length]).filter(([v,, n]) => v === 'all' || n);
      const show = c => (f === 'all' || new RegExp('\\b' + f + '\\b').test(ty(c.k))) && (!q || (c.nm || '').toLowerCase().includes(q) || (info(c.k)?.o || '').toLowerCase().includes(q));
      const by = new Map(); m.cands.forEach((c, i) => { if (!by.has(c.pid)) by.set(c.pid, []); by.get(c.pid).push([c, i]); });
      const bar = `<div class="row" style="gap:6px;flex-wrap:wrap;align-items:center">${tabs.map(([v, l, n]) => `<button type="button" class="btn small${v === f ? ' primary' : ''}" data-act="f36tab" data-v="${v}">${l} ${n}</button>`).join('')}<input type="text" id="f36q" placeholder="Find by name or rules text" value="${esc(m.f36q || '')}" style="flex:1;min-width:160px" autocomplete="off"></div>`;
      const secs = [...by].map(([pid, list]) => { const vis = list.filter(([c]) => show(c));
        return `<div class="tgroup" style="--seatc:${seatColor(pid)}"><div class="tghead"><b>${esc(pid === MYPID ? 'Your graveyard' : nameOf(pid) + '’s graveyard')}</b><span class="hint">${vis.length} of ${list.length}</span></div>` +
          (vis.length ? `<div class="vgrid tgrid2">${vis.map(([c, i]) => `<button type="button" class="vbtn vitem${m.sel.includes(i) ? ' chosen' : ''}" data-act="tgtT" data-i="${i}" ${c.ok ? '' : 'disabled'} data-f36k="${esc(c.k)}">${cardHTML(c.k, {})}<span>${esc(c.nm)}</span></button>`).join('')}</div>` : '<p class="hint">None of this type.</p>') + '</div>'; }).join('');
      r.body = bar + secs;
    } catch (e){ console.warn('f36 gy', e); }
    return r;
  };
  ACT.f36tab = el => { const m = UI.modal; if (!m) return; m.f36 = el.dataset.v; renderModal(); };
  document.addEventListener('input', e => { if (e.target && e.target.id === 'f36q' && UI.modal){ UI.modal.f36q = e.target.value; const pos = e.target.selectionStart; renderModal(); const n = document.getElementById('f36q'); if (n){ n.focus(); try { n.setSelectionRange(pos, pos); } catch {} } } });
}
document.addEventListener('mouseover', e => { const b = e.target.closest && e.target.closest('[data-f36k]'); if (b) try { inspect(b.dataset.f36k); } catch {} });

/* ---------- "All graveyards": every player's graveyard in one window, type tabs, and for other players' cards
   the moves effects ask for (onto my battlefield, into my hand, exile it). Opened from the Graveyard buttons and the Game menu. ---------- */
{
  const re = renderEngineModal;
  renderEngineModal = function(m){
    if (m.type !== 'allgy') return re.apply(this, arguments);
    const rows = [[MYPID, S.gy.map(c => ({k:c.k, id:c.id}))]];
    for (const p of opponents()){ const s = OPP.get(p.pid); rows.push([p.pid, ((s && s.gy) || []).filter(Boolean).map((k, i) => ({k, id:'g' + i}))]); }
    const all = rows.flatMap(([, l]) => l); const ty = k => info(k)?.t || '';
    const f = m.f || 'all', q = (m.q || '').toLowerCase();
    const tabs = F36_TYPES.map(([v, l]) => [v, l, v === 'all' ? all.length : all.filter(c => new RegExp('\\b' + v + '\\b').test(ty(c.k))).length]).filter(([v,, n]) => v === 'all' || n);
    const show = c => (f === 'all' || new RegExp('\\b' + f + '\\b').test(ty(c.k))) && (!q || (info(c.k)?.n || '').toLowerCase().includes(q) || (info(c.k)?.o || '').toLowerCase().includes(q));
    const bar = `<div class="row" style="gap:6px;flex-wrap:wrap;align-items:center">${tabs.map(([v, l, n]) => `<button type="button" class="btn small${v === f ? ' primary' : ''}" data-act="f36agTab" data-v="${v}">${l} ${n}</button>`).join('')}<input type="text" id="f36aq" placeholder="Find by name or rules text" value="${esc(m.q || '')}" style="flex:1;min-width:160px" autocomplete="off"></div>`;
    const sec = rows.map(([pid, list]) => { const vis = list.filter(show); const me = pid === MYPID;
      return `<div class="tgroup" style="--seatc:${seatColor(pid)}"><div class="tghead"><b>${esc(me ? 'Your graveyard' : nameOf(pid) + '’s graveyard')}</b><span class="hint">${vis.length} of ${list.length}</span></div>` +
        (vis.length ? `<div class="vgrid">${vis.map(c => `<div class="vitem" data-f36k="${esc(c.k)}">${me ? `<div data-act="openCard" data-id="${c.id}" style="cursor:pointer">${cardHTML(c.k, {})}</div>` : cardHTML(c.k, {})}` +
          (me ? '' : `<div class="row" style="gap:4px;flex-wrap:wrap;margin-top:4px"><button type="button" class="btn small" data-act="f36take" data-pid="${esc(pid)}" data-k="${esc(c.k)}" data-to="bf" title="Onto your battlefield under your control">To my battlefield</button><button type="button" class="btn small" data-act="f36take" data-pid="${esc(pid)}" data-k="${esc(c.k)}" data-to="hand">To my hand</button><button type="button" class="btn small" data-act="f36take" data-pid="${esc(pid)}" data-k="${esc(c.k)}" data-to="ex">Exile it</button></div>`) + `</div>`).join('')}</div>` : '<p class="hint">None of this type.</p>') + '</div>'; }).join('');
    return {title:'All graveyards', body:bar + sec};
  };
  ACT.f36agTab = el => { if (UI.modal) { UI.modal.f = el.dataset.v; renderModal(); } };
  ACT.openCard = el => { const id = +el.dataset.id; const r = el.getBoundingClientRect(); try { cardMenu(id, r.left + r.width / 2, r.top + 20); } catch (e){ console.warn(e); } };
  ACT.f36take = el => { const pid = el.dataset.pid, k = el.dataset.k, to = el.dataset.to; const nm = info(k)?.n || 'a card';
    if (to === 'ex'){ sendRq(pid, 'gytake', 0, 'manual', {d:k, ex:1}); log(`exiled ${nm} from ${nameOf(pid)}'s graveyard`); }
    else { sendRq(pid, 'gytake', 0, 'manual', {d:k, f:to === 'hand' ? {toHand:1} : {}}); log(`takes ${nm} from ${nameOf(pid)}'s graveyard ${to === 'hand' ? 'into their hand' : 'onto the battlefield'}`); }
    commit(); setTimeout(() => { if (UI.modal && UI.modal.type === 'allgy') renderModal(); }, 900); };
  ACT.f36allGy = () => { try { closeMenu(); } catch {} openModal({type:'allgy'}); };
  document.addEventListener('input', e => { if (e.target && e.target.id === 'f36aq' && UI.modal){ UI.modal.q = e.target.value; const pos = e.target.selectionStart; renderModal(); const n = document.getElementById('f36aq'); if (n){ n.focus(); try { n.setSelectionRange(pos, pos); } catch {} } } });
  // a card handed over "to hand" lands in my hand instead of on the battlefield
  const tk = takeCard;
  takeCard = function(r, from){ if (r && r.f && r.f.toHand && r.c && r.c.k){ const c = {id:S.nid++, k:r.c.k, own:{pid:from, ref:r.ref}}; S.hand.push(c); log(`put ${cname(c)} from ${nameOf(from)}'s graveyard into their hand`); commit(); return; } return tk.apply(this, arguments); };
  // the button: next to every graveyard pile / opponent graveyard button, and in the Game menu
  const gme = typeof gameMenuExtra === 'function' ? gameMenuExtra : null;
  if (gme) gameMenuExtra = function(){ return gme.apply(this, arguments) + mb('f36allGy', 'All graveyards…'); };
  const rv = typeof renderModal === 'function' ? renderModal : null;
  renderModal = function(){ const r = rv.apply(this, arguments);
    try { const m = UI.modal; if (m && ((m.type === 'zone' && m.zone === 'gy') || (m.type === 'opp' && m.zone === 'gy')) && !document.querySelector('#modal [data-act="f36allGy"]')){ const h = document.querySelector('#modal .mhead'); if (h) h.insertAdjacentHTML('beforeend', `<button type="button" class="btn small" data-act="f36allGy">All graveyards</button>`); } } catch {}
    return r; };
}
{ const cf = cleanFlags; cleanFlags = function(f){ const o = cf(f); try { if (f && typeof f === 'object' && f.toHand) o.toHand = 1; } catch {} return o; }; }

/* ---------- Pacts (Pact of Negation, Summoner's Pact, Slaughter Pact, Intervention Pact, Pact of the Titan):
   "At the beginning of your next upkeep, pay {cost}. If you don't, you lose the game." — the upkeep payment was lost
   when the spell was a counterspell, and nothing enforced the "lose the game" part. ---------- */
const F36_PACT = /At the beginning of your next upkeep, pay ((?:\{[^}]+\})+)\. If you don't, you lose the game\./i;
{
  const rt = resolveTop;
  resolveTop = async function(it, ...a){
    const pact = it && it.kind === 'spell' && it.pid !== undefined ? null : null;
    let m = null; try { if (it && it.kind === 'spell' && it.k && !UI.dry && (!it.pid || it.pid === MYPID)) m = String(info(it.k)?.o || '').match(F36_PACT); } catch {}
    const before = m ? (S.r21bd || []).map(d => d.id) : null;
    const r = await rt.call(this, it, ...a);
    if (m){ try {
      S.r21bd = (S.r21bd || []).filter(d => before.includes(d.id) || !(d.nm === info(it.k)?.n && /^pay \{/i.test(d.eff || '')));
      S.f36pact = (S.f36pact || []).concat({nm:info(it.k)?.n || 'Pact', cost:m[1], at:turnStr()});
      log(`${info(it.k)?.n}: pay ${m[1]} at your next upkeep or lose the game`); commit(); } catch (e){ console.warn('f36 pact', e); } }
    return r;
  };
  const fs = fireSteps;
  fireSteps = function(step, activePid){
    const r = fs.apply(this, arguments);
    try { if (S && step === 'upkeep' && activePid === MYPID && (S.f36pact || []).some(p => p.at !== turnStr()) && !UI.dry){
        const due = S.f36pact.filter(p => p.at !== turnStr()); S.f36pact = S.f36pact.filter(p => p.at === turnStr());
        (async () => { for (const p of due){
          const plan = payPlan(parseCost(p.cost), S.pool);
          const v = await askChoice({title:`${p.nm}: pay ${p.cost} or lose the game`, options:[{label:`Pay ${p.cost}`, value:'pay', disabled:!!plan.err, why:plan.err || ''}, {label:"Don't pay — lose the game", value:'lose'}]});
          if (v === 'pay'){ const pl = payPlan(parseCost(p.cost), S.pool); if (!pl.err){ S.pool = pl.pool; if (pl.life) S.life -= pl.life; log(`${p.nm}: paid ${p.cost}`); commit(); continue; } }
          S.r23kLost = 1; S.lost = `lost the game (${p.nm})`; log(`☠ ${p.nm}: didn't pay ${p.cost} — loses the game`); toast(`${p.nm}: you lose the game`); commit();
        } })();
      } } catch (e){ console.warn('f36 pact upkeep', e); }
    return r;
  };
}

/* ---------- Other players' life and poison by hand (bots and people), and removing a bot from the game ---------- */
function f36BotOf(pid){ try { return (typeof BOTHOST !== 'undefined' ? BOTHOST.bots : []).find(b => { return !!(b.st && b.st.pid === pid); }) || null; } catch { return null; } }
{
  const rg = renderGame;
  renderGame = function(){ const r = rg.apply(this, arguments);
    try { document.querySelectorAll('.opp').forEach(o => { const z = o.querySelector('[data-pid]'); const h = o.querySelector('header'); if (!z || !h || h.querySelector('[data-act="f36opp"]')) return;
        h.insertAdjacentHTML('beforeend', `<button type="button" class="btn small" data-act="f36opp" data-pid="${esc(z.dataset.pid)}" title="Change their life or poison${f36BotOf(z.dataset.pid) ? ', or remove this bot' : ''}">±</button>`); }); } catch (e){ console.warn('f36 opp', e); }
    return r; };
  ACT.f36opp = el => { const pid = el.dataset.pid; const s = OPP.get(pid); if (!s) return; const bot = f36BotOf(pid); const r = el.getBoundingClientRect();
    openMenuAt(`<div style="padding:6px 10px;font-weight:700">${esc(s.nm)} — ${s.life} life, ${s.psn || 0} poison</div>` +
      ['-1', '-5', '-10', '+1', '+5'].map(v => mb('f36life', `${v} life`, `data-pid="${esc(pid)}" data-n="${v}"`)).join('') +
      mb('f36lifeSet', 'Set life to…', `data-pid="${esc(pid)}"`) + mb('f36psn', '+1 poison', `data-pid="${esc(pid)}" data-n="1"`) + mb('f36psn', '−1 poison', `data-pid="${esc(pid)}" data-n="-1"`) +
      (bot ? `<div class="sep"></div>` + mb('f36botOut', '<span class="warn">Remove this bot from the game</span>', `data-pid="${esc(pid)}"`) : ''), r.left, r.bottom + 4); };
  ACT.f36life = el => { const pid = el.dataset.pid, n = +el.dataset.n; closeMenu(); sendRq(pid, 'life', n, 'by hand'); log(`${n < 0 ? 'took' : 'gave'} ${Math.abs(n)} life ${n < 0 ? 'from' : 'to'} ${nameOf(pid)} (by hand)`); commit(); };
  ACT.f36lifeSet = async el => { const pid = el.dataset.pid; closeMenu(); const s = OPP.get(pid); const v = await askNumber(`Set ${nameOf(pid)}'s life`, `Now ${s ? s.life : '?'}`, s ? s.life : 40); if (v == null || !s) return; const d = v - s.life; if (d){ sendRq(pid, 'life', d, 'by hand'); log(`set ${nameOf(pid)}'s life to ${v} (by hand)`); commit(); } };
  ACT.f36psn = el => { const pid = el.dataset.pid, n = +el.dataset.n; closeMenu(); sendRq(pid, 'psn', n, 'by hand'); log(`${n > 0 ? 'gave' : 'removed'} ${Math.abs(n)} poison ${n > 0 ? 'to' : 'from'} ${nameOf(pid)} (by hand)`); commit(); };
  ACT.f36botOut = el => { const pid = el.dataset.pid; closeMenu(); const b = f36BotOf(pid); if (!b) return; const w = b.el.contentWindow; const nm = nameOf(pid);
    try { w.postMessage({__f36:'out'}, '*'); } catch (e){ console.warn(e); }
    log(`removed ${nm} from the game`); commit(); setTimeout(() => { try { botRemove(b); } catch {} renderGame(); }, 2500); };
}

/* ---------- "Give an ability…" on any of my permanents: haste, flying, lifelink … until end of turn or for good (and take it away) ---------- */
const F36_KW = ['haste', 'flying', 'lifelink', 'deathtouch', 'trample', 'vigilance', 'first strike', 'double strike', 'menace', 'reach', 'hexproof', 'indestructible', 'shroud', 'infect', 'defender', 'protection from white', 'protection from blue', 'protection from black', 'protection from red', 'protection from green'];
{
  const cm = cardMenu;
  cardMenu = function(id, x, y){ const r = cm.apply(this, arguments);
    try { const [z,, c] = find(id); const menu = document.getElementById('menu');
      if (z === 'bf' && c && menu && !menu.querySelector('[data-act="f36kw"]')){ const at = menu.querySelector('[data-act="ctr"]'); const html = mb('f36kw', 'Give an ability… <small>(haste, flying, lifelink …)</small>', `data-id="${id}"`); if (at) at.insertAdjacentHTML('beforebegin', html); else menu.insertAdjacentHTML('beforeend', html); } } catch (e){ console.warn('f36kw', e); }
    return r; };
  ACT.f36kw = async el => { const id = +el.dataset.id; closeMenu(); const [z,, c] = find(id); if (z !== 'bf' || !c) return;
    const has = F36_KW.filter(k => { try { return kwOf(c, k); } catch { return false; } });
    const kw = await askChoice({title:`${cname(c)}: give which ability?`, options:F36_KW.map(k => ({label:(has.includes(k) ? '✓ ' : '') + k[0].toUpperCase() + k.slice(1) + ((c.ekw || []).includes(k) ? ' (given — tap to take it away)' : ''), value:k}))});
    if (kw == null) return;
    if ((c.ekw || []).includes(kw)){ c.ekw = c.ekw.filter(k => k !== kw); log(`${cname(c)} loses ${kw}`); commit(); return; }
    const d = await askChoice({title:`${cname(c)} gains ${kw}`, options:[{label:'Until end of turn', value:'eot'}, {label:'For as long as it stays (permanently)', value:'perm'}]});
    if (d == null) return;
    if (d === 'eot') applyOp({op:'pump', tid:c.id, f:{p:0, t:0, kw:[kw]}, src:'by hand'}, MYPID);
    else { c.ekw = [...new Set([...(c.ekw || []), kw])]; log(`${cname(c)} gains ${kw} (by hand)`); }
    if (kw === 'haste') c.sk = false;
    commit(); renderGame(); };
}
// in a bot's frame: the host removes this bot
window.addEventListener('message', e => { try { if (e.source === window.parent && window.parent !== window && e.data && e.data.__f36 === 'out' && S){ S.lost = 'removed from the game by the host'; log('left the game (removed by the host)'); commit(); try { publish(); } catch {} } } catch (err){ console.warn(err); } });

/* ---------- Costs "Exile ~" / "Exile ~ from your graveyard" are paid automatically (Plaza of Heroes, Sapling Nursery, Soul of New Phyrexia) ---------- */
{
  const pp = payPart;
  payPart = async function(p, c){
    const l = String(p || '').toLowerCase().trim();
    if (/^exile (?:~|this (?:card|land|artifact|enchantment|creature|permanent))(?: from your graveyard)?$/.test(l) && c){
      const [z] = find(c.id); if (!z){ toast(`${cname(c)} isn't there to exile`); return false; }
      if (/from your graveyard/.test(l) && z !== 'gy'){ toast(`${cname(c)} must be in your graveyard`); return false; }
      moveCard(c.id, 'ex'); log(`exiled ${cname(c)} (cost)`); return true; }
    return pp.apply(this, arguments);
  };
  // abilities that work from the graveyard: "{5}, Exile this card from your graveyard: …" — offered in the graveyard card's menu
  const ar = abilityReady;
  abilityReady = function(c, ab, mana){ if (ab && ab.f36gy){ const cm = costMana(ab.cost); if (cm){ const p = payPlan(cm, S.pool); if (p.err) return 'Mana ' + p.err; } return null; } return ar.apply(this, arguments); };
  const cmn = cardMenu;
  cardMenu = function(id, x, y){ const r = cmn.apply(this, arguments);
    try { const [z,, c] = find(id); const menu = document.getElementById('menu');
      if (z === 'gy' && c && menu && !menu.querySelector('[data-act="f36gyAb"]')){
        const abs = abilityList(c).map((ab, i) => [ab, i]).filter(([ab]) => /exile (?:~|this card) from your graveyard/i.test(ab.cost || ''));
        if (abs.length) menu.insertAdjacentHTML('afterbegin', abs.map(([ab, i]) => mb('f36gyAb', `${esc(short(ab.cost + ': ' + ab.eff, 80))}`, `data-id="${id}" data-i="${i}"`)).join('')); } } catch (e){ console.warn('f36 gy ab', e); }
    return r; };
  ACT.f36gyAb = el => { const id = +el.dataset.id; closeMenu(); const [z,, c] = find(id); if (z !== 'gy' || !c) return; const ab = abilityList(c)[+el.dataset.i]; if (!ab) return; activateAbility(c, {...ab, f36gy:true}); };
}

/* ---------- more ability wordings: "target commander gains …", "Until end of turn, ~ gets +X/+Y and gains …" ---------- */
{
  const ds = doSentence;
  doSentence = async function(s, ctx, ...rest){
    const l = String(s || '').toLowerCase().trim().replace(/\.$/, ''); let m;
    try {
      if ((m = l.match(/^until end of turn, (~|target creature(?: you control)?|creatures you control) gets? ([+-]\d+)\/([+-]\d+) and gains? ([a-z ,]+)$/)))
        return ds.call(this, `${m[1] === '~' ? '~' : m[1]} gets ${m[2]}/${m[3]} and gains ${m[4]} until end of turn`, ctx, ...rest);
      if ((m = l.match(/^until end of turn, (~|target creature(?: you control)?|creatures you control) gains? ([a-z ,]+)$/)))
        return ds.call(this, `${m[1]} gains ${m[2]} until end of turn`, ctx, ...rest);
    } catch (e){ console.warn('f36 sentence', e); }
    return ds.call(this, s, ctx, ...rest);
  };
}
{
  const dk = descOk;
  descOk = function(k, desc, o = {}){
    const d = String(desc || '').toLowerCase().trim().replace(/^(?:an?|target) /, '');
    if (/^commanders?(?: creatures?)?(?: you control| you own)?$/.test(d) && S){
      const c = o.card || boardsAll().flatMap(b => b.bf || []).find(x => x.k === k && !x.fd);
      return !!(c && c.cmd) && (!/creature/.test(d) || /\bCreature\b/.test(info(k)?.t || '')); }
    return dk.apply(this, arguments);
  };
  const ds = doSentence;
  doSentence = async function(s, ctx, ...rest){
    const l = String(s || '').toLowerCase().trim().replace(/\.$/, ''); let m;
    if ((m = l.match(/^target commander( creature)? (gets? .+|gains? .+)$/))) return ds.call(this, `target creature ${m[2]}`, ctx, ...rest);
    return ds.call(this, s, ctx, ...rest);
  };
}

/* ---------- once I've lost, the game passes for me instead of waiting on me ---------- */
setInterval(() => { try { if (S && S.lost && typeof myBox === 'function' && myBox() && !UI.dry){ if (UI.modal && UI.modal.type !== 'allgy') closeModal(); doPass(); } } catch {} }, 700);

/* ---------- "Untap everything" (menu) or a phase chip at the start of my turn starts the turn properly:
   untap step (Mana Vault, Grim Monolith stay tapped), upkeep triggers (Mana Crypt's coin, Phyrexian Arena …), draw ---------- */
function f36TurnUnstarted(){ try { const [n, pid] = currentTurn(); return pid === MYPID && n > 0 && S.untapN < n; } catch { return false; } }
{
  const ua = ACT.untapAll;
  ACT.untapAll = function(){ if (f36TurnUnstarted()){ closeMenu(); toast('Started your turn — untap, upkeep triggers, draw'); startMyTurn(); return; } return ua.apply(this, arguments); };
  document.addEventListener('click', e => { try { if (e.target.closest && e.target.closest('#phasebar .phc') && f36TurnUnstarted()){ startMyTurn(); toast('Started your turn — untap, upkeep triggers, draw'); } } catch {} }, true);
}
// every coin flip also pops up, so it isn't missed in the log
{ const lg = log; log = function(s, ...a){ try { if (typeof s === 'string' && /^🪙 /.test(s) && !UI.dry) toast(s.replace(/^🪙 /, '🪙 Coin — ')); } catch {} return lg.call(this, s, ...a); }; }
