import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { ADMIN, LEAD, signIn } from './support/api';

/** Accessibility (WCAG 2 A/AA via axe) and tablet-width usability (T140). */
const scan = async (page: import('@playwright/test').Page) => {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    // MUI DataGrid virtualised cells are covered by the grid's own ARIA model.
    .exclude('.MuiDataGrid-virtualScroller')
    .analyze();
  return results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
};

test.describe('accessibility', () => {
  for (const path of ['/login', '/register', '/forgot-password']) {
    test(`public page ${path} has no serious axe violations`, async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      expect(await scan(page)).toEqual([]);
    });
  }

  test('signed-in pages have no serious axe violations', async ({ page }) => {
    await signIn(page, LEAD.email, LEAD.password);
    for (const path of ['/queue', '/tickets', '/tickets/new', '/dashboards/open-tickets', '/profile']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      expect({ path, violations: await scan(page) }).toEqual({ path, violations: [] });
    }
  });

  test('admin pages have no serious axe violations', async ({ page }) => {
    await signIn(page, ADMIN.email, ADMIN.password);
    for (const path of ['/admin/users', '/admin/sla-policies', '/admin/settings', '/admin/audit']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      expect({ path, violations: await scan(page) }).toEqual({ path, violations: [] });
    }
  });

  test('login form is fully keyboard operable', async ({ page }) => {
    await page.goto('/login');
    // The email field is auto-focused on load.
    await expect(page.getByLabel('Email')).toBeFocused();
    await page.keyboard.type(LEAD.email);
    await page.keyboard.press('Tab');
    await page.keyboard.type(LEAD.password);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  });
});

test.describe('tablet width (768×1024)', () => {
  test.use({ viewport: { width: 768, height: 1024 } });

  for (const path of ['/tickets/new', '/tickets', '/queue']) {
    test(`${path} has no horizontal scrolling and usable controls`, async ({ page }) => {
      await signIn(page, LEAD.email, LEAD.password);
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(1);
      await expect(page.getByRole('button', { name: 'Open navigation' })).toBeVisible();
    });
  }
});
