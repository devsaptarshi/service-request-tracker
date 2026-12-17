import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';

// This scenario writes a request and captures email in the local training stack.
const base = process.env.BROWSER_TEST_ORIGIN || 'http://127.0.0.1:3000';
const mailpit = 'http://127.0.0.1:8025';
const run = randomUUID();
const email = 'capstone-' + run + '@example.test',
  password = randomUUID();
async function api(path, method, body, token, waitForLimit = false) {
  const send = () =>
    fetch(base + '/api' + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  let res = await send();
  if (waitForLimit && res.status === 429) {
    const seconds = Math.min(60, Number(res.headers.get('retry-after')) || 60);
    console.log('Waiting for the local sign-in rate limit to clear.');
    await delay((seconds + 1) * 1000);
    res = await send();
  }
  assert.ok(res.ok, method + ' ' + path + ' returned ' + res.status);
  return res.status === 204
    ? null
    : res.text().then((s) => (s ? JSON.parse(s) : null));
}
const { accessToken } = await api(
  '/auth/login',
  'POST',
  {
    email: 'admin@acme.local',
    password: 'AcmeAdmin2026!',
  },
  undefined,
  true,
);
const denied = await fetch(base + '/api/requests');
assert.equal(denied.status, 401);
assert.equal(denied.headers.get('cache-control'), 'no-store');
for (const workspace of ['portal', 'desk']) {
  const document = await fetch(base + '/' + workspace + '/');
  assert.equal(document.status, 200);
  const policy = document.headers.get('content-security-policy');
  assert.match(policy, /connect-src 'self'/);
  assert.match(policy, /frame-ancestors 'none'/);
  assert.doesNotMatch(policy, /unsafe-inline|unsafe-eval/);
}
const branches = await api('/branches', 'GET', undefined, accessToken);
const branch = branches.find((b) => b.name === 'Head Office');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
let account;
try {
  account = await api(
    '/users',
    'POST',
    {
      email,
      password,
      fullName: 'Capstone requester',
      role: 'ASSOCIATE',
      branchIds: [branch.id],
    },
    accessToken,
  );
  const requesterContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  const requester = await requesterContext.newPage();
  const lead = await browser.newPage({
    viewport: { width: 1487, height: 1058 },
  });
  const pageErrors = [];
  for (const page of [requester, lead]) {
    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('console', (message) => {
      if (
        message.type() === 'error' &&
        /Content Security Policy/i.test(message.text())
      ) {
        pageErrors.push(message.text());
      }
    });
  }
  requester.setDefaultTimeout(12_000);
  lead.setDefaultTimeout(12_000);
  async function signin(page, app, email, password, attempt = 0) {
    await page.goto(base + '/' + app + '/');
    await page.getByLabel('Work email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    const loginResponse = page.waitForResponse((res) =>
      res.url().endsWith('/api/auth/browser/' + app + '/login'),
    );
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    const response = await loginResponse;
    if (response.status() === 429 && attempt === 0) {
      const seconds = Math.min(
        60,
        Number(response.headers()['retry-after']) || 60,
      );
      console.log('Waiting for the browser sign-in rate limit to clear.');
      await delay((seconds + 1) * 1000);
      return signin(page, app, email, password, 1);
    }
    const session = await response.json();
    assert.equal(response.status(), 200, session.message ?? app + ' sign-in');
    return session;
  }
  await signin(requester, 'desk', email, password);
  await requester
    .getByRole('status')
    .filter({ hasText: 'lead or admin' })
    .waitFor();
  const session = await signin(requester, 'portal', email, password);
  await requester
    .getByRole('heading', { name: 'Branch requests' })
    .waitFor()
    .catch(async (error) => {
      const detail = await requester.getByRole('status').textContent();
      throw Error(detail || error.message);
    });
  await requester.getByRole('button', { name: 'New request' }).click();
  const title = 'Printer offline at reception - ' + run.slice(0, 8);
  await requester.getByLabel('Title', { exact: true }).fill(title);
  await requester
    .getByLabel('Description')
    .fill('The printer at reception is offline.');
  const created = requester.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.url().endsWith('/api/requests'),
  );
  await requester.getByRole('button', { name: 'Create request' }).click();
  const creation = await created;
  assert.equal(creation.status(), 201, await creation.text());
  await requester.getByRole('heading', { name: title }).waitFor();
  await requester.reload();
  await requester.getByRole('heading', { name: title }).waitFor();
  const requesterCookies = await requester
    .context()
    .cookies(base + '/api/auth/browser/portal/refresh');
  assert.ok(
    requesterCookies.some(
      (cookie) =>
        cookie.httpOnly &&
        cookie.sameSite === 'Strict' &&
        cookie.path === '/api/auth/browser/portal',
    ),
  );
  assert.doesNotMatch(
    await requester.evaluate(() => document.cookie),
    /acme_session/,
  );

  assert.ok(
    await requester.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    'mobile overflow',
  );
  const otherTab = await requesterContext.newPage();
  await Promise.all([otherTab.goto(base + '/portal/'), requester.reload()]);
  await otherTab.getByRole('heading', { name: 'Branch requests' }).waitFor();
  await requester.getByRole('heading', { name: title }).waitFor();
  let commentReads = 0;
  requester.on('request', (request) => {
    if (
      request.method() === 'GET' &&
      new URL(request.url()).pathname.startsWith('/api/requests')
    )
      commentReads++;
  });
  await requester.getByLabel('Add a comment').fill('Power is connected.');
  await requester.getByRole('button', { name: 'Post comment' }).click();
  await requester.getByText('Power is connected.', { exact: true }).waitFor();
  assert.equal(commentReads, 0, 'posting a comment reuses its API response');
  const download = requester.waitForEvent('download');
  await requester
    .getByRole('button', { name: 'Download calendar deadline' })
    .click();
  const file = await download;
  const ics = await readFile(await file.path(), 'utf8');
  const id = file.suggestedFilename().slice(8, -4);
  const ticket = await api('/requests/' + id, 'GET', undefined, accessToken);
  assert.ok(
    ics.includes('UID:' + id + '@') &&
      ics.includes(
        'DTSTART:' +
          new Date(ticket.dueAt)
            .toISOString()
            .replace(/[-:]/g, '')
            .replace(/\.\d{3}/, ''),
      ),
  );
  const escalation = await fetch(base + '/api/requests/' + id + '/escalate', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + session.accessToken },
  });
  assert.equal(
    escalation.status,
    403,
    'requester cannot escalate directly through the API',
  );
  await signin(lead, 'desk', 'lead@acme.local', 'AcmeLead2026!');
  await lead.reload();
  const queue = lead.getByRole('table', { name: 'Service requests' });
  const deadline = queue.getByRole('columnheader', { name: 'Deadline' });
  const search = lead.getByRole('textbox', { name: 'Search requests' });
  const requestRow = lead.getByRole('button', { name: title, exact: true });
  await queue.waitFor();
  if (process.env.BROWSER_SCREENSHOTS) {
    await lead.evaluate(() => document.fonts.ready);
    await lead.screenshot({
      path: process.env.BROWSER_SCREENSHOTS + '/docket.png',
    });
    await lead.setViewportSize({ width: 390, height: 844 });
    await lead.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    assert.ok(
      await lead.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      'service desk fits mobile without horizontal scrolling',
    );
    await lead.screenshot({
      path: process.env.BROWSER_SCREENSHOTS + '/docket-mobile.png',
    });
    await lead.setViewportSize({ width: 1487, height: 1058 });
  }
  await deadline.getByRole('button').click();
  await lead.locator('th[aria-sort="descending"]').waitFor();
  assert.deepEqual(
    await queue
      .locator('tbody')
      .evaluateAll((groups) =>
        groups.map((group) =>
          Array.from(group.querySelectorAll('time'), (time) =>
            Date.parse(time.dateTime),
          ),
        ),
      ),
    await queue
      .locator('tbody')
      .evaluateAll((groups) =>
        groups.map((group) =>
          Array.from(group.querySelectorAll('time'), (time) =>
            Date.parse(time.dateTime),
          ).sort((a, b) => b - a),
        ),
      ),
  );
  await search.fill('SD-' + id.slice(0, 8).toUpperCase());
  await search.press('Enter');
  await lead.getByRole('button', { name: 'Clear search' }).waitFor();
  await requestRow.waitFor();
  assert.equal(await queue.locator('.docket-row').count(), 1);
  await lead.getByLabel('Branch', { exact: true }).selectOption(branch.id);
  await requestRow.waitFor();
  await lead.getByLabel('Status', { exact: true }).selectOption('CLOSED');
  await lead.getByRole('heading', { name: 'No matching requests' }).waitFor();
  await lead.getByLabel('Status', { exact: true }).selectOption('active');
  await requestRow.waitFor();
  await requestRow.click();
  const drawer = lead.getByRole('dialog', { name: 'Request details' });
  await drawer.waitFor();
  await lead.keyboard.press('Escape');
  await drawer.waitFor({ state: 'hidden' });
  assert.equal(
    await requestRow.evaluate((element) => document.activeElement === element),
    true,
  );
  await lead.getByRole('button', { name: 'Clear search' }).click();
  await search.fill(title);
  await search.press('Enter');
  await lead.getByRole('button', { name: 'Clear search' }).waitFor();
  assert.equal(await queue.locator('.docket-row').count(), 1);
  await lead.getByRole('button', { name: new RegExp(title) }).click();
  await lead.getByLabel('Assign to').selectOption(account.id);
  await lead.getByRole('button', { name: 'Save assignment' }).click();
  await lead
    .locator('.ticket-facts')
    .getByText('Capstone requester', { exact: true })
    .waitFor();
  if (process.env.BROWSER_SCREENSHOTS) {
    await lead.evaluate(() => window.scrollTo(0, 0));
    await requester.screenshot({
      path: process.env.BROWSER_SCREENSHOTS + '/portal.png',
      fullPage: true,
    });
    await lead.screenshot({
      path: process.env.BROWSER_SCREENSHOTS + '/desk.png',
      fullPage: true,
    });
  }
  await lead.getByRole('button', { name: 'Escalate request' }).click();
  await lead
    .locator('.detail .badge')
    .filter({ hasText: 'escalated' })
    .waitFor();
  let delivered = false;
  for (let i = 0; i < 25 && !delivered; i++) {
    const inbox = await fetch(mailpit + '/api/v1/messages').then((r) =>
      r.json(),
    );
    delivered = inbox.messages.some(
      (m) =>
        m.Subject.includes(title) &&
        m.To.some((t) => t.Address === 'lead@acme.local'),
    );
    if (!delivered) await new Promise((r) => setTimeout(r, 400));
  }
  assert.ok(delivered, 'escalation email');
  for (const state of ['RESOLVED', 'CLOSED']) {
    await lead.getByLabel('Next status').selectOption(state);
    await lead.getByRole('button', { name: 'Update status' }).click();
    await lead
      .locator('.detail .badge')
      .filter({ hasText: state.toLowerCase() })
      .waitFor();
    assert.equal(
      await lead.getByRole('button', { name: 'Save assignment' }).count(),
      0,
    );
  }
  await requester.getByRole('button', { name: 'Back to requests' }).click();
  await requester.getByRole('button', { name: new RegExp(title) }).click();
  await requester
    .locator('.detail .badge')
    .filter({ hasText: 'closed' })
    .waitFor();
  await requester.getByRole('button', { name: 'Sign out' }).click();
  await requester
    .getByRole('button', { name: 'Sign in', exact: true })
    .waitFor();
  await otherTab
    .getByRole('button', { name: 'Sign in', exact: true })
    .waitFor();
  await requester.reload();
  await requester
    .getByRole('button', { name: 'Sign in', exact: true })
    .waitFor();
  assert.deepEqual(pageErrors, [], 'browser runtime errors');
  console.log(
    'Passed: role gate, session restore after reload, sign-out persists after reload, mobile creation, comment, calendar timestamp, deadline sorting, request search, branch and status filtering, drawer focus, assignment, email delivery, resolution, closure and sign-out.',
  );
} finally {
  await browser.close();
  if (account)
    await api('/users/' + account.id, 'DELETE', undefined, accessToken);
}
