// Open the hand-in links in two fresh browsers without login, then check the actual image bytes.
const { resolve, join } = require('node:path');
const { createRequire } = require('node:module');
const { readFileSync } = require('node:fs');
const assert = require('node:assert/strict');
const { setTimeout: wait } = require('node:timers/promises');
const root = resolve(__dirname, '../..');
const { chromium, firefox, expect } = createRequire(join(root, 'tests/package.json'))('@playwright/test');
const repo = 'rrazx7-bit/-rrazx7-bit-ui-ux_programing_project_';
const site = 'https://rrazx7-bit.github.io/-rrazx7-bit-ui-ux_programing_project_/';
const gh = 'https://github.com/' + repo;
const baseline = '65394246ce9f0dbfa9816edb4ecae0758cf1861b';
const imgs = ['final-before', 'final-after', 'final-result'].map(n => 'docs/images/' + n + '.png');
const pages = [
  [site, '#about .lead'],
  [site + '#my-tasks', '#saved-heading'],
  [gh, 'main'],
  [gh + '/blob/main/README.md', 'main'],
  [gh + '/blob/' + baseline + '/README.md', 'main'],
  [gh + '/blob/main/docs/final-checklist.md', 'main'],
  ...imgs.map(p => [gh + '/blob/main/' + p, 'main'])
];
async function open(page, url, selector) {
  for (let n = 1; n <= 4; n++) {
    try {
      const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 });
      if (resp) assert.equal(resp.status(), 200, url);
      // A hash-only second navigation is same-document, with no second HTTP response.
      assert.equal(new URL(page.url()).pathname.replace(/\/$/, ''), new URL(url).pathname.replace(/\/$/, ''));
      await expect(page.locator(selector).first()).toBeVisible({ timeout: 10000 });
      console.log((resp ? resp.status() : 'same-document') + ' ' + url);
      return;
    } catch (e) { if (n >= 4) throw e; await wait(3000 * n); }
  }
}
(async () => {
  for (const type of [chromium, firefox]) {
    const browser = await type.launch();
    try {
      const ctx = await browser.newContext({ viewport: { width: type === firefox ? 1100 : 390, height: 900 }, locale: 'ko-KR' });
      const page = await ctx.newPage();
      console.log(type.name() + ' ' + browser.version() + ', fresh profile, signed out');
      for (const [url, selector] of pages) await open(page, url, selector);
      for (const p of imgs) {
        const raw = 'https://raw.githubusercontent.com/' + repo + '/main/' + p + '?v=' + process.env.GITHUB_SHA;
        const resp = await ctx.request.get(raw);
        assert.equal(resp.status(), 200, raw);
        assert.ok(readFileSync(join(root, p)).equals(await resp.body()), p + ': published PNG must match the checked-in file');
      }
      await ctx.close();
    } finally { await browser.close(); }
  }
  console.log('All submission pages opened and the three screenshots matched the committed image files.');
})().catch(e => {console.error(e); process.exitCode = 1;});
