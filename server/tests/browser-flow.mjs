import puppeteer from 'puppeteer';
import assert from 'node:assert/strict';
const [site, monitor, code] = process.argv.slice(2);
const browser = await puppeteer.launch({ headless: true, acceptInsecureCerts: true, args: ['--no-sandbox'] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1100, height: 1000 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setRequestInterception(true);
  page.on('request', r => {
    if (r.url().startsWith(monitor)) r.respond({ status: 200, contentType: 'text/html', headers: { 'Referrer-Policy': 'strict-origin-when-cross-origin' }, body: '<!doctype html><title>Fake Monitor</title><body>Monitor</body>' });
    else if (!r.url().startsWith(site)) r.abort();
    else r.continue();
  });
  await page.goto(monitor, { waitUntil: 'domcontentloaded' });
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'networkidle0' }),
    page.evaluate((site, code) => {
      const form = document.createElement('form'); form.method = 'POST'; form.action = site + '/tombola/draw';
      const input = document.createElement('input'); input.type = 'hidden'; input.name = 'drawCode'; input.value = code;
      form.append(input); document.body.append(form); form.submit();
    }, site, code),
  ]);
  assert.equal(page.url(), site + '/tombola/draw');
  await page.waitForFunction(() => document.body.innerText.includes('Test prize'));
  assert.ok(!(await page.content()).includes('test-api-session-'));
  const button = async text => {
    const buttons = await page.$$('button');
    for (const b of buttons) if ((await b.evaluate(el => el.textContent)).includes(text)) return b;
    throw new Error('Missing button: ' + text);
  };
  assert.equal(await (await button('Изтегли печеливш')).evaluate(el => el.disabled), true);
  await (await button('Разбъркай')).click();
  await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some(b => b.textContent.includes('Изтегли печеливш') && !b.disabled));
  // Reload preserves the nominated prize/requestId and does not create another winner.
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForFunction(() => document.body.innerText.includes('Test prize'));
  await (await button('Разбъркай')).click();
  await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some(b => b.textContent.includes('Изтегли печеливш') && !b.disabled));
  await (await button('Изтегли печеливш')).click();
  await page.waitForFunction(() => document.body.innerText.includes('database_unavailable'));
  assert.ok(!(await page.$eval('main', el => el.innerText)).includes('Победителят е потвърден и записан.'));
  await (await button('Изтегли печеливш')).click();
  await page.waitForFunction(() => document.body.innerText.includes('Победителят е потвърден и записан.'));
  assert.ok((await page.$eval('main', el => el.innerText)).includes('+359888222222'));
  await page.screenshot({ path: 'artifacts/draw-confirmed.png', fullPage: true });
  await (await button('Продължи към')).click();
  await page.waitForFunction(() => document.body.innerText.includes('Награда: Second prize'));
  await (await button('Разбъркай')).click();
  await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some(b => b.textContent.includes('Изтегли печеливш') && !b.disabled));
  await (await button('Изтегли печеливш')).click();
  await page.waitForFunction(() => document.body.innerText.includes('Победителят е потвърден и записан.'));
  await (await button('Продължи към')).click();
  await page.waitForFunction(() => document.body.innerText.includes('Тегленето е приключило.'));
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForFunction(() => document.body.innerText.includes('Тегленето е приключило.'));
  await (await button('Покажи печелившия')).click();
  await page.waitForFunction(() => document.querySelector('main').innerText.includes('+359888222222'));
  await (await button('Затвори сесията')).click();
  await page.waitForFunction(() => document.body.innerText.includes('Сесията е затворена.'));
  const response = await page.goto(site + '/tombola/draw');
  assert.equal(response.status(), 403);
  assert.deepEqual(errors, []);
  console.log('PASS BROWSER real Monitor POST, CSRF/cookies, shuffle, refresh, failed finish + stable retry, two prizes, results and logout');
} finally { await browser.close(); }
