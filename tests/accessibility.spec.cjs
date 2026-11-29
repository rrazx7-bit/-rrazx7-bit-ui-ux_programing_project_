const { test, expect } = require('@playwright/test');

function watchErrors(page) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return errors;
}

// Move with the browser's real sequential focus order, without focusing a locator.
async function tabTo(page, selector, backwards = false) {
  for (let index = 0; index < 45; index += 1) {
    if (await page.locator(selector).evaluate(node => node === document.activeElement)) return;
    await page.keyboard.press(backwards ? 'Shift+Tab' : 'Tab');
  }
  await expect(page.locator(selector)).toBeFocused();
}

async function expectVisibleFocus(locator) {
  await expect(locator).toBeFocused();
  const state = await locator.evaluate(node => {
    const style = getComputedStyle(node);
    const box = node.getBoundingClientRect();
    const x = Math.max(0, Math.min(innerWidth - 1, box.left + box.width / 2));
    const y = Math.max(0, Math.min(innerHeight - 1, box.top + box.height / 2));
    const front = document.elementFromPoint(x, y);
    return {
      keyboardFocus: node.matches(':focus-visible'),
      outlineWidth: parseFloat(style.outlineWidth),
      outlineStyle: style.outlineStyle,
      inViewport: box.left >= 0 && box.right <= innerWidth + 1 && box.top >= 0 && box.bottom <= innerHeight + 1,
      uncovered: front === node || node.contains(front)
    };
  });
  expect(state.keyboardFocus).toBe(true);
  expect(state.outlineWidth).toBeGreaterThanOrEqual(3);
  expect(state.outlineStyle).not.toBe('none');
  expect(state.inViewport).toBe(true);
  expect(state.uncovered).toBe(true);
}

// Measure rendered colors, compositing transparent ancestor backgrounds before
// calculating relative luminance. This checks the sampled states, not every pixel.
async function measureContrast(page, samples) {
  return page.evaluate(samples => {
    const rgba = value => {
      const channels = value.match(/[\d.]+/g).map(Number);
      return [...channels.slice(0, 3), channels[3] === undefined ? 1 : channels[3]];
    };
    const over = (front, back) => front.slice(0, 3).map((value, i) => value * front[3] + back[i] * (1 - front[3])).concat(1);
    const background = node => {
      const ancestors = [];
      for (let current = node; current; current = current.parentElement) ancestors.unshift(current);
      return ancestors.reduce((color, current) => over(rgba(getComputedStyle(current).backgroundColor), color), [255, 255, 255, 1]);
    };
    const luminance = color => color.slice(0, 3).map(channel => {
      const value = channel / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    }).reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0);
    const ratio = (a, b) => {
      const first = luminance(a), second = luminance(b);
      return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
    };
    return samples.map(sample => {
      const node = document.querySelector(sample.selector);
      if (!node || !node.getClientRects().length) throw new Error(`Contrast sample is not rendered: ${sample.selector}`);
      const style = getComputedStyle(node, sample.pseudo || null);
      const ownBackground = background(node);
      const outsideBackground = background(node.parentElement);
      let foreground = rgba(style[sample.property || 'color']);
      foreground[3] *= Number(style.opacity);
      const target = sample.outside ? outsideBackground : ownBackground;
      return {
        ...sample,
        foreground: style[sample.property || 'color'],
        background: target.slice(0, 3),
        ratio: ratio(over(foreground, target), target)
      };
    });
  }, samples);
}

async function checkContrast(page, samples, measurements) {
  const result = await measureContrast(page, samples);
  for (const item of result) {
    expect(item.ratio, `${item.selector}${item.pseudo || ''} ${item.property || 'text'} contrast`).toBeGreaterThanOrEqual(item.minimum || 4.5);
  }
  measurements.push(...result);
}

async function openMenu(page) {
  const toggle = page.locator('#menu-toggle');
  if (await toggle.isVisible() && !await page.locator('#main-nav').isVisible()) await toggle.press('Enter');
}

async function selectMenu(page, id, title) {
  await openMenu(page);
  await page.locator(`#main-nav a[href="#${id}"]`).press('Enter');
  await expect(page).toHaveURL(new RegExp(`#${id}$`));
  await expect(page).toHaveTitle(`${title} | 모아봄`);
  await expect(page.locator('#main-nav a[aria-current]')).toHaveCount(1);
  await expect(page.locator(`#main-nav a[href="#${id}"]`)).toHaveAttribute('aria-current', 'location');
}

test('accessibility: structure, visible focus, rendered contrast and current location', async ({ page }, testInfo) => {
  const errors = watchErrors(page);
  const width = testInfo.project.use.viewport.width;
  const measurements = [];
  await page.goto('./', { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveTitle('서비스 소개 | 모아봄');
  await expect(page.getByRole('main')).toHaveCount(1);
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await expect(page.locator('#main-nav ul > li > a')).toHaveCount(7);

  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: '본문 바로가기', exact: true });
  await expectVisibleFocus(skip);
  expect(await skip.evaluate(node => getComputedStyle(node).position)).toBe('fixed');
  expect(await skip.evaluate(node => Number(getComputedStyle(node).zIndex))).toBeGreaterThan(
    await page.locator('#navigation-bar').evaluate(node => Number(getComputedStyle(node).zIndex))
  );
  await page.screenshot({ path: testInfo.outputPath(`a11y-skip-${width}.png`) });
  await page.keyboard.press('Enter');
  await expect(page.locator('#main-content')).toBeFocused();
  await expect(page.locator('#main-content')).toHaveAttribute('tabindex', '-1');
  await page.keyboard.press('Tab');
  await expectVisibleFocus(page.locator('#tab-write'));
  await page.keyboard.press('Shift+Tab');
  await expect(width <= 768 ? page.locator('#menu-toggle') : page.locator('#main-nav a').last()).toBeFocused();

  const preview = page.locator('.service-preview img');
  const alt = '모아봄 과제 목록 예시. UI/UX · 서비스 소개는 오늘 마감, 글쓰기 · 초안 작성은 내일 마감, 자료조사 · 참고 자료는 완료로 표시되어 있습니다.';
  await expect(preview).toHaveAccessibleName(alt);
  expect(await preview.evaluate(node => node.complete && node.naturalWidth > 0)).toBe(true);
  for (const selector of ['#task-count', '#plan-title-count', '#saved-count']) {
    await expect(page.locator(selector)).not.toHaveAttribute('aria-live');
    await expect(page.locator(selector)).not.toHaveAttribute('role', 'status');
  }
  await expect(page.locator('#saved-result')).toHaveAttribute('role', 'status');
  await expect(page.locator('#saved-result')).toHaveAttribute('aria-live', 'polite');
  await expect(page.locator('#saved-result')).toHaveAttribute('aria-atomic', 'true');

  await openMenu(page);
  const current = page.locator('#main-nav a[aria-current]');
  expect(await current.evaluate(node => getComputedStyle(node).textDecorationLine)).toContain('underline');
  expect(await current.evaluate(node => Number(getComputedStyle(node).fontWeight))).toBeGreaterThanOrEqual(700);
  await checkContrast(page, [
    { selector: 'body' },
    { selector: '.tagline' },
    { selector: '#main-nav a[aria-current]' },
    { selector: '#main-nav a:not([aria-current])', property: 'borderTopColor', outside: true, minimum: 3 },
    { selector: '#email', pseudo: '::placeholder' },
    { selector: '#email', property: 'borderTopColor', outside: true, minimum: 3 }
  ], measurements);

  await selectMenu(page, 'plan-flow', '과제 계획');
  const title = page.getByRole('textbox', { name: '과제 이름 필수', exact: true });
  await expect(title).toHaveAttribute('id', 'plan-title');
  await expect(page.getByRole('textbox', { name: '과목 선택', exact: true })).toHaveAttribute('id', 'plan-course');
  await expect(title).toHaveAttribute('aria-describedby', /plan-title-help.*plan-title-error/);
  await expectVisibleFocus(title);
  await checkContrast(page, [
    { selector: '#plan-title-help' },
    { selector: '#plan-title', pseudo: '::placeholder' },
    { selector: '#plan-title', property: 'outlineColor', outside: true, minimum: 3 },
    { selector: '#plan-course', property: 'borderTopColor', outside: true, minimum: 3 }
  ], measurements);
  await page.keyboard.press('Enter');
  await expect(page.locator('#plan-title-error')).toHaveText('과제 이름을 입력해 주세요.');
  await expect(title).toHaveAttribute('aria-invalid', 'true');
  await checkContrast(page, [
    { selector: '#plan-title-error' },
    { selector: '#plan-title', property: 'borderTopColor', outside: true, minimum: 3 }
  ], measurements);
  await page.screenshot({ path: testInfo.outputPath(`a11y-error-focus-${width}.png`) });
  await page.keyboard.insertText('자료 정리');
  await expect(page.locator('#plan-title-error')).toHaveText('');
  await checkContrast(page, [{ selector: '#plan-title-feedback' }], measurements);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('combobox', { name: '마감 방식 필수', exact: true })).toBeFocused();
  await expect(page.locator('#plan-deadline-mode')).not.toHaveAttribute('aria-expanded');
  await checkContrast(page, [
    { selector: '#plan-deadline-mode' },
    { selector: '#plan-deadline-mode', property: 'borderTopColor', outside: true, minimum: 3 }
  ], measurements);

  await selectMenu(page, 'my-tasks', '내 과제');
  const selectedFilter = page.locator('#saved-filter button[aria-pressed="true"]');
  expect(await selectedFilter.evaluate(node => getComputedStyle(node).textDecorationLine)).toContain('underline');
  expect(await selectedFilter.evaluate(node => getComputedStyle(node, '::before').visibility)).toBe('visible');
  await checkContrast(page, [
    { selector: '#saved-filter button[aria-pressed="true"]' },
    { selector: '#saved-filter button[aria-pressed="false"]', property: 'borderTopColor', outside: true, minimum: 3 },
    { selector: '#saved-result' },
    { selector: '#saved-empty-help' }
  ], measurements);
  await page.goBack();
  await expect(page).toHaveURL(/#plan-flow$/);
  await expect(page).toHaveTitle('과제 계획 | 모아봄');
  await page.goForward();
  await expect(page).toHaveTitle('내 과제 | 모아봄');
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page).toHaveTitle('내 과제 | 모아봄');
  await expect(page.locator('#main-nav a[aria-current]')).toHaveAttribute('href', '#my-tasks');
  await testInfo.attach('rendered-contrast', { body: JSON.stringify(measurements, null, 2), contentType: 'application/json' });
  expect(errors).toEqual([]);
});

test('accessibility: keyboard plan, validation, dialogs, save, filtering and deletion', async ({ page }, testInfo) => {
  const errors = watchErrors(page);
  const width = testInfo.project.use.viewport.width;
  await page.clock.install({ time: new Date('2026-11-14T00:00:00Z') });
  await page.goto('./', { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);

  // No locator click/focus/fill is used in this task path.
  await page.keyboard.press('Tab');
  await expect(page.locator('.skip-link')).toBeFocused();
  await page.keyboard.press('Tab');
  if (width <= 768) {
    await expect(page.locator('#menu-toggle')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#menu-toggle')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#main-nav')).toBeVisible();
  }
  await tabTo(page, '#main-nav a[href="#plan-flow"]');
  await page.keyboard.press('Enter');
  if (width <= 768) {
    await expect(page.locator('#main-nav')).toBeHidden();
    await expect(page.locator('#menu-toggle')).toHaveAttribute('aria-expanded', 'false');
  }
  const title = page.locator('#plan-title');
  await expectVisibleFocus(title);
  await page.keyboard.press('Enter');
  await expect(page.locator('#plan-title-error')).toHaveText('과제 이름을 입력해 주세요.');
  await expect(title).toBeFocused();
  await page.keyboard.insertText('가');
  await expect(page.locator('#plan-title-error')).toHaveText('과제 이름을 2자 이상 입력해 주세요.');
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.insertText('자료 정리');
  await expect(page.locator('#plan-title-error')).toHaveText('');
  await expect(page.locator('#plan-title-feedback')).toHaveText('입력 조건을 충족했어요.');
  await page.keyboard.press('Tab');
  await expect(page.locator('#plan-course')).toBeFocused();
  await page.keyboard.insertText('서비스 기획');
  await page.keyboard.press('Shift+Tab');
  await expectVisibleFocus(title);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');

  const mode = page.locator('#plan-deadline-mode');
  await expectVisibleFocus(mode);
  await page.keyboard.press('ArrowDown');
  await expect(mode).toHaveValue('date');
  await expect(page.locator('#plan-date-field')).toBeVisible();
  await expect(page.locator('#plan-date')).toBeEnabled();
  await page.keyboard.press('Tab');
  await expect(page.locator('#plan-date')).toBeFocused();
  await tabTo(page, '#plan-next-options');
  await page.keyboard.press('Enter');
  await expect(page.locator('#plan-date-error')).toHaveText('마감일을 선택해 주세요.');
  await expect(page.locator('#plan-date')).toBeFocused();
  await tabTo(page, '#plan-deadline-mode', true);
  await page.keyboard.press('ArrowDown');
  await expect(mode).toHaveValue('none');
  await expect(page.locator('#plan-date-field')).toBeHidden();
  await expect(page.locator('#plan-date')).toBeDisabled();
  await page.keyboard.press('Tab');
  await expect(page.locator('#plan-back-options')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#plan-next-options')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#plan-review-title')).toBeFocused();
  await expect(page.locator('#plan-summary-title')).toHaveText('자료 정리');
  await expect(page.locator('#plan-summary-course')).toHaveText('서비스 기획');
  await tabTo(page, '#plan-finish');
  await page.keyboard.press('Enter');
  const confirm = page.locator('#plan-confirm');
  await expect(confirm).toHaveAccessibleName('이 계획으로 시작할까요?');
  await expect(page.locator('#plan-confirm-cancel')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#plan-confirm-submit')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#plan-confirm-cancel')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expectVisibleFocus(page.locator('#plan-confirm-submit'));
  await page.screenshot({ path: testInfo.outputPath(`a11y-confirm-focus-${width}.png`), animations: 'disabled' });
  await page.keyboard.press('Escape');
  await expect(confirm).toBeHidden();
  await expect(page.locator('#plan-finish')).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(confirm).toBeHidden();
  await expect(page.locator('#plan-finish')).toBeFocused();
  await expect(page.locator('#saved-task-list .saved-task-card')).toHaveCount(0);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(page.locator('#plan-confirm-submit')).toBeFocused();
  await page.clock.pauseAt(new Date('2026-11-14T01:00:00Z'));
  await page.keyboard.press('Enter');
  await expect(page.locator('#plan-form')).toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('#plan-save-button')).toBeDisabled();
  await expect(page.locator('#plan-save-message')).toBeVisible();
  await expect(page.locator('#plan-save-message')).toContainText('저장');
  expect(await page.locator('#plan-save-message').evaluate(node => node.closest('[aria-busy="true"]') === null)).toBe(true);
  await page.keyboard.press('Enter');
  await page.clock.runFor(1000);
  await page.clock.resume();
  await expect(page.locator('#plan-save-message')).toHaveAttribute('data-state', 'success');
  await expect(page.locator('#plan-save-button')).toBeHidden();
  await expect(page.locator('#plan-view-list')).toBeFocused();
  const cards = page.locator('#saved-task-list .saved-task-card');
  await expect(cards).toHaveCount(1);
  await page.keyboard.press('Enter');
  const open = page.getByRole('button', { name: '다시 열기: 자료 정리', exact: true });
  await expect(open).toHaveText('다시 열기');
  await expectVisibleFocus(open);
  await expect(page).toHaveTitle('내 과제 | 모아봄');
  const all = page.locator('#saved-filter [data-filter="all"]');
  const active = page.locator('#saved-filter [data-filter="active"]');
  const done = page.locator('#saved-filter [data-filter="done"]');
  await page.keyboard.press('Shift+Tab');
  await expect(done).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#saved-result')).toHaveText('완료 과제 0개 표시');
  await expect(page.locator('#saved-empty-title')).toHaveText('완료한 과제가 없어요');
  await expect(cards).toHaveCount(0);
  await page.keyboard.press('Tab');
  await expect(page.locator('#saved-show-all')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(all).toBeFocused();
  await expect(cards).toHaveCount(1);
  await page.keyboard.press('Tab');
  await expect(active).toBeFocused();
  await page.keyboard.press('Space');
  await expect(active).toHaveAttribute('aria-pressed', 'true');
  await tabTo(page, '#saved-task-list button[data-action="open"]');
  await page.keyboard.press('Enter');
  const dialog = page.locator('#saved-task-dialog');
  const close = page.locator('#saved-close');
  await expect(dialog).toHaveAccessibleName('자료 정리');
  await expect(close).toHaveAccessibleName('상세 닫고 목록으로');
  await expect(close).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('#saved-delete')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('#saved-toggle-status')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#saved-detail-status')).toHaveText('완료');
  await expect(cards).toHaveCount(0);
  await tabTo(page, '#saved-close');
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expectVisibleFocus(active);
  await expect(page.locator('#saved-result')).toHaveText('진행 중 과제 0개 표시');
  await page.screenshot({ path: testInfo.outputPath(`a11y-filter-return-${width}.png`) });
  await page.keyboard.press('Tab');
  await expect(done).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#saved-result')).toHaveText('완료 과제 1개 표시');
  await page.keyboard.press('Tab');
  await expect(open).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(close).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter');
  await expect(page.locator('#saved-delete-cancel')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await expect(page.locator('#saved-delete-confirm')).toBeHidden();
  await expect(page.locator('#saved-delete')).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(page.locator('#saved-delete-submit')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#saved-delete-cancel')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expectVisibleFocus(page.locator('#saved-delete-submit'));
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expectVisibleFocus(done);
  await expect(cards).toHaveCount(0);
  await expect(page.locator('#saved-result')).toHaveText('완료 과제 0개 표시');
  await expect(page.locator('#saved-empty-title')).toHaveText('아직 추가한 과제가 없어요');
  await expect(page.locator('#saved-first-plan')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
  expect(errors).toEqual([]);
});
