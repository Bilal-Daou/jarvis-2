// Playwright settings: runs every test on an iPhone-size screen (375x812), once in light mode and once
// in dark mode. The app files are served straight from the repo folder by specs/helpers.js, so no web
// server is started (the address below only names the app; nothing listens on it).
const { defineConfig } = require('@playwright/test');
const iphone = { viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' };
module.exports = defineConfig({
  testDir: './specs',
  globalSetup: require.resolve('./global-setup'),   // one test run at a time on this PC
  timeout: 60000,
  retries: 0,
  // 2 test browsers at a time. Measured on this 4-core laptop: 3 or 4 were no faster (every page load
  // needs real processor time) and only made slow, random timeouts more likely. Change with PW_WORKERS=n.
  workers: Number(process.env.PW_WORKERS) || 2,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:8123/', browserName: 'chromium', channel: process.env.PW_CHANNEL || 'chrome', ...iphone,
    // the app's own "reduce motion" mode (a real iPhone setting): screens appear without slide-in
    // animations and the endless glow/ripple effects stop, so positions are steady when a test swipes
    // a row, and the test browsers don't spend processor time drawing animations nobody checks
    reducedMotion: 'reduce',
  },
  projects: [
    { name: 'light', use: { colorScheme: 'light' } },
    { name: 'dark', use: { colorScheme: 'dark' } },
  ],
});
