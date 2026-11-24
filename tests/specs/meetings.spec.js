// Meeting notes (features/meetings.js): record a meeting → transcript + summary + action items.
// A real mic can't run in tests, so before the app loads we fake:
//  - the speech recognizer (window.__mt.recs): rec.say('words') = someone speaks (a final result, like a real
//    continuous recognizer); rec.end() = the phone ends that part; rec.hear('words') = a normal mic question
//  - MediaRecorder + getUserMedia (window.__mt.mrs) for the Google AI path; Jarvis.ai.gemini is stubbed per test
const { test, expect } = require('./helpers');

function fakes() {
  const F = window.__mt = { recs: [], mrs: [] };
  class FakeSR {
    constructor() { this.results = []; this.aborted = false; this.started = false; F.recs.push(this); }
    start() { this.started = true; setTimeout(() => { if (this.aborted) return; if (this.onstart) this.onstart(); if (this.onaudiostart) this.onaudiostart(); }, 20); }
    stop() { setTimeout(() => { if (!this.aborted && this.onend) this.onend(); }, 20); }
    abort() { this.aborted = true; }
    say(text) {
      if (this.aborted) return false;
      const res = [{ transcript: text, confidence: 0.9 }]; res.isFinal = true; this.results.push(res);
      if (this.onresult) this.onresult({ resultIndex: this.results.length - 1, results: this.results });
      return true;
    }
    hear(text) { this.say(text); setTimeout(() => { if (!this.aborted && this.onend) this.onend(); }, 20); return true; }
    end() { if (!this.aborted && this.onend) this.onend(); }
  }
  window.SpeechRecognition = FakeSR; window.webkitSpeechRecognition = FakeSR;
  class FakeMR {
    constructor(stream, opts) { this.state = 'inactive'; this.mimeType = 'audio/webm'; this.opts = opts; F.mrs.push(this); }
    static isTypeSupported(t) { return t === 'audio/webm'; }
    start() { this.state = 'recording'; this._i = setInterval(() => { if (this.ondataavailable) this.ondataavailable({ data: new Blob(['x'.repeat(200)], { type: 'audio/webm' }) }); }, 150); }
    stop() { clearInterval(this._i); this.state = 'inactive'; if (this.ondataavailable) this.ondataavailable({ data: new Blob(['end'], { type: 'audio/webm' }) }); setTimeout(() => { if (this.onstop) this.onstop(); }, 10); }
  }
  window.MediaRecorder = FakeMR;
  const track = { stop() {} };
  const md = navigator.mediaDevices || {};
  md.getUserMedia = async () => ({ getTracks: () => [track], getAudioTracks: () => [track] });
  if (!navigator.mediaDevices) Object.defineProperty(navigator, 'mediaDevices', { value: md, configurable: true });
}

async function setup(app) {
  const { page } = app;
  await page.addInitScript(fakes);
  await page.reload();
  await page.waitForFunction(() => window.Jarvis && window.Jarvis.meetings && window.__mt && document.getElementById('v-meetings'));
}
const meetRecs = page => page.evaluate(() => __mt.recs.filter(r => r.continuous).length);
const sayIn = (page, text) => page.evaluate(t => { const rs = __mt.recs.filter(r => r.continuous && !r.aborted); return rs[rs.length - 1].say(t); }, text);
const endPart = page => page.evaluate(() => { const rs = __mt.recs.filter(r => r.continuous && !r.aborted); rs[rs.length - 1].end(); });
const recState = page => page.evaluate(() => Jarvis.meetings.recording);
const list = page => page.evaluate(() => JSON.parse(JSON.stringify(Jarvis.meetings.store.list)));
const debugLog = page => page.evaluate(() => localStorage.getItem('jarvis2-debuglog') || '');
/** wait until a meeting recognizer part is listening */
async function listening(page, n) {
  await expect.poll(() => meetRecs(page)).toBe(n);
  await expect.poll(() => page.evaluate(() => { const rs = __mt.recs.filter(r => r.continuous); return rs[rs.length - 1].started; })).toBe(true);
  await page.waitForTimeout(50);
}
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
function seedMeeting(page, extra) {
  return page.evaluate(x => {
    const now = Date.now();
    const lines = [{ t: 0, text: 'We decided to hire a designer.' }, { t: 4000, text: 'Omar will write the job post by Thursday.' }];
    const m = Object.assign({ id: 'seed1', title: 'Seed meeting', auto: false, at: now - 3600e3, dur: 12 * 60e3, engine: 'phone', status: 'ready', lines, words: 13, rem: [] }, x || {});
    m.summary = Jarvis.meetings.rulesSummary(m);
    Jarvis.meetings.store.list.unshift(m); Jarvis.save(); Jarvis.renderAll();
  }, extra || null);
}

test('meetings: from More, record with the phone recognizer (parts restart), stop, saved with summary', async ({ app }) => {
  const { page } = app;
  await setup(app);
  await app.go('apps');
  await page.locator('#moreMenu [data-go="meetings"]').click();
  await expect(page.locator('#v-meetings')).toBeVisible();
  await expect(page.locator('#v-meetings')).toContainText('Record a meeting');
  await expect(page.locator('#v-meetings .mt-warn')).toContainText(/lock the screen/);
  await expect(page.locator('#v-meetings .mt-adv')).toContainText('Add a Gemini key for better summaries');
  await page.locator('#v-meetings [data-mt="start"]').click();
  await expect(page.locator('body')).toHaveClass(/mt-recording/);
  await expect(page.locator('#mtPill')).toBeVisible();
  await listening(page, 1);
  expect((await recState(page)).engine).toBe('phone');
  await sayIn(page, "Okay let's talk about the marketing budget for the launch.");
  await sayIn(page, 'John will send the budget report by Friday.');
  await sayIn(page, 'We decided to launch the campaign in March.');
  await expect(page.locator('#mtWords')).toContainText('launch the campaign');
  // iPhone ends a part after a pause: a new part starts by itself and the transcript goes on
  await endPart(page);
  await listening(page, 2);
  await sayIn(page, 'Sarah needs to book the venue next week.');
  await sayIn(page, 'The marketing budget is 5000 dollars which is important for the launch.');
  await page.waitForTimeout(1100);
  await expect(page.locator('#mtPillT')).toHaveText(/^\d+:\d\d$/);
  expect((await recState(page)).words).toBeGreaterThan(20);
  await page.locator('#mtPill [data-mt="stop"]').click();
  await expect(page.locator('body')).not.toHaveClass(/mt-recording/);
  await expect.poll(async () => (await list(page)).length).toBe(1);
  const m = (await list(page))[0];
  expect(m.lines.filter(l => l.text).length).toBe(5);
  expect(m.title).toMatch(/marketing|budget/i);
  expect(m.summary.source).toBe('rules');
  expect(m.summary.actions).toEqual(expect.arrayContaining([
    expect.objectContaining({ task: 'Send the budget report', owner: 'John', due: 'by Friday' }),
    expect.objectContaining({ task: 'Book the venue', owner: 'Sarah', due: 'next week' }),
  ]));
  expect(m.summary.decisions.join(' ')).toMatch(/launch the campaign in March/);
  // the new meeting opens: summary, action items, transcript
  await expect(page.locator('#v-meetings .mt-title')).toHaveText(m.title);
  await expect(page.locator('#v-meetings .mt-items')).toContainText('Send the budget report');
  await expect(page.locator('#v-meetings .mt-tr')).toContainText('Sarah needs to book the venue');
  // back to the list: one saved meeting with its duration and action items
  await page.locator('#jvBack').click();
  await expect(page.locator('#v-meetings [data-mt-open]')).toHaveCount(1);
  await expect(page.locator('#v-meetings [data-mt-open]')).toContainText(/action items/);
  const lg = await debugLog(page);
  expect(lg).toMatch(/meeting: start asked/);
  expect(lg).toMatch(/meeting: part 1 ended/);
  expect(lg).toMatch(/meeting: saved/);
  expect(lg).not.toMatch(/venue|budget report|campaign/i);   // the words are never in the Debug report
  expect(app.errors).toEqual([]);
});

test('meetings: on-phone rules find owners, dates and decisions', async ({ app }) => {
  const { page } = app;
  await setup(app);
  const r = await page.evaluate(() => {
    const A = Jarvis.meetings.actionOf, pick = a => a && { task: a.task, owner: a.owner, due: a.due };
    return {
      rainTom: pick(A('It will rain tomorrow so Tom will bring the umbrellas.')),
      callI: pick(A("I'll call the supplier tomorrow.")),
      great: A('That will be great.'),
      we: pick(A('We need to finish the slides by the end of the month')),
      maria: pick(A('Maria, can you update the website before Monday?')),
      hear: A('Can you hear me?'),
      follow: pick(A('Please follow up with the bank on the loan.')),
    };
  });
  expect(r.rainTom).toEqual({ task: 'Bring the umbrellas', owner: 'Tom', due: '' });
  expect(r.callI).toEqual({ task: 'Call the supplier', owner: '', due: 'tomorrow' });
  expect(r.great).toBeNull();
  expect(r.we).toEqual({ task: 'Finish the slides', owner: 'Everyone', due: 'by the end of the month' });
  expect(r.maria).toEqual({ task: 'Update the website', owner: 'Maria', due: 'before Monday' });
  expect(r.hear).toBeNull();
  expect(r.follow.task).toMatch(/follow up with the bank/i);
  // a dateless action becomes a reminder tomorrow at 9; "by Friday" lands on a Friday
  const d = await page.evaluate(() => { const f = new Date(Jarvis.meetings.dueAt({ due: 'by Friday' })), n = new Date(Jarvis.meetings.dueAt({ due: '' })); return { fri: f.getDay(), nh: n.getHours(), future: f > Date.now() }; });
  expect(d).toEqual({ fri: 5, nh: 9, future: true });
  expect(app.errors).toEqual([]);
});

test('meetings: delete with Undo, from the meeting and by swiping left', async ({ app }) => {
  const { page } = app;
  await setup(app);
  await seedMeeting(page);
  await app.go('meetings');
  await page.locator('#v-meetings [data-mt-open="seed1"]').click();
  await expect(page.locator('#v-meetings .mt-title')).toHaveText('Seed meeting');
  await page.locator('#v-meetings [data-mt="delete"]').click();
  await expect.poll(async () => (await list(page)).length).toBe(0);
  await expect(page.locator('#toast')).toContainText('Meeting deleted');
  await page.locator('#toastUndo').click();
  await expect.poll(async () => (await list(page)).length).toBe(1);
  await expect(page.locator('#v-meetings [data-mt-open="seed1"]')).toBeVisible();
  // swipe left on the row: red Delete, a long swipe deletes, Undo brings it back
  const b = await page.locator('#v-meetings [data-mt-open="seed1"]').boundingBox();
  await swipe(page, b.x + b.width - 20, b.y + b.height / 2, b.x + 20, b.y + b.height / 2);
  await expect.poll(async () => (await list(page)).length).toBe(0);
  await page.locator('#toastUndo').click();
  await expect.poll(async () => (await list(page)).length).toBe(1);
  // rename
  await page.locator('#v-meetings [data-mt-open="seed1"]').click();
  await page.locator('#v-meetings [data-mt="rename"]').click();
  await page.locator('#mtName').fill('Hiring plan');
  await page.locator('[data-fs="save"]').click();
  await expect(page.locator('#v-meetings .mt-title')).toHaveText('Hiring plan');
  expect((await list(page))[0].title).toBe('Hiring plan');
  expect(app.errors).toEqual([]);
});

test('meetings: voice commands start, stop and read back the last meeting', async ({ app }) => {
  const { page } = app;
  await setup(app);
  expect(await app.say('stop recording')).toMatch(/not recording/i);
  expect(await app.say('what did we decide in my last meeting')).toMatch(/don't have any saved meetings/i);
  const a = await app.say('Start meeting notes');
  expect(a).toMatch(/taking meeting notes/i);
  await expect(page.locator('body')).toHaveClass(/mt-recording/);
  await listening(page, 1);
  expect(await page.evaluate(() => Jarvis.current)).toBe('meetings');
  await sayIn(page, 'Today we talk about the office move.');
  await sayIn(page, 'We agreed to move on the first of March.');
  await sayIn(page, 'Rami will call the movers by Tuesday.');
  expect(await app.say('start meeting notes')).toMatch(/already recording/i);
  expect(await app.say('Stop recording.')).toMatch(/stopped recording/i);
  await expect.poll(async () => (await list(page)).length).toBe(1);
  expect((await db(app)).notes.length).toBe(0);              // "meeting notes" never becomes a note
  const dec = await app.say('What did we decide in my last meeting?');
  expect(dec).toMatch(/you decided: we agreed to move on the first of march/i);
  const sum = await app.say('read my last meeting summary');
  expect(sum).toMatch(/office/i);
  expect(sum).toMatch(/call the movers \(Rami, by Tuesday\)/i);
  expect(await app.say('what are my action items')).toMatch(/1 action item: call the movers/i);
  expect(await app.say('record this meeting')).toMatch(/taking meeting notes/i);
  await listening(page, 2);
  await app.say('end the meeting');
  await expect(page.locator('body')).not.toHaveClass(/mt-recording/);
  expect((await list(page)).length).toBe(1);                // nothing was said, so nothing new is saved
  expect(await debugLog(page)).toMatch(/meeting: voice: start/);
  expect(app.errors).toEqual([]);
});
const db = app => app.db();

test('meetings: normal mic is turned off first, an alarm blocks the start, nothing heard = nothing saved', async ({ app }) => {
  const { page } = app;
  await setup(app);
  // the normal mic is listening
  await page.locator('#heroMic').click();
  await expect.poll(() => page.evaluate(() => Jarvis.mic.active)).toBe(true);
  await app.go('meetings');
  const tap = sel => page.evaluate(s => document.querySelector(s).click(), sel);   // the chat sheet is open on top
  await tap('#v-meetings [data-mt="start"]');
  await expect.poll(() => page.evaluate(() => Jarvis.mic.active)).toBe(false);
  await listening(page, 1);
  expect(await debugLog(page)).toMatch(/meeting: normal mic was on: cancelled/);
  await tap('#v-meetings [data-mt="stop"]');
  await expect(page.locator('#toast')).toContainText('Nothing was heard');
  expect((await list(page)).length).toBe(0);
  // an alarm is ringing: refuse
  await page.evaluate(() => { Jarvis.calendar.ring.active = { id: 'x', text: 'Test', kind: 'chime' }; });
  await tap('#v-meetings [data-mt="start"]');
  await expect(page.locator('#toast')).toContainText('alarm is ringing');
  expect(await recState(page)).toBeNull();
  expect(await app.say('start meeting notes')).toMatch(/alarm is ringing/);
  await page.evaluate(() => { Jarvis.calendar.ring.active = null; });
  expect(app.errors).toEqual([]);
});

test('meetings: gaps are marked, it waits while the normal mic is used, leaving the app saves', async ({ app }) => {
  const { page } = app;
  await setup(app);
  await page.evaluate(() => { Jarvis.meetings.cfg.gapNote = 100; });
  await app.go('meetings');
  await page.locator('#v-meetings [data-mt="start"]').click();
  await listening(page, 1);
  await sayIn(page, 'First we review the numbers.');
  // a part dies at once (iPhone glitch): the next one starts after a short wait and the gap is marked
  await endPart(page);
  await listening(page, 2);
  await endPart(page);
  await listening(page, 3);
  await expect.poll(async () => (await recState(page)).gaps).toBeGreaterThan(0);
  // the user taps the normal mic during the meeting: the meeting waits, then carries on
  await page.locator('#orb').click();
  await expect.poll(() => page.evaluate(() => Jarvis.mic.active)).toBe(true);
  await endPart(page);                                          // the phone gave the mic to the normal recognizer
  await expect.poll(async () => (await recState(page)).waiting).toBe(true);
  await page.evaluate(() => { const r = __mt.recs.filter(x => !x.continuous && !x.aborted).pop(); r.hear('what time is it'); });
  await expect.poll(() => page.evaluate(() => Jarvis.mic.active)).toBe(false);
  await expect.poll(async () => (await recState(page)).waiting, { timeout: 8000 }).toBe(false);
  await expect.poll(() => meetRecs(page)).toBe(4);
  await page.waitForTimeout(80);
  await sayIn(page, 'Then we plan the next quarter.');
  // leaving the app (or locking the screen) stops and saves
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { get: () => 'hidden', configurable: true });
    Object.defineProperty(document, 'hidden', { get: () => true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(async () => (await list(page)).length).toBe(1);
  const m = (await list(page))[0];
  expect(m.stopped).toBe('left the app');
  expect(m.lines.filter(l => l.text).map(l => l.text)).toEqual(['First we review the numbers.', 'Then we plan the next quarter.']);
  expect(m.lines.some(l => l.gap)).toBe(true);
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { get: () => 'visible', configurable: true });
    Object.defineProperty(document, 'hidden', { get: () => false, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.locator('#toast')).toContainText('Recording stopped when you left Jarvis');
  await expect(page.locator('#v-meetings .mt-tr')).toContainText('not heard');
  expect(await debugLog(page)).toMatch(/meeting: waiting: the normal mic/);
  expect(app.errors).toEqual([]);
});

test('meetings: with a Google AI key the audio is recorded and Google writes it; action items → reminders', async ({ app }) => {
  const { page } = app;
  await setup(app);
  await page.evaluate(() => {
    Jarvis.ai.setKey('AIzaTestKeyForAutomaticTests000000000000');
    window.__calls = [];
    window.__fail = 'quota';
    Jarvis.ai.gemini = async (parts, opts) => {
      const audio = parts.find(p => p.inline_data);
      __calls.push(audio ? 'audio:' + audio.inline_data.mime_type : 'text');
      if (audio && __fail){ const e = new Error('ai quota'); e.kind = __fail; throw e; }
      if (audio) return { json: { transcript: 'Speaker 1: Lina will email the client by Monday.\nSpeaker 2: We agreed on the new price.' } };
      return { json: { title: 'Client pricing', summary: 'The team set a new price.', key_points: ['New price for the client'], decisions: ['The new price is agreed'], action_items: [{ task: 'Email the client', owner: 'Lina', due: 'by Monday' }] } };
    };
  });
  await app.go('meetings');
  await expect(page.locator('#v-meetings .mt-eng')).toContainText('Google AI');
  await page.locator('#v-meetings [data-mt="start"]').click();
  await expect.poll(async () => (await recState(page)) && (await recState(page)).starting).toBe(false);
  expect((await recState(page)).engine).toBe('ai');
  await page.waitForTimeout(500);
  await page.locator('#mtPill [data-mt="stop"]').click();
  // first try fails (free limit): the recording is kept with a "Write it now" button
  await expect.poll(async () => { const l = await list(page); return l[0] && l[0].status; }).toBe('audio');
  await expect(page.locator('#v-meetings [data-mt="retry"]')).toBeVisible();
  await page.waitForTimeout(300);
  await page.evaluate(() => { window.__fail = ''; });
  const clicked = await page.evaluate(() => { const b = document.querySelector('#v-meetings [data-mt="retry"]'); if (b) b.click(); return !!b; });
  if (!clicked) console.log('NO RETRY BUTTON ' + (await debugLog(page)).slice(-4000) + ' CALLS ' + JSON.stringify(await page.evaluate(() => __calls)));
  expect(clicked).toBe(true);
  await expect.poll(async () => (await list(page))[0].status).toBe('ready');
  const m = (await list(page))[0];
  expect(m.summary.source).toBe('ai');
  expect(m.title).toMatch(/Client pricing$/);
  expect(m.lines.length).toBe(2);
  expect(await page.evaluate(() => __calls)).toEqual(['audio:audio/webm', 'audio:audio/webm', 'text']);
  await expect(page.locator('#v-meetings .mt-src')).toContainText('Google AI');
  // the audio is removed from the phone once written
  const left = await page.evaluate(() => new Promise(res => { const rq = indexedDB.open('jarvis2-meetings', 1); rq.onsuccess = () => { const g = rq.result.transaction('audio').objectStore('audio').getAllKeys(); g.onsuccess = () => res(g.result.length); }; }));
  expect(left).toBe(0);
  // action items → reminders, only on tap, with Undo
  expect((await app.db()).reminders.length).toBe(0);
  await page.locator('#v-meetings [data-mt="rem"]').click();
  await expect(page.locator('.mt-pick')).toHaveCount(1);
  await page.locator('[data-fs="save"]').click();
  await expect.poll(async () => (await app.db()).reminders.length).toBe(1);
  const r = (await app.db()).reminders[0];
  expect(r.text).toBe('Email the client (Lina)');
  expect(new Date(r.at).getDay()).toBe(1);
  await expect(page.locator('#v-meetings .mt-items')).toContainText('Reminder set');
  await page.locator('#toastUndo').click();
  await expect.poll(async () => (await app.db()).reminders.length).toBe(0);
  // the switch turns Google AI off for meetings: back to the phone recognizer
  await page.locator('#jvBack').click();
  await page.locator('#v-meetings .mt-adv summary').click();
  await page.locator('#v-meetings label.switch:has([data-mt-ai])').click();
  await expect(page.locator('#v-meetings .mt-eng')).toContainText('on this phone');
  expect(app.errors).toEqual([]);
});
