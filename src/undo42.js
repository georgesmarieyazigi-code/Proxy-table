/* ===================== v42: take back a play — table vote (majority) or the admin =====================
   Every player's copy keeps snapshots of its own board after each change, each tagged with what it had seen
   of everyone's log at that moment. Taking back a play = every copy goes back to its last snapshot from
   before it saw that play (the player who made it: before they made it). Works across clients with no server.
   - "⟲ Take back…" in the top bar: pick a recent play → everyone at the table (people, not bots) votes; more than half yes wins.
   - The admin can take back any play straight away from the admin table view. */
const U42 = {snaps:[], last:'', votes:new Map(), done:new Set(), panel:null, T:null};
function u42Seen(){ const m = {}; for (const e of LOGS.values()){ if (!e.pid) continue; if (!(m[e.pid] >= e.t)) m[e.pid] = e.t; } if (S) for (const e of S.log){ if (!(m[MYPID] >= e.t)) m[MYPID] = e.t; } return m; }
const U42_KEEP = new Set(['nm', 'deck', 'fmt', 'j', 'nid', 'log', 'side']);
function u42Snap(){
  if (!S || !NET.peer || UI.dry) return;
  let data; try { const o = {}; for (const k of Object.keys(S)) if (!U42_KEEP.has(k)) o[k] = S[k]; data = JSON.stringify(o); } catch { return; }
  if (data === U42.last) return; U42.last = data;
  U42.snaps.push({at:Date.now(), seen:u42Seen(), data}); if (U42.snaps.length > 60) U42.snaps.shift();
}
{ const cm = commit; commit = function(){ const r = cm.apply(this, arguments); clearTimeout(U42.T); U42.T = setTimeout(u42Snap, 0); return r; }; }
// restore the last snapshot from before this copy saw the play {pid, t}
function u42Apply(tg, why){
  const key = tg.pid + '|' + tg.t; if (U42.done.has(key) || !S) return false; U42.done.add(key);
  const i = (() => { for (let j = U42.snaps.length - 1; j >= 0; j--){ const s = U42.snaps[j]; if (!((s.seen[tg.pid] || 0) >= tg.t)) return j; } return -1; })();
  if (i < 0){ toast('That play is too far back to take back'); return false; }
  const snap = U42.snaps[i]; let o; try { o = JSON.parse(snap.data); } catch { return false; }
  const nid = S.nid; for (const k of Object.keys(S)) if (!U42_KEEP.has(k) && !(k in o)) delete S[k]; Object.assign(S, o); S.nid = Math.max(nid, S.nid || 0);
  U42.snaps = U42.snaps.slice(0, i + 1); U42.last = '';
  try { UI.undo = []; S.stk = S.stk || []; } catch {}
  log(`⟲ took back: ${short(tg.s || 'a play', 70)}${why ? ' (' + why + ')' : ''}`); commit(); renderGame(); return true;
}
// who votes: people still in the game (bots don't vote)
function u42Voters(){ return players().filter(p => p.me ? !S.lost && !BOTMODE : (OPP.get(p.pid) && !OPP.get(p.pid).u42bot && !OPP.get(p.pid).lost)).map(p => p.pid); }
{ const ps = publicState; publicState = function(){ const o = ps(); try { if (typeof BOTMODE !== 'undefined' && BOTMODE) o.u42bot = 1; } catch {} return o; }; }
{ const ss = sanitizeState; sanitizeState = function(st){ const o = ss(st); try { if (o && st && st.u42bot) o.u42bot = 1; if (o && st && st.lost) o.lost = String(st.lost).slice(0, 80); } catch {} return o; }; }

/* ---------- proposing ---------- */
function u42Recent(){
  const since = Date.now() - 20 * 60 * 1000; const own = (S ? S.log : []).map(e => ({pid:MYPID, t:e.t, s:e.s}));
  const all = own.concat([...LOGS.values()].filter(e => e.pid && e.pid !== MYPID).map(e => ({pid:e.pid, t:e.t, s:e.s})));
  const seen = new Set();
  return all.filter(e => e.t >= since && !/^⟲|^passed priority|^untapped — turn|joined the table|left the table/.test(e.s) && !seen.has(e.pid + '|' + e.t) && seen.add(e.pid + '|' + e.t)).sort((a, b) => b.t - a.t).slice(0, 14);
}
ACT.u42open = () => { try { closeMenu(); } catch {} const list = u42Recent();
  if (!list.length) return toast('No recent plays to take back');
  askChoice({title:'Take back which play? The table goes back to just before it — the table votes, more than half wins', options:list.map((e, i) => ({label:`${e.pid === MYPID ? 'You' : nameOf(e.pid)}: ${short(e.s, 80)}`, value:i}))})
    .then(v => { if (v == null || v === 'x' || !list[v]) return; u42Propose(list[v]); }); };
function u42Propose(tg){
  const id = rid(8); const req = {id, by:MYPID, tg:{pid:tg.pid, t:tg.t, s:String(tg.s).slice(0, 120)}, ts:Date.now()};
  mqPublish(`${base()}/u/${id}`, req, false); u42Request(req, true);
}
function u42Request(req, mine){
  if (U42.votes.has(req.id)) return;
  U42.votes.set(req.id, {req, yes:new Set([req.by]), no:new Set(), until:Date.now() + 60000, voted:mine});
  if (mine) mqPublish(`${base()}/v/${req.id}`, {pid:MYPID, y:1}, false);
  u42Check(req.id); u42Panel();
}
function u42Vote(id, y){ const v = U42.votes.get(id); if (!v || v.voted) return; v.voted = true; (y ? v.yes : v.no).add(MYPID); mqPublish(`${base()}/v/${id}`, {pid:MYPID, y:y ? 1 : 0}, false); u42Check(id); u42Panel(); }
function u42Check(id){
  const v = U42.votes.get(id); if (!v || v.end) return; const voters = u42Voters(); const n = Math.max(1, voters.length);
  const yes = [...v.yes].filter(p => voters.includes(p) || p === v.req.by).length, no = [...v.no].filter(p => voters.includes(p)).length;
  if (yes * 2 > n){ v.end = 'yes'; u42Apply(v.req.tg, 'table vote ' + yes + '–' + no); setTimeout(() => { U42.votes.delete(id); u42Panel(); }, 4000); }
  else if ((n - no) * 2 <= n){ v.end = 'no'; toast('Take-back voted down'); setTimeout(() => { U42.votes.delete(id); u42Panel(); }, 4000); }
  u42Panel();
}
setInterval(() => { for (const [id, v] of U42.votes) if (!v.end && Date.now() > v.until){ v.end = 'time'; toast('Take-back vote ran out of time'); setTimeout(() => { U42.votes.delete(id); u42Panel(); }, 3000); } }, 2000);
function u42Panel(){
  let el = document.getElementById('u42vote'); const open = [...U42.votes.values()];
  if (!open.length || !S){ if (el) el.remove(); return; }
  if (!el){ document.body.insertAdjacentHTML('beforeend', '<div id="u42vote" style="position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:80;background:#131d19;border:1px solid #c9a227;border-radius:12px;padding:10px 14px;box-shadow:0 10px 40px rgba(0,0,0,.6);max-width:min(92vw,520px);color:#ece6d4;font-size:14px"></div>'); el = document.getElementById('u42vote'); }
  const n = Math.max(1, u42Voters().length);
  el.innerHTML = open.map(v => `<div style="margin:4px 0"><b>${esc(v.req.by === MYPID ? 'You' : nameOf(v.req.by))}</b> want${v.req.by === MYPID ? '' : 's'} to take back <i>${esc(v.req.tg.pid === MYPID ? 'your' : nameOf(v.req.tg.pid) + '’s')}</i> play: “${esc(short(v.req.tg.s, 70))}” — the table goes back to just before it (anything after it is undone too)<br>
    <span style="opacity:.8">Yes ${v.yes.size} · No ${v.no.size} · needs more than ${Math.floor(n / 2)} of ${n}</span>
    ${v.end ? `<b style="margin-left:8px">${v.end === 'yes' ? '⟲ Taken back' : v.end === 'no' ? 'Voted down' : 'Ran out of time'}</b>` : v.voted ? ' <span style="opacity:.7">— you voted</span>' : ` <button class="btn small primary" data-act="u42y" data-id="${v.req.id}">Yes, take it back</button> <button class="btn small" data-act="u42n" data-id="${v.req.id}">No</button>`}</div>`).join('');
}
ACT.u42y = el => u42Vote(el.dataset.id, true);
ACT.u42n = el => u42Vote(el.dataset.id, false);

/* ---------- network: requests, votes, and the admin's take-back ---------- */
{
  const om = onMqMessage;
  onMqMessage = function(topic, payload){
    const parts = topic.split('/');
    if (parts[0] === 'proxytable' && parts[2] === NET.code && (parts[3] === 'u' || parts[3] === 'v')){
      const text = payload && payload.length ? new TextDecoder().decode(payload) : ''; if (!text) return; let d; try { d = JSON.parse(text); } catch { return; }
      if (parts[3] === 'u'){ if (d && d.id === parts[4] && d.by && d.by !== MYPID && d.tg && Number.isFinite(d.tg.t) && Math.abs(Date.now() - d.ts) < 120000){ d.tg.s = String(d.tg.s || '').slice(0, 120); u42Request(d, false); } }
      else { const v = U42.votes.get(parts[4]); if (v && d && typeof d.pid === 'string' && d.pid !== MYPID && !v.end){ v.yes.delete(d.pid); v.no.delete(d.pid); (d.y ? v.yes : v.no).add(d.pid); u42Check(parts[4]); } }
      return;
    }
    return om.apply(this, arguments);
  };
}
// the admin's command (see admin.js): take back a play straight away, no vote
{
  const ar = admRun;
  admRun = async function(m){ try { if (m && m.c === 'undo' && S && m.code === NET.code && Math.abs(Date.now() - m.ts) < 120000 && !ADM.seen.has(m.n)){ ADM.seen.add(m.n); const tg = m.a || {}; if (typeof tg.pid === 'string' && Number.isFinite(tg.t)) u42Apply({pid:tg.pid, t:tg.t, s:String(tg.s || '').slice(0, 120)}); return; } } catch (e){ console.warn('u42 admin', e); } return ar.apply(this, arguments); };
}

/* ---------- the button ---------- */
{
  const ub = undoButtonHTML;
  undoButtonHTML = function(){ return ub.apply(this, arguments) + (NET.peer ? `<button class="btn small" type="button" data-act="u42open" title="Take back a play (the table votes)">⟲ Take back…</button>` : ''); };
  const gme = typeof gameMenuExtra === 'function' ? gameMenuExtra : null;
  if (gme) gameMenuExtra = function(){ return gme.apply(this, arguments) + (NET.peer ? mb('u42open', '⟲ Take back a play (table vote)…') : ''); };
}
