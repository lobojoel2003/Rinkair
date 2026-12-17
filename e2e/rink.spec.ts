import { expect, test, type BrowserContext, type Page } from '@playwright/test';

test.describe.configure({ mode: 'serial' });

let context: BrowserContext;
let page: Page;
let slug = '';

test.beforeAll(async ({ browser }) => {
  context = await browser.newContext();
  page = await context.newPage();
});

test.afterAll(async () => {
  await context.close();
});

async function record(co: string, no2: string, opts: { retest?: boolean } = {}) {
  await page.goto(
    opts.retest
      ? `${page.url().replace(/\/rinks\/([^/]+).*/, '/rinks/$1')}/record?retest=1`
      : '/record',
  );
  const inputs = page.locator('.reading input[inputmode="decimal"]');
  await inputs.nth(0).fill(co);
  await inputs.nth(1).fill(no2);
  await page.getByRole('button', { name: 'Save check' }).click();
}

test('first-run setup creates the admin and the rink', async () => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Welcome to Rinkair' })).toBeVisible();
  await page.getByLabel('Your name').fill('Riley Manager');
  await page.getByLabel('Email').fill('riley@arena.test');
  await page.getByLabel('Password').fill('a very long password');
  await page.getByRole('button', { name: 'Next: your rink' }).click();
  await page.getByLabel('Rink name').fill('North Rink');
  await page.getByLabel('Facility').fill('Civic Arena');
  await expect(page.getByRole('radio', { name: /Voluntary guidance/ })).toBeChecked();
  await page.getByRole('button', { name: 'Start using Rinkair' }).click();
  await expect(page.getByRole('heading', { name: 'North Rink' })).toBeVisible();
  await expect(page.getByText('Add your resurfacing times')).toBeVisible();
  const rinks = await (await page.request.get('/api/rinks')).json();
  slug = rinks.rinks[0].publicSlug;
});

test('weekly resurfacing times build the testing calendar', async () => {
  await page.getByRole('link', { name: 'Schedule' }).first().click();
  await expect(page.getByRole('heading', { name: 'Ice schedule' })).toBeVisible();
  for (const day of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) {
    await page
      .getByRole('group', { name: 'Days' })
      .getByRole('button', { name: day, exact: true })
      .click();
  }
  await page.getByLabel('Time').first().fill('17:30');
  await page.getByLabel('Label').first().fill('Youth hockey');
  await page.getByRole('button', { name: 'Add times' }).click();
  await expect(page.getByText('Added 7 times')).toBeVisible();
  await expect(page.locator('.time-chip')).toHaveCount(7);
  await expect(page.getByText(/★ Check at/).first()).toBeVisible();
});

test('a green check is saved with nothing else to do', async () => {
  await record('6', '0.08');
  await expect(page.getByText('Check saved')).toBeVisible();
  await expect(page.getByText('Nothing else to do')).toBeVisible();
});

test('a red reading opens the checklist and closes the ice for families', async () => {
  await page.goto('/record');
  const inputs = page.locator('.reading input[inputmode="decimal"]');
  await inputs.nth(0).fill('120');
  await expect(page.getByRole('status').filter({ hasText: 'Clear the ice' })).toBeVisible();
  await inputs.nth(1).fill('0.4');
  await page.getByRole('button', { name: 'Save check' }).click();
  await expect(page.getByRole('heading', { name: 'Clear the ice' })).toBeVisible();

  const publicPage = await context.newPage();
  await publicPage.goto(`/p/${slug}`);
  await expect(
    publicPage.getByRole('heading', { name: 'Ice closed for air quality' }),
  ).toBeVisible();

  for (const name of [
    'Clear the ice and evacuate everyone',
    'Call the fire department',
    'Check people for symptoms; call 911 for anyone unwell',
    'Park the resurfacer and edger and shut off the engines',
    'Increase ventilation now',
  ]) {
    await page.getByRole('checkbox', { name }).check();
    await expect(page.getByRole('checkbox', { name })).toBeChecked();
  }
  await expect(page.getByRole('checkbox', { name: /Retest every 20 minutes/ })).toBeDisabled();

  // Default guidance needs two passing retests before re-opening.
  for (let i = 0; i < 2; i++) {
    await record('9', '0.1', { retest: true });
    await expect(page.getByRole('heading', { name: 'Clear the ice' })).toBeVisible();
  }
  await expect(page.getByText('2 of 2 passing retests')).toBeVisible();
  await page.getByRole('button', { name: 'Close response and re-open the ice' }).click();
  await page.getByLabel('What fixed it?').fill('Resurfacer serviced and exhaust fan repaired.');
  await page.getByRole('button', { name: 'Close response', exact: true }).click();
  await expect(page.getByText('Response closed')).toBeVisible();

  await publicPage.reload();
  await expect(
    publicPage.getByRole('heading', { name: 'Air quality within limits' }),
  ).toBeVisible();
  await publicPage.close();
});

test('checks recorded offline are kept and synced later', async () => {
  await page.goto('/record');
  await page.locator('.reading input[inputmode="decimal"]').nth(0).fill('7');
  await page.context().setOffline(true);
  await page.getByRole('button', { name: 'Save check' }).click();
  await expect(page.getByText(/saved on this device/)).toBeVisible();
  await expect(page.getByRole('button', { name: /saved/ })).toBeVisible();
  await page.context().setOffline(false);
  await expect(page.getByText('Synced 1 saved check')).toBeVisible({ timeout: 15_000 });
  const checks = await (
    await page.request.get(
      `/api/rinks/${(await (await page.request.get('/api/rinks')).json()).rinks[0].id}/checks`,
    )
  ).json();
  expect(checks.checks.length).toBe(5);
});

test('history exports the records and prints the log', async () => {
  await page.getByRole('link', { name: 'History' }).first().click();
  await expect(page.getByRole('heading', { name: 'Weekly requirements' })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'CSV' }).click();
  expect((await download).suggestedFilename()).toMatch(/^rinkair-.*\.csv$/);
  await page.getByRole('link', { name: 'Printable log' }).click();
  await expect(page.getByRole('heading', { name: 'Air Quality Record Keeping Log' })).toBeVisible();
});
