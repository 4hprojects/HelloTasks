// Main app smoke: keyboard-only board moves and narrow-screen layout.
const { test, expect } = require('@playwright/test');

const BASE = 'http://127.0.0.1:4174';
const PASSWORD = 'Password123!';

async function login(page, email) {
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(/dashboard/);
}

test('board: a task can be moved with the keyboard only', async ({ page }) => {
  await login(page, 'dana.dev@example.test');
  await page.goto(`${BASE}/projects`);
  await page.locator('a[href^="/projects/"]', { hasText: 'Alpha' }).first().click();
  await page.waitForURL(/\/projects\/[a-f0-9]{24}$/);
  await page.goto(`${page.url()}/kanban`);
  const select = page.getByLabel(/Move ALP-1 to/);
  await select.focus();
  await select.selectOption('ready_for_review');
  const board = page.url();
  await page.keyboard.press('Tab');
  await expect(select.locator('xpath=following-sibling::button')).toBeFocused();
  await Promise.all([page.waitForNavigation(), page.keyboard.press('Enter')]);
  await page.goto(board);
  await expect(page.locator('[data-col-key="review"]').getByText('Open alpha task')).toBeVisible();
});

for (const path of ['/dashboard', '/tasks/my-tasks', '/tasks', '/portfolio']) {
  test(`360px: ${path} has no horizontal page scroll`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await login(page, 'mia.manager@example.test');
    await page.goto(`${BASE}${path}`);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
}
