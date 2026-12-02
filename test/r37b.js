// v37: delve with Scryfall's real wording ("Delve (Each card you exile …)"), convoke and improvise reminder text
process.env.TOP = '1';
const CC = require('./cards');
const C = (name, mana, cmc, type, text) => ({object:'card', id:'x-' + name.replace(/\W/g, ''), oracle_id:'o-' + name.replace(/\W/g, ''), name, mana_cost:mana, cmc, type_line:type, oracle_text:text, colors:['U'], color_identity:['U'], legalities:{commander:'legal'}, layout:'normal', image_uris:{normal:'', small:'', art_crop:'', png:''}, set:'tst', rarity:'rare'});
for (const n of ['Treasure Cruise', 'Dig Through Time', 'Venerated Loxodon']) { const i = CC.cards.findIndex(c => c.name === n); if (i >= 0) CC.cards.splice(i, 1); }
CC.cards.push(C('Treasure Cruise', '{7}{U}', 8, 'Sorcery', 'Delve (Each card you exile from your graveyard while casting this spell pays for {1}.)\nDraw three cards.'));
CC.cards.push(C('Dig Through Time', '{6}{U}{U}', 8, 'Instant', 'Delve (Each card you exile from your graveyard while casting this spell pays for {1}.)\nLook at the top seven cards of your library. Put two of them into your hand and the rest on the bottom of your library in any order.'));
CC.cards.push(...CC.topCards('all.json').filter(c => ['Grizzly Bears', 'Llanowar Elves'].includes(c.name) && !CC.cards.some(x => x.name === c.name)));
const H = require('./h'); const {sleep, waitFor, check} = H;
(async () => {
  const server = H.http.createServer(); H.ws.createServer({server}, H.aedes.handle); await new Promise(r => server.listen(H.PORT, r));
  const browser = await H.chromium.launch();
  try {
    const G = await H.player(browser, 'Georges', H.deckFor('Edgar Markov'), 'host', 'r37b'); await sleep(300);
    const K = await H.player(browser, 'Kim', H.deckFor('Krenko, Mob Boss'), 'join', 'r37b');
    await waitFor(G, () => OPP.size === 1, null, 30000); await G.click('[data-act="goFirst"]'); await sleep(800);
    await G.evaluate(() => { const pn = phaseNow(); if (pn.mine && S.untapN < pn.n) startMyTurn(); });
    for (let i = 0; i < 20 && !(await G.evaluate(() => phaseNow().ph === 3)); i++){ await G.evaluate(() => { if (!stackAll().length && !UI.modal) nextAction(); }); await K.evaluate(() => { if (myBox()) doPass(); }); await sleep(300); }
    await G.evaluate(() => { window.__M = []; setInterval(() => { const m = UI.modal; if (!m || m.__d) return; m.__d = 1; window.__M.push(m.type + ': ' + (m.title || '')); try { if (m.type === 'pick'){ m.resolve((m.cards || []).slice(0, m.max || 0).map(c => c.id)); closeModal(); } else if (m.type === 'choice'){ m.resolve((m.options || []).find(o => !o.disabled)?.value); closeModal(); } } catch (e){} }, 100); });
    for (const nm of ['Treasure Cruise', 'Dig Through Time']){
      const r = await G.evaluate(nm => { const f = n => [...DICT.values()].find(a => a.n === n).k; S.gy = []; for (let i = 0; i < 7; i++) S.gy.push({id:S.nid++, k:f('Grizzly Bears')}); S.ex = []; const c = {id:S.nid++, k:f(nm)}; S.hand.push(c); S.pool = {...emptyPool(), U:2}; window.__M = []; const ck = castCheck(c, 'hand'); beginCast(c, 'hand'); return ck.ok; }, nm);
      await sleep(1200); for (let i = 0; i < 10; i++){ for (const p of [G, K]) await p.evaluate(() => { if (myBox()) doPass(); }); await sleep(200); }
      const s = await G.evaluate(() => ({ex:S.ex.length, gy:S.gy.length, pool:S.pool.U, M:window.__M, log:S.log.slice(-4).map(e => e.s)}));
      check(r, `${nm}: castable with only {U}{U} and 7 cards in the graveyard`);
      check(s.M.some(m => /Delve/.test(m)) && s.ex >= 6, `${nm}: delve exiled ${s.ex} graveyard cards to pay (${JSON.stringify(s).slice(0, 200)})`);
      await G.evaluate(() => { S.stk = []; commit(); });
    }
  } catch (e){ console.log('ERROR', e.message); check(false, 'no exceptions'); }
  finally { await browser.close(); server.close(); H.aedes.close(); console.log(`\n${H.results.length - H.fails()} passed, ${H.fails()} failed`); process.exit(0); }
})();
