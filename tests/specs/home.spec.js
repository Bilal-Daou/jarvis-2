// v42 Today rings (on the Today screen since v45), the v45 app launcher Home and the floating mic.
const { test, expect } = require('./helpers');

test('Today shows the day at a glance, with Set up chips when nothing is set up', async ({ app }) => {
  await app.go('today');
  const box = app.page.locator('#hmToday');
  await expect(box.locator('.hm-rings')).toBeVisible();
  await expect(box.locator('.hm-lg')).toHaveCount(3);                       // calories, steps, spent
  await expect(box.locator('.hm-next')).toBeVisible();
  await expect(box.locator('.hm-sleep')).toBeVisible();
  // a fresh phone: no Health sync, no budget -> gentle chips, never empty boxes
  await expect(box.locator('.hm-sleep .hm-chip')).toBeVisible();
  await expect(box.locator('[data-set-budget] .hm-chip')).toHaveText(/Set budget/);
  expect(app.errors).toEqual([]);
});

test('Home numbers follow the data (spending, calories, steps)', async ({ app }) => {
  await app.say('set my budget to 1000');
  await app.say('spent 40 on groceries');
  await app.page.evaluate(() => {
    const H = window.Jarvis.health.store, d = new Date(), p = n => String(n).padStart(2, '0');
    const day = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    H.syncedAt = Date.now(); H.steps = { v: 4321, day, at: Date.now() };
    window.Jarvis.go('today'); window.Jarvis.renderAll();
  });
  const box = app.page.locator('#hmToday');
  await expect(box).toContainText('$40');
  await expect(box).toContainText('$960 left of $1,000');
  await expect(box).toContainText('4,321');
  await expect(box.locator('.hr-fill')).toHaveCount(2);                     // steps + money rings drawn
  expect(app.errors).toEqual([]);
});

test('Home is an app launcher: no tab bar, live numbers on icons, mic floats inside apps', async ({ app }) => {
  await expect(app.page.locator('#nav')).toBeHidden();
  const apps = app.page.locator('#hmApps .lx-app');
  await expect(apps.locator('.lx-t')).toHaveText(['Today', 'Money', 'Food', 'Health', 'Calendar', 'Reminders', 'Notes', 'Habits', 'Meetings', 'Receipts', 'Markets', 'Settings']);
  await expect(app.page.locator('#orb')).toBeHidden();                      // Home has the big mic
  await app.say('spent 40 on groceries');
  await app.page.evaluate(() => { window.Jarvis.go('home'); window.Jarvis.renderAll(); });
  await expect(app.page.locator('#hmApps [data-go="budget"] .lx-s')).toHaveText('$40');
  await app.page.locator('#hmApps [data-go="receipts"]').click();
  await expect(app.page.locator('#orb')).toBeVisible();
  // nothing is left at the bottom of the screen that could cover a page
  const pad = await app.page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.app')).paddingBottom));
  expect(pad).toBeLessThan(140);
  expect(app.errors).toEqual([]);
});

test('voice still opens apps, and Back returns Home', async ({ app }) => {
  await app.say('open food');
  expect(await app.page.evaluate(() => window.Jarvis.current)).toBe('food');
  await expect(app.page.locator('#jvBackTxt')).toHaveText('Home');
  expect(app.errors).toEqual([]);
});

test('trend charts draw from saved history and switch 7D / 30D', async ({ app }) => {
  await app.say('spent 25 on lunch');
  await app.page.evaluate(() => {
    const H = window.Jarvis.health.store, p = n => String(n).padStart(2, '0');
    for (let i = 0; i < 20; i++) { const d = new Date(); d.setDate(d.getDate() - i); H.history[`${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`] = { steps: 5000 + i * 100, sleep: 420, weight: 80 - i * 0.1 }; }
    H.syncedAt = Date.now();
  });
  const before = await app.page.evaluate(() => JSON.stringify(window.Jarvis.health.store.history));
  await app.go('health');
  const steps = app.page.locator('[data-trend-id="steps"]');
  await expect(steps.locator('.tr-bar:not(.none)')).toHaveCount(7);
  await steps.locator('[data-trend="steps:30"]').click();
  await expect(app.page.locator('[data-trend-id="steps"] .tr-bar:not(.none)')).toHaveCount(20);
  await expect(app.page.locator('[data-trend-id="weight"] .tr-line')).toBeVisible();
  expect(await app.page.evaluate(() => JSON.stringify(window.Jarvis.health.store.history))).toBe(before);   // read only
  await app.go('budget');
  await expect(app.page.locator('[data-trend-id="spend"]')).toContainText('$25');
  await app.go('food');
  await expect(app.page.locator('[data-trend-id="kcal"]')).toBeVisible();
  expect(app.errors).toEqual([]);
});

// a real finger swipe through Chrome's touch input
async function swipe(page, x0, y0, x1, y1, steps = 8) {
  const cdp = await page.context().newCDPSession(page);
  const pt = (x, y) => [{ x, y, id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(x0, y0) });
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps) });
    await page.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(450);
}

test('swipe left deletes a payment with Undo; swipe right goes back', async ({ app }) => {
  await app.say('spent 12 on coffee');
  await app.go('apps'); await app.go('budget');
  const row = app.page.locator('#txList [data-edit-exp]').first();
  const expenses = async () => (await app.db()).expenses.length;
  const current = () => app.page.evaluate(() => window.Jarvis.current);
  await app.settle(row);
  const b = await row.boundingBox();
  await swipe(app.page, b.x + b.width - 20, b.y + b.height / 2, b.x + 20, b.y + b.height / 2);
  await expect.poll(expenses).toBe(0);
  await expect(app.page.locator('#toast')).toContainText('Deleted');
  await app.page.locator('#toastUndo').click();
  await expect.poll(expenses).toBe(1);
  // a short swipe only shows the Delete button; nothing is deleted until it is tapped
  await app.settle(app.page.locator('#txList [data-edit-exp]').first());
  const b2 = await app.page.locator('#txList [data-edit-exp]').first().boundingBox();
  await swipe(app.page, b2.x + b2.width - 20, b2.y + b2.height / 2, b2.x + b2.width - 100, b2.y + b2.height / 2, 4);
  await expect(app.page.locator('.sw-del')).toBeVisible();
  expect((await app.db()).expenses.length).toBe(1);
  // the next touch elsewhere only closes the open row
  await swipe(app.page, 60, 300, 330, 305);
  await expect(app.page.locator('.sw-del')).toHaveCount(0);
  expect(await current()).toBe('budget');
  // swipe right goes back to where the page was opened from: Home -> Notes, then back to Home
  await app.go('home');
  await app.page.locator('#hmApps [data-go="notes"]').click();
  await expect(app.page.locator('#v-notes')).toHaveClass(/active/); await app.settle(app.page.locator('#v-notes'));
  await swipe(app.page, 60, 300, 330, 305);
  await expect.poll(current).toBe('home');
  // Home is the root: swiping right there does nothing (like iPhone apps)
  await app.settle(app.page.locator('#v-home'));
  await swipe(app.page, 60, 300, 330, 305);
  expect(await current()).toBe('home');
  expect(app.errors).toEqual([]);
});

test('swipe left also deletes food entries and reminders, each with Undo', async ({ app }) => {
  await app.say('I ate a banana');
  await app.say('remind me to call the bank in 20 minutes');
  const kcal = () => app.page.evaluate(() => window.Jarvis.food.today().kcal);
  expect(await kcal()).toBeGreaterThan(0);
  // close any sheet the commands opened (each Escape closes the top one)
  const sheet = app.page.locator('.cal-sheet-wrap.open,#modal.open');
  for (let i = 0; i < 3 && await sheet.count(); i++) { await app.page.keyboard.press('Escape'); await expect(sheet).toHaveCount(0, { timeout: 2000 }).catch(() => {}); }
  await expect(sheet).toHaveCount(0);
  await app.go('home');
  await app.page.locator('#hmApps [data-go="food"]').click();
  await expect(app.page.locator('#v-food')).toHaveClass(/active/);
  const it = app.page.locator('#fdMeals [data-entry]').first(); await app.settle(it);
  let b = await it.boundingBox();
  await swipe(app.page, b.x + b.width - 10, b.y + b.height / 2, b.x + 10, b.y + b.height / 2);
  await expect.poll(kcal).toBe(0);
  await app.page.locator('#toastUndo').click();
  await expect.poll(kcal).toBeGreaterThan(0);
  await app.go('reminders');
  const rw = app.page.locator('#remList .jv-rowwrap').first(); await app.settle(rw); b = await rw.boundingBox();
  const reminders = async () => (await app.db()).reminders.length;
  await swipe(app.page, b.x + b.width - 10, b.y + b.height / 2, b.x + 10, b.y + b.height / 2);
  await expect.poll(reminders).toBe(0);
  await app.page.locator('#toastUndo').click();
  await expect.poll(reminders).toBe(1);
  expect(app.errors).toEqual([]);
});

test('v46: everyone is moved to the dark HUD look once, and can still pick Light afterwards', async ({ app }) => {
  await app.page.evaluate(() => { const d = JSON.parse(localStorage.getItem('jarvis2')); d.settings.theme = 'light'; delete d.settings.hudDark; localStorage.setItem('jarvis2', JSON.stringify(d)); });
  await app.page.reload();
  await expect.poll(() => app.page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');
  await app.page.evaluate(() => { const d = JSON.parse(localStorage.getItem('jarvis2')); d.settings.theme = 'light'; localStorage.setItem('jarvis2', JSON.stringify(d)); });
  await app.page.reload();
  await expect.poll(() => app.page.evaluate(() => document.documentElement.dataset.theme)).toBe('light');   // their own choice is kept
  expect(app.errors).toEqual([]);
});

test('v48: the old default purple becomes Atlas blue once; a colour picked afterwards is kept', async ({ app }) => {
  const accent = () => app.page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
  await app.page.evaluate(() => { const d = JSON.parse(localStorage.getItem('jarvis2')); d.settings.accent = '#6d5dfc'; delete d.settings.hudBlue; localStorage.setItem('jarvis2', JSON.stringify(d)); });
  await app.reload();
  await expect.poll(accent).toBe('#0a84ff');
  await app.page.evaluate(() => { const d = JSON.parse(localStorage.getItem('jarvis2')); d.settings.accent = '#6d5dfc'; localStorage.setItem('jarvis2', JSON.stringify(d)); });
  await app.reload();
  await expect.poll(accent).toBe('#6d5dfc');   // purple picked again on purpose: kept
  expect(app.errors).toEqual([]);
});

test('v49: live readouts around the Home core show money, the next reminder and food, and open their app', async ({ app }) => {
  await app.page.evaluate(() => { const J = window.Jarvis; J.settings.budget = 1000; J.save(); J.addExpense({ amount: 40, desc: 'fuel' }); J.db.reminders.push({ id: J.uid(), text: 'Call the dentist', at: Date.now() + 2 * 36e5, done: false, repeat: 'none', created: Date.now() }); J.save(); J.renderAll(); J.go('home'); });
  const ro = sel => app.page.locator('#v-home .hud-ro.' + sel);
  await expect(ro('tr').locator('.k')).toHaveText(/budget/i);
  await expect(ro('tr').locator('.v')).toContainText('960');
  await expect(ro('bl').locator('.v')).toHaveText('Call the dentist');
  await expect(ro('br').locator('.s')).toContainText('kcal');
  await ro('tr').click();
  await expect.poll(() => app.page.evaluate(() => window.Jarvis.current)).toBe('budget');
  expect(app.errors).toEqual([]);
});

test('v50: interface sounds are off by default, turn on by voice or switch, follow taps only and stay quiet while Atlas talks', async ({ app }) => {
  const count = () => app.page.evaluate(() => window.Jarvis.hud.sfx.count);
  const tapApp = async () => { await app.go('home'); await app.page.locator('#hmApps .lx-app').first().click(); };
  await tapApp();
  expect(await count()).toBe(0);                                   // off by default
  expect(await app.say('turn on interface sounds')).toMatch(/sounds on/i);
  await app.go('settings');
  await expect(app.page.locator('#sSounds')).toBeChecked();
  await tapApp();
  await expect.poll(count).toBe(1);                                // a tap that opens an app: one sound
  await app.page.waitForTimeout(1800);
  expect(await app.page.evaluate(() => window.Jarvis.calendar.audio.state)).toBe('running');   // the shared sound engine is never paused (iPhone mic lesson)
  await app.go('home');
  expect(await count()).toBe(1);                                   // a screen change without a tap: silent
  await app.page.evaluate(() => document.body.classList.add('is-speaking'));
  await tapApp();
  expect(await count()).toBe(1);                                   // never while Atlas talks
  await app.page.evaluate(() => document.body.classList.remove('is-speaking'));
  expect(await app.say('turn off interface sounds')).toMatch(/sounds off/i);
  await tapApp();
  expect(await count()).toBe(1);
  expect(await app.db()).toMatchObject({ settings: { sounds: false } });
  expect(app.errors).toEqual([]);
});

test('v53: the "Save a backup" card hides once the online backup is on (signed in to sync)', async ({ app }) => {
  await app.page.evaluate(() => { const J = window.Jarvis; J.settings.setupDone = true; J.db.notes.push({ id: 'old1', text: 'Old note', tag: 'Personal', pinned: false, at: Date.now() - 20 * 864e5 }); J.save(); localStorage.setItem('jarvis2-lastBackup', String(Date.now() - 23 * 864e5)); J.renderAll(); J.go('home'); });
  await expect(app.page.locator('#heroBackup')).toBeVisible();          // no online backup, last file 23 days ago: nudge shows
  await app.page.evaluate(() => { localStorage.setItem('jarvis2-sync', JSON.stringify({ stamps: {}, session: { email: 'sam@example.com', uid: 'u1' } })); window.Jarvis.renderAll(); });
  await expect(app.page.locator('#heroBackup')).toBeHidden();           // online backup on: no nudge
  expect(app.errors.filter(e => !/sync/i.test(e))).toEqual([]);
});

test('v54: the app is called Atlas, and both "Atlas, ..." and the old "Jarvis, ..." work', async ({ app }) => {
  expect(await app.page.title()).toBe('Atlas');
  expect(await app.page.locator('meta[name="apple-mobile-web-app-title"]').getAttribute('content')).toBe('Atlas');
  await app.say('set my budget to 1000');
  const a = await app.say('Atlas, what is my budget');
  const b = await app.say('Jarvis, what is my budget');
  expect(a).toMatch(/1,?000/); expect(b).toMatch(/1,?000/);
  const hi = await app.say('hey Atlas');
  expect(hi).not.toMatch(/jarvis/i);
  expect(await app.page.locator('body').innerText()).not.toMatch(/jarvis/i);   // no "Jarvis" anywhere on screen
  expect(app.errors).toEqual([]);
});
