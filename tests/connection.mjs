// A slow connection: the phone opens before Firebase has connected, which is
// what Amy's iPhone has been doing. The page should say it's connecting rather
// than show zeros, a log saved meanwhile should show at once (so a photo or
// note can go on it), and the Speed check should record all of it.
import { launch, boot, dailyLogs, logSteps, Checks } from './boot.mjs';
import { mkdirSync } from 'node:fs';
const OUT = new URL('./.out/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const c = new Checks('connection');
const browser = await launch();
const time = new Date(2026, 11, 1, 21, 30);
const logs = dailyLogs(new Date(2025, 9, 1), new Date(2026, 10, 30));
const antTotal = logs.filter((l) => l.userId === 'user1').reduce((a, l) => a + l.steps, 0);
const visible = (page, sel) => page.isVisible(sel).catch(() => false);
const text = (page, sel) => page.textContent(sel).catch(() => '');
const report = (page) => page.inputValue('#speed-report');

// --- Connecting takes a few seconds -------------------------------------------
let { page, errors, context } = await boot(browser, { time, fixture: { logs, connectAfter: 3000 } });
try {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  c.check('waiting: the header says it is connecting', (await text(page, '#sync-status')) === 'Connecting…' && await visible(page, '#sync-status'));
  c.check('waiting: the bars say they are fetching, not 0 steps',
    (await text(page, '#ant-progress-row')).includes('Fetching your steps') && !(await text(page, '#ant-progress-row')).includes('0 steps') && !(await page.$('.card-ant .progress-bar-track')));
  await page.screenshot({ path: OUT + 'connection-waiting.png', clip: { x: 0, y: 0, width: 390, height: 420 } });

  // Log tonight's steps before the connection is up.
  const modal = await logSteps(page, 'Ant', 4321);
  const first = await page.$eval('#user1-log .log-entry', (n) => n.textContent).catch(() => '');
  c.check('waiting: a log saved now shows at once', first.includes('4,321'), first.trim().slice(0, 30));
  c.check('waiting: with its photo, place and note buttons ready', !!(await page.$('#user1-log .log-entry .edit-photo')) && !!(await page.$('#user1-log .log-entry .edit-note')));
  c.check('waiting: no celebration worked out from half the data', modal === null, modal);
  c.check('waiting: the totals still wait', (await text(page, '#ant-progress-row')).includes('Fetching your steps'));

  // Add a note to it straight away.
  const id = await page.$eval('#user1-log .log-entry .edit-note', (b) => b.dataset.id);
  await page.click(`#user1-log .edit-note[data-id="${id}"]`);
  await page.fill('#m-note', 'Lovely evening walk');
  await page.click('#modal-confirm');
  await page.waitForTimeout(200);
  c.check('waiting: a note goes on it at once', (await text(page, '#user1-log')).includes('Lovely evening walk'));

  // The connection comes up.
  await page.waitForTimeout(3200);
  c.check('connected: the header line goes', !(await visible(page, '#sync-status')));
  const bar = await text(page, '#ant-progress-row');
  c.check('connected: the bars show the real total, tonight included',
    bar.includes((antTotal + 4321 - logs.filter((l) => l.userId === 'user1' && l.date < new Date(2026, 9, 1)).reduce((a, l) => a + l.steps, 0)).toLocaleString('en-GB')), bar.split('\n').slice(0, 3).join(' | '));
  c.check('connected: the full list is back, newest first', (await page.$$eval('#user1-log .log-entry', (n) => n.length)) === 60
    && (await page.$eval('#user1-log .log-entry', (n) => n.textContent)).includes('4,321'));
  c.check('connected: the note is still on it', (await text(page, '#user1-log')).includes('Lovely evening walk'));
  const stored = await page.evaluate(() => {
    const k = Object.keys(window.__fb.cols).find((p) => /challengeData$/.test(p));
    return window.__fb.cols[k].get('user1').steps;
  });
  c.check('connected: the counter went up on the server', stored === antTotal + 4321, `${stored} vs ${antTotal + 4321}`);

  // The Speed check tells the story.
  await page.click('#speed-btn');
  await page.waitForTimeout(150);
  const summary = await text(page, '#speed-body table');
  const r = await report(page);
  c.check('speed check: opens from the foot of the page', await visible(page, '#speed-report'));
  const live = /First data from the server(\d+\.\d) s/.exec(summary);
  c.check('speed check: shows when the server answered', live && Number(live[1]) >= 2.9 && Number(live[1]) < 5, summary.replace(/\s+/g, ' ').slice(0, 160));
  c.check('speed check: shows the save on screen at once and confirmed later',
    /on screen after 0\.\d s, confirmed after [23]\.\d s/.test(summary), summary.replace(/\s+/g, ' '));
  c.check('speed check: the timeline has each step in order', ['sign-in ready', 'listening for data', 'logs: first data from the saved copy', 'not connected: using the saved copy',
    'save started', 'save on screen', 'logs: data from the server', 'connected: live data', 'save confirmed by the server', 'steps on screen']
    .every((w, i, all) => r.includes(w) && (i === 0 || r.indexOf(w) >= r.indexOf(all[i - 1]) || ['save confirmed by the server', 'steps on screen'].includes(w))), r.slice(0, 600));
  c.check('speed check: nothing personal in the report', !r.includes('Lovely evening walk') && !r.includes('4,321') && !r.includes('4321'));
  await page.click('#speed-copy');
  await page.waitForTimeout(150);
  const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
  c.check('speed check: Copy report puts it on the clipboard', clip.startsWith('A to A Walking speed check') && (await text(page, '#speed-copied')).includes('Copied'));
  await page.locator('#modal-content').screenshot({ path: OUT + 'connection-speed-check.png' });

  // Turn on the sturdier connection and reopen.
  await page.check('#speed-sturdy');
  c.check('switch: says it takes effect on the next open', await visible(page, '#speed-reopen'));
  await page.click('#speed-reopen-now');
  await page.waitForTimeout(4200);
  const settings = await page.evaluate(() => window.__fb.firestoreSettings || null);
  c.check('switch: the next open uses the sturdier connection', settings && settings.experimentalForceLongPolling === true, JSON.stringify(settings));
  await page.click('#speed-btn');
  await page.waitForTimeout(150);
  c.check('switch: the report says which connection', (await report(page)).includes('Connection: sturdier'));
  const options = await page.$$eval('#speed-session option', (o) => o.map((x) => x.textContent));
  c.check('earlier opens are kept', options.length >= 2 && options[0] === 'This open', options.join(', '));
  await page.selectOption('#speed-session', '1');
  await page.waitForTimeout(100);
  c.check('an earlier open can be looked at', (await report(page)).includes('save on screen') && (await report(page)).includes('Connection: normal'));
  await page.uncheck('#speed-sturdy');
  await page.click('#modal-confirm');
  c.check('no errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  c.check('slow-connection run finished', false, String(e).split('\n')[0]);
  await page.screenshot({ path: OUT + 'connection-crash.png' }).catch(() => {});
}
await context.close();

// --- An ordinary open, then the connection drops ---------------------------
({ page, errors, context } = await boot(browser, { time, fixture: { logs } }));
try {
  c.check('ordinary open: no connecting line', !(await visible(page, '#sync-status')));
  c.check('ordinary open: the bars show at once', !!(await page.$('#ant-progress-row .progress-bar-track')));
  await page.click('#speed-btn');
  await page.waitForTimeout(100);
  const redraws = /Redraws(\d+), longest/.exec(await text(page, '#speed-body table'));
  c.check('ordinary open: the snapshots that land together are drawn once', redraws && Number(redraws[1]) <= 2, redraws && redraws[1]);
  await page.click('#modal-confirm');
  await page.evaluate(() => window.__fb.disconnect());
  await page.waitForTimeout(150);
  c.check('dropped: says it is offline', (await text(page, '#sync-status')).includes('Offline') && await visible(page, '#sync-status'));
  c.check('dropped: the bars keep the last data', !!(await page.$('#ant-progress-row .progress-bar-track')));
  await page.evaluate(() => window.__fb.connect());
  await page.waitForTimeout(150);
  c.check('back: the offline line goes', !(await visible(page, '#sync-status')));
  c.check('no errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  c.check('ordinary run finished', false, String(e).split('\n')[0]);
}
await context.close();

// --- Someone just looking, on a slow connection ------------------------------
({ page, errors, context } = await boot(browser, { time, fixture: { logs, connectAfter: 1500, user: null, rules: 'locked' } }));
try {
  c.check('visitor: connecting, not zeros', (await text(page, '#ant-progress-row')).includes('Fetching your steps'));
  await page.waitForTimeout(1800);
  c.check('visitor: then the data', !!(await page.$('#ant-progress-row .progress-bar-track')));
  c.check('visitor: and nothing written', (await page.evaluate(() => window.__fb.writes.length)) === 0);
  c.check('no errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  c.check('visitor run finished', false, String(e).split('\n')[0]);
}
await context.close();

await browser.close();
c.done();
