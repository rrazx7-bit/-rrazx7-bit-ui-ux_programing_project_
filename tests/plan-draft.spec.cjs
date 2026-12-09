const { test, expect } = require('@playwright/test');

const draftKey = 'moabom.planDraft.v1';
const tasksKey = 'moabom.tasks.v1';
const existing = { id: 'baseline', title: '이미 보관한 과제', course: '', deadline: '', completed: true };
const sample = { title: '도서관 자료 조사', course: '정보활용', deadline: '2030-12-10' };
const readDraft = page => page.evaluate(key => sessionStorage.getItem(key), draftKey);
const readTasks = page => page.evaluate(key => JSON.parse(localStorage.getItem(key))?.tasks || [], tasksKey);
const step = (page, n) => page.locator(`.plan-step[data-step="${n}"]`);
const status = page => page.locator('#draft-status');

async function reloadAtStep(page, n) {
  await page.reload();
  await expect(page).toHaveURL(/#plan-flow$/);
  await expect(step(page, n)).toBeVisible();
  await expect(page.locator('.plan-step:visible')).toHaveCount(1);
  await expect(status(page)).toHaveAttribute('role', 'status');
  await expect(status(page)).toContainText('작성 내용을 불러왔어요.');
  await expect(status(page)).toContainText(`${n}단계`);
}

async function seedSaved(page) {
  await page.addInitScript(({ key, existing }) => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify({ version: 1, tasks: [existing] }));
  }, { key: tasksKey, existing });
}

async function confirm(page) {
  await page.locator('#plan-finish').click();
  await page.locator('#plan-confirm-submit').click();
  await expect(step(page, 4)).toBeVisible();
}

async function expectEmptyPlan(page) {
  await expect(step(page, 1)).toBeVisible();
  for (const id of ['plan-title', 'plan-course', 'plan-deadline-mode', 'plan-date']) {
    await expect(page.locator(`#${id}`)).toHaveValue('');
  }
  await expect(page.locator('#plan-date')).toBeDisabled();
  await expect(page.locator('#plan-title-count')).toHaveText('0 / 60자');
  await expect(status(page)).not.toContainText('작성 내용을 불러왔어요.');
}

// This is developer QA, not a substitute for observation of a participant.
test('초안: 입력·선택·검토를 복구하고 저장이 중단되어도 확정 한 번으로 목록에 남긴다', async ({ page, context }, testInfo) => {
  await seedSaved(page);
  await page.clock.install({ time: new Date('2026-11-29T00:00:00Z') });
  await page.goto('./#plan-flow');
  const name = page.locator('#plan-title');
  const course = page.locator('#plan-course');
  const mode = page.locator('#plan-deadline-mode');
  const date = page.locator('#plan-date');
  const typed = `  ${sample.title}  `;
  await name.fill(typed);
  await course.fill(sample.course);
  await reloadAtStep(page, 1);
  await expect(name).toHaveValue(typed);
  await expect(course).toHaveValue(sample.course);
  await expect(page.locator('#plan-title-count')).toHaveText(`${typed.length} / 60자`);

  await page.locator('#plan-next-details').click();
  await mode.selectOption('date');
  await date.fill(sample.deadline);
  await reloadAtStep(page, 2);
  await expect(mode).toHaveValue('date');
  await expect(date).toBeEnabled();
  await expect(date).toHaveValue(sample.deadline);
  await page.locator('#plan-next-options').click();
  await reloadAtStep(page, 3);
  await expect(page.locator('#plan-summary-title')).toHaveText(sample.title);
  await expect(page.locator('#plan-summary-course')).toHaveText(sample.course);
  await expect(page.locator('#plan-summary-deadline')).toHaveText(sample.deadline);
  expect(await readTasks(page)).toEqual([existing]);
  await page.locator('#plan-flow').screenshot({ path: testInfo.outputPath(`draft-recovered-review-${testInfo.project.use.viewport.width}.png`) });

  // An independent tab in the SAME browser context can see the saved list, but not the draft.
  const other = await context.newPage();
  try {
    await other.goto(page.url());
    await expectEmptyPlan(other);
    expect(await readDraft(other)).toBeNull();
    expect(await readTasks(other)).toEqual([existing]);
  } finally { await other.close(); }

  // A second refresh from the open confirmation returns to review without auto-confirming.
  await page.locator('#plan-finish').click();
  await expect(page.locator('#plan-confirm')).toBeVisible();
  await reloadAtStep(page, 3);
  await expect(page.locator('#plan-confirm')).toBeHidden();
  // Interrupt a confirmed write *before* persistence. Reload may restore review, never commit by itself.
  await page.locator('#plan-finish').click();
  await page.clock.pauseAt(new Date('2026-11-29T01:00:00Z'));
  await page.locator('#plan-confirm-submit').press('Enter');
  await expect(page.locator('#plan-form')).toHaveAttribute('aria-busy', 'true');
  expect(await readTasks(page)).toEqual([existing]);
  expect(await readDraft(page)).not.toBeNull();
  await reloadAtStep(page, 3);
  await page.clock.resume();
  await expect(page.locator('#plan-summary-title')).toHaveText(sample.title);
  await expect(page.locator('#plan-summary-deadline')).toHaveText(sample.deadline);
  expect(await readTasks(page)).toEqual([existing]);

  await confirm(page);
  await expect(page.locator('#plan-save-message')).toHaveText('내 과제 목록에 추가했어요.');
  await expect(page.locator('#plan-save-button')).toBeHidden();
  await expect(page.locator('#plan-view-list')).toBeFocused();
  await expect(page.locator('#plan-done-title-text')).toHaveText(sample.title);
  await expect(page.locator('#plan-done-deadline')).toHaveText(sample.deadline);
  expect(await readDraft(page)).toBeNull();
  for (let i = 0; i < 2; i++) {
    await page.reload();
    await expectEmptyPlan(page);
    expect(await readDraft(page)).toBeNull();
    const tasks = await readTasks(page);
    expect(tasks).toHaveLength(2);
    expect(tasks).toContainEqual(existing);
    expect(tasks.find(task => task.title === sample.title)).toMatchObject({ ...sample, completed: false });
  }
});

test('초안: 처음부터 입력하면 기존 목록은 남고 저장 실패 뒤에는 마감 없는 계획을 이어서 저장한다', async ({ page }) => {
  await seedSaved(page);
  await page.goto('./#plan-flow');
  const name = page.locator('#plan-title');
  const mode = page.locator('#plan-deadline-mode');
  const longTitle = '사용성검토'.repeat(12);
  await name.fill(longTitle);
  await page.locator('#plan-course').fill('자료 조사');
  await page.locator('#plan-next-details').click();
  await mode.selectOption('date');
  await page.locator('#plan-date').fill(sample.deadline);
  await reloadAtStep(page, 2);
  // Follow the real tab order from the restored step's first field to the reset action.
  const discard = page.locator('#draft-discard');
  await expect(mode).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(discard).toBeFocused();
  expect(await discard.evaluate(node => node.matches(':focus-visible') &&
    getComputedStyle(node).outlineStyle !== 'none' && parseFloat(getComputedStyle(node).outlineWidth) >= 3)).toBe(true);
  const dialog = page.locator('#draft-confirm');
  const keep = page.locator('#draft-keep');
  const remove = page.locator('#draft-confirm-discard');
  const draftBefore = await readDraft(page);
  expect(JSON.parse(draftBefore)).toMatchObject({ title: longTitle, course: '자료 조사', mode: 'date', deadline: sample.deadline, step: 2 });
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAccessibleName(/초안/);
  await expect(dialog).toHaveAccessibleDescription(new RegExp(longTitle));
  await expect(dialog).toContainText('내 과제');
  await expect(keep).toBeFocused();
  await expect(keep).toHaveText('계속 작성하기');
  await expect(remove).toHaveText('초안 버리기');
  for (const control of [keep, remove]) await expect(control).toBeInViewport({ ratio: 1 });
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.keyboard.press('Shift+Tab');
  await expect(remove).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(keep).toBeFocused();
  // Enter on the safe default must not erase the draft or restart the step.
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(discard).toBeFocused();
  await expect(step(page, 2)).toBeVisible();
  expect(await readDraft(page)).toBe(draftBefore);
  expect(await readTasks(page)).toEqual([existing]);

  // Merely refreshing with the dialog open must not count as consent to erase.
  await discard.press('Enter');
  await expect(dialog).toBeVisible();
  await reloadAtStep(page, 2);
  await expect(dialog).toBeHidden();
  await expect(name).toHaveValue(longTitle);
  await expect(page.locator('#plan-date')).toHaveValue(sample.deadline);
  await discard.press('Enter');
  await expect(keep).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(remove).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expectEmptyPlan(page);
  await expect(name).toBeFocused();
  expect(await readDraft(page)).toBeNull();
  expect(await readTasks(page)).toEqual([existing]);
  await page.reload();
  await expectEmptyPlan(page);
  expect(await readTasks(page)).toEqual([existing]);

  const retryTitle = '읽을 자료 모으기';
  await name.fill(retryTitle);
  await page.locator('#plan-next-details').click();
  await mode.selectOption('date');
  await page.locator('#plan-date').fill(sample.deadline);
  await mode.selectOption('none');
  await reloadAtStep(page, 2);
  await expect(mode).toHaveValue('none');
  await expect(page.locator('#plan-date')).toBeDisabled();
  await expect(page.locator('#plan-date')).toHaveValue('');
  await page.locator('#plan-next-options').click();
  // Block only the persistent task write for this document; drafts remain available.
  await page.evaluate(key => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (this === localStorage && name === key) throw new DOMException('Storage is full', 'QuotaExceededError');
      return original.call(this, name, value);
    };
  }, tasksKey);
  await confirm(page);
  await expect(page.locator('#plan-save-message')).toContainText('저장하지 못했어요');
  expect(await readDraft(page)).not.toBeNull();
  expect(await readTasks(page)).toEqual([existing]);
  // The new-plan shortcut on the error screen also guards the unsaved plan.
  const newAfterError = page.locator('#plan-restart');
  await newAfterError.press('Enter');
  await expect(dialog).toBeVisible();
  await expect(keep).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(newAfterError).toBeFocused();
  await expect(step(page, 4)).toBeVisible();
  await expect(name).toHaveValue(retryTitle);
  // A failed write also allows editing; neither editing nor reloading must append a card.
  await page.locator('#plan-edit').click();
  await expect(step(page, 1)).toBeVisible();
  await expect(name).toHaveValue(retryTitle);
  await page.locator('#plan-course').fill('독서 세미나');
  await page.locator('#plan-next-details').click();
  await expect(mode).toHaveValue('none');
  await page.locator('#plan-next-options').click();
  await confirm(page);
  await expect(page.locator('#plan-save-message')).toContainText('저장하지 못했어요');
  await reloadAtStep(page, 3);
  await expect(page.locator('#plan-summary-title')).toHaveText(retryTitle);
  await expect(page.locator('#plan-summary-course')).toHaveText('독서 세미나');
  await expect(page.locator('#plan-summary-deadline')).toHaveText('마감일 없음');
  expect(await readTasks(page)).toEqual([existing]);
  await confirm(page);
  await expect(page.locator('#plan-save-message')).toHaveText('내 과제 목록에 추가했어요.');
  expect(await readDraft(page)).toBeNull();
  expect(await readTasks(page)).toHaveLength(2);
});

test('초안: 손상된 값이나 사용할 수 없는 임시 저장소가 있어도 기존 목록과 최종 저장을 보호한다', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await seedSaved(page);
  await page.goto('./#plan-flow');
  const invalid = ['{invalid-json', JSON.stringify({ version: 99, step: 4, title: '호환되지 않는 초안', course: '', mode: 'none', deadline: '' })];
  for (const value of invalid) {
    await page.evaluate(({ key, value }) => sessionStorage.setItem(key, value), { key: draftKey, value });
    await page.reload();
    await expectEmptyPlan(page);
    expect(await readDraft(page)).toBeNull();
    await expect(status(page)).toContainText('빈 계획');
    expect(await readTasks(page)).toEqual([existing]);
  }

  // A valid step-4 draft from the old two-button flow is not proof of a saved task.
  await page.evaluate(key => sessionStorage.setItem(key, JSON.stringify({
    version: 1, step: 4, title: '이전 버전의 계획', course: '독서', mode: 'none', deadline: ''
  })), draftKey);
  await reloadAtStep(page, 3);
  await expect(page.locator('#plan-summary-title')).toHaveText('이전 버전의 계획');
  await expect(page.locator('#plan-summary-course')).toHaveText('독서');
  await expect(page.locator('#plan-summary-deadline')).toHaveText('마감일 없음');
  expect(await readTasks(page)).toEqual([existing]);

  // Usable input from an inconsistent draft remains editable; a missing required date
  // must never be treated as a confirmed or saved plan.
  await page.evaluate(key => sessionStorage.setItem(key, JSON.stringify({
    version: 1, step: 4, title: '날짜 보완하기', course: '', mode: 'date', deadline: ''
  })), draftKey);
  await reloadAtStep(page, 2);
  await expect(page.locator('#plan-title')).toHaveValue('날짜 보완하기');
  await expect(page.locator('#plan-date')).toBeEnabled();
  await expect(page.locator('#plan-date')).toHaveValue('');
  await page.locator('#draft-discard').click();
  await page.locator('#draft-confirm-discard').click();
  await expectEmptyPlan(page);

  await page.addInitScript(() => {
    Object.defineProperty(window, 'sessionStorage', { configurable: true, get() { throw new DOMException('Unavailable', 'SecurityError'); } });
  });
  await page.reload();
  await expectEmptyPlan(page);
  await page.locator('#plan-title').fill('저장소 제한에서 작성');
  await expect(status(page)).toContainText('임시 보관하지 못했어요');
  await page.locator('#plan-next-details').click();
  await page.locator('#plan-deadline-mode').selectOption('none');
  await page.locator('#plan-next-options').click();
  await confirm(page);
  await expect(page.locator('#plan-save-message')).toHaveText('내 과제 목록에 추가했어요.');
  const tasks = await readTasks(page);
  expect(tasks).toHaveLength(2);
  expect(tasks).toContainEqual(existing);
  expect(tasks.some(task => task.title === '저장소 제한에서 작성')).toBe(true);
  expect(pageErrors).toEqual([]);
});

test('내 과제: Esc는 목록에 머물고 계속 작성하기는 작성하던 단계로 돌아간다', async ({ page }) => {
  const dialog = page.locator('#draft-confirm');
  const title = page.locator('#plan-title');
  const first = page.locator('#saved-first-plan');
  const next = page.locator('#saved-new-plan');
  // With nothing to lose, the first-plan shortcut leads straight to an empty form.
  await page.goto('./#my-tasks');
  await first.click();
  await expect(dialog).toBeHidden();
  await expect(title).toBeFocused();
  await title.fill('계속 작성할 초안');
  await page.locator('#plan-course').fill('자료 조사');
  await page.locator('#plan-next-details').click();
  await page.locator('#plan-deadline-mode').selectOption('none');
  await page.locator('#plan-next-options').click();
  await expect(step(page, 3)).toBeVisible();
  const before = await readDraft(page);
  const nav = page.locator('#main-nav');
  async function visitList() {
    if (!await nav.isVisible()) await page.locator('#menu-toggle').click();
    await nav.locator('a[href="#my-tasks"]').click();
    await expect(page).toHaveURL(/#my-tasks$/);
  }
  await visitList();
  await page.reload();
  await expect(page).toHaveURL(/#my-tasks$/);
  await expect(page.locator('#plan-flow')).toBeHidden();

  // Both list entry points offer two distinct ways back: dismiss here or continue the draft.
  for (const trigger of [first, next]) {
    await trigger.press('Enter');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('계속 작성할 초안');
    const keep = dialog.getByRole('button', { name: '계속 작성하기' });
    await expect(keep).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(page).toHaveURL(/#my-tasks$/);
    expect(await readDraft(page)).toBe(before);

    await page.keyboard.press('Enter');
    await expect(keep).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/#plan-flow$/);
    await expect(nav.locator('a[href="#plan-flow"]')).toHaveAttribute('aria-current', 'location');
    await expect(step(page, 3)).toBeVisible();
    await expect(page.locator('#plan-review-title')).toBeFocused();
    await expect(page.locator('#plan-summary-title')).toHaveText('계속 작성할 초안');
    await expect(page.locator('#plan-summary-course')).toHaveText('자료 조사');
    await expect(page.locator('#plan-summary-deadline')).toHaveText('마감일 없음');
    expect(await readDraft(page)).toBe(before);
    expect(await readTasks(page)).toEqual([]);
    await visitList();
  }
  await next.click();
  await page.locator('#draft-confirm-discard').click();
  await expect(page).toHaveURL(/#plan-flow$/);
  await expectEmptyPlan(page);
  await expect(title).toBeFocused();
  expect(await readDraft(page)).toBeNull();
  expect(await readTasks(page)).toEqual([]);
});
