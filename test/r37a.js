// v37: upkeep triggers (Mana Crypt) however the turn is started: phase chip, Untap everything, Start my turn, U
process.env.TOP = '1';
const CC = require('./cards');
const C = (name, mana, cmc, type, text) => ({object:'card', id:'x-' + name.replace(/\W/g, ''), oracle_id:'o-' + name.replace(/\W/g, ''), name, mana_cost:mana, cmc, type_line:type, oracle_text:text, colors:[], color_identity:[], legalities:{commander:'legal'}, layout:'normal', image_uris:{normal:'', small:'', art_crop:'', png:''}, set:'tst', rarity:'rare'});
const all = CC.topCards('all.json');
const WANT = ['Mana Vault', 'Basalt Monolith', 'Grim Monolith', 'Phyrexian Arena', 'Dark Confidant', 'Bitterblossom', 'Sulfuric Vortex', 'Krark\'s Thumb', 'Sylvan Library', 'Howling Mine', 'Smokestack', 'Braids, Cabal Minion', 'Tergrid\'s Lantern', 'Ancient Tomb'];
CC.cards.push(...all.filter(c => WANT.includes(c.name) && !CC.cards.some(x => x.name === c.name)));
if (!CC.cards.some(c => c.name === 'Mana Crypt')) CC.cards.push(C('Mana Crypt', '{0}', 0, 'Artifact', 'At the beginning of your upkeep, flip a coin. If you lose the flip, this artifact deals 3 damage to you.\n{T}: Add {C}{C}.'));
const H = require('./h'); const {sleep, waitFor, check} = H;
(async () => {
  const server = H.http.createServer(); H.ws.createServer({server}, H.aedes.handle); await new Promise(r => server.listen(H.PORT, r));
  const browser = await H.chromium.launch();
  try {
    const G = await H.player(browser, 'Georges', H.deckFor('Edgar Markov'), 'host', 'p42'); await sleep(300);
    const K = await H.player(browser, 'Kim', H.deckFor('Krenko, Mob Boss'), 'join', 'p42');
    await waitFor(G, () => OPP.size === 1, null, 30000); await G.click('[data-act="goFirst"]'); await sleep(800);
    await G.evaluate(() => { window.__M = []; setInterval(() => { const m = UI.modal; if (!m || m.__d) return; m.__d = 1; window.__M.push(m.type + ': ' + (m.title || '') + ' :: ' + (m.options || []).map(o => o.label).join(' / ')); try { if (m.type === 'choice'){ m.resolve((m.options || []).find(o => !o.disabled)?.value); closeModal(); } else if (m.type === 'pick'){ m.resolve((m.cards || []).slice(0, m.min || 0).map(c => c.id)); closeModal(); } } catch (e){} }, 100); });
    const start = p => p.evaluate(() => { const pn = phaseNow(); if (pn.mine && S.untapN < pn.n) startMyTurn(); });
    await start(G);
    const present = await G.evaluate(W => { const out = []; for (const nm of W){ const a = [...DICT.values()].find(a => a.n === nm); if (!a){ out.push(nm + ' MISSING'); continue; } S.bf.push({id:S.nid++, k:a.k, x:10, y:10, tap:true, sk:false}); } S.life = 40; commit(); return out; }, ['Mana Crypt']);
    console.log('missing', present);
    await G.evaluate(() => { UI.auto = false; });
    for (let t = 0; t < 4; t++){
      await G.evaluate(() => { S.stk = []; passTurn(); }); await sleep(900); await K.evaluate(() => { S.stk = []; passTurn(); }); await sleep(1200);
      await G.evaluate(() => { window.__M = []; window.__t0 = Date.now(); });
      await sleep(3000); const ph0 = await G.evaluate(() => JSON.stringify(phaseNow()) + ' btn:' + [...document.querySelectorAll('#phasebar button, #phasebar .phc')].map(b => b.textContent.trim()).join('|').slice(0, 200));
      if (t === 0) console.log('auto start state', ph0);
      // what a person does: press the big Next / main button until main phase
      const how = ['main chip', 'untap menu', 'start button', 'U key'][t];
      if (how === 'main chip'){ const chips = await G.$$('#phasebar .phc'); for (const c of chips){ if (/Main 1/.test(await c.textContent())){ await c.click(); break; } } }
      if (how === 'untap menu') await G.evaluate(() => ACT.untapAll());
      if (how === 'start button') await G.click('[data-act="startTurn"]').catch(e => console.log('no start btn'));
      if (how === 'U key') await G.keyboard.press('u');
      await sleep(800); console.log('  via', how, await G.evaluate(() => JSON.stringify(phaseNow())));
      for (let i = 0; i < 8; i++){ await K.evaluate(() => { if (myBox()) doPass(); }); await G.evaluate(() => { if (myBox()) doPass(); }); await sleep(250); }
      const R = await G.evaluate(() => ({life:S.life, crypt:S.bf.find(c => cname(c) === 'Mana Crypt')?.tap, log:[...LOGS.values()].filter(e => e.pid === MYPID && e.t >= window.__t0 - 3000).map(e => e.s).filter(s => /Crypt|coin|🪙|damage|life/i.test(s))}));
      check(R.log.some(s => /🪙 Mana Crypt/.test(s)), `turn started with ${how}: Mana Crypt flipped its coin (${R.log.filter(s => /🪙/.test(s)).join()})`);
    }
  } catch (e){ console.log('ERROR', e.message); check(false, 'no exceptions'); }
  finally { await browser.close(); server.close(); H.aedes.close(); console.log(`\n${H.results.length - H.fails()} passed, ${H.fails()} failed`); process.exit(0); }
})();
