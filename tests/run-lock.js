// One Jarvis test run at a time on this PC.
// Several work sessions (and their copies of the repo) may start `npm test` at the same moment. Two runs
// side by side fight over the processor and made checks time out at random, so a run that starts while
// another is going waits for it first. The lock is a small file in the system temp folder that holds the
// running test's process number; a lock left behind by a run that crashed is noticed and taken over.
// Skip the wait with PW_NO_LOCK=1.
const fs = require('fs');
const os = require('os');
const path = require('path');

const LOCK = path.join(os.tmpdir(), 'jarvis-tests.lock');
const MAX_WAIT_MS = 20 * 60 * 1000;

const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function acquire() {
  if (process.env.PW_NO_LOCK) return;
  const start = Date.now();
  let told = false;
  for (;;) {
    try {
      fs.writeFileSync(LOCK, JSON.stringify({ pid: process.pid, dir: path.resolve(__dirname, '..'), at: new Date().toISOString() }), { flag: 'wx' });
      return;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
    let other = null;
    try { other = JSON.parse(fs.readFileSync(LOCK, 'utf8')); } catch (e) {}
    if (!other || !other.pid || !alive(other.pid)) { try { fs.unlinkSync(LOCK); } catch (e) {} continue; }   // left behind: take over
    if (Date.now() - start > MAX_WAIT_MS) { console.warn('[tests] still waiting after 20 minutes; running anyway'); return; }
    if (!told) { console.log(`[tests] another Jarvis test run is going (${other.dir}); waiting for it to finish...`); told = true; }
    await sleep(2000);
  }
}

function release() {
  try { const o = JSON.parse(fs.readFileSync(LOCK, 'utf8')); if (o.pid === process.pid) fs.unlinkSync(LOCK); } catch (e) {}
}

module.exports = { acquire, release };
