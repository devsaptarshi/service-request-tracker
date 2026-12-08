import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { chromium } from 'playwright-core';

const origin = process.env.BROWSER_TEST_ORIGIN || 'http://127.0.0.1:3000';

async function checkSignIn(page, workspace, viewport) {
  await page.getByRole('heading', { name: 'Sign in' }).waitFor();
  await page.getByRole('region', { name: workspace, exact: true }).waitFor();
  await page.evaluate(() => document.fonts.ready);
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  const password = page.getByLabel('Password', { exact: true });
  await password.fill('demo-password-for-visibility-check');
  await page.getByRole('button', { name: 'Show password' }).click();
  assert.equal(await password.getAttribute('type'), 'text');
  await page.getByRole('button', { name: 'Hide password' }).click();
  assert.equal(await password.getAttribute('type'), 'password');
  await password.fill('');
  if (process.env.BROWSER_SCREENSHOTS) {
    await page.screenshot({
      path: join(
        process.env.BROWSER_SCREENSHOTS,
        workspace.toLowerCase().replaceAll(' ', '-') + '-' + viewport + '.png',
      ),
      fullPage: true,
    });
  }
}

test('the landing page fits desktop and mobile and opens both workspaces', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const [name, width, height] of [
      ['desktop', 1440, 900],
      ['mobile', 390, 844],
    ]) {
      const page = await browser.newPage({ viewport: { width, height } });
      const scripts = [];
      page.on('request', (request) => {
        if (request.resourceType() === 'script') scripts.push(request.url());
      });
      const response = await page.goto(origin + '/');
      assert.equal(response.status(), 200);
      assert.match(
        response.headers()['content-security-policy'],
        /frame-ancestors 'none'/,
      );
      await page
        .getByRole('heading', { name: 'Service Request Tracker', level: 1 })
        .waitFor();
      await page.evaluate(() => document.fonts.ready);
      assert.equal(
        await page.evaluate(() =>
          document.fonts.check('600 36px "Barlow Condensed"'),
        ),
        true,
      );
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
      );
      assert.deepEqual(scripts, []);
      if (process.env.BROWSER_SCREENSHOTS) {
        await page.screenshot({
          path: join(
            process.env.BROWSER_SCREENSHOTS,
            'landing-' + name + '.png',
          ),
          fullPage: true,
        });
      }

      const requester = page.getByRole('link', {
        name: 'Requester portal',
        exact: true,
      });
      await page.keyboard.press('Tab');
      assert.equal(
        await requester.evaluate((link) => document.activeElement === link),
        true,
      );
      await page.keyboard.press('Enter');
      await page.waitForURL('**/portal/');
      await checkSignIn(page, 'Requester portal', name);
      await page.goBack();
      await page
        .getByRole('link', { name: 'Service desk', exact: true })
        .click();
      await page.waitForURL('**/desk/');
      await checkSignIn(page, 'Service desk', name);
      await page.close();
    }
  } finally {
    await browser.close();
  }
});
