// The app boots, renders both of you, and the everyday loop works: log steps,
// see them, delete them. Everything else assumes this much.
import { launch, boot, dailyLogs, logSteps, Checks, realStyles } from './boot.mjs';

const c = new Checks('smoke');
const browser = await launch();
const logs = dailyLogs(new Date(2025, 9, 1), new Date(2026, 9, 1));
const { page, errors } = await boot(browser, { fixture: { logs } });

c.check('both profiles to pick from', (await page.$$('#user-selector button')).length === 2);
c.check('both progress cards render', await page.isVisible('#ant-progress-row') && await page.isVisible('#amy-progress-row'));
// The list shows the newest 60 each; the rest are behind a button, so a year of
// logs isn't redrawn on every update.
const before = await page.$$eval('#user1-log .log-entry', (n) => n.length);
c.check('log lists show the newest 60 each', before === 60, before);
c.check('with older ones behind a button', await page.isVisible('#log-more'));

await logSteps(page, 'Ant', 12345);
const first = await page.$eval('#user1-log .log-entry', (n) => n.textContent);
c.check('a new log appears at the top', first.includes('12,345'), first.trim().slice(0, 40));
c.check('it shows the steps', (await page.textContent('#user1-log')).includes('12,345'));
await page.click('#log-more');
const more = await page.$$eval('#user1-log .log-entry', (n) => n.length);
c.check('Show older brings in more', more === 180, more);
const stored = await page.evaluate(() => [...window.__fb.cols[Object.keys(window.__fb.cols).find((k) => /challengeLogs$/.test(k))].values()].filter((l) => l.steps === 12345).length);
c.check('and it was written', stored === 1);

// The stored counter went up by the same amount.
const counter = () => page.evaluate(() => window.__fb.cols[Object.keys(window.__fb.cols).find((k) => /challengeData$/.test(k))].get('user1').steps);
const total = logs.filter((l) => l.userId === 'user1').reduce((a, l) => a + l.steps, 0);
c.check('the counter went up by 12,345', (await counter()) === total + 12345, `${await counter()} vs ${total + 12345}`);

// Delete it again through the modal.
const id = await page.evaluate(() => [...document.querySelectorAll('#user1-log .del-log')].find((b) => b.dataset.steps === '12345').dataset.id);
await page.click(`#user1-log .del-log[data-id="${id}"]`);
await page.click('#modal-confirm');
await page.waitForTimeout(300);
const gone = await page.evaluate((id) => !window.__fb.cols[Object.keys(window.__fb.cols).find((k) => /challengeLogs$/.test(k))].has(id), id);
c.check('delete removes it', gone && !(await page.textContent('#user1-log')).includes('12,345'));
c.check('and takes it off the counter', (await counter()) === total, `${await counter()} vs ${total}`);

c.check('no page errors', errors.length === 0, errors.join(' | '));
if (!realStyles) console.log('  (no tests/.deps — run sh tests/setup.sh for real styles)');
await browser.close();
c.done();
