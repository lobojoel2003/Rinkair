import { expect, test } from '@playwright/test';

test('the public page and the app work on a phone', async ({ page, request }) => {
  // The desktop project has already set this server up; sign in through the UI.
  const meta = await (await request.get('/api/meta')).json();
  test.skip(meta.needsSetup, 'Run with the desktop project first');
  await page.goto('/');
  await page.getByLabel('Email').fill('riley@arena.test');
  await page.getByLabel('Password').fill('a very long password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'North Rink' })).toBeVisible();
  const nav = page.locator('nav.bottomnav');
  await expect(nav).toBeVisible();
  await nav.getByRole('link', { name: 'Record' }).click();
  await expect(page.getByRole('heading', { name: 'Record a check' })).toBeVisible();
  const { rinks } = await (await page.request.get('/api/rinks')).json();
  await page.goto(`/p/${rinks[0].publicSlug}`);
  await expect(page.getByRole('heading', { name: 'Air quality within limits' })).toBeVisible();
  await expect(page.getByText('Carbon monoxide (CO)')).toBeVisible();
});
