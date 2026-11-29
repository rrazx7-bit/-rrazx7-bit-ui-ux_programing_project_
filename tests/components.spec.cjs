const { test, expect } = require('@playwright/test');

const storageKey = 'moabom.tasks.v1';

function watchErrors(page) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return errors;
}

async function visit(page, id) {
  const toggle = page.locator('#menu-toggle');
  if (await toggle.isVisible() && !await page.locator('#main-nav').isVisible()) await toggle.press('Enter');
  await page.locator(`#main-nav a[href="#${id}"]`).press('Enter');
  await expect(page).toHaveURL(new RegExp(`#${id}$`));
}

async function expectVisibleFocus(locator) {
  await expect(locator).toBeFocused();
  const state = await locator.evaluate(node => {
    const style = getComputedStyle(node);
    const rect = node.getBoundingClientRect();
    const front = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return {
      visible: node.matches(':focus-visible') && parseFloat(style.outlineWidth) >= 3 && style.outlineStyle !== 'none',
      inside: rect.left >= 0 && rect.right <= innerWidth + 1 && rect.top >= 0 && rect.bottom <= innerHeight + 1,
      uncovered: front === node || node.contains(front)
    };
  });
  expect(state).toEqual({ visible: true, inside: true, uncovered: true });
}

async function expectNoOverflow(page, selector) {
  const issues = await page.evaluate(selector => {
    const width = document.documentElement.clientWidth;
    const nodes = [...document.querySelectorAll(selector)];
    const visible = nodes.filter(node => node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden');
    return {
      page: document.documentElement.scrollWidth > width,
      outside: visible.filter(node => {
        const rect = node.getBoundingClientRect();
        return rect.left < -1 || rect.right > width + 1;
      }).map(node => node.id || node.className || node.tagName),
      clippedText: visible.filter(node => node.matches('p, h3, h4, button') &&
        getComputedStyle(node).display !== 'inline' && node.scrollWidth > node.clientWidth + 1)
        .map(node => node.id || node.textContent.trim())
    };
  }, selector);
  expect(issues).toEqual({ page: false, outside: [], clippedText: [] });
}

test('components: help accordion shares state rules and preserves the current plan', async ({ page }, testInfo) => {
  const errors = watchErrors(page);
  const width = testInfo.project.use.viewport.width;
  await page.goto('./#plan-flow', { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.locator('#plan-title').fill('도움말을 읽고 이어 쓸 계획');
  await page.locator('#plan-course').fill('서비스 기획');
  await visit(page, 'steps');

  const accordion = page.locator('#steps [data-accordion]');
  const names = ['storage', 'deadline', 'completion'];
  const buttons = names.map(name => page.locator(`#help-${name}-trigger`));
  await expect(accordion.locator('[data-accordion-trigger]')).toHaveCount(3);

  async function expectExpanded(name, expanded) {
    const button = page.locator(`#help-${name}-trigger`);
    const panel = page.locator(`#help-${name}-panel`);
    await expect(button).toHaveAttribute('aria-expanded', String(expanded));
    await expect(button).toHaveAttribute('aria-controls', `help-${name}-panel`);
    await expect(panel).toHaveAttribute('aria-labelledby', `help-${name}-trigger`);
    await expect(button.locator('.accordion-state')).toHaveAttribute('aria-hidden', 'true');
    await expect(button.locator('.accordion-state')).toHaveText(expanded ? '접기' : '펼치기');
    if (expanded) await expect(panel).toBeVisible();
    else await expect(panel).toBeHidden();
  }

  for (const name of names) await expectExpanded(name, false);
  await expect(buttons[0]).toHaveAccessibleName(/저장/);
  await expect(buttons[1]).toHaveAccessibleName(/마감/);
  await expect(buttons[2]).toHaveAccessibleName(/완료/);
  await buttons[0].click();
  await expectExpanded('storage', true);
  await expect(page.locator('#help-storage-panel')).toContainText('브라우저');
  await expectExpanded('deadline', false);
  await expectExpanded('completion', false);

  await page.keyboard.press('Tab');
  await expectVisibleFocus(buttons[1]);
  await page.keyboard.press('Shift+Tab');
  await expectVisibleFocus(buttons[0]);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  await expectExpanded('storage', false);
  await expectExpanded('deadline', true);
  await expect(page.locator('#help-deadline-panel')).toContainText('마감일 없이 시작');
  await page.keyboard.press('Tab');
  await expectVisibleFocus(buttons[2]);
  await page.keyboard.press('Enter');
  await expectExpanded('deadline', false);
  await expectExpanded('completion', true);
  await expect(page.locator('#help-completion-panel')).toContainText('진행 중으로 되돌리기');
  await expectVisibleFocus(buttons[2]);
  await expectNoOverflow(page, '#steps, #steps *');
  await accordion.screenshot({ path: testInfo.outputPath(`components-accordion-${width}.png`) });
  await page.keyboard.press('Enter');
  await expectExpanded('completion', false);
  for (const name of names) await expectExpanded(name, false);
  await visit(page, 'plan-flow');
  await expect(page.locator('#plan-title')).toHaveValue('도움말을 읽고 이어 쓸 계획');
  await expect(page.locator('#plan-course')).toHaveValue('서비스 기획');
  await expect(page.locator('.plan-step[data-step="1"]')).toBeVisible();
  expect(errors).toEqual([]);
});

test('components: repeated cards update one task and both dialogs keep keyboard focus', async ({ page }, testInfo) => {
  const errors = watchErrors(page);
  const width = testInfo.project.use.viewport.width;
  const initialTasks = [
    { id: 'component-one', title: '<b>접근성 확인과 자료 정리</b>', course: 'UI/UX 프로그래밍', deadline: '2030-12-01', completed: false },
    { id: 'component-two', title: '참고 문헌 모으기', course: '', deadline: '', completed: false }
  ];
  await page.addInitScript(({ key, tasks }) => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify({ version: 1, tasks }));
  }, { key: storageKey, tasks: initialTasks });
  await page.goto('./#my-tasks', { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);

  const first = page.locator('.saved-task-card[data-task-id="component-one"]');
  const second = page.locator('.saved-task-card[data-task-id="component-two"]');
  const open = page.locator('#saved-open-component-one');
  const toggle = page.locator('#saved-toggle-component-one');
  const all = page.locator('#saved-filter [data-filter="all"]');
  const active = page.locator('#saved-filter [data-filter="active"]');
  const done = page.locator('#saved-filter [data-filter="done"]');
  const result = page.locator('#saved-result');
  const dialog = page.locator('#saved-task-dialog');
  const close = page.locator('#saved-close');
  const readStored = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)).tasks, storageKey);

  await expect(page.locator('#saved-task-list .saved-task-card')).toHaveCount(2);
  await expect(first.locator('.saved-task-title')).toHaveText(initialTasks[0].title);
  await expect(first.locator('.saved-task-title b')).toHaveCount(0);
  await expect(first.locator('button')).toHaveCount(2);
  await expect(toggle).toHaveAccessibleName(`완료로 표시: ${initialTasks[0].title}`);
  await expect(toggle).toHaveText('완료로 표시');
  await toggle.press('Enter');
  await expectVisibleFocus(toggle);
  await expect(first).toHaveClass(/is-complete/);
  await expect(first.locator('.saved-status')).toHaveText('완료');
  await expect(toggle).toHaveText('진행 중으로 되돌리기');
  await expect(toggle).toHaveAccessibleName(`진행 중으로 되돌리기: ${initialTasks[0].title}`);
  await expect(page.locator('#saved-list-message')).toHaveText(`${initialTasks[0].title} · 완료로 표시했어요.`);
  await expect(second.locator('.saved-status')).toHaveText('진행 중');
  await expect(second).not.toHaveClass(/is-complete/);
  expect(await readStored()).toEqual([{ ...initialTasks[0], completed: true }, initialTasks[1]]);
  await expectNoOverflow(page, '#my-tasks, #my-tasks *');
  await page.locator('#my-tasks').screenshot({ path: testInfo.outputPath(`components-card-states-${width}.png`) });

  await page.reload({ waitUntil: 'networkidle' });
  await expect(first.locator('.saved-status')).toHaveText('완료');
  await expect(second.locator('.saved-status')).toHaveText('진행 중');
  await done.press('Enter');
  await expect(result).toHaveText('완료 과제 1개 표시');
  await expect(second).toHaveCount(0);
  await toggle.press('Space');
  await expect(first).toHaveCount(0);
  await expectVisibleFocus(done);
  await expect(result).toHaveText('완료 과제 0개 표시');
  await expect(page.locator('#saved-list-message')).toHaveText(`${initialTasks[0].title} · 진행 중으로 되돌렸어요.`);
  await expect(page.locator('#saved-empty-title')).toHaveText('완료한 과제가 없어요');
  expect(await readStored()).toEqual(initialTasks);
  await page.locator('#saved-show-all').press('Enter');
  await expect(all).toBeFocused();
  await expect(page.locator('#saved-task-list .saved-task-card')).toHaveCount(2);

  // Keep a known previous destination to check asynchronous dialog close events.
  await visit(page, 'steps');
  await visit(page, 'my-tasks');
  await open.press('Enter');
  await expect(dialog).toHaveAccessibleName(initialTasks[0].title);
  await expect(dialog).toHaveClass(/ui-dialog/);
  await expectVisibleFocus(close);
  await page.keyboard.press('Tab');
  await expect(page.locator('#saved-toggle-status')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(close).toBeFocused();
  // Finish registering before navigation can dispatch the close event.
  await dialog.evaluate(node => {
    node.dataset.closeObserved = 'false';
    node.addEventListener('close', () => { node.dataset.closeObserved = 'true'; }, { once: true });
  });
  await page.goBack();
  await expect(dialog).toHaveAttribute('data-close-observed', 'true');
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/#steps$/);
  await expect(page.locator('#steps h2')).toBeFocused();
  await page.goForward();
  await expect(page).toHaveURL(/#my-tasks$/);
  await expect(page.locator('#saved-heading')).toBeFocused();
  await open.press('Enter');
  await expect(close).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
  await open.press('Enter');
  await page.locator('#saved-delete').press('Enter');
  await expect(page.locator('#saved-delete-cancel')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await expect(page.locator('#saved-delete-confirm')).toBeHidden();
  await expect(page.locator('#saved-delete')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
  expect(await readStored()).toEqual(initialTasks);

  await page.locator('#saved-new-plan').press('Enter');
  await page.locator('#plan-title').fill('확인 후 이어 작성할 계획');
  await page.locator('#plan-course').fill('서비스 기획');
  await page.locator('#plan-next-details').press('Enter');
  await page.locator('#plan-deadline-mode').selectOption('none');
  await page.locator('#plan-next-options').press('Enter');
  await page.locator('#plan-finish').press('Enter');
  const confirm = page.locator('#plan-confirm');
  await expect(confirm).toHaveClass(/ui-dialog/);
  await expect(confirm).toHaveAccessibleName('이 계획으로 시작할까요?');
  await expect(page.locator('#plan-confirm-cancel')).toBeFocused();
  await confirm.evaluate(node => {
    node.dataset.closeObserved = 'false';
    node.addEventListener('close', () => { node.dataset.closeObserved = 'true'; }, { once: true });
  });
  await page.goBack();
  await expect(confirm).toHaveAttribute('data-close-observed', 'true');
  await expect(confirm).toBeHidden();
  await expect(page).toHaveURL(/#my-tasks$/);
  await expect(page.locator('#saved-heading')).toBeFocused();
  await page.goForward();
  await expect(page).toHaveURL(/#plan-flow$/);
  await expect(page.locator('.plan-step[data-step="3"]')).toBeVisible();
  await expect(page.locator('#plan-review-title')).toBeFocused();
  await expect(page.locator('#plan-title')).toHaveValue('확인 후 이어 작성할 계획');
  await page.locator('#plan-finish').press('Enter');
  await expect(page.locator('#plan-confirm-cancel')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expectVisibleFocus(page.locator('#plan-confirm-submit'));
  await page.keyboard.press('Tab');
  await expect(page.locator('#plan-confirm-cancel')).toBeFocused();
  await expectNoOverflow(page, '#plan-confirm, #plan-confirm *');
  await page.screenshot({ path: testInfo.outputPath(`components-shared-dialog-${width}.png`) });
  await page.keyboard.press('Escape');
  await expect(confirm).toBeHidden();
  await expect(page.locator('#plan-finish')).toBeFocused();
  await expect(page.locator('#plan-title')).toHaveValue('확인 후 이어 작성할 계획');
  await expect(page.locator('#plan-course')).toHaveValue('서비스 기획');
  await page.locator('#plan-finish').press('Enter');
  await page.locator('#plan-confirm-submit').press('Enter');
  await expect(confirm).toBeHidden();
  await expect(page.locator('#plan-view-list')).toBeFocused();
  const afterConfirmation = await readStored();
  expect(afterConfirmation).toHaveLength(3);
  expect(afterConfirmation.slice(0, 2)).toEqual(initialTasks);
  expect(afterConfirmation[2]).toMatchObject({ title: '확인 후 이어 작성할 계획', course: '서비스 기획', deadline: '', completed: false });

  // A direct card action uses the same storage warning path as the detail dialog.
  await visit(page, 'my-tasks');
  await active.press('Enter');
  await page.evaluate(key => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key) throw new DOMException('Storage is full', 'QuotaExceededError');
      return original.call(this, name, value);
    };
  }, storageKey);
  await toggle.press('Enter');
  await expect(first).toHaveCount(0);
  await expectVisibleFocus(active);
  await expect(second.locator('.saved-status')).toHaveText('진행 중');
  await expect(page.locator('#saved-storage-message')).toBeVisible();
  await expect(page.locator('#saved-storage-message')).toContainText('저장하지 못했어요');
  await expect(page.locator('#saved-list-message')).toContainText('이번 변경은 저장하지 못했어요.');
  expect(await readStored()).toEqual(afterConfirmation);
  expect(errors).toEqual([]);
});
