// v42: take back a play — table vote (majority) and the admin
const H = require('./h'); const {sleep, waitFor, check} = H;
(async () => {
  const server = H.http.createServer(); H.ws.createServer({server}, H.aedes.handle); await new Promise(r => server.listen(H.PORT, r));
  const browser = await H.chromium.launch();
  try {
    const mk = await browser.newContext(); const mp = await mk.newPage(); await H.route(mp); await mp.goto(H.FILE);
    const cfg = await mp.evaluate(() => admCreate('correct horse battery staple')); await mk.close(); process.env.PT_ADMIN_CFG = JSON.stringify(cfg);
    const G = await H.player(browser, 'Georges', H.deckFor('Edgar Markov'), 'host', 'r42a'); await sleep(300);
    const K = await H.player(browser, 'Kim', H.deckFor('Krenko, Mob Boss'), 'join', 'r42a'); await sleep(300);
    const L = await H.player(browser, 'Lee', H.deckFor('Krenko, Mob Boss'), 'join', 'r42a');
    const ALL = [G, K, L];
    await waitFor(G, () => OPP.size === 2, null, 30000); await waitFor(L, () => OPP.size === 2, null, 30000);
    await G.click('[data-act="goFirst"]'); await sleep(1200);
    const KP = await K.evaluate(() => MYPID);
    // a "play" by Georges: Kim loses 3 life (Kim's copy) and Georges discards a card (Georges's copy), both logged
    const gh0 = await G.evaluate(() => S.hand.length), kl0 = await K.evaluate(() => S.life);
    await G.evaluate(() => { const c = S.hand[0]; moveCard(c.id, 'gy'); log('discarded ' + cname(c) + ' (oops)'); commit(); }); await sleep(1500);
    await K.evaluate(() => { S.life -= 3; log('lost 3 life'); commit(); }); await sleep(1500);
    check(await G.evaluate(() => !!document.querySelector('[data-act="u42open"]')), 'the top bar has “⟲ Take back…”');
    // Georges asks to take back his discard
    await G.evaluate(() => { window.__tg = u42Recent().find(e => /oops/.test(e.s)); u42Propose(window.__tg); }); await sleep(1200);
    check(await K.evaluate(() => !!document.querySelector('#u42vote [data-act="u42y"]')) && await L.evaluate(() => !!document.querySelector('#u42vote [data-act="u42y"]')), 'Kim and Lee get the vote');
    await K.click('#u42vote [data-act="u42y"]');   // Georges + Kim = 2 of 3
    check(await waitFor(G, n => S.hand.length === n, gh0, 8000), "majority yes: Georges's discard is taken back (card back in hand)");
    check(await K.evaluate(l => S.life === l, kl0), "everything after it is rewound too: Kim's later life loss is undone");
    check(await G.evaluate(() => S.log.some(e => /⟲ took back: discarded/.test(e.s))), 'the log says what was taken back');
    await sleep(4500);
    // Kim loses 3 again; Lee asks to take it back; Georges and Kim say no
    await K.evaluate(() => { S.life -= 3; log('lost 3 life again'); commit(); }); await sleep(1500);
    await L.evaluate(() => { u42Propose(u42Recent().find(e => /lost 3 life again/.test(e.s))); }); await sleep(1200);
    await G.click('#u42vote [data-act="u42n"]'); await K.click('#u42vote [data-act="u42n"]'); await sleep(1500);
    check(await K.evaluate(l => S.life === l - 3, kl0), 'majority no: nothing changes');
    check(await L.evaluate(() => /Voted down/.test(document.getElementById('u42vote')?.textContent || '')), 'Lee sees it was voted down');
    await sleep(4500);
    // the admin takes back Kim's life loss with no vote
    const actx = await browser.newContext({viewport:{width:1400, height:900}});
    await actx.addInitScript(([port, adm]) => { window.PT_BROKERS = ['ws://localhost:' + port]; window.PT_ADMIN_CFG = JSON.parse(adm); }, [H.PORT, JSON.stringify(cfg)]);
    const A = await actx.newPage(); await H.route(A); await A.goto(H.FILE + '#admin'); await sleep(900);
    await A.fill('#admPw', 'correct horse battery staple'); await A.click('[data-adm="login"]'); await waitFor(A, () => ADM.on, null, 15000);
    await A.evaluate(() => admWatch('r42a')); await waitFor(A, () => ADM.boards.size === 3, null, 15000); await sleep(800);
    check(await A.evaluate(() => [...document.querySelectorAll('[data-adm="undo"]')].some(b => /lost 3 life again/.test(b.dataset.s))), 'the admin sees the recent plays with “Take back”');
    await A.evaluate(() => { window.confirm = () => true; [...document.querySelectorAll('[data-adm="undo"]')].find(b => /lost 3 life again/.test(b.dataset.s)).click(); });
    check(await waitFor(K, l => S.life === l, kl0, 8000), "admin: Kim's life loss taken back straight away");
  } catch (e){ console.log('ERROR', e.message, e.stack); check(false, 'no exceptions'); }
  finally { await browser.close(); server.close(); H.aedes.close(); console.log(`\n${H.results.length - H.fails()} passed, ${H.fails()} failed`); process.exit(0); }
})();
