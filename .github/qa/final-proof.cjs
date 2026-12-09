const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdirSync, writeFileSync } = require('node:fs');
const { createServer } = require('node:http');
const { resolve, join } = require('node:path');
const { createRequire } = require('node:module');
const root = resolve(__dirname, '../..');
const { chromium, firefox, expect } = createRequire(join(root, 'tests/package.json'))('@playwright/test');
const published = 'https://rrazx7-bit.github.io/-rrazx7-bit-ui-ux_programing_project_/';
const baseline = '65394246ce9f0dbfa9816edb4ecae0758cf1861b';
const title = '도서관 자료 조사', course = '정보활용';
const output = resolve(process.argv[2] || 'final-proof');
const notes = [];
function record(line) { notes.push(line); console.log(line); }

async function oldSite() {
  const files = { 'index.html': 'text/html; charset=utf-8', 'style.css': 'text/css; charset=utf-8', 'script.js': 'text/javascript; charset=utf-8', 'assets/images/service-preview.svg': 'image/svg+xml' };
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html';
    if (!Object.hasOwn(files, path)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': files[path] });
    res.end(execFileSync('git', ['show', baseline + ':' + path], { cwd: root }));
  });
  await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok));
  return { server, url: 'http://127.0.0.1:' + server.address().port + '/' };
}

async function nav(page, id) {
  if (!await page.locator('#main-nav').isVisible()) await page.locator('#menu-toggle').click();
  await page.locator('#main-nav a[href="#' + id + '"]').click();
  await expect(page).toHaveURL(new RegExp('#' + id + '$'));
}
async function tabTo(page, selector) {
  const target = page.locator(selector);
  for (let i = 0; i < 80; i++) {
    if (await target.evaluate(el => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}
async function capture(page, name, selector, block) {
  await page.locator(selector).evaluate((el, block) => el.scrollIntoView({ block, behavior: 'instant' }), block);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(output, name + '.png'), animations: 'disabled' });
}
async function fits(page, scope) {
  assert.ok(await page.locator(scope).evaluate(section => {
    const w = document.documentElement.clientWidth;
    const els = [...section.querySelectorAll('button, input, select, h2, h3, p, dd')].filter(e => e.getClientRects().length);
    return document.documentElement.scrollWidth <= w + 1 && els.every(e => { const r = e.getBoundingClientRect(); return r.left >= -1 && r.right <= w + 1; });
  }), 'Displayed text and controls must fit the viewport width');
}

async function scenario(browser, url, old, width, photos) {
  const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, locale: 'ko-KR', deviceScaleFactor: 1, reducedMotion: 'reduce' });
  try {
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    page.setDefaultTimeout(12000);
    const resp = await page.goto(url);
    assert.equal(resp.status(), 200);
    await expect(page.locator('#about .lead')).toContainText('대학생');
    await expect(page.locator('#about img')).toHaveJSProperty('complete', true);
    assert.ok(await page.locator('#about img').evaluate(img => img.naturalWidth > 0));
    assert.notEqual(await page.locator('body').evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)');

    // Start at the public home. Use the real keyboard sequence to reach the plan and correct the blank title.
    if (width <= 768) {
      await tabTo(page, '#menu-toggle');
      await page.keyboard.press('Enter');
    }
    await tabTo(page, '#main-nav a[href="#plan-flow"]');
    await page.keyboard.press('Enter');
    await expect(page.locator('#plan-title')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#plan-title-error')).toHaveText('과제 이름을 입력해 주세요.');
    await page.keyboard.insertText(title);
    await expect(page.locator('#plan-title-error')).toHaveText('');
    await page.keyboard.press('Tab');
    await expect(page.locator('#plan-course')).toBeFocused();
    await page.keyboard.insertText(course);
    await page.keyboard.press('Enter');
    await expect(page.locator('#plan-deadline-mode')).toBeFocused();
    await page.locator('#plan-deadline-mode').selectOption('none');
    await expect(page.locator('#plan-date')).toBeDisabled();
    await tabTo(page, '#plan-next-options');
    await page.keyboard.press('Enter');
    await expect(page.locator('#plan-summary-title')).toHaveText(title);
    await nav(page, 'my-tasks');
    // A refresh while looking at the list recreates the concealed third-step draft.
    await page.reload();
    await expect(page.locator('#plan-flow')).toBeHidden();
    const open = page.locator('#saved-new-plan'), keep = page.locator('#draft-keep');
    await open.press('Enter');
    await expect(page.locator('#draft-confirm-name')).toHaveText(title);
    await expect(keep).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/#my-tasks$/);
    await expect(open).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(keep).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#draft-confirm')).toBeHidden();
    if (old) {
      await expect(page).toHaveURL(/#my-tasks$/);
      await expect(open).toBeFocused();
      await expect(page.locator('#plan-flow')).toBeHidden();
      await capture(page, 'final-before-390', '#my-tasks', 'start');
      record('Before: explicit “계속 작성하기” returned to the empty list, not the draft.');
    } else {
      await expect(page).toHaveURL(/#plan-flow$/);
      await expect(page.locator('#plan-review-title')).toBeFocused();
      await expect(page.locator('#plan-progress')).toContainText('3 / 3');
      await expect(page.locator('#plan-summary-title')).toHaveText(title);
      await expect(page.locator('#plan-summary-course')).toHaveText(course);
      await expect(page.locator('#plan-summary-deadline')).toHaveText('마감일 없음');
      await fits(page, '#plan-flow');
      if (photos) await capture(page, 'final-after-390', '#plan-flow', 'start');
      await page.reload();
      await expect(page.locator('#plan-summary-title')).toHaveText(title);
      await expect(page.locator('#plan-summary-course')).toHaveText(course);
      await expect(page.locator('#plan-progress')).toContainText('3 / 3');
      await tabTo(page, '#plan-finish');
      await page.keyboard.press('Enter');
      await expect(page.locator('#plan-confirm-cancel')).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(page.locator('#plan-confirm-submit')).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.locator('#plan-save-message')).toHaveAttribute('data-state', 'success');
      await expect(page.locator('#plan-view-list')).toBeFocused();
      await page.keyboard.press('Enter');
      const card = page.locator('#saved-task-list .saved-task-card');
      await expect(card).toHaveCount(1);
      await expect(card.locator('.saved-task-title')).toHaveText(title);
      await expect(card.locator('.saved-deadline')).toHaveText('마감일 없음');
      await fits(page, '#my-tasks');
      if (photos) await capture(page, 'final-saved-390', '#saved-task-list', 'center');
      await card.locator('[data-action="open"]').press('Enter');
      await expect(page.locator('#saved-detail-course')).toHaveText(course);
      // Native Escape restores focus immediately, then queues a close event. Wait for
      // the application's close handler before sending a second keyboard action.
      await page.locator('#saved-task-dialog').evaluate(el => {
        window.qaObservedDetailClose = false;
        el.addEventListener('close', () => { window.qaObservedDetailClose = true; }, { once: true });
      });
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => window.qaObservedDetailClose);
      await expect(card.locator('[data-action="open"]')).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(card.locator('[data-action="toggle"]')).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(card.locator('.saved-status')).toHaveText('완료');
      await page.locator('#saved-filter [data-filter="done"]').click();
      await expect(page.locator('#saved-result')).toHaveText('완료 과제 1개 표시');
      await expect(card.locator('.saved-status')).toHaveText('완료');
      await page.reload();
      await expect(card.locator('.saved-status')).toHaveText('완료');
      // Explicitly clear one new, unsaved draft and reload: the finished task must remain.
      await open.click();
      await page.locator('#plan-title').fill('버릴 메모');
      await page.locator('#draft-discard').click();
      await page.locator('#draft-confirm-discard').click();
      await page.reload();
      await expect(page.locator('#plan-title')).toHaveValue('');
      await nav(page, 'my-tasks');
      await expect(card.locator('.saved-task-title')).toHaveText(title);
      await expect(card.locator('.saved-status')).toHaveText('완료');
      record(browser.browserType().name() + ' ' + browser.version() + ', ' + width + 'px: published home → plan → blank-title recovery → named review → list/Esc → explicit resume → refresh → confirmation → one saved task → details → completed filter → draft reset/reload. No horizontal overflow or page errors.');
    }
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
}

async function failOnce(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR' });
  try {
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      let once = true;
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function(key, val) {
        if (once && this === localStorage && key === 'moabom.tasks.v1') {
          once = false;
          throw new DOMException('QA: fail the first list write', 'QuotaExceededError');
        }
        return original.call(this, key, val);
      };
    });
    await page.goto(published);
    await nav(page, 'plan-flow');
    await page.locator('#plan-title').fill('저장 다시 시도');
    await page.locator('#plan-course').fill(course);
    await page.locator('#plan-next-details').click();
    await page.locator('#plan-deadline-mode').selectOption('none');
    await page.locator('#plan-next-options').click();
    await page.locator('#plan-finish').click();
    await page.locator('#plan-confirm-submit').click();
    await expect(page.locator('#plan-save-message')).toHaveAttribute('data-state', 'error');
    await expect(page.locator('#plan-save-button')).toBeFocused();
    await expect(page.locator('#plan-done-title-text')).toHaveText('저장 다시 시도');
    await expect(page.locator('#plan-done-course')).toHaveText(course);
    await expect(page.locator('#saved-task-list li')).toHaveCount(0);
    await page.keyboard.press('Enter');
    await expect(page.locator('#plan-save-message')).toHaveAttribute('data-state', 'success');
    await page.locator('#plan-view-list').click();
    await expect(page.locator('#saved-task-list .saved-task-title')).toHaveText(['저장 다시 시도']);
    record('Isolated published Chromium context: one simulated storage quota error → data and retry focus retained → keyboard retry saved exactly one task.');
  } finally { await ctx.close(); }
}

(async () => {
  mkdirSync(output, { recursive: true });
  const git = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  record('Compared baseline ' + baseline + ' against ' + published + ' matching ' + git + ' on ' + new Date().toISOString() + '.');
  const { server, url } = await oldSite();
  let chrome, ff;
  try {
    chrome = await chromium.launch();
    await scenario(chrome, url, true, 390, false);
    await scenario(chrome, published, false, 390, true);
    await failOnce(chrome);
    ff = await firefox.launch();
    await scenario(ff, published, false, 1100, false);
    writeFileSync(join(output, 'checks.txt'), notes.join('\n') + '\n');
  } finally {
    if (ff) await ff.close();
    if (chrome) await chrome.close();
    server.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
