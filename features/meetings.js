/* =========================================================
   Jarvis 2.0 · Meeting notes
   Record a meeting → a written transcript + a short summary (key points, decisions, action items
   with owners and dates when they were said).
   - Free by default: the phone's own speech recognition (webkitSpeechRecognition) turns speech into
     text while the meeting runs. It is restarted in parts (iPhone stops it after a pause or a minute),
     and a gap of a few seconds is marked in the transcript instead of failing.
   - Optional, better: with the user's OWN Google Gemini key (Food → Advanced, shared helper Jarvis.ai
     from features/food.js: same key, same model list), the audio is recorded with MediaRecorder in
     10-minute parts and Google writes the transcript and the summary. Switch: Meetings → Advanced.
   - With no key the summary is made on the phone with simple rules (sentences with "will", "need to",
     "by Friday", "decided"...).
   - iPhone limit: a web app can't record in the background. Leaving Jarvis or locking the screen stops
     the recording; what was captured so far is saved. The screen is kept awake while recording.
   - This is its OWN recognizer / recorder. The normal mic, conversation mode and Jarvis's voice code in
     index.html are not touched: before starting, the normal mic is cancelled (Jarvis.mic.cancel) and
     conversation mode is ended through its hook; while the normal mic is in use or Jarvis talks, the
     meeting recognizer waits and resumes after.
   - A meeting is saved because the user pressed record. Action items become reminders only when the
     user taps "Turn into reminders".
   - Loads before calendar.js so its strict phrases ("what did we decide in my last meeting") win over
     calendar questions; it only answers exact meeting-notes phrases, so "when is my next meeting" stays with the calendar.
   - Debug report: every step is logged as "meeting: ..." (numbers only, never the words).
   Storage: Jarvis.store('meetings') = {list:[meeting], ai:true, lang:''}. Recorded audio waiting for
   Google sits in IndexedDB 'jarvis2-meetings' (on this phone only) and is deleted once transcribed.
   ========================================================= */
(function(){
try {
const J = window.Jarvis; if (!J) return;
const esc = J.esc;
const log = m => { try { if (window.jvLog) window.jvLog('meeting: ' + m); } catch(e){} };
const st = J.store('meetings', {list: [], ai: true, lang: ''});
if (!Array.isArray(st.list)) st.list = [];
const CFG = {piece: 10 * 60e3, maxMs: 3 * 3600e3, gapNote: 4000, startWait: 700, maxFails: 8, kbps: 32000};
const SRC = () => window.SpeechRecognition || window.webkitSpeechRecognition || null;
const canRecord = () => !!(window.MediaRecorder && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
const hasKey = () => { try { return !!(J.ai && J.ai.hasKey && J.ai.hasKey()); } catch(e){ return false; } };
const useAI = () => hasKey() && st.ai !== false;
const p2 = n => String(n).padStart(2, '0');
const cap = s => { s = String(s || '').trim(); return s ? s[0].toUpperCase() + s.slice(1) : s; };
function clock(ms){ const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? `${h}:${p2(m)}:${p2(s % 60)}` : `${m}:${p2(s % 60)}`; }
function durWords(ms){ const m = Math.round(ms / 6e4); if (m < 1) return 'under a minute'; if (m < 60) return `${m} min`; const h = Math.floor(m / 60), r = m % 60; return `${h} h${r ? ` ${r} min` : ''}`; }
function durSay(ms){ const m = Math.round(ms / 6e4); if (m < 1) return 'under a minute'; if (m < 60) return `${m} minute${m === 1 ? '' : 's'}`; const h = Math.floor(m / 60), r = m % 60; return `${h} hour${h === 1 ? '' : 's'}${r ? ` ${r} minute${r === 1 ? '' : 's'}` : ''}`; }
const dayShort = ms => new Date(ms).toLocaleDateString([], {weekday: 'short', day: 'numeric', month: 'short'});
const timeShort = ms => new Date(ms).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'});
function daySay(ms){
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  if (ms >= d0.getTime()) return 'today';
  if (ms >= d0.getTime() - 864e5) return 'yesterday';
  if (ms >= d0.getTime() - 6 * 864e5) return 'on ' + new Date(ms).toLocaleDateString([], {weekday: 'long'});
  return 'on ' + new Date(ms).toLocaleDateString([], {day: 'numeric', month: 'long'});
}
const countWords = s => (String(s || '').match(/[\p{L}\p{N}']+/gu) || []).length;
const textOf = m => (m.lines || []).filter(l => l.text).map(l => l.text).join('\n');

/* =========================================================
   1. Audio kept for Google (IndexedDB, this phone only)
   ========================================================= */
const memAudio = {};
let idbP = null;
function idb(){
  if (idbP) return idbP;
  idbP = new Promise((res, rej) => {
    try { const rq = indexedDB.open('jarvis2-meetings', 1); rq.onupgradeneeded = () => rq.result.createObjectStore('audio'); rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); }
    catch(e){ rej(e); }
  });
  idbP.catch(() => { idbP = null; });
  return idbP;
}
async function idbDo(mode, fn){ const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction('audio', mode), os = tx.objectStore('audio'), rq = fn(os); tx.oncomplete = () => res(rq && rq.result); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); }); }
async function audioPut(id, pieces){ memAudio[id] = pieces; try { await idbDo('readwrite', os => os.put(pieces, id)); return true; } catch(e){ log('audio could not be stored on the phone (' + (e && e.name || 'error') + '), kept in memory'); return false; } }
async function audioGet(id){ if (memAudio[id]) return memAudio[id]; try { return await idbDo('readonly', os => os.get(id)); } catch(e){ return null; } }
async function audioDel(id){ delete memAudio[id]; try { await idbDo('readwrite', os => os.delete(id)); } catch(e){} }
async function audioKeys(){ try { return await idbDo('readonly', os => os.getAllKeys()); } catch(e){ return []; } }
function blobB64(blob){ return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1] || ''); fr.onerror = () => rej(fr.error); fr.readAsDataURL(blob); }); }

/* =========================================================
   2. Recording
   R = the meeting being recorded (null when idle)
   ========================================================= */
let R = null, tick = null, leftWhileRecording = false;
function busyElsewhere(){
  let talking = false; try { talking = speechSynthesis.speaking || speechSynthesis.pending; } catch(e){}
  return !!(J.mic && (J.mic.active || J.mic.conversation)) || talking;
}
function ringing(){ try { return !!(J.calendar && J.calendar.ring && J.calendar.ring.active); } catch(e){ return false; } }
function langFor(){
  if (st.lang) return st.lang;
  const nl = String(navigator.language || '');
  return /^en-(US|GB|AU|CA|IN|IE|NZ|ZA|SG|AE|SA|PH|MY)$/i.test(nl) ? nl : 'en-US';
}
function engineFor(){ if (useAI() && canRecord()) return 'ai'; if (SRC()) return 'phone'; return null; }
/** why a meeting can't start right now ('' = it can) */
function cantStart(){
  if (R) return R.starting ? 'The meeting notes are starting.' : "I'm already recording a meeting. Say “stop recording” when it's over.";
  if (ringing()) return 'An alarm is ringing. Stop it first, then start the meeting notes.';
  if (!engineFor()) return "This browser can't turn speech into text. Try Safari or Chrome, or add your own Google AI key under Meetings → Advanced.";
  return '';
}
/** the normal mic and conversation mode go off first (public hooks only; their code is not touched) */
function quietOtherMic(){
  try { if (J.mic && J.mic.active){ log('normal mic was on: cancelled'); J.mic.cancel(); } } catch(e){}
  try { if (J.mic && J.mic.conversation && J._convo && J._convo.end){ J._convo.end('meeting notes started'); log('conversation mode ended'); } } catch(e){}
}
/** start a meeting. from: 'button' | 'voice'. Returns '' or the reason it can't. */
function start(from){
  const why = cantStart();
  if (why){ log('start refused (' + (R ? 'already recording' : ringing() ? 'alarm ringing' : 'no speech engine') + ')'); return why; }
  quietOtherMic();
  if (from !== 'voice') try { J.stopSpeaking(); } catch(e){}
  const eng = engineFor();
  R = {id: J.uid(), engine: eng, from, starting: true, asked: Date.now(), startAt: 0, lines: [], interim: '', live: '', part: 0, fails: 0, heard: 0,
       gapFrom: 0, pieces: [], stopping: false};
  log('start asked (' + (eng === 'ai' ? 'Google AI recorder' : 'on-phone recognizer') + ', from ' + from + ')');
  document.body.classList.add('mt-recording'); paintPill(); refresh();
  // a spoken start waits until Jarvis has said its reply (so the reply isn't in the transcript)
  const r0 = R; let calm = 0;
  (function wait(){
    if (R !== r0 || R.stopping) return;
    const waited = Date.now() - r0.asked;
    if (waited < (from === 'voice' ? CFG.startWait : 60) || (busyElsewhere() && waited < 15000)){ calm = 0; return setTimeout(wait, 200); }
    if (from === 'voice' && ++calm < 2) return setTimeout(wait, 200);
    begin();
  })();
  return '';
}
function begin(){
  if (!R) return;
  R.starting = false; R.startAt = Date.now(); log('recording started');
  keepAwake(true);
  clearInterval(tick); tick = setInterval(onTick, 1000);
  if (R.engine === 'ai') recStart(); else srStart();
  refresh();
}
function onTick(){
  if (!R || R.starting) return;
  const el = R.startAt ? Date.now() - R.startAt : 0;
  if (el > CFG.maxMs){ log('3 hour limit reached'); stop('limit'); return; }
  paintTime();
}

/* ---------- 2a. on-phone recognizer, restarted in parts ---------- */
function srStart(){
  if (!R || R.stopping || R.engine !== 'phone') return;
  if (busyElsewhere()){ if (!R.waiting){ R.waiting = true; R.gapFrom = R.gapFrom || Date.now(); log('waiting: the normal mic or Jarvis voice is in use'); } clearTimeout(R.retry); R.retry = setTimeout(srStart, 600); return; }
  if (R.waiting){ R.waiting = false; log('normal mic free again: resuming'); }
  const SR = SRC(); let r;
  try { r = new SR(); } catch(e){ log('recognizer could not be created'); return partFailed(null, 'create'); }
  const part = ++R.part; R.sr = r;
  const me = {part, began: Date.now(), done: {}, finals: 0, words: 0, err: ''}; r._mt = me;
  r.lang = langFor(); r.continuous = true; r.interimResults = true; r.maxAlternatives = 1;
  const mine = () => R && R.sr === r;
  r.onstart = () => { if (!mine()) return; log('part ' + part + ' listening');
    if (R.gapFrom){ const gap = Date.now() - R.gapFrom; if (gap >= CFG.gapNote && R.startAt){ R.lines.push({t: R.gapFrom - R.startAt, gap}); log('gap of ' + Math.round(gap / 1000) + ' s marked'); } R.gapFrom = 0; } };
  r.onresult = ev => { if (!mine()) return;
    let interim = '';
    for (let i = ev.resultIndex || 0; i < ev.results.length; i++){
      const x = ev.results[i]; if (!x || !x[0]) continue;
      if (x.isFinal){ if (!me.done[i]){ me.done[i] = 1; addLine(x[0].transcript, me); } }
      else interim += x[0].transcript;
    }
    R.interim = interim.trim(); if (R.interim) R.live = R.interim;
    R.fails = 0; paintLive(); };
  r.onerror = ev => { if (!mine()) return; const e = (ev && ev.error) || 'error'; me.err = e; log('part ' + part + ' error: ' + e);
    if ((e === 'not-allowed' || e === 'service-not-allowed') && !R.heard && part === 1){ R.denied = true; } };
  r.onend = () => { if (!mine()) return; commitInterim(me); R.sr = null;
    const life = Date.now() - me.began;
    log('part ' + part + ' ended (' + me.words + ' words, ' + Math.round(life / 1000) + ' s' + (me.err ? ', ' + me.err : '') + ')');
    if (R.stopping) return finalize();
    if (R.denied){ R.stopMsg = R.from === 'voice' ? "iPhone didn't let the recording start by voice. Tap Start recording on the Meetings page." : 'Please allow the microphone for Jarvis, then start again.'; return stop('mic not allowed'); }
    if (me.words || life > 5000) R.fails = 0; else R.fails++;
    partFailed(r, me.err); };
  try { r.start(); } catch(e){ log('part ' + part + ' could not start'); R.sr = null; partFailed(r, 'start'); }
}
/** a part ended or failed: start the next one (backing off when it keeps failing) */
function partFailed(r, why){
  if (!R || R.stopping) return;
  if (R.fails > CFG.maxFails){ log('the mic kept failing: stopping'); R.stopMsg = "The microphone stopped working, so I saved what was heard."; return stop('mic failed'); }
  R.gapFrom = R.gapFrom || Date.now();
  const wait = Math.min(4000, 150 * Math.pow(2, R.fails));
  clearTimeout(R.retry); R.retry = setTimeout(srStart, wait);
}
function addLine(text, me){
  const s = String(text || '').replace(/\s+/g, ' ').trim(); if (!s || !R) return;
  const w = countWords(s); if (!w) return;
  R.lines.push({t: Math.max(0, Date.now() - R.startAt), text: s}); R.heard += w; if (me){ me.words += w; me.finals++; }
  R.live = s; R.interim = '';
}
function commitInterim(me){ if (R && R.interim){ addLine(R.interim, me); R.interim = ''; } }

/* ---------- 2b. Google AI path: record audio in 10-minute parts ---------- */
const MIMES = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/ogg'];
async function recStart(){
  const r0 = R;
  try { r0.stream = await navigator.mediaDevices.getUserMedia({audio: {echoCancellation: true, noiseSuppression: true, autoGainControl: true}}); }
  catch(e){
    log('recorder: mic refused (' + (e && e.name || 'error') + ')');
    if (R !== r0) return;
    if (SRC()){ log('switching to the on-phone recognizer'); R.engine = 'phone'; R.switched = true; refresh(); return srStart(); }
    R.stopMsg = 'Please allow the microphone for Jarvis, then start again.'; return stop('mic not allowed');
  }
  if (R !== r0 || R.stopping){ try { r0.stream.getTracks().forEach(t => t.stop()); } catch(e){} return; }
  const tr = r0.stream.getAudioTracks()[0];
  if (tr){ tr.onended = () => { if (R === r0 && !R.stopping){ log('recorder: the mic was taken away'); R.stopMsg = 'The microphone was taken by something else, so I saved what was recorded.'; stop('mic ended'); } };
    tr.onmute = () => log('recorder: mic muted'); tr.onunmute = () => log('recorder: mic back'); }
  try { R.mime = MIMES.find(t => { try { return MediaRecorder.isTypeSupported(t); } catch(e){ return false; } }) || ''; } catch(e){ R.mime = ''; }
  newPiece();
  R.pieceTimer = setInterval(() => { if (R === r0 && !R.stopping){ log('recorder: next 10-minute part'); const old = R.mr; newPiece(); try { old.stop(); } catch(e){} } }, CFG.piece);
}
function newPiece(){
  const r0 = R; let mr;
  try { mr = new MediaRecorder(r0.stream, Object.assign({audioBitsPerSecond: CFG.kbps}, r0.mime ? {mimeType: r0.mime} : {})); }
  catch(e){ try { mr = new MediaRecorder(r0.stream); } catch(e2){ log('recorder could not start'); r0.stopMsg = "Recording didn't start on this phone."; return stop('recorder failed'); } }
  const chunks = [], t0 = Date.now() - (r0.startAt || Date.now());
  mr.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  mr.onstop = () => {
    const type = (mr.mimeType || r0.mime || 'audio/mp4').split(';')[0];
    const blob = new Blob(chunks, {type});
    if (blob.size) r0.pieces.push({blob, mime: type, t: t0, dur: Date.now() - (r0.startAt + t0)});
    log('recorder: part saved (' + Math.round(blob.size / 1024) + ' KB)');
    if (r0.stopping && r0.mr === mr) finalize();
  };
  mr.onerror = e => log('recorder error (' + (e && e.error && e.error.name || 'error') + ')');
  r0.mr = mr;
  try { mr.start(1000); } catch(e){ log('recorder could not start'); r0.stopMsg = "Recording didn't start on this phone."; stop('recorder failed'); }
}

/* ---------- 2c. stop and save ---------- */
function stop(reason){
  if (!R || R.stopping) return false;
  const r0 = R; r0.stopping = true; r0.reason = reason; r0.endAt = Date.now();
  log('stop (' + reason + ')');
  clearInterval(tick); tick = null; clearTimeout(r0.retry); clearInterval(r0.pieceTimer); keepAwake(false);
  if (r0.starting){ log('stopped before it began: nothing saved'); R = null; done(); return true; }
  if (r0.engine === 'phone'){
    const r = r0.sr;
    if (!r) return finalize(), true;
    commitInterim(r._mt);
    if (document.hidden){ detach(r); return finalize(), true; }
    try { r.stop(); } catch(e){ detach(r); return finalize(), true; }
    setTimeout(() => { if (R === r0){ detach(r); finalize(); } }, 1200);   // Safari didn't let go in time
  } else {
    const mr = r0.mr;
    try { if (mr && mr.state !== 'inactive') mr.stop(); else finalize(); } catch(e){ finalize(); }
    setTimeout(() => { if (R === r0) finalize(); }, 2500);
  }
  return true;
}
function detach(r){ ['onstart', 'onresult', 'onerror', 'onend', 'onaudiostart', 'onaudioend'].forEach(k => { try { r[k] = null; } catch(e){} }); try { r.abort(); } catch(e){} }
function done(){ document.body.classList.remove('mt-recording'); paintPill(); refresh(); }
/** turn what was captured into a saved meeting */
function finalize(){
  const r0 = R; if (!r0 || r0.saved) return; r0.saved = true; R = null;
  if (r0.sr){ detach(r0.sr); r0.sr = null; }
  try { if (r0.stream) r0.stream.getTracks().forEach(t => t.stop()); } catch(e){}
  done();
  const dur = Math.max(0, (r0.endAt || Date.now()) - (r0.startAt || Date.now()));
  const left = r0.reason === 'left the app';
  if (r0.engine === 'phone' && !r0.heard){
    log('nothing was heard: no meeting saved');
    msgAfter(r0.stopMsg || (left ? 'Recording stopped when you left Jarvis. Nothing was heard, so no meeting was saved.' : 'Nothing was heard, so no meeting was saved.'));
    return;
  }
  if (r0.engine === 'ai' && !r0.pieces.length){ log('no audio was recorded: no meeting saved'); msgAfter(r0.stopMsg || 'No audio was recorded, so no meeting was saved.'); return; }
  const m = {id: r0.id, title: '', auto: true, at: r0.startAt, dur, engine: r0.engine, status: 'ready', lines: r0.lines.slice(), words: r0.heard, summary: null, rem: [], stopped: r0.reason};
  if (r0.engine === 'ai'){ m.status = 'audio'; m.lines = []; m.words = 0; }
  else { m.summary = rulesSummary(m); m.title = autoTitle(m); }
  if (!m.title) m.title = dayShort(m.at) + ' · Meeting';
  st.list.unshift(m); J.save();
  log('saved (' + Math.round(dur / 1000) + ' s, ' + (r0.engine === 'ai' ? r0.pieces.length + ' audio parts' : m.words + ' words, ' + m.lines.filter(l => l.gap).length + ' gaps') + ')');
  openId = m.id; try { J.renderAll(); } catch(e){}
  msgAfter(r0.stopMsg || (left ? 'Recording stopped when you left Jarvis. What was heard so far is saved.' : 'Meeting saved.'));
  if (r0.engine === 'ai'){ busy[m.id] = true; audioPut(m.id, r0.pieces).then(() => { busy[m.id] = false; if (!document.hidden) processAI(m); }); }   // busy: runPending must not start a second copy meanwhile
  else if (useAI() && m.words) improveSummary(m);
}
function msgAfter(t){ if (document.hidden){ leftWhileRecording = t; return; } J.toast(t); }

/* keep the screen on while recording (iPhone: iOS 16.4+, home-screen apps from iOS 18.4) */
let wake = null;
async function keepAwake(on){
  try {
    if (on){ if (!navigator.wakeLock){ log('screen wake lock not available'); return; } wake = await navigator.wakeLock.request('screen'); log('screen kept on'); if (!R) keepAwake(false); }
    else if (wake){ const w = wake; wake = null; await w.release(); log('screen wake lock released'); }
  } catch(e){ log('screen wake lock refused (' + (e && e.name || 'error') + ')'); }
}

/* iPhone stops a web app's mic when it isn't on screen: stop and save */
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden'){ if (R){ log('app hidden or screen locked'); stop('left the app'); } }
  else { if (leftWhileRecording){ const t = leftWhileRecording; leftWhileRecording = false; setTimeout(() => J.toast(t), 300); } runPending(); }
});
window.addEventListener('pagehide', () => { if (R){ log('page closed'); stop('left the app'); } });

/* =========================================================
   3. Google AI (the user's own key): transcript + summary
   ========================================================= */
const busy = {};
const TR_PROMPT = 'Transcribe this meeting recording word for word, in the language that is spoken. Start a new line whenever the speaker changes or a new topic starts. If you can tell different speakers apart, begin their lines with "Speaker 1:", "Speaker 2:" (or with a name if the person is clearly named). Do not summarize, do not add anything that was not said. If nothing can be heard, return an empty transcript.';
const TR_SCHEMA = {type: 'OBJECT', properties: {transcript: {type: 'STRING'}}, required: ['transcript']};
const SUM_SCHEMA = {type: 'OBJECT', properties: {
  title: {type: 'STRING'}, summary: {type: 'STRING'},
  key_points: {type: 'ARRAY', items: {type: 'STRING'}},
  decisions: {type: 'ARRAY', items: {type: 'STRING'}},
  action_items: {type: 'ARRAY', items: {type: 'OBJECT', properties: {task: {type: 'STRING'}, owner: {type: 'STRING'}, due: {type: 'STRING'}}, required: ['task']}}
}, required: ['title', 'summary', 'key_points', 'decisions', 'action_items']};
function sumPrompt(m){
  return `You write short, clear meeting notes. Today is ${new Date().toDateString()}; the meeting started ${new Date(m.at).toString()} and lasted ${durSay(m.dur)}.
From the transcript below, return:
- title: the main topic in at most 6 words (no date)
- summary: 2 or 3 plain sentences
- key_points: at most 6 short points
- decisions: only things that were clearly decided or agreed (may be empty)
- action_items: things someone has to do. task = what to do, starting with a verb; owner = the person's name if it was said ("Everyone" for the whole team, "" if unknown); due = the deadline exactly as said ("by Friday", "tomorrow", "next week") or "".
Use only what is in the transcript. Write in the same language as the transcript.

Transcript:
`;
}
/** audio → text, trying the file type labels Google accepts for this phone's recording */
async function aiTranscribe(blob, mime){
  const b64 = await blobB64(blob);
  const labels = /mp4|m4a|aac/.test(mime) ? ['audio/mp4', 'audio/aac', 'video/mp4'] : /webm/.test(mime) ? ['audio/webm', 'video/webm'] : /ogg/.test(mime) ? ['audio/ogg'] : [mime || 'audio/mp4'];
  let last = null;
  for (const mt of labels){
    try { const r = await J.ai.gemini([{text: TR_PROMPT}, {inline_data: {mime_type: mt, data: b64}}], {schema: TR_SCHEMA, temperature: 0.1, timeout: 240000}); return String((r.json && r.json.transcript) || '').trim(); }
    catch(e){ last = e; if (e.kind === 'request' || e.kind === 'schema'){ log('google ai: ' + mt + ' not accepted, trying another label'); continue; } throw e; }
  }
  throw last;
}
async function aiSummary(m){
  const text = textOf(m); if (!text) return null;
  const r = await J.ai.gemini([{text: sumPrompt(m) + text.slice(0, 600000)}], {schema: SUM_SCHEMA, temperature: 0.2, timeout: 120000});
  const j = r.json || {};
  const list = a => (Array.isArray(a) ? a : []).map(x => String(x || '').trim()).filter(Boolean).slice(0, 10);
  return {
    title: String(j.title || '').trim().slice(0, 60), text: String(j.summary || '').trim(),
    points: list(j.key_points), decisions: list(j.decisions),
    actions: (Array.isArray(j.action_items) ? j.action_items : []).filter(a => a && a.task).slice(0, 15).map(a => ({id: J.uid(), task: cap(String(a.task).trim()), owner: String(a.owner || '').trim(), due: String(a.due || '').trim()})),
    source: 'ai'
  };
}
async function processAI(m){
  if (!m || busy[m.id] || !st.list.includes(m)) return;
  if (!hasKey()){ m.status = 'audio'; m.err = 'Add your Google AI key under Advanced to write this one.'; J.save(); refresh(); return; }
  busy[m.id] = true; m.status = 'processing'; m.err = ''; J.save(); refresh();
  try {
    const pieces = await audioGet(m.id);
    if (!pieces || !pieces.length){ const e = new Error('no audio'); e.kind = 'noaudio'; throw e; }
    log('google ai: writing the transcript (' + pieces.length + ' parts)');
    const lines = [];
    for (let i = 0; i < pieces.length; i++){
      const p = pieces[i], txt = await aiTranscribe(p.blob, p.mime);
      const rows = txt.split(/\n+/).map(s => s.trim()).filter(Boolean), total = rows.reduce((a, s) => a + s.length, 0) || 1;
      let acc = 0;
      rows.forEach(s => { lines.push({t: Math.round(p.t + (p.dur || 0) * acc / total), text: s}); acc += s.length; });
      log('google ai: part ' + (i + 1) + ' done (' + countWords(txt) + ' words)');
    }
    m.lines = lines; m.words = lines.reduce((a, l) => a + countWords(l.text), 0);
    m.summary = rulesSummary(m);
    if (m.words){ try { const s = await aiSummary(m); if (s) m.summary = s; log('google ai: summary done'); } catch(e){ log('google ai: summary failed (' + (e.kind || 'error') + '), using the on-phone summary'); } }
    if (m.auto) m.title = autoTitle(m);
    m.status = 'ready'; m.err = '';
    await audioDel(m.id);
  } catch(e){
    log('google ai: failed (' + (e.kind || e.name || 'error') + ')');
    m.status = e.kind === 'noaudio' ? 'failed' : 'audio'; m.tried = true;
    m.err = e.kind === 'noaudio' ? "The recording isn't on this phone any more." : aiErrLine(e);
  } finally { busy[m.id] = false; J.save(); refresh(); }
}
function aiErrLine(e){ try { const t = J.ai.errorText(e); return t.t + '. ' + (e.kind === 'safety' ? "Google's AI declined this recording." : e.kind === 'parse' || e.kind === 'empty' ? 'Please try again.' : t.d.replace(/photos?/g, 'recordings')); } catch(x){ return 'Google could not write it this time. Try again.'; } }
/** a meeting made on the phone: let Google rewrite the summary (the rules summary stays if it fails) */
async function improveSummary(m){
  if (!m || busy[m.id] || !useAI() || !m.words) return;
  busy[m.id] = true; m.improving = true; refresh();
  try { const s = await aiSummary(m); if (s && st.list.includes(m)){ s.actions.forEach(a => { const o = ((m.summary && m.summary.actions) || []).find(x => x.task === a.task); if (o) a.id = o.id; }); m.summary = s; if (m.auto && s.title) m.title = dayShort(m.at) + ' · ' + s.title; log('google ai: summary done'); } }
  catch(e){ log('google ai: summary failed (' + (e.kind || 'error') + '), kept the on-phone summary'); }
  finally { busy[m.id] = false; m.improving = false; J.save(); refresh(); }
}
/** meetings whose audio is waiting for Google: try once by themselves when the app is open and online */
function runPending(){
  if (document.hidden || navigator.onLine === false || !hasKey()) return;
  st.list.filter(m => m.status === 'audio' && !m.tried && !busy[m.id]).slice(0, 1).forEach(m => processAI(m));
}

/* =========================================================
   4. Summary on the phone (no key): simple rules
   ========================================================= */
const STOP = new Set(("a an the and or but so if then than that this these those there here it its is are was were be been being am i me my mine we us our ours you your yours he him his she her hers they them their what which who whom whose when where why how all any both each few more most other some such no nor not only own same too very can will just should now do does did doing done have has had having of at by for with about against between into through during before after above below to from up down in out on off over under again further once also yeah yes okay ok um uh like well really actually basically know think mean going gonna want get got go make made say said thing things stuff kind sort lot little bit maybe right good great sure lets let talk talking talked discuss discussing finish finished send sent start started call called check work working take give keep bring write tell told asked show help try trying doing does done one two three would could might must shall may much many way time today tomorrow yesterday week day guys everyone everybody people something anything nothing someone somebody need needs look looks see able sounds sound pretty probably still even back first next last new let's i'm it's that's don't can't we're they're you're i'll we'll i've we've there's what's okay alright hello thanks thank").split(' '));
const NOT_NAME = new Set('So And Then Okay Ok Well But It That This There Which Who What Also Now Maybe Yes Yeah No Please Hi Hey Alright Right Sure Great Everything Nothing Something Today Tomorrow Monday Tuesday Wednesday Thursday Friday Saturday Sunday If When Because Or The A An'.split(' '));
const MON = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DAYW = '(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)';
const DUE_RE = new RegExp('(?:\\b(?:by|before|on|until|till|due|for|no later than)\\s+)?\\b((?:the )?end of (?:the |this |next )?(?:day|week|month)|eod|eow|today|tonight|tomorrow(?: morning| afternoon| evening)?|(?:next |this )?' + DAYW + '(?: morning| afternoon| evening)?|next week|this week|next month|(?:the )?\\d{1,2}(?:st|nd|rd|th)?(?: of)? ' + MON + '\\b|' + MON + ' \\d{1,2}(?:st|nd|rd|th)?\\b|\\d{1,2}(?::\\d{2})? ?(?:am|pm|a\\.m\\.|p\\.m\\.))', 'i');
const MODAL = '(will|is going to|are going to|am going to|is gonna|are gonna|need to|needs to|has to|have to|should|must|promised to|is supposed to|are supposed to|is responsible for|is in charge of|volunteered to|offered to|can take care of|will take care of)';
const SUBJ_RE = new RegExp('(?:^|[\\s,;:])([A-Za-z]+)\\s+' + MODAL + '\\s+(.{3,})', 'g');
const ASK_RE = /(?:^|[\s,;:])([A-Z][a-z]+),?\s+(?:can you|could you|would you|will you|please)\s+(.{3,})/;
const IMP_RE = /\b(please|can you|could you|would you|make sure (?:to |that |you )?|don't forget to|do not forget to|remember to|let's|let us|action items?:?|to-?do:?|follow up (?:on|with))\s+(.{3,})/i;
const DEC_RE = /\b(decided|decide on|the decision|we agreed|agreed on|agreed that|it's agreed|we'll go with|we will go with|let's go with|going with|settled on|approved|we chose|we picked|final decision|it's settled|confirmed that|we confirmed)\b/i;
const NO_TASK = /^(?:be|been|see|probably|maybe|not|never|always|just|also|really|have been|get back)\b/i;
const POINT_RE = /\b(important|priority|problem|issue|risk|goal|plan|budget|deadline|launch|cost|price|revenue|sales|client|customer|target|main|key|concern|update|result|numbers?)\b/i;
function expand(s){ return String(s).replace(/[’‘]/g, "'").replace(/\b([A-Za-z]+)'ll\b/g, '$1 will').replace(/\b([A-Za-z]+)'re\b/g, '$1 are').replace(/\bI'm\b/g, 'I am').replace(/\bwe've got to\b/gi, 'we have to').replace(/\bgotta\b/gi, 'have to'); }
function sentencesOf(lines){
  const out = [];
  (lines || []).forEach(l => {
    if (!l.text) return;
    (String(l.text).replace(/\s+/g, ' ').match(/[^.!?]+[.!?]*/g) || []).forEach(s => {
      s = s.trim(); if (!s) return;
      const w = s.split(' ');
      if (w.length <= 40) return out.push(s);
      // long unpunctuated speech: cut at the words people use to move on
      let cur = [];
      w.forEach((x, i) => { if (cur.length >= 8 && /^(so|okay|ok|alright|also|next|then|but|anyway)$/i.test(x) && cur.length) { out.push(cur.join(' ')); cur = []; } cur.push(x); if (cur.length >= 35){ out.push(cur.join(' ')); cur = []; } });
      if (cur.length) out.push(cur.join(' '));
    });
  });
  return out;
}
function cleanTask(s){
  s = String(s).replace(/\s+/g, ' ').replace(/[.!?,;:]+$/, '').replace(/\b(?:okay|ok|right|yeah|please|as well|alright)\s*$/i, '').trim();
  if (s.length > 110){ s = s.slice(0, 110).replace(/\s+\S*$/, '') + '…'; }
  return cap(s);
}
function dueOf(s){ const m = String(s).match(DUE_RE); return m ? {text: m[0].trim(), word: m[1]} : null; }
/** "John will send…", "we need to…": the first subject + modal that is a real person (not "it will rain") */
function subjOf(s){
  SUBJ_RE.lastIndex = 0; let m;
  while ((m = SUBJ_RE.exec(s))){
    const who = m[1], low = who.toLowerCase(); let owner = null;
    if (low === 'we' || low === 'everyone' || low === 'everybody' || low === 'team') owner = 'Everyone';
    else if (['i', 'you', 'he', 'she', 'they', 'someone', 'somebody'].includes(low)) owner = '';
    else if (/^[A-Z][a-z]+$/.test(who) && !NOT_NAME.has(who)) owner = who;
    SUBJ_RE.lastIndex = m.index + 1;
    if (owner === null || NO_TASK.test(m[3])) continue;
    return {owner, rest: m[3]};
  }
  return null;
}
/** one sentence → {task, owner, due} or null */
function actionOf(sentence){
  const s = expand(sentence);
  let owner = '', rest = '', m;
  if ((m = s.match(ASK_RE)) && !NOT_NAME.has(m[1])){ owner = m[1]; rest = m[2]; }
  else if ((m = subjOf(s))){ owner = m.owner; rest = m.rest; }
  else if ((m = s.match(IMP_RE))){
    const k = m[1].toLowerCase(); rest = m[2];
    if (/^let/.test(k)) owner = 'Everyone';
    if (/^follow up/.test(k)) rest = 'Follow up ' + k.replace(/^follow up\s*/, '') + ' ' + rest;
    if (/^let/.test(k) && /^(?:see|go with|talk|discuss|get started|look at|go over|wrap up|move on|start|begin|recap)\b/i.test(rest)) return null;
    if (/^(?:can|could|would) you/.test(k) && /^(?:hear|see|repeat|say|explain|tell me|share your screen|mute|unmute|go back)\b/i.test(rest)) return null;
  }
  else return null;
  let due = dueOf(rest);
  if (!due){ const d2 = dueOf(s); if (d2 && /^(?:by|before|until|till|due|no later than)s/i.test(d2.text)) due = d2; }   // "By Friday, John will…" (not "it will rain tomorrow")
  let task = rest;
  if (due) task = task.replace(due.text, ' ').replace(/\s+/g, ' ');
  task = cleanTask(task);
  if (countWords(task) < 2) return null;
  return {id: J.uid(), task, owner, due: due ? due.text : ''};
}
function topicOf(lines){
  const words = textOf({lines}).toLowerCase().replace(/[’‘]/g, "'").match(/[a-z][a-z'-]{3,}/g) || [];
  const count = (list) => { const c = {}; list.forEach((w, i) => { if (STOP.has(w) || /'/.test(w)) return; if (!c[w]) c[w] = {n: 0, i}; c[w].n++; }); return c; };
  const all = count(words), head = count(words.slice(0, 120));
  const rank = Object.keys(head).map(w => ({w, s: head[w].n * 2 + (all[w] ? all[w].n : 0) * 0.5, i: head[w].i})).sort((a, b) => b.s - a.s || a.i - b.i);
  if (!rank.length) return '';
  const a = rank[0], b = rank[1];
  if (!(b && b.s >= 2 && b.s >= a.s * 0.5)) return a.w;
  return a.i <= b.i ? `${a.w} and ${b.w}` : `${b.w} and ${a.w}`;
}
function autoTitle(m){
  const t = (m.summary && m.summary.source === 'ai' && m.summary.title) || cap(topicOf(m.lines));
  return dayShort(m.at) + ' · ' + (t || 'Meeting');
}
function rulesSummary(m){
  const sents = sentencesOf(m.lines), actions = [], decisions = [], seen = new Set(), acted = new Set();
  const lead = s => s.replace(/^(?:(?:so|okay|ok|alright|all right|well|and|um|uh|right|yeah)[,\s]+)+/i, '');
  sents.forEach(s => {
    if (DEC_RE.test(s) && decisions.length < 8){ const d = cleanTask(lead(s)); if (d && !seen.has('d' + d)){ seen.add('d' + d); decisions.push(d); } }
    const a = actionOf(s);
    if (a){ acted.add(s); if (actions.length < 12 && !seen.has('a' + a.task.toLowerCase())){ seen.add('a' + a.task.toLowerCase()); actions.push(a); } }
  });
  // key points: sentences that use the meeting's most frequent words (and numbers / "budget", "deadline"...)
  const freq = {};
  sents.forEach(s => (s.toLowerCase().match(/[a-z][a-z'-]{3,}/g) || []).forEach(w => { if (!STOP.has(w)) freq[w] = (freq[w] || 0) + 1; }));
  const used = new Set([...decisions.map(d => d.toLowerCase())]);
  const scored = sents.map((s, i) => {
    const ws = s.toLowerCase().match(/[a-z][a-z'-]{3,}/g) || [], n = s.split(' ').length;
    if (n < 6) return {s, i, v: -1};
    let v = ws.reduce((a, w) => a + (STOP.has(w) ? 0 : Math.min(freq[w] || 0, 6)), 0) / Math.sqrt(n);
    if (/\d/.test(s)) v += 1.5; if (POINT_RE.test(s)) v += 2; if (DEC_RE.test(s)) v -= 3;
    return {s, i, v};
  }).filter(x => x.v > 0 && !acted.has(x.s) && !used.has(cleanTask(lead(x.s)).toLowerCase()));
  const points = scored.sort((a, b) => b.v - a.v).slice(0, 4).sort((a, b) => a.i - b.i).map(x => { const w = lead(x.s).split(' '); return cleanTask(w.length > 30 ? w.slice(0, 30).join(' ') + '…' : w.join(' ')); });
  const topic = topicOf(m.lines);
  const nums = [decisions.length ? `${decisions.length} decision${decisions.length === 1 ? '' : 's'}` : '', actions.length ? `${actions.length} action item${actions.length === 1 ? '' : 's'}` : ''].filter(Boolean);
  const text = `A ${durWords(m.dur || 0).replace('under a minute', 'short')} meeting${topic ? ' about ' + topic : ''}. ` + (nums.length ? `I found ${nums.join(' and ')}.` : 'I found no clear decisions or action items.');
  return {text, points, decisions, actions, source: 'rules'};
}

/* =========================================================
   5. Action items → reminders (only when the user taps)
   ========================================================= */
function dueAt(a){
  const now = new Date(), t = String(a.due || '').toLowerCase();
  const at9 = d => { d.setHours(9, 0, 0, 0); return d; };
  let d = null, m;
  if (/end of (?:the |this )?day|eod|tonight/.test(t)){ d = new Date(now); d.setHours(17, 0, 0, 0); if (d <= now) d = at9(new Date(now.getTime() + 864e5)); }
  else if (/end of (?:the |this )?week|eow|this week/.test(t)){ d = new Date(now); d.setDate(d.getDate() + ((5 - d.getDay() + 7) % 7)); d.setHours(17, 0, 0, 0); if (d <= now) d.setDate(d.getDate() + 7); }
  else if (/next week/.test(t)){ d = new Date(now); d.setDate(d.getDate() + ((1 - d.getDay() + 7) % 7 || 7)); at9(d); }
  else if (/end of (?:the |this )?month/.test(t)){ d = at9(new Date(now.getFullYear(), now.getMonth() + 1, 0)); if (d <= now) d = at9(new Date(now.getFullYear(), now.getMonth() + 2, 0)); }
  else if (/next month/.test(t)) d = at9(new Date(now.getFullYear(), now.getMonth() + 1, 1));
  else if ((m = t.match(new RegExp('(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (' + MON + ')|(' + MON + ') (\\d{1,2})')))){
    const mon = (m[2] || m[3]).slice(0, 3), day = +(m[1] || m[4]), mi = 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(mon) / 3;
    d = at9(new Date(now.getFullYear(), mi, day)); if (d < now) d.setFullYear(d.getFullYear() + 1);
  }
  else if (t){ try { const p = J.parseTime(t); if (p && p.date) d = p.date; } catch(e){} }
  if (!d || !isFinite(d) || d <= now) d = at9(new Date(now.getTime() + 864e5));   // no date said: tomorrow 9 AM
  return d.getTime();
}
function remText(a){ return a.task + (a.owner && a.owner !== 'Everyone' ? ` (${a.owner})` : ''); }
function openRemSheet(m){
  const acts = (m.summary && m.summary.actions) || []; if (!acts.length) return;
  const rows = acts.map(a => `<label class="mt-pick"><input type="checkbox" data-mt-pick="${esc(a.id)}" ${(m.rem || []).some(r => r.a === a.id) ? '' : 'checked'}><span><b>${esc(remText(a))}</b><small>${esc(J.whenText(dueAt(a)))}${a.due ? '' : ' · no date was said'}</small></span></label>`).join('');
  const box = J.formSheet({title: 'Turn into reminders', save: 'Add',
    body: `<p class="fs-sub" style="margin-top:6px">Pick the action items you want reminders for. You can change the time of each one in Reminders later.</p><div class="fs-group mt-picks">${rows}</div>`,
    valid: () => !!document.querySelector('[data-mt-pick]:checked'),
    onSave: () => {
      const ids = [...document.querySelectorAll('[data-mt-pick]:checked')].map(x => x.dataset.mtPick);
      const made = acts.filter(a => ids.includes(a.id)).map(a => ({id: J.uid(), text: remText(a), at: dueAt(a), done: false, repeat: 'none', created: Date.now(), meeting: m.id, _a: a.id}));
      made.forEach(r => { const a = r._a; delete r._a; J.db.reminders.push(r); m.rem = (m.rem || []).concat({a, r: r.id}); });
      J.save(); J.renderAll(); log('turned ' + made.length + ' action items into reminders');
      J.toast(`${made.length} reminder${made.length === 1 ? '' : 's'} added`, () => {
        const gone = new Set(made.map(r => r.id));
        for (let i = J.db.reminders.length - 1; i >= 0; i--) if (gone.has(J.db.reminders[i].id)) J.db.reminders.splice(i, 1);
        m.rem = (m.rem || []).filter(x => !gone.has(x.r)); J.save(); J.renderAll(); log('reminders from a meeting undone');
      });
    }});
  return box;
}

/* =========================================================
   6. Meetings screen
   ========================================================= */
let openId = null, viewEl = null;
const mic = () => (J.icons && J.icons.mic) || '🎙️';
J.css(`
  body .mt-pill{position:fixed;z-index:95;top:calc(var(--safe-t) + 6px);left:50%;transform:translateX(-50%);display:none;align-items:center;gap:8px;padding:5px 5px 5px 12px;border-radius:var(--r-pill);background:#1c1c1e;color:#fff;box-shadow:var(--sh-float);font-size:var(--fs-sm);font-weight:var(--fw-semi);font-variant-numeric:tabular-nums;border:1px solid rgba(255,255,255,.12);cursor:pointer}
  body.mt-recording .mt-pill{display:flex}
  .mt-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
  .mt-pill button{border:0;border-radius:var(--r-pill);background:#ff3b30;color:#fff;font-weight:var(--fw-bold);font-size:var(--fs-sm);padding:6px 12px;min-height:32px;cursor:pointer}
  .mt-dot{flex:none;width:10px;height:10px;border-radius:50%;background:#ff3b30;box-shadow:0 0 0 0 rgba(255,59,48,.6);animation:mtPulse 1.4s ease-out infinite}
  @keyframes mtPulse{0%{box-shadow:0 0 0 0 rgba(255,59,48,.55)}70%{box-shadow:0 0 0 9px rgba(255,59,48,0)}100%{box-shadow:0 0 0 0 rgba(255,59,48,0)}}
  @media (prefers-reduced-motion:reduce){.mt-dot{animation:none}}
  .mt-card{background:var(--card);border:1px solid var(--card-border);box-shadow:var(--card-shadow);border-radius:var(--radius);padding:var(--sp-5)}
  .mt-start{text-align:center}
  .mt-start .big{width:60px;height:60px;border-radius:var(--r-md);margin:0 auto var(--sp-3);display:grid;place-items:center;color:#fff;background:var(--c-meetings,#32ade6)}
  .mt-start .big svg{width:30px;height:30px}
  .mt-start h3,.mt-live h3{font-size:var(--fs-xl);font-weight:var(--fw-bold);letter-spacing:-.022em;margin:0 0 var(--sp-1)}
  .mt-start p,.mt-live p{color:var(--muted);font-size:var(--fs-sm);line-height:1.4;margin:0 0 var(--sp-4)}
  .mt-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:50px;border:0;border-radius:var(--r-md);background:var(--grad);color:var(--on-accent,#fff);font-weight:var(--fw-bold);font-size:var(--fs-md);cursor:pointer;box-shadow:var(--sh-accent)}
  .mt-btn svg{width:20px;height:20px}
  .mt-btn.stop{background:#ff3b30;color:#fff;box-shadow:0 12px 28px -10px rgba(255,59,48,.6)}
  .mt-btn.ghost{background:var(--fill);color:var(--accent-ink);box-shadow:none}
  .mt-warn{display:flex;gap:10px;align-items:flex-start;text-align:left;margin-top:var(--sp-4);padding:var(--sp-3);border-radius:var(--r-sm);background:var(--warn-soft);color:var(--text);font-size:var(--fs-xs);line-height:1.45}
  .mt-warn svg{flex:none;width:18px;height:18px;color:var(--warn-ink);margin-top:1px}
  .mt-eng{margin-top:var(--sp-3);font-size:var(--fs-xs);color:var(--muted);line-height:1.4}
  .mt-live{text-align:center}
  .mt-live .hd{display:flex;align-items:center;justify-content:center;gap:8px;color:#ff3b30;font-weight:var(--fw-bold);font-size:var(--fs-sm);text-transform:uppercase;letter-spacing:.06em}
  .mt-time{font-size:52px;font-weight:var(--fw-heavy);letter-spacing:-.03em;font-variant-numeric:tabular-nums;line-height:1.1;margin:var(--sp-2) 0}
  .mt-words{min-height:3.9em;color:var(--muted);font-size:var(--fs-base);line-height:1.3;margin:0 0 var(--sp-4);display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
  .mt-tags{display:flex;gap:6px;flex-wrap:wrap;margin-top:4px}
  .mt-tag{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:var(--r-pill);background:var(--fill);color:var(--muted);font-size:var(--fs-2xs);font-weight:var(--fw-semi)}
  .mt-tag.who{background:color-mix(in srgb,var(--c-meetings,#32ade6) 16%,transparent);color:var(--text)}
  .mt-tag.due{background:var(--warn-soft);color:var(--text)}
  .mt-acts{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 var(--sp-4)}
  .mt-acts button{display:inline-flex;align-items:center;gap:6px;border:0;background:var(--fill);color:var(--text);border-radius:var(--r-pill);padding:8px 13px;min-height:40px;font-size:var(--fs-sm);font-weight:var(--fw-semi);cursor:pointer}
  .mt-acts button svg{width:16px;height:16px;color:var(--accent-ink)}
  .mt-acts button.danger{color:var(--bad-ink)}.mt-acts button.danger svg{color:var(--bad-ink)}
  .mt-sum p{margin:0;font-size:var(--fs-base);line-height:1.5}
  .mt-sum h4{font-size:var(--fs-xs);font-weight:var(--fw-semi);color:var(--muted);text-transform:uppercase;letter-spacing:.05em;margin:var(--sp-5) 0 var(--sp-2)}
  .mt-sum ul{margin:0;padding-left:20px;font-size:var(--fs-base);line-height:1.45}
  .mt-sum li+li{margin-top:6px}
  .mt-item{display:flex;gap:10px;align-items:flex-start;padding:8px 0}
  .mt-item+.mt-item{border-top:1px solid var(--sep)}
  .mt-item .ck{flex:none;width:20px;height:20px;border-radius:6px;border:2px solid var(--faint);margin-top:2px}
  .mt-item .ck.on{background:var(--good);border-color:var(--good)}
  .mt-item b{font-weight:var(--fw-semi);font-size:var(--fs-base);line-height:1.35}
  .mt-src{margin-top:var(--sp-4);font-size:var(--fs-xs);color:var(--muted);line-height:1.4}
  .mt-src button{padding:0}
  .mt-status{display:flex;gap:12px;align-items:center;margin-bottom:var(--sp-4)}
  .mt-status .sp{flex:none;width:22px;height:22px;border-radius:50%;border:3px solid var(--fill2);border-top-color:var(--accent);animation:mtSpin 0.9s linear infinite}
  @keyframes mtSpin{to{transform:rotate(360deg)}}
  .mt-status b{display:block;font-size:var(--fs-base)}.mt-status small{display:block;color:var(--muted);font-size:var(--fs-xs);line-height:1.4;margin-top:2px}
  .mt-tr{margin-top:var(--sp-6)}
  .mt-tr>summary{cursor:pointer;font-size:var(--fs-xl);font-weight:var(--fw-bold);letter-spacing:-.024em;padding:var(--sp-1) var(--sp-1) var(--sp-3);list-style:none}
  .mt-tr>summary::-webkit-details-marker{display:none}
  .mt-tr>summary small{font-size:var(--fs-xs);color:var(--muted);font-weight:var(--fw-semi);margin-left:6px}
  .mt-line{display:flex;gap:10px;padding:6px 0;font-size:var(--fs-base);line-height:1.45}
  .mt-line time{flex:none;width:44px;color:var(--faint-ink);font-size:var(--fs-xs);font-variant-numeric:tabular-nums;padding-top:3px}
  .mt-line.gap{color:var(--muted);font-style:italic;font-size:var(--fs-sm)}
  .mt-adv{margin-top:var(--sp-6)}.mt-adv>summary{cursor:pointer;color:var(--muted);font-size:var(--fs-sm);font-weight:var(--fw-semi);padding:8px 2px}
  .mt-adv .set-group{margin-top:8px}
  .mt-adv select{max-width:46%}
  .mt-note{font-size:var(--fs-xs);color:var(--muted);line-height:1.45;margin:6px 4px 0}
  .mt-pick{display:flex;gap:12px;align-items:flex-start;padding:12px 14px;cursor:pointer}
  .mt-pick+.mt-pick{border-top:1px solid var(--sep)}
  .mt-pick input{flex:none;width:22px;height:22px;margin:2px 0 0;accent-color:var(--accent)}
  .mt-pick b{display:block;font-size:var(--fs-base);font-weight:var(--fw-semi);line-height:1.35}
  .mt-pick small{display:block;color:var(--muted);font-size:var(--fs-xs);margin-top:2px}
  h2.mt-title{font-size:var(--fs-3xl)}
`);
const WARN_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2.5 20h19z"/><path d="M12 10v4.5M12 17.5h.01"/></svg>';
const I = n => (J.icons && J.icons[n]) || '';
const WARN_TEXT = 'Keep Jarvis open with the screen on. iPhone stops the recording if you leave the app or lock the screen; what was heard so far is saved.';
function engLine(){
  const e = engineFor();
  if (e === 'ai') return 'Google AI writes the transcript and summary with your own key, after you stop.';
  if (e === 'phone') return 'Transcribed on this phone, free.' + (hasKey() ? ' Google AI is off for meetings (Advanced).' : ' For better summaries, add a Google AI key under Advanced.');
  return "This browser can't turn speech into text. Try Safari or Chrome.";
}
function recorderHTML(){
  if (R) return `<div class="mt-card mt-live" role="status">
      <div class="hd"><span class="mt-dot"></span>${R.starting ? 'Starting…' : 'Recording'}</div>
      <div class="mt-time" id="mtTime">${clock(R.startAt ? Date.now() - R.startAt : 0)}</div>
      <p class="mt-words" id="mtWords">${R.engine === 'ai' ? 'Recording the audio. The transcript and summary come when you stop.' : esc(R.live ? R.live.slice(-160) : R.starting ? 'Getting the microphone ready…' : 'Listening… start talking.')}</p>
      <button class="mt-btn stop" data-mt="stop">Stop and save</button>
      <div class="mt-warn">${WARN_IC}<span>${WARN_TEXT}</span></div></div>`;
  return `<div class="mt-card mt-start">
      <div class="big">${mic()}</div><h3>Record a meeting</h3>
      <p>Jarvis writes a transcript, a short summary, the decisions and the action items.</p>
      <button class="mt-btn" data-mt="start" ${engineFor() ? '' : 'disabled'}>${mic()}Start recording</button>
      <div class="mt-warn">${WARN_IC}<span>${WARN_TEXT}</span></div>
      <div class="mt-eng">${esc(engLine())}</div></div>`;
}
function rowSub(m){
  if (m.status === 'processing' || (busy[m.id] && !m.improving)) return 'Writing the transcript…';
  if (m.status === 'audio') return 'Recorded · not written yet';
  if (m.status === 'failed') return "Couldn't be written";
  const n = (m.summary && m.summary.actions || []).length;
  return `${m.auto && m.title.indexOf(dayShort(m.at)) === 0 ? timeShort(m.at) : dayShort(m.at)} · ${durWords(m.dur)}${n ? ` · ${n} action item${n === 1 ? '' : 's'}` : ''}`;
}
function listHTML(){
  if (!st.list.length) return `<div class="section-h"><h3>Saved meetings</h3></div><div class="empty"><div class="e-ic">${mic()}</div>No meetings yet. Say “Start meeting notes” or tap Start recording.</div>`;
  return `<div class="section-h"><h3>Saved meetings</h3><span>${st.list.length}</span></div><div class="jv-group">` + st.list.map(m =>
    `<button class="jv-row" data-mt-open="${esc(m.id)}" data-swipe-del="meeting" data-swipe-id="${esc(m.id)}"><span class="jv-ico" style="--c:var(--c-meetings,#32ade6)">${mic()}</span><span class="jv-rb"><span class="jv-rt">${esc(m.title)}</span><span class="jv-rs">${esc(rowSub(m))}</span></span><span class="jv-rr">${(I('chev') || '').replace('<svg ', '<svg class="jv-chev" ')}</span></button>`).join('') + `</div>`;
}
function advHTML(){
  const k = hasKey(), langs = [['', 'English (phone)'], ['en-GB', 'English (UK)'], ['ar-LB', 'Arabic'], ['fr-FR', 'French']];
  return `<details class="mt-adv" ${advOpen ? 'open' : ''}><summary>Advanced: use your own Google AI key</summary>
    <div class="set-group">
      ${k ? `<div class="set-row"><div class="lbl"><b>Use Google AI for meetings</b><small>Better transcript and summary. The audio is sent to Google with your key.</small></div><label class="switch"><input type="checkbox" data-mt-ai ${st.ai !== false ? 'checked' : ''} aria-label="Use Google AI for meetings"><span></span></label></div>`
          : `<div class="set-row wrap"><div class="lbl"><b>Add a Gemini key for better summaries</b><small>Free Google key, saved on this phone only. The same key works for food photos and receipts.</small></div><button class="btn" data-mt="key">Add key</button></div>`}
      <div class="set-row"><div class="lbl"><b>Meeting language</b><small>For the on-phone transcript</small></div><select data-mt-lang aria-label="Meeting language">${langs.map(([v, l]) => `<option value="${v}" ${(st.lang || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    </div>
    <p class="mt-note">${k ? "Google's free plan may use what you send to improve its AI, so don't use it for private meetings. Without it, everything stays on this phone. " : ''}Summaries made on the phone work best in English.</p></details>`;
}
let advOpen = false;
function detailHTML(m){
  const s = m.summary, acts = (s && s.actions) || [], done = new Set((m.rem || []).map(x => x.a));
  let h = `<h2 class="mt-title">${esc(m.title)}</h2><p class="lede">${esc(dayShort(m.at))}, ${esc(timeShort(m.at))} · ${esc(durWords(m.dur))} · ${m.engine === 'ai' ? 'Google AI' : 'On this phone'}</p>`;
  h += `<div class="mt-acts"><button data-mt="rename">${I('pen')}Rename</button><button data-mt="copy">${I('notes')}Copy</button>${navigator.share ? `<button data-mt="share">${I('repeat')}Share</button>` : ''}<button class="danger" data-mt="delete">${I('trash')}Delete</button></div>`;
  if (m.status === 'processing' || busy[m.id] && !m.improving) h += `<div class="mt-card mt-status"><span class="sp"></span><span><b>Writing the transcript…</b><small>Google is listening to the recording. Keep Jarvis open; this can take a minute or two.</small></span></div>`;
  else if (m.status === 'audio') h += `<div class="mt-card"><div class="mt-status" style="margin:0 0 12px"><span><b>Recorded, not written yet</b><small>${esc(m.err || 'The recording is saved on this phone, waiting for Google AI.')}</small></span></div><button class="mt-btn" data-mt="retry">Write it now</button></div>`;
  else if (m.status === 'failed') h += `<div class="mt-card mt-status"><span><b>This meeting couldn't be written</b><small>${esc(m.err || '')}</small></span></div>`;
  if (s){
    h += `<div class="section-h"><h3>Summary</h3>${m.improving ? '<span>Improving with Google AI…</span>' : ''}</div><div class="mt-card mt-sum"><p>${esc(s.text || '')}</p>`;
    if (s.points && s.points.length) h += `<h4>Key points</h4><ul>${s.points.map(p => `<li>${esc(p)}</li>`).join('')}</ul>`;
    if (s.decisions && s.decisions.length) h += `<h4>Decisions</h4><ul>${s.decisions.map(p => `<li>${esc(p)}</li>`).join('')}</ul>`;
    if (acts.length){
      h += `<h4>Action items</h4><div class="mt-items">${acts.map(a => `<div class="mt-item"><span class="ck ${done.has(a.id) ? 'on' : ''}" aria-hidden="true"></span><span><b>${esc(a.task)}</b>${a.owner || a.due ? `<span class="mt-tags">${a.owner ? `<span class="mt-tag who">${esc(a.owner)}</span>` : ''}${a.due ? `<span class="mt-tag due">${esc(a.due)}</span>` : ''}</span>` : ''}${done.has(a.id) ? '<span class="mt-tags"><span class="mt-tag">Reminder set</span></span>' : ''}</span></div>`).join('')}</div>`;
      const left = acts.filter(a => !done.has(a.id)).length;
      h += left ? `<button class="mt-btn ghost" data-mt="rem" style="margin-top:14px">${I('bell')}Turn action items into reminders</button>` : '';
    }
    h += `<div class="mt-src">${s.source === 'ai' ? 'Summary written by Google AI.' : `Summary made on this phone with simple rules.${hasKey() ? '' : ' <button class="link" data-mt="key">Add a Gemini key for better summaries</button>'}`}</div></div>`;
  }
  const lines = m.lines || [];
  if (lines.length){
    h += `<details class="mt-tr" open><summary>Transcript<small>${m.words || 0} words</small></summary><div class="mt-card" style="padding:var(--sp-3) var(--sp-4)">` + lines.map(l => l.gap
      ? `<div class="mt-line gap"><time>${clock(l.t)}</time><span>… about ${Math.max(1, Math.round(l.gap / 1000))} seconds not heard …</span></div>`
      : `<div class="mt-line"><time>${clock(l.t)}</time><span>${esc(l.text)}</span></div>`).join('') + `</div></details>`;
  }
  return h;
}
function viewHTML(){
  const m = openId && st.list.find(x => x.id === openId);
  if (openId && !m) openId = null;
  if (m) return detailHTML(m);
  return `<h2>Meetings</h2><p class="lede">Try “Start meeting notes”.</p>` + recorderHTML() + listHTML() + advHTML();
}
function paint(el, force){
  if (!el) return;
  const a = document.activeElement;
  if (!force && a && el.contains(a) && /INPUT|SELECT|TEXTAREA/.test(a.tagName)) return;
  const html = viewHTML();
  if (!force && el._mtSig === html) return;
  el._mtSig = html; el.innerHTML = html;
}
function refresh(){ try { if (viewEl && J.current === 'meetings') paint(viewEl); J.renderAll(); } catch(e){ console.error('meetings refresh', e); } }
function paintTime(){ const t = R && R.startAt ? clock(Date.now() - R.startAt) : '0:00'; const a = document.getElementById('mtTime'); if (a) a.textContent = t; const b = document.getElementById('mtPillT'); if (b) b.textContent = t; }
function paintLive(){ const w = document.getElementById('mtWords'); if (w && R && R.live) w.textContent = R.live.slice(-160); }
/* recording pill: on every screen (and over the chat), so Stop is always one tap away */
const pill = document.createElement('div');
pill.className = 'mt-pill'; pill.id = 'mtPill'; pill.setAttribute('role', 'status');
pill.innerHTML = `<span class="mt-dot"></span><b id="mtPillT">0:00</b><span class="mt-sr">Recording</span><button type="button" data-mt="stop" aria-label="Stop recording the meeting">Stop</button>`;
document.body.appendChild(pill);
pill.addEventListener('click', e => { if (e.target.closest('[data-mt="stop"]')){ e.stopPropagation(); J.haptic && J.haptic(10); stop('stopped by you'); return; } openId = null; J.go('meetings'); });
function paintPill(){ const b = document.getElementById('mtPillT'); if (b) b.textContent = R ? (R.starting ? '…' : clock(R.startAt ? Date.now() - R.startAt : 0)) : '0:00'; }

function find(id){ return st.list.find(x => x.id === id); }
function del(m){
  const i = st.list.indexOf(m); if (i < 0) return;
  st.list.splice(i, 1); if (openId === m.id) openId = null;
  J.save(); J.renderAll(); log('a meeting was deleted');
  let back = false;
  J.toast('Meeting deleted', () => { back = true; st.list.splice(Math.min(i, st.list.length), 0, m); J.save(); J.renderAll(); log('delete undone'); });
  setTimeout(() => { if (!back && !st.list.includes(m)) audioDel(m.id); }, 9000);
}
J.swipeDel = Object.assign(J.swipeDel || {}, {meeting: id => { const m = find(id); if (m) del(m); }});
function rename(m){
  J.formSheet({title: 'Rename meeting', save: 'Save',
    body: `<div class="fs-group" style="margin-top:8px"><div class="fs-field"><label for="mtName">Name</label><input id="mtName" type="text" maxlength="80" autocapitalize="sentences" value="${esc(m.title)}"></div></div>`,
    valid: () => { const f = document.getElementById('mtName'); return !!(f && f.value.trim()); },
    onSave: () => { const v = document.getElementById('mtName').value.trim(); if (!v) return false; m.title = v; m.auto = false; J.save(); J.renderAll(); log('a meeting was renamed'); J.toast('Renamed'); }});
  setTimeout(() => { const f = document.getElementById('mtName'); if (f) try { f.focus(); f.select(); } catch(e){} }, 80);
}
function shareText(m){
  const s = m.summary || {}, L = [];
  L.push(m.title, `${dayShort(m.at)}, ${timeShort(m.at)} · ${durWords(m.dur)}`, '');
  if (s.text) L.push('Summary', s.text, '');
  if (s.points && s.points.length) L.push('Key points', ...s.points.map(p => '• ' + p), '');
  if (s.decisions && s.decisions.length) L.push('Decisions', ...s.decisions.map(p => '• ' + p), '');
  if (s.actions && s.actions.length) L.push('Action items', ...s.actions.map(a => '• ' + a.task + (a.owner ? ' — ' + a.owner : '') + (a.due ? ' (' + a.due + ')' : '')), '');
  if ((m.lines || []).length) L.push('Transcript', ...m.lines.map(l => l.gap ? `[${clock(l.t)}] …` : `[${clock(l.t)}] ${l.text}`));
  return L.join('\n').trim();
}
async function copy(text){
  try { if (navigator.clipboard && navigator.clipboard.writeText){ await navigator.clipboard.writeText(text); return true; } } catch(e){}
  try { const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:-1000px;opacity:0'; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok; } catch(e){ return false; }
}
function bind(el){
  if (el._mtBound) return; el._mtBound = true;
  el.addEventListener('click', async e => {
    const o = e.target.closest('[data-mt-open]'); if (o){ openId = o.dataset.mtOpen; paint(el, true); J.renderAll(); window.scrollTo(0, 0); return; }
    const b = e.target.closest('[data-mt]'); if (!b) return;
    const a = b.dataset.mt, m = openId && find(openId);
    if (a === 'start'){ const why = start('button'); if (why) J.toast(why); return; }
    if (a === 'stop'){ stop('stopped by you'); return; }
    if (a === 'key'){ try { J.ai.setup({}); } catch(x){ J.go('food'); } return; }
    if (!m) return;
    if (a === 'rename') return rename(m);
    if (a === 'delete') return del(m);
    if (a === 'rem') return openRemSheet(m);
    if (a === 'retry'){ m.tried = false; return processAI(m); }
    if (a === 'copy'){ const ok = await copy(shareText(m)); J.toast(ok ? 'Copied. Paste it anywhere.' : "Couldn't copy on this phone."); log('copied a meeting'); return; }
    if (a === 'share'){ try { await navigator.share({title: m.title, text: shareText(m)}); log('shared a meeting'); } catch(x){ if (!x || x.name !== 'AbortError'){ const ok = await copy(shareText(m)); J.toast(ok ? 'Copied instead. Paste it anywhere.' : "Couldn't share."); } } return; }
  });
  el.addEventListener('change', e => {
    const s = e.target.closest('[data-mt-ai]'); if (s){ st.ai = s.checked; J.save(); log('google ai for meetings: ' + (st.ai ? 'on' : 'off')); advOpen = true; paint(el, true); return; }
    const l = e.target.closest('[data-mt-lang]'); if (l){ st.lang = l.value; J.save(); log('language changed'); advOpen = true; paint(el, true); }
  });
  el.addEventListener('toggle', e => { if (e.target.classList && e.target.classList.contains('mt-adv')) advOpen = e.target.open; }, true);
}
J.addView({id: 'meetings', label: 'Meetings', title: 'Meetings', icon: '🎙️', color: '#32ade6', order: 17, desc: 'Record a meeting, get notes and action items', render(el){
  viewEl = el;
  try { bind(el); paint(el); } catch(e){ console.error('meetings view', e); el.innerHTML = '<div class="empty">Meetings could not load. Please reopen the app.</div>'; }
}});
J.subNav = J.subNav || {};
J.subNav.meetings = {open: () => !!(openId && find(openId)), label: 'Meetings', close(){ openId = null; paint(viewEl, true); }, leave(){ openId = null; }};

/* =========================================================
   7. Voice
   ========================================================= */
function last(){ return st.list[0] || null; }
function sayList(a, n){ a = a.slice(0, n); return a.length <= 1 ? a.join('') : a.slice(0, -1).join('; ') + '; and ' + a[a.length - 1]; }
const plain = s => String(s || '').replace(/[.!?…]+$/, '');
function actSay(a){ return plain(a.task) + (a.owner ? ` (${a.owner}${a.due ? ', ' + a.due : ''})` : a.due ? ` (${a.due})` : ''); }
function showMeeting(m){ try { J.go('meetings'); openId = m.id; paint(viewEl, true); J.renderAll(); } catch(e){} }
function notReady(m){
  if (m.status === 'processing' || (busy[m.id] && !m.improving)) return `Your last meeting is still being written. Ask me again in a minute.`;
  if (m.status === 'audio') return `Your last meeting is recorded but not written yet. Open it in Meetings and tap “Write it now”.`;
  if (m.status === 'failed' || !m.summary) return `I couldn't write up your last meeting.`;
  return '';
}
function replyDecisions(){
  const m = last(); if (!m) return "You don't have any saved meetings yet. Say “start meeting notes” when one begins.";
  showMeeting(m); const nr = notReady(m); if (nr) return nr;
  const d = m.summary.decisions || [];
  if (d.length) return `In “${m.title}” ${daySay(m.at)}, you decided: ${sayList(d.map(plain), 5)}.`;
  const p = m.summary.points || [];
  return `I didn't hear any clear decisions in “${m.title}”.` + (p.length ? ` The main point was: ${plain(p[0])}.` : '');
}
function replySummary(){
  const m = last(); if (!m) return "You don't have any saved meetings yet. Say “start meeting notes” when one begins.";
  showMeeting(m); const nr = notReady(m); if (nr) return nr;
  const s = m.summary, out = [`“${m.title}”, ${daySay(m.at)}, ${durSay(m.dur)}. ${plain(s.text)}.`];
  if (s.decisions && s.decisions.length) out.push(`Decisions: ${sayList(s.decisions.map(plain), 4)}.`);
  if (s.actions && s.actions.length) out.push(`Action items: ${sayList(s.actions.map(actSay), 5)}.`);
  else if (s.points && s.points.length) out.push(`Key points: ${sayList(s.points.map(plain), 3)}.`);
  return out.join(' ');
}
function replyActions(){
  const m = last(); if (!m) return "You don't have any saved meetings yet.";
  showMeeting(m); const nr = notReady(m); if (nr) return nr;
  const a = m.summary.actions || [];
  return a.length ? `From “${m.title}”, ${a.length} action item${a.length === 1 ? '' : 's'}: ${sayList(a.map(actSay), 6)}. Tap “Turn action items into reminders” to get reminded.` : `I didn't find any action items in “${m.title}”.`;
}
const RE_START = /^(?:start|begin|turn on|open|switch on)(?: (?:a|the|my|some|new))? meeting (?:notes|recording|recorder|minutes|transcript)$|^(?:start |begin )?(?:recording|record|transcribing|transcribe) (?:this|the|a|my|our) (?:meeting|call)$|^(?:take|start taking|begin taking) (?:meeting notes|minutes|notes (?:for|of|on|during) (?:this|the|my|our) meeting)$|^(?:start|begin) (?:the |a |my )?meeting$|^(?:start|begin) recording(?: the| this| my)? meeting(?: notes)?$/;
const RE_STOP = /^(?:stop|end|finish|pause|wrap up)(?: the| this| my)? (?:recording|meeting|meeting notes|meeting recording|transcribing|transcription|minutes)(?: now)?$|^(?:stop|end|finish) (?:recording|transcribing) (?:the |this |my )?meeting$|^(?:the )?meeting(?: is)? (?:over|done|finished)$|^save (?:the |this |my )?meeting$/;
const LAST = '(?:in |at |during |from |of )?(?:my |the |our )?(?:last|latest|previous|recent|most recent) meeting';
const RE_DEC = new RegExp('^what (?:did|have) (?:we|i|they|you) (?:decide|decided|agree|agreed)(?: on)?(?: ' + LAST + ')?$|^(?:what (?:were|are) )?(?:the )?decisions(?: ' + LAST + ')$|^what was decided(?: ' + LAST + ')?$');
const RE_SUM = new RegExp('^(?:read|tell me|give me|play|say|read out|read me)(?: me)?(?: the)? ' + LAST.replace('(?:in |at |during |from |of )?', '') + "(?:'s)?(?: summary| notes| recap| minutes)?$|^(?:read|give me|tell me)(?: me)? (?:the )?(?:summary|recap|notes|minutes) (?:of|from|for) " + LAST.replace('(?:in |at |during |from |of )?', '') + '$|^(?:summarize|summarise|recap) ' + LAST.replace('(?:in |at |during |from |of )?', '') + '$|^what was ' + LAST.replace('(?:in |at |during |from |of )?', '') + ' about$|^how did ' + LAST.replace('(?:in |at |during |from |of )?', '') + ' go$');
const RE_ACT = new RegExp('^(?:what are |what were |read |give me |tell me )?(?:the |my )?action items(?: ' + LAST + ')?$|^what (?:do|did|should) (?:i|we) (?:need|have) to do (?:from|after) ' + LAST.replace('(?:in |at |during |from |of )?', '') + '$');
const RE_OPEN = /^(?:open|show|show me|go to|take me to|see)(?: my| the)? (?:meeting notes|saved meetings|recorded meetings|meeting recordings|meetings page)$|^(?:my )?meeting notes$|^(?:open|go to)(?: my| the)? meetings$/;   // "show my meetings" stays a calendar question
J.addIntent((said, t) => {
  const s = String(t || '').replace(/[’‘]/g, "'").replace(/[.]+$/, '').replace(/^(?:hey |ok |okay )?jarvis\s+/, '').replace(/^(?:please|can you|could you|would you|will you)\s+/, '').replace(/\s+(?:please|now|jarvis)$/, '').replace(/\s+/g, ' ').trim();
  if (!/meeting|recording|minutes|decide|decision|action items|transcri/.test(s)) return null;
  if (RE_START.test(s)){
    log('voice: start');
    const why = start('voice'); if (why) return why;
    J.go('meetings'); openId = null;
    return engineFor() === 'ai' || (R && R.engine === 'ai') ? "Okay, I'm recording the meeting. Keep Jarvis open with the screen on, and say “stop recording” or tap Stop when it's over." : "Okay, I'm taking meeting notes. Keep Jarvis open with the screen on, and say “stop recording” or tap Stop when it's over.";
  }
  if (RE_STOP.test(s)){
    log('voice: stop');
    if (!R) return "I'm not recording a meeting right now.";
    const nothing = R.starting || (R.engine === 'phone' && !R.heard && !R.interim);
    stop('stopped by voice'); J.go('meetings');
    return nothing ? 'Okay, I stopped. Nothing was heard, so no meeting was saved.' : 'Okay, I stopped recording. The meeting is saved in Meetings.';
  }
  if (RE_DEC.test(s)){ log('voice: decisions'); return replyDecisions(); }
  if (RE_SUM.test(s)){ log('voice: summary'); return replySummary(); }
  if (RE_ACT.test(s)){ log('voice: action items'); return replyActions(); }
  if (RE_OPEN.test(s)){ openId = null; J.go('meetings'); return st.list.length ? `Here are your meetings. You have ${st.list.length}.` : 'Here are your meetings. Say “start meeting notes” when one begins.'; }
  return null;
});

/* clean up: meetings left "being written" when the app was closed, and audio that no meeting uses */
st.list.forEach(m => { m.improving = false; if (m.status === 'processing'){ m.status = 'audio'; m.tried = true; m.err = 'Jarvis was closed before it finished. Tap “Write it now” to try again.'; } });
setTimeout(async () => { try { const ids = new Set(st.list.map(m => m.id)); (await audioKeys()).forEach(k => { if (!ids.has(k)) audioDel(k); }); } catch(e){} runPending(); }, 4000);
window.addEventListener('online', runPending);

/* for tests and other features */
J.meetings = {
  store: st, start, stop, rulesSummary, actionOf, dueAt, topicOf, sentencesOf, processAI, find,
  get recording(){ return R ? {engine: R.engine, starting: !!R.starting, part: R.part, words: R.heard, gaps: R.lines.filter(l => l.gap).length, waiting: !!R.waiting} : null; },
  cfg: CFG, open(id){ openId = id || null; J.go('meetings'); paint(viewEl, true); J.renderAll(); }
};
} catch(e){ console.error('meetings feature failed to load', e); }
})();
