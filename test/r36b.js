// v36: change a bot's life/poison by hand and remove a bot from the game
process.env.ALL = '1';
const H = require('./h'); const fs = require('fs'); const path = require('path');
const clean = t => t.split('\n').map(l => l.replace(/\s*\([A-Z0-9]{2,6}\)\s*[\w★-]*\s*(\*F\*)?\s*$/, '')).join('\n');
const realDeck = n => clean(fs.readFileSync(path.join(__dirname, '../decks/' + n + '.txt'), 'utf8'));
const {sleep, check} = H;
(async () => {
  const server = H.http.createServer(); H.ws.createServer({server}, H.aedes.handle); await new Promise(r => server.listen(H.PORT, r));
  const browser = await H.chromium.launch();
  try {
    const ctx = await browser.newContext({viewport:{width:1400, height:900}});
    await ctx.addInitScript(port => { window.PT_BROKERS = ['ws://localhost:' + port]; window.PT_RESP_MS = 1500; }, H.PORT);
    const page = await ctx.newPage(); page.on('pageerror', e => console.log('  [pageerror]', e.message));
    await H.route(page); await page.goto(H.FILE);
    const save = async (name, text) => { await page.evaluate(() => lobbyPage('decks')); await page.fill('#deckIn', text); await page.click('#loadBtn');
      await page.waitForFunction(() => /Deck ready/.test(document.querySelector('#deckStatus').textContent), null, {timeout:60000});
      await page.evaluate(n => { LOBBY.deckName = n; const i = document.querySelector('#deckNameIn'); if (i) i.value = n; }, name);
      const b = await page.$('[data-act="saveDeck"]'); if (b && await b.isVisible()) await b.click(); else await page.evaluate(() => saveDeck());
      return page.evaluate(n => savedDecks().find(r => r.name === n)?.id, name); };
    const me = await save('Edgar me', realDeck('edgar')); const bd = await save('Edgar bot', realDeck('edgar'));
    await page.evaluate(id => ACT.loadSaved({dataset:{id}}), me); await page.fill('#nameIn', 'Georges'); await page.evaluate(() => lobbyPage('play'));
    await page.click('#botPanel [data-botn="3"]');
    for (const s of [0, 1]){ await page.selectOption(`#botPanel [data-seat="${s}"] [data-botf="level"]`, 'easy').catch(() => {}); await page.selectOption(`#botPanel [data-seat="${s}"] [data-botf="deck"]`, 'saved:' + bd); }
    await page.evaluate(() => { BOTUI.speed = 0.3; }); await page.click('#botStart'); await page.waitForSelector('#game:not([hidden])', {timeout:20000});
    check(await H.waitFor(page, () => BOTHOST.bots.length === 2 && BOTHOST.bots.every(b => b.st && b.st.kept && b.st.pid) && OPP.size >= 2, null, 90000), 'two bots sat down');
    await sleep(1500);
    const pids = await page.evaluate(() => [...OPP.keys()]);
    const bw = pid => page.evaluate(pid => { const s = OPP.get(pid); return s ? {life:s.life, psn:s.psn || 0} : null; }, pid);
    const b0 = await bw(pids[0]);
    check(await page.evaluate(() => document.querySelectorAll('.opp [data-act="f36opp"]').length) === 2, 'each bot has a ± button');
    await page.evaluate(pid => { ACT.f36opp({dataset:{pid}, getBoundingClientRect:() => ({left:100, bottom:100})}); }, pids[0]);
    check(await page.evaluate(() => !!document.querySelector('#menu [data-act="f36botOut"]')), 'the bot menu offers "Remove this bot from the game"');
    await page.evaluate(() => document.querySelector('#menu [data-act="f36life"][data-n="-10"]').click()); await sleep(2500);
    await page.evaluate(pid => { ACT.f36opp({dataset:{pid}, getBoundingClientRect:() => ({left:100, bottom:100})}); document.querySelector('#menu [data-act="f36psn"][data-n="1"]').click(); }, pids[0]); await sleep(2500);
    const b1 = await bw(pids[0]);
    check(b1 && b1.life === b0.life - 10 && b1.psn === b0.psn + 1, `bot: −10 life and +1 poison by hand (${JSON.stringify(b0)} → ${JSON.stringify(b1)})`);
    await page.evaluate(pid => { ACT.f36opp({dataset:{pid}, getBoundingClientRect:() => ({left:100, bottom:100})}); document.querySelector('#menu [data-act="f36botOut"]').click(); }, pids[1]); await sleep(5000);
    const r = await page.evaluate(() => ({bots:BOTHOST.bots.length, players:players().map(p => p.nm), opps:document.querySelectorAll('.opp').length}));
    check(r.bots === 1 && r.players.length === 2 && r.opps === 1, `removed the second bot: ${JSON.stringify(r)}`);
  } catch (e){ console.log('ERROR', e.message); check(false, 'no exceptions'); }
  finally { await browser.close(); server.close(); H.aedes.close(); console.log(`\n${H.results.length - H.fails()} passed, ${H.fails()} failed`); process.exit(0); }
})();
