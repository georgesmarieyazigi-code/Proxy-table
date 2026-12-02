// v36: enter-with counters, Ezuri, Captain N'ghathrod, Pact of Negation, Alpha Authority, "Give an ability", other players' life/poison, all graveyards
process.env.TOP = '1';
const CC = require('./cards');
const WANT = ['Dark Depths', 'Gemstone Mine', 'Reckoner Bankbuster', 'Golgari Grave-Troll', 'Diregraf Colossus', 'Astral Cornucopia', 'Nine-Lives Familiar', 'Ezuri, Claw of Progress', 'Llanowar Elves', 'Grizzly Bears',
  "Captain N'ghathrod", 'Pact of Negation', 'Divination', 'Island', 'Alpha Authority', 'Lightning Bolt', 'Sol Ring', 'Forest'];
CC.cards.push(...CC.topCards('all.json').filter(c => WANT.includes(c.name) && !CC.cards.some(x => x.name === c.name)));
const H = require('./h'); const {sleep, waitFor, check} = H;
(async () => {
  const server = H.http.createServer(); H.ws.createServer({server}, H.aedes.handle); await new Promise(r => server.listen(H.PORT, r));
  const browser = await H.chromium.launch();
  try {
    const G = await H.player(browser, 'Georges', H.deckFor('Edgar Markov'), 'host', 'r36a'); await sleep(300);
    const K = await H.player(browser, 'Kim', H.deckFor('Krenko, Mob Boss'), 'join', 'r36a'); await sleep(300);
    const L = await H.player(browser, 'Lee', H.deckFor('Krenko, Mob Boss'), 'join', 'r36a');
    const ALL = [G, K, L];
    await waitFor(G, () => OPP.size === 2, null, 30000); await waitFor(L, () => OPP.size === 2, null, 30000);
    await G.click('[data-act="goFirst"]'); await sleep(800);
    for (const p of ALL) await p.evaluate(() => { window.__want = null; setInterval(() => { const m = UI.modal; if (!m || m.__d) return; m.__d = 1; try {
      const w = window.__want ? new RegExp(window.__want, 'i') : null;
      if (m.type === 'choice'){ const os = (m.options || []).filter(o => !o.disabled); const o = (w && os.find(o => w.test(o.label))) || os[0]; m.resolve(o?.value); closeModal(); }
      else if (m.run){ m.run(window.__X ?? 3); closeModal(); }
      else if (m.type === 'pick'){ m.resolve((m.cards || []).slice(0, 1).map(c => c.id)); closeModal(); }
      else if (m.type === 'target'){ const i = (m.cands || []).findIndex(c => c.ok); m.resolve(i >= 0 ? [m.cands[i]] : []); closeModal(); } } catch (e){} }, 100); });
    const passAll = async (n = 4) => { for (let i = 0; i < n; i++){ for (const p of ALL) await p.evaluate(() => { if (myBox()) doPass(); }); await sleep(150); } };
    const start = p => p.evaluate(() => { const pn = phaseNow(); if (pn.mine && S.untapN < pn.n) startMyTurn(); });
    await start(G);
    for (let i = 0; i < 20 && !(await G.evaluate(() => phaseNow().ph === 3)); i++){ await G.evaluate(() => { if (!stackAll().length && !UI.modal) nextAction(); }); await passAll(1); }
    const put = (p, nm, where = 'bf') => p.evaluate(([nm, where]) => { const a = [...DICT.values()].find(a => a.n === nm); const c = {id:S.nid++, k:a.k, x:30, y:30, sk:false}; if (where === 'bf'){ S.hand.push(c); moveCard(c.id, 'bf'); } else { S[where].push(c); commit(); } return c.id; }, [nm, where]);
    const cast = async (nm, X) => { await G.evaluate(([nm, X]) => { window.__X = X; const a = [...DICT.values()].find(a => a.n === nm); const c = {id:S.nid++, k:a.k}; S.hand.push(c); S.pool = {...emptyPool(), C:20, W:5, U:5, B:5, R:5, G:5}; beginCast(c, 'hand'); }, [nm, X]); await sleep(700); await passAll(6); await sleep(400); };
    const on = nm => G.evaluate(nm => { const c = S.bf.filter(c => cname(c) === nm).pop(); return c ? {nc:c.nc || {}, cp:c.cp || 0} : null; }, nm);

    // ---- enter-with counters
    await G.evaluate(() => { const k = [...DICT.values()].find(a => a.n === 'Grizzly Bears').k; for (let i = 0; i < 3; i++) S.gy.push({id:S.nid++, k}); commit(); });
    await put(G, 'Dark Depths'); check((await on('Dark Depths')).nc.ice === 10, 'Dark Depths enters with ten ice counters');
    await put(G, 'Gemstone Mine'); check((await on('Gemstone Mine')).nc.mining === 3, 'Gemstone Mine enters with three mining counters');
    await cast('Reckoner Bankbuster'); check((await on('Reckoner Bankbuster'))?.nc.charge === 3, 'Reckoner Bankbuster enters with three charge counters');
    await cast('Astral Cornucopia', 3); check((await on('Astral Cornucopia'))?.nc.charge === 3, 'Astral Cornucopia with X=3: three charge counters');
    await cast('Golgari Grave-Troll'); check((await on('Golgari Grave-Troll'))?.cp === 3, 'Golgari Grave-Troll: a +1/+1 counter per creature card in the graveyard (3)');
    await cast('Diregraf Colossus'); check((await on('Diregraf Colossus'))?.cp === 0, 'Diregraf Colossus with no Zombies in the graveyard: no counters (was 1)');
    await cast('Nine-Lives Familiar'); check((await on('Nine-Lives Familiar'))?.nc.revival === 8, 'Nine-Lives Familiar cast: eight revival counters');

    // ---- Ezuri: only creatures with power 2 or less
    await G.evaluate(() => { S.pc = {}; commit(); });
    await cast('Ezuri, Claw of Progress'); await cast('Llanowar Elves'); await cast('Grizzly Bears');
    check(await G.evaluate(() => (S.pc || {}).experience) === 2, 'Ezuri: Elves and Bears give 2 experience, Ezuri itself (3 power) none');

    // ---- Alpha Authority grants hexproof
    const bearId = await G.evaluate(() => S.bf.filter(c => cname(c) === 'Grizzly Bears').pop().id);
    await G.evaluate(id => { const a = [...DICT.values()].find(a => a.n === 'Alpha Authority'); S.bf.push({id:S.nid++, k:a.k, att:{pid:MYPID, id}, x:60, y:60}); commit(); }, bearId);
    check(await G.evaluate(id => hasKw(S.bf.find(c => c.id === id), 'hexproof'), bearId), 'Alpha Authority: the enchanted creature has hexproof');

    // ---- Give an ability by hand
    await G.evaluate(id => { const c = S.bf.find(c => c.id === id); c.sk = true; cardMenu(id, 100, 100); }, bearId);
    check(await G.evaluate(() => !!document.querySelector('#menu [data-act="f36kw"]')), 'card menu has "Give an ability…"');
    await G.evaluate(() => { window.__want = '^haste|^Until end of turn'; document.querySelector('#menu [data-act="f36kw"]').click(); }); await sleep(800);
    check(await G.evaluate(id => { const c = S.bf.find(c => c.id === id); return hasKw(c, 'haste') && !c.sk; }, bearId), 'gave the Bears haste until end of turn');
    await G.evaluate(id => { cardMenu(id, 100, 100); window.__want = '^flying|permanently'; document.querySelector('#menu [data-act="f36kw"]').click(); }, bearId); await sleep(800);
    check(await G.evaluate(id => (S.bf.find(c => c.id === id).ekw || []).includes('flying'), bearId), 'gave the Bears flying permanently');
    await G.evaluate(() => { window.__want = null; });

    // ---- other players' life and poison
    const KP = await K.evaluate(() => MYPID), LP = await L.evaluate(() => MYPID);
    const kl0 = await K.evaluate(() => S.life);
    await G.evaluate(pid => { ACT.f36opp({dataset:{pid}, getBoundingClientRect:() => ({left:100, bottom:100})}); document.querySelector('#menu [data-act="f36life"][data-n="-5"]').click(); }, KP); await sleep(1500);
    await G.evaluate(pid => { ACT.f36opp({dataset:{pid}, getBoundingClientRect:() => ({left:100, bottom:100})}); document.querySelector('#menu [data-act="f36psn"][data-n="1"]').click(); }, KP); await sleep(1500);
    const k1 = await K.evaluate(() => ({life:S.life, psn:S.psn}));
    check(k1.life === kl0 - 5 && k1.psn === 1, `took 5 life from Kim and gave her a poison counter by hand (${kl0} → ${k1.life}, poison ${k1.psn})`);
    check(await G.evaluate(() => document.querySelectorAll('.opp [data-act="f36opp"]').length) === 2, 'each opponent has a ± button');

    // ---- Captain N'ghathrod: only my Horrors' damage
    await put(G, "Captain N'ghathrod");
    const libs = () => Promise.all([K, L].map(p => p.evaluate(() => S.lib.length)));
    const l0 = await libs(); await sleep(1500);
    check(JSON.stringify(await libs()) === JSON.stringify(l0), 'nobody mills when Captain enters');
    await G.evaluate(() => { S.stk = []; S.bf.forEach(c => { if (/Captain/.test(cname(c))) c.sk = false; }); commit(); passTurn(); }); await sleep(1200); await start(K);
    await K.evaluate(() => { const a = [...DICT.values()].find(a => a.n === 'Grizzly Bears'); S.bf.push({id:S.nid++, k:a.k, x:10, y:10, sk:false}); commit(); setPhase(4); }); await sleep(600);
    for (let i = 0; i < 30 && !(await K.evaluate(() => S.cb && S.cb.step === 'atk')); i++){ await passAll(1); await K.evaluate(() => { if (S.cb && S.cb.step !== 'atk' && !stackAll().length) nextAction(); }); }
    const bid = await K.evaluate(() => S.bf.find(c => cname(c) === 'Grizzly Bears')?.id); const ll0 = await L.evaluate(() => S.lib.length); const lif0 = await L.evaluate(() => S.life);
    await K.evaluate(([h, k]) => { UI.atkSel = {[h]:'p:' + k}; renderCombatPanel(); }, [bid, LP]); await K.click('#cbpanel [data-act="atkGo"]').catch(() => {}); await passAll();
    if (await waitFor(L, () => !!document.querySelector('#cbpanel [data-act="blkGo"]'), null, 8000)) await L.click('#cbpanel [data-act="blkGo"]');
    for (let i = 0; i < 20; i++){ await passAll(1); if (await L.evaluate(l => S.life < l, lif0)) break; } await sleep(1500); await passAll();
    check(await L.evaluate(() => S.life) === lif0 - 2 && await L.evaluate(() => S.lib.length) === ll0, "Kim's Bears hit Lee: Lee takes 2 and does NOT mill from Georges's Captain");
    await K.evaluate(() => { S.stk = []; S.cb = null; commit(); }); await sleep(500);

    // ---- Pact of Negation: pay at the next upkeep
    await K.evaluate(() => { passTurn(); }); await sleep(1200); await start(L); await L.evaluate(() => { S.stk = []; passTurn(); }); await sleep(1200); await start(G);
    for (let i = 0; i < 20 && !(await G.evaluate(() => phaseNow().ph === 3)); i++){ await G.evaluate(() => { if (!stackAll().length && !UI.modal) nextAction(); }); await passAll(1); }
    await G.evaluate(() => { window.__want = 'Divination|^Pay'; const f = n => [...DICT.values()].find(a => a.n === n).k; for (const nm of ['Divination', 'Pact of Negation']){ const c = {id:S.nid++, k:f(nm)}; S.hand.push(c); } S.pool = {...emptyPool(), U:9, C:9};
      beginCast(S.hand.find(c => cname(c) === 'Divination'), 'hand'); setTimeout(() => beginCast(S.hand.find(c => cname(c) === 'Pact of Negation'), 'hand'), 80); });
    await sleep(1200); await passAll(8); await sleep(600);
    check(await G.evaluate(() => (S.f36pact || []).length === 1), 'Pact of Negation: the upkeep payment is waiting');
    await G.evaluate(() => { const k = [...DICT.values()].find(a => a.n === 'Island').k; for (let i = 0; i < 5; i++) S.bf.push({id:S.nid++, k, x:5 + i * 3, y:80}); S.stk = []; S.pool = emptyPool(); passTurn(); }); await sleep(1000);
    for (const p of [K, L]){ await start(p); await p.evaluate(() => { S.stk = []; passTurn(); }); await sleep(1200); }
    await start(G); await sleep(2000);
    const pg = await G.evaluate(() => ({lost:S.lost, log:S.log.slice(-6).map(e => e.s).join(' / ')}));
    check(!pg.lost && /Pact of Negation: paid \{3\}\{U\}\{U\}/.test(pg.log), `at my upkeep I paid {3}{U}{U} for the Pact (${pg.log.slice(0, 160)})`);

    // ---- all graveyards
    await K.evaluate(() => { S.gy = []; for (const nm of ['Llanowar Elves', 'Lightning Bolt', 'Sol Ring', 'Forest']){ const a = [...DICT.values()].find(a => a.n === nm); if (a) S.gy.push({id:S.nid++, k:a.k}); } commit(); }); await sleep(1200);
    await G.evaluate(() => ACT.f36allGy()); await sleep(500);
    check(await G.evaluate(() => UI.modal && UI.modal.type === 'allgy' && document.querySelectorAll('#modal [data-act="f36agTab"]').length >= 4), 'All graveyards window with type tabs');
    await G.evaluate(() => { const b = [...document.querySelectorAll('#modal [data-act="f36take"]')].find(b => info(b.dataset.k)?.n === 'Lightning Bolt' && b.dataset.to === 'hand'); b.click(); }); await sleep(2500);
    check(await G.evaluate(() => S.hand.some(c => cname(c) === 'Lightning Bolt')), "took Lightning Bolt from Kim's graveyard into my hand");
  } catch (e){ console.log('ERROR', e.message, e.stack); check(false, 'no exceptions'); }
  finally { await browser.close(); server.close(); H.aedes.close(); console.log(`\n${H.results.length - H.fails()} passed, ${H.fails()} failed`); process.exit(0); }
})();
