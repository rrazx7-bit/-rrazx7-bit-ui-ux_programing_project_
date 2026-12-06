// Recreate the same accidental-reset task on both revisions of the offline site.
const { createRequire } = require('node:module');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, mkdirSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { resolve, join } = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');

const root = resolve(__dirname, '../..');
const { chromium, expect } = createRequire(join(root, 'tests', 'package.json'))('@playwright/test');
const output = resolve(process.argv[2] || 'usability-proof');
const baseline = '7a04a9511896fdfa4af89c93ad109a3cf11a0d86';
const files = ['index.html', 'style.css', 'script.js', 'assets/images/service-preview.svg', 'week1/index.html'];
const savedName = '도서관 자료 조사';
const draftName = '연습용 메모';
const course = '정보활용';
const due = '2030-12-10';
const lines = [];
function record(line) { lines.push(line); console.log(line); }

function extractSite(ref, archiveFile, folder) {
  execFileSync('git', ['archive', '--format=zip', '-o', archiveFile, ref, '--', ...files], { cwd: root });
  const names = execFileSync('unzip', ['-Z1', archiveFile], { encoding: 'utf8' }).trim().split('\n').filter(name => !name.endsWith('/'));
  assert.deepEqual(names.sort(), [...files].sort());
  mkdirSync(folder);
  execFileSync('unzip', ['-q', archiveFile, '-d', folder]);
  return pathToFileURL(join(folder, 'index.html')).href;
}

async function nav(page, target) {
  const toggle = page.locator('#menu-toggle');
  if (await toggle.isVisible() && (await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
  await page.locator('#main-nav a[href="#' + target + '"]').click();
  await expect(page).toHaveURL(new RegExp('#' + target + '$'));
}
async function enterReview(page, title, withDate) {
  await page.locator('#plan-title').fill(title);
  await page.locator('#plan-course').fill(course);
  await page.locator('#plan-next-details').click();
  await page.locator('#plan-deadline-mode').selectOption(withDate ? 'date' : 'none');
  if (withDate) await page.locator('#plan-date').fill(due);
  await page.locator('#plan-next-options').click();
  await expect(page.locator('#plan-summary-title')).toHaveText(title);
}
async function capture(page, tag, width) {
  // Anchor both screenshots to the same plan section and viewport; don't alter page content or styles.
  await page.locator('#plan-flow').evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(output, tag + '-' + width + '.png'), animations: 'disabled' });
}
async function scenario(browser, file, width, old) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 1, locale: 'ko-KR', reducedMotion: 'reduce', offline: true });
  try {
    const page = await ctx.newPage();
    page.setDefaultTimeout(10000);
    const jsErrors = [], network = [];
    page.on('pageerror', err => jsErrors.push(err.message));
    page.on('request', req => { if (/^https?:/.test(req.url())) network.push(req.url()); });
    await page.goto(file);
    await expect(page.locator('#about img')).toHaveJSProperty('complete', true);
    expect(await page.locator('#about img').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');

    // Register a real existing item, rather than injecting storage state.
    await nav(page, 'plan-flow');
    await page.locator('#plan-next-details').click();
    await expect(page.locator('#plan-title')).toBeFocused();
    await expect(page.locator('#plan-title-error')).toBeVisible();
    await enterReview(page, savedName, true);
    await page.locator('#plan-finish').click();
    await page.locator('#plan-confirm-submit').click();
    await page.locator('#plan-view-list').click();
    await expect(page.locator('#saved-task-list .saved-task-title')).toHaveText([savedName]);
    await page.locator('#saved-task-list [data-action="open"]').click();
    await expect(page.locator('#saved-detail-title')).toHaveText(savedName);
    await page.keyboard.press('Escape');
    await expect(page.locator('#saved-task-dialog')).toBeHidden();
    await page.locator('#saved-new-plan').click();
    await enterReview(page, draftName, false);
    await page.reload();
    await expect(page.locator('.plan-step[data-step="3"]')).toBeVisible();
    await expect(page.locator('#plan-summary-deadline')).toHaveText('마감일 없음');

    // Matched action: Enter while the draft-reset control is focused.
    const reset = page.locator('#draft-discard');
    await reset.press('Enter');
    if (old) {
      await expect(page.locator('.plan-step[data-step="1"]')).toBeVisible();
      await expect(page.locator('#plan-title')).toHaveValue('');
      await expect(page.locator('#saved-task-list .saved-task-title')).toHaveText([savedName]);
      await capture(page, 'before', width);
      await page.reload();
      await expect(page.locator('#plan-title')).toHaveValue('');
      record(width + 'px, before: reset once → empty first step, draft still gone after reload; previously saved task retained.');
    } else {
      const dialog = page.locator('#draft-confirm');
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText(draftName);
      await expect(page.locator('#draft-keep')).toBeFocused();
      const fits = await dialog.evaluate(d => {
        const boxes = [d, ...d.querySelectorAll('button')].map(el => el.getBoundingClientRect());
        return boxes.every(b => b.left >= 0 && b.right <= document.documentElement.clientWidth + 1 && b.top >= 0 && b.bottom <= window.innerHeight + 1);
      });
      assert.ok(fits, 'Dialog and all actions must fit the viewport');
      await capture(page, 'after', width);
      await page.keyboard.press('Escape');
      await expect(reset).toBeFocused();
      await expect(page.locator('#plan-summary-title')).toHaveText(draftName);
      await reset.press('Enter');
      await page.locator('#draft-keep').press('Enter');
      await expect(dialog).toBeHidden();
      await page.reload();
      await expect(page.locator('.plan-step[data-step="3"]')).toBeVisible();
      await expect(page.locator('#plan-summary-title')).toHaveText(draftName);
      await expect(page.locator('#plan-summary-course')).toHaveText(course);
      await expect(page.locator('#plan-summary-deadline')).toHaveText('마감일 없음');
      await reset.press('Enter');
      await page.locator('#draft-confirm-discard').press('Enter');
      await expect(page.locator('#plan-title')).toBeFocused();
      await page.reload();
      await expect(page.locator('.plan-step[data-step="1"]')).toBeVisible();
      await expect(page.locator('#plan-title')).toHaveValue('');
      await nav(page, 'my-tasks');
      await expect(page.locator('#saved-task-list .saved-task-title')).toHaveText([savedName]);
      await page.getByRole('link', { name: '초기 버전 보기' }).click();
      await expect(page).toHaveURL(/\/week1\/index\.html$/);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('모아봄');
      record(width + 'px, after: protected draft named; safe default focus; Escape / continue restore data. Confirm discard → blank after reload; only the original saved item remains.');
      record(width + 'px, offline ZIP: image, styles, menu, blank-title recovery, registration, list, task details, keyboard and early-version link passed.');
    }
    assert.deepEqual(jsErrors, []);
    assert.deepEqual(network, []);
  } finally { await ctx.close(); }
}

(async () => {
  mkdirSync(output, { recursive: true });
  const temp = mkdtempSync(join(tmpdir(), 'moabom-proof-'));
  let browser;
  try {
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
    const before = extractSite(baseline, join(temp, 'before.zip'), join(temp, 'before'));
    const after = extractSite(head, join(output, 'moabom-week14.zip'), join(temp, 'after'));
    browser = await chromium.launch();
    record('Chromium ' + browser.version() + ' · extracted ZIPs opened via file:// with networking offline');
    record('Before: ' + baseline + ' / After: ' + head);
    for (const width of [390, 1100]) {
      await scenario(browser, before, width, true);
      await scenario(browser, after, width, false);
    }
    writeFileSync(join(output, 'checks.txt'), lines.join('\n') + '\n');
  } finally {
    if (browser) await browser.close();
    rmSync(temp, { recursive: true, force: true });
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
