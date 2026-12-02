// v36: abilities that give lifelink/indestructible, exile-self costs, graveyard abilities, target commander
process.env.TOP = '1';
const CC = require('./cards');
const WANT = ['Heliod, Sun-Crowned', 'Vizkopa Guildmage', 'Vito, Thorn of the Dusk Rose', "Witch's Clinic", 'Resplendent Angel', 'Soul of New Phyrexia', 'Plaza of Heroes', 'Sapling Nursery', 'Grizzly Bears', 'Forest', 'Edgar Markov', "Captain N'ghathrod", 'Llanowar Elves'];
CC.cards.push(...CC.topCards('all.json').filter(c => WANT.includes(c.name) && !CC.cards.some(x => x.name === c.name)));
const H = require('./h'); const {sleep, waitFor, check} = H;
const EXPECT = {'Heliod, Sun-Crowned':/Grizzly Bears:lifelink/, 'Vizkopa Guildmage':/Grizzly Bears:lifelink/, 'Vito, Thorn of the Dusk Rose':/Edgar Markov:lifelink/, "Witch's Clinic":/Edgar Markov:lifelink/, 'Resplendent Angel':/Resplendent Angel gets \+2\/\+2 and lifelink/, 'Plaza of Heroes':/Edgar Markov:indestructible\+hexproof/, 'Soul of New Phyrexia':/Grizzly Bears:indestructible/};
(async () => {
  const server = H.http.createServer(); H.ws.createServer({server}, H.aedes.handle); await new Promise(r => server.listen(H.PORT, r));
  const browser = await H.chromium.launch();
  try {
    const G = await H.player(browser, 'Georges', H.deckFor('Edgar Markov'), 'host', 'r36c'); await sleep(300);
    const K = await H.player(browser, 'Kim', H.deckFor('Krenko, Mob Boss'), 'join', 'r36c');
    await waitFor(G, () => OPP.size === 1, null, 30000); await G.click('[data-act="goFirst"]'); await sleep(800);
    await G.evaluate(() => { const pn = phaseNow(); if (pn.mine && S.untapN < pn.n) startMyTurn(); });
    for (let i = 0; i < 20 && !(await G.evaluate(() => phaseNow().ph === 3)); i++){ await G.evaluate(() => { if (!stackAll().length && !UI.modal) nextAction(); }); await K.evaluate(() => { if (myBox()) doPass(); }); await sleep(300); }
    await G.evaluate(() => { window.__M = []; setInterval(() => { const m = UI.modal; if (!m || m.__d) return; m.__d = 1; window.__M.push(m.type + ':' + (m.title || '')); try { if (m.type === 'choice'){ m.resolve((m.options || []).find(o => !o.disabled)?.value); closeModal(); } else if (m.type === 'pick'){ m.resolve((m.cards || []).slice(0, 1).map(c => c.id)); closeModal(); } else if (m.type === 'target'){ const i = (m.cands || []).findIndex(c => c.ok && c.pid === MYPID && /Bears|Edgar/.test(c.nm || '')); const j = i >= 0 ? i : (m.cands || []).findIndex(c => c.ok); m.resolve(j >= 0 ? [m.cands[j]] : []); closeModal(); } } catch (e){} }, 100); });
    const pass = async () => { for (let i = 0; i < 12; i++){ await K.evaluate(() => { if (myBox()) doPass(); }); await G.evaluate(() => { if (myBox()) doPass(); }); await sleep(200); } };
    for (const [nm, zone, which] of [['Heliod, Sun-Crowned', 'bf'], ['Vizkopa Guildmage', 'bf'], ['Vito, Thorn of the Dusk Rose', 'bf'], ["Witch's Clinic", 'bf'], ['Resplendent Angel', 'bf'], ['Plaza of Heroes', 'bf', /Exile/], ['Sapling Nursery', 'bf'], ['Soul of New Phyrexia', 'gy']]){
      const r0 = await G.evaluate(([nm, zone, which]) => { S.stk = []; S.bf = S.bf.filter(c => /Forest/.test(cname(c))); const f = n => [...DICT.values()].find(a => a.n === n).k;
        const bear = {id:S.nid++, k:f('Grizzly Bears'), x:10, y:10, sk:false}; S.bf.push(bear); const ed = {id:S.nid++, k:f('Edgar Markov'), x:20, y:10, sk:false, cmd:true}; S.bf.push(ed);
        S.pool = {...emptyPool(), C:20, W:6, U:5, B:6, R:5, G:6}; window.__M = [];
        const c = {id:S.nid++, k:f(nm), x:30, y:10, sk:false}; S[zone].push(c); commit(); cardMenu(c.id, 100, 100);
        const bs = [...document.querySelectorAll('#menu [data-act="actAb"], #menu [data-act="f36gyAb"]')].filter(b => /:|Exile/.test(b.textContent) && !/counter|Return|Dies|exile$/i.test(b.textContent));
        const b = bs.find(b => /lifelink|indestructible/i.test(b.textContent)) || bs[0]; if (!b) return 'no button: ' + [...document.querySelectorAll('#menu button')].map(b => b.textContent.trim()).join('|').slice(0, 300);
        const t = b.textContent.trim(); b.click(); return {btn:t.slice(0, 70), ids:[bear.id, ed.id]}; }, [nm, zone, which ? which.source : null]);
      if (typeof r0 === 'string'){ check(false, nm + ': ' + r0); continue; }
      await sleep(600); await pass(); await sleep(400);
      const r = await G.evaluate(ids => ids.map(id => { const b = S.bf.find(c => c.id === id); return b ? cname(b) + ':' + ['lifelink', 'indestructible', 'hexproof'].filter(k => hasKw(b, k)).join('+') : 'gone'; }).concat(S.log.slice(-2).map(e => e.s), window.__M.slice(0, 2)), r0.ids);
      if (EXPECT[nm]) check(EXPECT[nm].test(JSON.stringify(r)), `${nm}: ${r0.btn.slice(0, 60)} → ${JSON.stringify(r).slice(0, 120)}`);
      if (nm === 'Plaza of Heroes' || nm === 'Soul of New Phyrexia') check(await G.evaluate(nm => S.ex.some(c => cname(c) === nm), nm), `${nm} was exiled to pay the cost`);
    }
  } catch (e){ console.log('ERROR', e.message); check(false, 'no exceptions'); }
  finally { await browser.close(); server.close(); H.aedes.close(); console.log(`\n${H.results.length - H.fails()} passed, ${H.fails()} failed`); process.exit(0); }
})();
