// v38: the admin — live tables list, watch & control, signed commands, badge, wrong password, forged commands ignored
const H = require('./h'); const {sleep, waitFor, check} = H;
(async () => {
  const server = H.http.createServer(); H.ws.createServer({server}, H.aedes.handle); await new Promise(r => server.listen(H.PORT, r));
  const browser = await H.chromium.launch();
  try {
    // 1. make an admin key in a browser, the way the setup screen does
    const mk = await browser.newContext(); const mp = await mk.newPage(); await H.route(mp); await mp.goto(H.FILE);
    const cfg = await mp.evaluate(() => admCreate('correct horse battery staple'));
    const fake = await mp.evaluate(() => admCreate('someone else entirely'));
    check(!!cfg.pub && !!cfg.lock && !JSON.stringify(cfg).includes('correct horse'), 'setup code has the public keys and the locked private keys, not the password');
    await mk.close();
    process.env.PT_ADMIN_CFG = JSON.stringify(cfg);
    const G = await H.player(browser, 'Georges', H.deckFor('Edgar Markov'), 'host', 'r38a'); await sleep(300);
    const K = await H.player(browser, 'Kim', H.deckFor('Krenko, Mob Boss'), 'join', 'r38a');
    await waitFor(G, () => OPP.size === 1, null, 30000); await G.click('[data-act="goFirst"]'); await sleep(2500);
    // 2. the admin, in another browser
    const actx = await browser.newContext({viewport:{width:1400, height:900}});
    await actx.addInitScript(([port, adm]) => { window.PT_BROKERS = ['ws://localhost:' + port]; window.PT_ADMIN_CFG = JSON.parse(adm); }, [H.PORT, JSON.stringify(cfg)]);
    const A = await actx.newPage(); A.on('pageerror', e => check(false, 'admin page error: ' + e.message)); await H.route(A); await A.goto(H.FILE);
    check(await A.evaluate(() => !document.getElementById('admLink') && !/Admin/.test(document.getElementById('lobby').textContent)), 'no Admin link in the lobby');
    await A.evaluate(() => { location.hash = '#admin'; }); await sleep(800);
    await A.fill('#admPw', 'wrong password!!'); await A.click('[data-adm="login"]'); await sleep(2500);
    check(await A.evaluate(() => !ADM.on && /Wrong password/.test(document.getElementById('admMsg').textContent)), 'a wrong password is refused');
    await A.fill('#admPw', 'correct horse battery staple'); await A.click('[data-adm="login"]');
    check(await waitFor(A, () => ADM.on, null, 15000), 'logged in with the right password');
    await G.evaluate(() => admAnnounce()); await K.evaluate(() => admAnnounce());
    check(await waitFor(A, () => !!document.querySelector('[data-adm="watch"][data-code="r38a"]'), null, 15000), 'the live table r38a shows in the admin list');
    check(await A.evaluate(() => /Georges/.test(document.getElementById('admScr').textContent) && /Kim/.test(document.getElementById('admScr').textContent)), 'with both players');
    await A.click('[data-adm="watch"][data-code="r38a"]');
    check(await waitFor(G, () => !!document.getElementById('admBadge'), null, 10000), 'players see the small 👑 in the top-right corner');
    check(await waitFor(A, () => ADM.boards.size === 2, null, 15000), 'the admin sees both boards');
    const KP = await K.evaluate(() => MYPID);
    const kl = await K.evaluate(() => S.life);
    await A.click(`[data-adm="lifeD"][data-pid="${KP}"][data-d="-5"]`);
    check(await waitFor(K, l => S.life === l - 5, kl, 8000), "admin took 5 of Kim's life");
    check(await K.evaluate(() => !S.log.some(e => /Admin/.test(e.s))), "nothing about it in Kim's log");
    await A.click(`[data-adm="reveal"][data-pid="${KP}"]`);
    check(await waitFor(A, pid => ADM.revealed.has(pid) && ADM.revealed.get(pid).hand.length > 0, KP, 8000), "admin sees Kim's hand");
    const hid = await A.evaluate(pid => ADM.revealed.get(pid).hand[0].id, KP);
    await A.click(`[data-adm="move"][data-pid="${KP}"][data-id="${hid}"][data-to="bf"]`);
    check(await waitFor(K, id => S.bf.some(c => c.id === id), hid, 8000), "admin put a card from Kim's hand onto her battlefield");
    // a command signed with some other key does nothing
    const before = await K.evaluate(() => S.life);
    await A.evaluate(async ([fk, pid]) => { const keys = ADM.keys; const L = fk.lock; const pk = await crypto.subtle.deriveKey({name:'PBKDF2', salt:admB64.dec(L.salt), iterations:600000, hash:'SHA-256'}, await crypto.subtle.importKey('raw', new TextEncoder().encode('someone else entirely'), 'PBKDF2', false, ['deriveKey']), {name:'AES-GCM', length:256}, false, ['decrypt']);
      const priv = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM', iv:admB64.dec(L.iv)}, pk, admB64.dec(L.ct))));
      ADM.keys = {...keys, sig:await crypto.subtle.importKey('jwk', priv.sig, {name:'ECDSA', namedCurve:'P-256'}, false, ['sign'])};
      admCmd('lifeD', pid, {d:-20}); ADM.keys = keys; }, [fake, KP]);
    await sleep(3000);
    check(await K.evaluate(() => S.life) === before, 'a command signed with a different key is ignored');
    await sleep(800); await A.screenshot({path:'/tmp/adm1.png'}); await A.click('[data-adm="games"]'); await sleep(500); await A.screenshot({path:'/tmp/adm2.png'});
    check(await waitFor(G, () => !document.getElementById('admBadge'), null, 10000), 'the badge goes away when the admin leaves the table');
  } catch (e){ console.log('ERROR', e.message, e.stack); check(false, 'no exceptions'); }
  finally { await browser.close(); server.close(); H.aedes.close(); console.log(`\n${H.results.length - H.fails()} passed, ${H.fails()} failed`); process.exit(0); }
})();
