import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
/* Props Edge: parlay lab, cheat sheet, board, ledger and the card studio.
   The model files are stubbed so the page is checked, not today's real slate. */
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const SITE = path.resolve(process.cwd(), '../../_site');
const TYPES = {'.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml'};
const server = createServer(async (request, response) => {
  let pathname = decodeURIComponent(new URL(request.url, 'http://local').pathname);
  if (pathname.endsWith('/')) pathname += 'index.html';
  const file = path.resolve(SITE, '.' + pathname);
  if (!file.startsWith(SITE)) return response.writeHead(403).end();
  try {
    response.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
    response.end(await readFile(file));
  } catch (_) { response.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;

const start = '2026-12-20T18:00:00Z';
const leg = (player, market, side, line, price, probability, matchup) => ({
  id: `${player}-${market}-${side}-${line}`.toLowerCase().replace(/\s+/g, '_'),
  sport: 'NFL', event_id: String(['BUF @ HOU','DAL @ NYG','NO @ DET'].indexOf(matchup)+401), matchup, start_time: start, player, team: matchup.split(' ')[0],
  market, side, line, pick: `${player} ${side} ${line ?? ''} ${market.toLowerCase()}`.trim(),
  price_american: price, price_decimal: price > 0 ? 1 + price / 100 : 1 + 100 / Math.abs(price),
  price_source: 'model', book: 'DraftKings line · model price', line_source: 'DraftKings line via ESPN',
  model_prob: probability, samples: 6,
  projection: 60, recent: [55, 62, 71], confidence: 0.6, group: market === 'Anytime touchdown' ? 'touchdown' : 'receiving',
  reason: `${player} reason line for ${market}.`,
});
const legs = [
  leg('Alpha Player', 'Anytime touchdown', 'yes', null, 150, 0.44, 'BUF @ HOU'),
  leg('Bravo Player', 'Receiving yards', 'over', 58.5, -120, 0.55, 'BUF @ HOU'),
  leg('Charlie Player', 'Receptions', 'over', 4.5, 110, 0.48, 'DAL @ NYG'),
  leg('Delta Player', 'Anytime touchdown', 'yes', null, 260, 0.3, 'DAL @ NYG'),
];
// The book moved this one and the player is a game-time call: both must show on the leg.
legs[1].open_line = 49.5;
legs[1].status = 'questionable';
// A line the model invented: it belongs on the board but never on a parlay.
const modelOnly = leg('Echo Player', 'Rushing yards', 'over', 42.5, -110, 0.52, 'NO @ DET');
delete modelOnly.line_source;
modelOnly.book = 'Model line · model price';
legs.push(modelOnly);
const ticket = (id, scope, label, target, rows) => {
  const decimal = rows.reduce((total, row) => total * row.price_decimal, 1);
  return {
    id, scope, label, target, legs: rows, leg_count: rows.length,
    price_decimal: decimal, price_american: Math.round((decimal - 1) * 100),
    payout_on_10: 10 * decimal, model_prob: 0.12, independent_prob: 0.1, correlation_applied: 1.2,
    fair_american: 700, expected_value_on_10: 1.2, one_in: 8, estimated_prices: true, off_target: false,
    all_posted: rows.every(row => Boolean(row.line_source)),
    games: [...new Set(rows.map(row => row.matchup))], start_time: start,
  };
};
const parlays = {
  generated_at: start, targets: [1000, 5000, 10000, 30000, 50000],
  counts: {slate: 2, day: 0, game: 1}, estimated_prices: true, book_lines_only: true,
  tickets: [
    ticket('slate-1000-a', 'slate', 'Full slate', 1000, [legs[0], legs[2], legs[3]]),
    ticket('slate-5000-a', 'slate', 'Full slate', 5000, [legs[0], legs[2], legs[3], legs[1]]),
    ticket('game-1000-a', 'game', 'BUF @ HOU', 1000, [legs[0], legs[1]]),
  ],
};
const meta = {
  generated_at: new Date(Date.parse(start) - 3600000).toISOString(),
  counts: {legs: legs.length, parlays: parlays.tickets.length, book_priced_legs: 0, legs_on_book_lines: legs.length, projections: 40},
  odds_feed: {line_source: 'DraftKings lines via ESPN', quota: {}, window: {NFL: {hours_to_kickoff: 12, inside_window: true, window_hours: 36}}},
  estimated_prices: true, source_by_sport: {NFL: {source: 'ESPN public statistics', projections: 40, errors: []}},
  accuracy: {
    record: '38-27', legs: 65, settled: 65, hit_rate: 0.5846, average_predicted: 0.61, brier: 0.219,
    calibration_shrink: 1.0, calibration_active: false,
    buckets: [
      {from: 0.3, to: 0.45, legs: 18, predicted: 0.38, actual: 0.33},
      {from: 0.45, to: 0.6, legs: 26, predicted: 0.52, actual: 0.54},
      {from: 0.6, to: 0.8, legs: 21, predicted: 0.68, actual: 0.62},
    ],
    by_market: {
      'Receiving yards': {legs: 24, predicted: 0.55, actual: 0.54, record: '13-11'},
      'Anytime touchdown': {legs: 19, predicted: 0.44, actual: 0.42, record: '8-11'},
    },
  },
};

const browser = await chromium.launch({headless: true});
await mkdir('test-results',{recursive:true});
try {
  for (const width of [390, 1440]) {
    const context = await browser.newContext({viewport: {width, height: 900}, serviceWorkers: 'block'});
    const page = await context.newPage();
    // Keep the pregame fixture open regardless of the calendar on the runner.
    await page.clock.setFixedTime(new Date(Date.parse(start) - 3600000));
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('https://**/*', route => route.abort());
    await page.route('**/data/legs.json*', route => route.fulfill({contentType: 'application/json', body: JSON.stringify(legs)}));
    await page.route('**/data/parlays.json*', route => route.fulfill({contentType: 'application/json', body: JSON.stringify(parlays)}));
    await page.route('**/data/meta.json*', route => route.fulfill({contentType: 'application/json', body: JSON.stringify(meta)}));
    const nflGames=[{game_id:'401',date:start,week:4,season_type:2,away:'BUF',home:'HOU',away_name:'Buffalo Bills',home_name:'Houston Texans'}, {game_id:'499',date:start,week:4,season_type:2,away:'KC',home:'DEN'}, {game_id:'500',date:'2027-01-01T18:00Z',week:5,season_type:2,away:'DAL',home:'NYG'}];
    await page.route('**/nfl-edge-lab/data/games.json*',route=>route.fulfill({contentType:'application/json',body:JSON.stringify(nflGames)}));
    await page.route('**/nfl-edge-lab/data/meta.json*',route=>route.fulfill({contentType:'application/json',body:JSON.stringify({season:2026,current_week:{season_type:2,week:4},generated_at:new Date(Date.parse(start) - 3600000).toISOString()})}));
    const archive={schema:1,generated_at:'2026-12-21T12:00:00Z',records:parlays.tickets.map(t=>({...t,captured_at:'2026-12-19T12:00:00Z',result:'Pending'}))};
    let finalResults=[];
    await page.route('**/data/parlay-history.json*',route=>route.fulfill({contentType:'application/json',body:JSON.stringify((()=>{const raw=Buffer.from(JSON.stringify(archive));return {encoding:'gzip-base64',sha256:createHash('sha256').update(raw).digest('hex'),uncompressed_bytes:raw.length,data:gzipSync(raw).toString('base64')};})())}));
    await page.route('**/data/parlay-results.json*',route=>route.fulfill({contentType:'application/json',body:JSON.stringify({schema:1,records:finalResults})}));
    await page.goto(origin + '/props-edge/');

    await page.locator('.ticket').first().waitFor();
    assert.equal(await page.locator('.ticket').count(), 1, 'the first target shows its tickets');
    assert.match(await page.locator('#price-banner').textContent(), /model estimate/i, 'estimated prices are disclosed');
    assert.match(await page.locator('#price-banner').textContent(), /real DraftKings numbers/i, 'real lines are credited');
    assert.equal(await page.locator('.est').first().textContent(), 'EST PRICE · REAL LINE');
    assert.match(await page.locator('.ticket .placeable').first().textContent(), /RESEARCH/,
      'a scenario does not claim a verified combined price');
    assert.equal(await page.locator('.ticket .placeable.warn').count(), 1, 'scenario qualification is explicit');
    assert.match(await page.locator('#parlay-count').textContent(), /every leg is a line the book posts/);

    await page.locator('.target[data-target="5000"]').click();
    assert.match(await page.locator('.ticket .ticket-top').first().textContent(), /target \+5,000/i);
    const flagged = await page.locator('.legs li', {hasText: 'Bravo Player'}).first().textContent();
    assert.match(flagged, /QUESTIONABLE/, 'an injury flag travels with the leg');
    assert.match(flagged, /FROM 49\.5/, 'a moved line shows where it opened');
    await page.locator('.target[data-target="30000"]').click();
    assert.match(await page.locator('#parlays .empty').textContent(), /No parlay reached/i, 'an empty target explains itself');

    await page.locator('[data-scope="game"]').click();
    await page.locator('.target[data-target="1000"]').click();
    assert.equal(await page.locator('.ticket').count(), 1, 'same-game scope has its own tickets');
    assert.equal(await page.locator('.corr').count(), 0, 'unvalidated correlation boosts are removed');

    // Pasted odds replace the estimates, re-score a different line and re-price the ticket.
    await page.locator('[data-tab="parlays"]').click();
    await page.locator('[data-scope="slate"]').click();
    const beforePrice = await page.locator('.ticket .price').first().textContent();
    await page.locator('#paste-lines').click();
    await page.locator('#paste-game').selectOption('401');
    await page.locator('#paste-book').fill('Test Book');
    await page.locator('#paste-box').fill('Alpha Player anytime touchdown +240\nBravo Player over 49.5 receiving yards -105\nnonsense row');
    await page.locator('#paste-apply').click();
    assert.match(await page.locator('#paste-status').textContent(), /Read 2 lines, 1 matched/);
    await page.locator('#paste-close').click();
    assert.notEqual(await page.locator('.ticket .price').first().textContent(), beforePrice, 'a pasted price changes the ticket');
    assert.match(await page.locator('.ticket-top small').first().textContent(), /WITH YOUR LINES/);
    const estTags = await page.locator('.ticket').first().locator('.est').count();
    const legCount = await page.locator('.ticket').first().locator('.legs li').count();
    assert.ok(estTags < legCount, 'the pasted leg drops its estimate tag while the rest keep theirs');
    assert.equal(await page.locator('.ticket').first().locator('.legs li', {hasText: 'Alpha Player'}).locator('.est').count(), 0);
    await page.locator('[data-tab="board"]').click();
    assert.match(await page.locator('.board-row', {hasText: 'Bravo'}).first().textContent(), /58\.5/, 'a different unpublished line is not silently substituted');
    await page.locator('[data-tab="parlays"]').click();
    await page.locator('#paste-lines').click();
    await page.locator('#paste-clear').click();
    await page.locator('#paste-close').click();

    await page.locator('[data-tab="sheet"]').click();
    await page.locator('.sheet-row').first().waitFor();
    assert.equal(await page.locator('.sheet-row').count(), 2, 'touchdown sheet lists only touchdown legs');
    assert.equal((await page.locator('.sheet-prob').first().textContent()).trim(), '44%');
    await page.locator('#sheet-markets .chip', {hasText: 'Receiving yards'}).click();
    assert.equal(await page.locator('.sheet-row').count(), 1);

    await page.locator('[data-tab="board"]').click();
    assert.equal(await page.locator('.board-row').count(), legs.length - 1, 'the invented line is hidden by default');
    await page.locator('#real-only').uncheck();
    assert.equal(await page.locator('.board-row').count(), legs.length, 'unticking the filter shows the model lines too');
    await page.locator('#real-only').check();
    await page.locator('#board-search').fill('charlie');
    assert.equal(await page.locator('.board-row').count(), 1, 'search filters the board');
    await page.locator('.board-row button').click();
    await page.locator('#wager-price').fill('110');
    await page.locator('#wager-book').fill('Test Book');
    await page.locator('#wager-stake').fill('10');
    await page.getByRole('button',{name:'Save actual bet'}).click();

    await page.locator('[data-tab="record"]').click();
    assert.match(await page.locator('#record-kpis').textContent(), /38-27/, 'the graded record is published');
    assert.equal(await page.locator('#record-buckets .board-row').count(), 3, 'predicted versus actual is broken out');
    assert.equal(await page.locator('#record-markets .board-row').count(), 2, 'the record is split by market');
    assert.match(await page.locator('#record-cal').textContent(), /Calibration is diagnostic/, 'the calibration threshold is explained');

    await page.locator('[data-tab="ledger"]').click();
    assert.equal(await page.locator('.ledger-row').count(), 1, 'a single lands in the ledger');
    await page.locator('.ledger-row select[data-field="result"]').selectOption('Win');
    await page.locator('.ledger-row input[data-field="stake"]').fill('20');
    await page.locator('.ledger-row input[data-field="stake"]').blur();
    assert.match(await page.locator('#ledger-kpis').textContent(), /\$/, 'the ledger reports profit');

    await page.reload();
    await page.locator('.ledger-row').first().waitFor();
    assert.equal(await page.locator('.ledger-row').count(), 1, 'the ledger survives a reload, on the tab it was left on');
    await page.locator('.ledger-row button[data-field="remove"]').click();

    // A real parlay preserves structured selections and settles as one ticket.
    await page.locator('[data-tab="parlays"]').click();
    await page.locator('.ticket [data-action="ledger"]').first().click();
    await page.locator('#wager-price').fill('750');await page.locator('#wager-book').fill('Actual Test Book');await page.locator('#wager-stake').fill('10');
    await page.getByRole('button',{name:'Save actual bet'}).click();
    const stored=await page.evaluate(()=>window.PropsApp.state.ledger[0]);assert.equal(stored.parlay_snapshot.legs.length,3);assert.equal(stored.price_american,750);
    await page.locator('[data-tab="parlay-history"]').click();await page.locator('#parlay-history-source').selectOption('actual');
    await page.locator('.history-ticket summary').first().click();assert.match(await page.locator('#parlay-history-list').innerText(),/Alpha Player/);
    finalResults=stored.parlay_snapshot.legs.map(l=>({...l,result:'Win',actual:60,graded_at:'2026-12-21T10:00:00Z'}));
    await page.evaluate(()=>{Date.now=()=>Date.parse('2026-12-21T12:00:00Z');window.dispatchEvent(new CustomEvent('props:data'));});
    await page.waitForFunction(()=>window.PropsApp.state.ledger[0].result==='Win');
    assert.match(await page.locator('#parlay-history-kpis').innerText(),/1–0/);
    await page.locator('.history-ticket summary').first().click();assert.match(await page.locator('#parlay-history-list').innerText(),/\$75\.00/);
    const exportTicket=page.waitForEvent('download');await page.locator('#parlay-history-export').click();assert.match((await exportTicket).suggestedFilename(),/my-wagers\.json$/);
    await page.reload();await page.locator('#parlay-history-source').selectOption('actual');await page.locator('.history-ticket summary').first().waitFor();
    assert.match(await page.locator('#parlay-history-kpis').innerText(),/1–0/);
    await page.locator('#parlay-history-search').fill('nonexistent');assert.equal(await page.locator('.history-ticket').count(),0);await page.locator('#parlay-history-search').fill('');
    await page.locator('#parlay-history-source').selectOption('model');assert.equal(await page.locator('.history-ticket').count(),3);
    await page.screenshot({path:'test-results/props-parlay-history-'+width+'.png',fullPage:true});

    if (width === 1440) {
      await page.locator('[data-tab="parlays"]').click();
      await page.locator('.ticket [data-action="card"]').first().click();
      await page.locator('#card-canvas').waitFor();
      await page.waitForFunction(() => document.querySelector('#card-status').textContent.includes('leg'));
      const size = await page.evaluate(() => [document.querySelector('#card-canvas').width, document.querySelector('#card-canvas').height]);
      assert.equal(size[0], 1080, 'the parlay card renders at card width');
      assert.ok(size[1] >= 1350, 'the parlay card renders at card height');
      await page.locator('#card-close').click();
    }

    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll at ' + width);
    assert.deepEqual(errors, []);
    // Weekly matchup rankings reuse the current published legs and card studio.
    await page.evaluate(()=>{for(const l of window.PropsApp.state.legs)l.updated_at=new Date().toISOString();});
    await page.locator('[data-tab="games"]').click();
    await page.locator('.game-props-card').first().waitFor();
    assert.equal(await page.locator('#game-week').inputValue(),'2:4');
    assert.equal(await page.locator('.game-props-card').count(),2);
    assert.equal(await page.locator('.game-props-rows li').count(),2);
    assert.match(await page.locator('[data-game="499"]').textContent(),/No recent supported props/);
    assert.equal(await page.locator('#game-week option').count(),18);
    await page.locator('#game-matchup').selectOption('401');
    assert.equal(await page.locator('.game-props-card').count(),1);
    await page.locator('[data-game-action="save"]').click();
    assert.equal(await page.locator('[data-leg-result]').count(),2);
    await page.locator('[data-leg-result]').first().selectOption('Win');
    await page.locator('[data-leg-result]').nth(1).selectOption('Loss');
    assert.match(await page.locator('.game-ticket-record').textContent(),/1 WIN · 1 LOSS · 0 PENDING/);
    const frozen=await page.evaluate(()=>JSON.parse(localStorage.getItem('kevbot-game-prop-tickets-v1'))[0]);
    assert.equal(frozen.legs.length,2);
    await page.locator('#game-matchup').selectOption('499');
    assert.match(await page.locator('.game-props-card').textContent(),/No recent supported props/);
    await page.locator('#game-matchup').selectOption('401');
    await page.locator('#game-view').selectOption('saved');
    assert.equal(await page.locator('.game-props-card').count(),1);
    assert.match(await page.locator('.game-ticket-record').textContent(),/1 WIN · 1 LOSS/);
    // Force the component to initialize after the app restores #games.
    await page.route('**/game-props.js',async route=>{const response=await route.fetch();await new Promise(r=>setTimeout(r,400));await route.fulfill({response});});
    await page.reload();
    await page.locator('.game-ticket-record').waitFor();
    assert.match(await page.locator('.game-ticket-record').textContent(),/1 WIN · 1 LOSS/,'results survive reload');
    await page.locator('[data-leg-result]').first().selectOption('Auto');
    assert.match(await page.locator('.game-ticket-record').textContent(),/0 WIN · 1 LOSS · 1 PENDING/);
    await page.locator('#game-view').selectOption('live');
    await page.locator('#game-matchup').selectOption('all');

    await page.locator('#game-team').fill('buffalo');
    assert.equal(await page.locator('.game-props-card').count(),1);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'weekly cards fit viewport');
    await page.screenshot({path:`test-results/props-games-${width}.png`,fullPage:true});
    await page.locator('[data-game-action="card"]').click();
    await page.waitForFunction(()=>document.querySelector('#card-status').textContent.includes('TOP 2'));
    assert.match(await page.locator('#card-status').textContent(),/BUF @ HOU/);
    await page.locator('#card-close').click();
    await page.locator('#game-team').fill('');
    await page.locator('#game-week-next').click();
    assert.equal(await page.locator('#game-week').inputValue(),'2:5');
    assert.equal(await page.locator('.game-props-card').count(),1);
    await page.locator('#game-week-prev').click();
    assert.equal(await page.locator('#game-week').inputValue(),'2:4');
    assert.deepEqual(errors,[],'weekly props cause no script errors');
    await context.close();
  }
  console.log('Props browser: parlay targets, same-game scope, cheat sheet, board, ledger and card studio passed');
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
