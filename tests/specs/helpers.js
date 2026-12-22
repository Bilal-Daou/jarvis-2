// Shared helpers: open the app with a clean, set-up phone and no outside internet.
const { test: base, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json' };

// console messages that come from blocked outside services, not from app bugs
const IGNORE = [/Failed to load resource/i, /net::ERR_/i, /ERR_FAILED/i, /Failed to fetch/i];

// App files are served straight from the repo folder (no web server needed). Each test worker keeps
// what it read in memory: the files don't change during a run, and it saves ~12 disk reads per page load.
const files = new Map();
function appFile(urlPath) {
  const p = urlPath.replace(/^\/+/, '') || 'index.html';
  if (files.has(p)) return files.get(p);
  const f = path.join(ROOT, p);
  let out = null;
  if (f.startsWith(ROOT) && fs.existsSync(f) && !fs.statSync(f).isDirectory())
    out = { body: fs.readFileSync(f), contentType: TYPES[path.extname(f)] || 'application/octet-stream' };
  if (!/^data\//.test(p)) files.set(p, out);   // data/ is rewritten by the market-data job: always read fresh
  return out;
}

// waits until the app's scripts have all run (brain.js loads last)
const appReady = page => page.waitForFunction(() => window.Jarvis && window.Jarvis.handle && window.__food && window.Jarvis._receipt &&
  ['food', 'habits', 'health', 'finance', 'calendar'].every(id => document.getElementById('v-' + id)), null, { timeout: 20000 });

// Open (or reopen) the app. Waits for the app's own scripts, not the browser's 'load' event (which also
// waits for icons and blocked fonts). Each attempt has its own time limit, so one stuck page load gets a
// second try instead of silently using up the whole test's time.
async function openApp(page, how, info) {
  for (let attempt = 1; ; attempt++) {
    try {
      if (how === 'reload') await page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 });
      else await page.goto('index.html', { waitUntil: 'domcontentloaded', timeout: 20000 });
      await appReady(page);
      return;
    } catch (e) {
      if (attempt >= 2 || page.isClosed()) throw e;
      if (info) info.annotations.push({ type: 'page load retried', description: String(e.message).split('\n')[0] });
      how = 'goto';
    }
  }
}

const test = base.extend({
  app: async ({ page }, use, info) => {
    const errors = [];
    page.on('console', m => { if (m.type() === 'error' && !IGNORE.some(r => r.test(m.text()))) errors.push(m.text()); });
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    // keep tests offline and repeatable: only the app itself is reachable
    await page.route(/^https?:\/\/(?!(localhost|127\.0\.0\.1)[:/])/, r => r.abort().catch(() => {}));
    await page.route(/^http:\/\/(localhost|127\.0\.0\.1):\d+\//, async r => {
      let f = null;
      try { f = appFile(decodeURIComponent(new URL(r.request().url()).pathname)); } catch (e) {}
      // .catch: the test may already be over (page closed) while a late request is answered
      await (f ? r.fulfill({ status: 200, contentType: f.contentType, body: f.body }) : r.fulfill({ status: 404, body: 'not found' })).catch(() => {});
    });
    const theme = info.project.name === 'light' ? 'light' : 'dark';
    await page.addInitScript(theme => {
      if (sessionStorage.getItem('__seeded')) return;      // seed once so reloads keep data
      sessionStorage.setItem('__seeded', '1');
      localStorage.clear();
      localStorage.setItem('jarvis2', JSON.stringify({ notes: [], reminders: [], expenses: [],
        settings: { name: 'Sam', currency: '$', budget: 0, speak: false, rate: 1, pitch: 1, voice: '', theme, accent: '#6d5dfc', setupDone: true, hudDark: 1, hudBlue: 1 } }));
      // no real speech in tests
      try { window.speechSynthesis.speak = () => {}; } catch (e) {}
    }, theme);
    await openApp(page, 'goto', info);
    const app = {
      page, errors, theme,
      say: async text => page.evaluate(t => { window.Jarvis.handle(t); const c = document.getElementById('chat'); return c && c.lastElementChild ? c.lastElementChild.textContent : ''; }, text),
      db: async () => page.evaluate(() => JSON.parse(JSON.stringify(window.Jarvis.db))),
      go: async id => page.evaluate(id => window.Jarvis.go(id), id),
      /** reload the page (data in localStorage stays) and wait until the app is ready again */
      reload: async () => openApp(page, 'reload', info),
      /** wait until an element has stopped moving (screen slide-ins, scrolling), so its position can be used */
      settle: async loc => {
        await loc.scrollIntoViewIfNeeded();
        await loc.evaluate(el => new Promise(done => {
          let last = '', same = 0;
          const tick = () => {
            const r = el.getBoundingClientRect(), k = [r.x, r.y, r.width, r.height].map(Math.round).join();
            same = k === last ? same + 1 : 0; last = k;
            if (same >= 3) done(); else requestAnimationFrame(tick);
          };
          tick();
        }));
      },
    };
    await use(app);
  },
});
module.exports = { test, expect, appReady };
