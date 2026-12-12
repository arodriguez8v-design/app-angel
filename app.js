/* App Angel, the phone app. Its code is public; none of his data is in it.
   Everything personal comes from his Pi, locked end to end (vault.js), through a private GitHub repository the
   Pi reaches out to. There is no door into the house. From the Pi: his plan (angel-planner.json, or the routine
   he told Luma until she writes it) and his calendar (only the calendar from angel-me.json). A "work" entry makes
   that day a work night at the entry's time; everything else shows on its day.
   Check-offs, meals, sleep, and anything added here are kept on this phone (localStorage) and go to the Pi,
   locked, with today's view for La Mansión on the TV. Before it's paired, the app asks for the code on his TV.
   The made-up sample (planner.sample.json) only shows with ?demo in the address.
   Tap a step to open it: the wake-up brief, a skin checklist, the meal log, a get-ready list, shift details.
   The plan file's shape is in PLANNER-FORMAT.md. The build check lives in index.html. */
(function () {
'use strict';

const ROOT = document.documentElement;
const BUILD = ROOT.dataset.build || 'dev';
const FORCE_SAMPLE = ROOT.dataset.sample === 'only' || /(^|[?&])demo\b/.test(location.search);
const app = document.getElementById('app');
const tabsEl = document.getElementById('tabs');
let sheetEl = document.getElementById('sheet');
if (!sheetEl) { sheetEl = document.createElement('div'); sheetEl.id = 'sheet'; document.body.appendChild(sheetEl); }

let P = null;          // the plan
let SAMPLE = false;    // showing the sample file (only with ?demo)
let SOURCE = '';       // 'pi', 'cached' (this phone's copy), 'base' (no plan file on the Pi yet) or 'sample'
let PROBLEM = '';      // what's wrong with the Pi's file, if anything
let CAL = [];          // his calendar: shifts and everything else on it
let CALSRC = '';       // 'pi', 'cached', or '' when there's none
let CALAT = '';        // when Luma last updated it
let MONEY = null;      // Dec 12: his money summary from the Pi (the TV's money file): bank vs plan, bills and payday coming up
let WEEKS = null;      // his work weeks list from the Pi (pi/work-weeks): days, hours, pay, Amazon hours to pick up
let S = null;          // what this phone remembers
let NS = 'angel-app:';
let OFFSET = 0;        // sample only: the clock starts at the sample's "now"
let memo = {};
const MEM = {};
const T = { tell: null, sel: null, draft: '', from: 'summary', sheet: null, sheetNew: false, sheetFrom: null, refocus: null, drafts: {}, syncErr: '' };

/* ---------- helpers ---------- */
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hex = (c, d) => (/^#[0-9a-f]{3,8}$/i.test(String(c || '')) ? c : d);
const pad = (n) => (n < 10 ? '0' : '') + n;
const ymd = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parseYmd = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '')); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const parseLocal = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(s || '')); return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null; };
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const shift = (ds, n) => ymd(addDays(parseYmd(ds), n));
const dayDiff = (a, b) => Math.round((new Date(b.getFullYear(), b.getMonth(), b.getDate()) - new Date(a.getFullYear(), a.getMonth(), a.getDate())) / 864e5);
const between = (a, b) => dayDiff(parseYmd(a), parseYmd(b));
const parseT = (s) => { const m = /^(\d{1,2}):(\d{2})(\+1)?$/.exec(String(s == null ? '' : s)); return m ? +m[1] * 60 + +m[2] + (m[3] ? 1440 : 0) : null; };
const at = (ds, min) => { const d = parseYmd(ds); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, min); };
const hhmm = (min) => pad(Math.floor(min / 60) % 24) + ':' + pad(min % 60) + (min >= 1440 ? '+1' : '');
const now = () => new Date(Date.now() + OFFSET);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const range = (n) => Array.from({ length: n }, (_, k) => k);
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const aOrAn = (w) => (/^[aeiou]/i.test(w) ? 'an ' : 'a ') + w;
const listJoin = (a) => (a.length < 3 ? a.join(' and ') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function fmtTime(d) { let h = d.getHours(); const ap = h < 12 ? 'AM' : 'PM'; h = h % 12 || 12; return h + ':' + pad(d.getMinutes()) + ' ' + ap; }
function dShort(ds) { const d = parseYmd(ds); return DOW[d.getDay()].slice(0, 3) + ' ' + MON[d.getMonth()] + ' ' + d.getDate(); }
function dLong(ds) { const d = parseYmd(ds); return DOW[d.getDay()] + ', ' + MON[d.getMonth()] + ' ' + d.getDate(); }
function dName(ds) { const n = between(today(), ds); if (n === 0) return 'Today'; if (n === 1) return 'Tomorrow'; if (n > 1 && n < 7) return DOW[parseYmd(ds).getDay()]; return dShort(ds); }
function whenWord(ds) { const n = between(today(), ds); if (n === 0) return 'tonight'; if (n === 1) return 'tomorrow'; if (n > 1 && n < 7) return DOW[parseYmd(ds).getDay()]; return dShort(ds); }
function onDay(ds) { const w = whenWord(ds); return w === 'tonight' || w === 'tomorrow' ? w : 'on ' + w; }
const nl = (s) => (/^(rest|calm|work)$/i.test(s) ? s.toLowerCase() : s);   // "a rest night", but "an Active A night"
const lowerDay = (s) => (s === 'Today' || s === 'Tomorrow' ? s.toLowerCase() : s);
function dur(min) { min = Math.max(0, Math.round(min)); const h = Math.floor(min / 60), m = min % 60; return h ? h + ' h' + (m ? ' ' + m + ' min' : '') : m + ' min'; }
function until(d) { const m = Math.round((d - now()) / 6e4); return m <= 0 ? 'now' : 'in ' + dur(m); }

/* ---------- what this phone remembers ---------- */
function load(k, d) {
  const key = NS + k;
  try { const v = localStorage.getItem(key); if (v != null) return JSON.parse(v); } catch (e) { /* private mode or a sandbox */ }
  return key in MEM ? MEM[key] : d;
}
function save(k, v) {
  const key = NS + k; MEM[key] = v;
  try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* kept in memory only */ }
}
const FRESH = () => ({ v: 1, done: {}, push: {}, calm: [], skinSet: {}, mask: {}, daySet: {}, adds: [], todos: [], buyAdds: [], buy: {}, outfits: {}, sleep: [], sleeping: null, woke: {}, reday: {}, log: [], meals: [], weights: [], steps: [], water: {}, mood: {}, energy: {}, hideMoney: false, outbox: [], syncAt: 0 });
function loadState() { const s = load('state', null); S = Object.assign(FRESH(), s && s.v === 1 ? s : {}); }
function commit() { save('state', S); render(); clearTimeout(T.ft); T.ft = setTimeout(flush, T.flushSoon ? 300 : 1500); T.flushSoon = false; }

/* ---------- sync with the Pi, locked (vault.js) ---------- */
const syncOn = () => !SAMPLE && !!window.Vault && Vault.paired();
function queue(type, data) {
  if (SAMPLE || !S) return;   // the sample never sends anything
  S.outbox.push({ id: uid(), type, at: new Date().toISOString(), data: data || {} });
  if (S.outbox.length > 500) S.outbox = S.outbox.slice(-500);
  T.flushSoon = true;
}
/* What goes to the Pi: today's view for the TV, what he did that the Pi hasn't picked up yet, and a backup of
   this phone's state (so a new phone comes back as it was). Sent only when something in it changed. */
let flushing = false, flushAgain = false, lastSent = '';
function backup() { const b = Object.assign({}, S); delete b.outbox; return b; }
function flush() {
  if (!syncOn() || !P || !S) return;
  if (flushing) { flushAgain = true; return; }
  let body;
  try { body = { build: BUILD, tv: tvView(), events: S.outbox.slice(-500), state: backup() }; } catch (e) { return; }
  const sig = JSON.stringify(body);
  if (sig === lastSent && !T.resend) return;
  flushing = true; T.resend = false;
  Vault.writePhone(body).then(() => { lastSent = sig; S.syncAt = Date.now(); T.syncErr = ''; save('state', S); }, (e) => { T.syncErr = (e && e.message) || 'It didn’t go through.'; })
    .then(() => { flushing = false; if (flushAgain) { flushAgain = false; flush(); } else if (!editing()) render(); });
}
function syncLine(what) {
  if (SAMPLE) return 'This is the sample, so nothing is sent anywhere.';
  if (!syncOn()) return 'Saved on this phone.';
  if (T.syncErr) return 'Saved on this phone. ' + T.syncErr;
  return S.syncAt ? 'Locked and sent to your Pi, ' + fmtTime(new Date(S.syncAt)) + '.' : 'Locking it and sending ' + what + ' to your Pi…';
}
/* Today and tomorrow as this app sees them, for La Mansión. Only what the TV shows. */
function tvView() {
  const D = today();
  const iso = (d) => (d ? d.toISOString() : null);
  const day = (ds) => {
    const n = nightOf(ds); const nd = n ? nightDef(n) : null;
    return {
      ds, from: iso(rollAt(ds)), to: iso(rollAt(shift(ds, 1))), title: dayTitle(ds), line: dayLine(ds), type: typeShort(ds), work: isWorkT(typeOf(ds)),
      skin: nd ? { label: nd.label, active: !!nd.active, mask: isMask(ds) } : null,
      items: items(ds).map((it) => ({ key: it.key, t: it.allDay ? null : iso(it.at), end: iso(it.end), title: it.title, cat: it.cat, kind: it.kind, done: !!it.done, event: !!it.event, allDay: !!it.allDay }))
    };
  };
  return { days: [day(D), day(shift(D, 1))], sleeping: S.sleeping ? new Date(S.sleeping).toISOString() : null,
    habits: habits().map((h) => ({ id: h.id, name: h.name, done: !!hDone(h, D) })) };
}

/* ---------- the plan: day types, days, steps ---------- */
const DK = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const types = () => (P.dayTypes && typeof P.dayTypes === 'object' ? P.dayTypes : {});
const tdef = (type) => types()[type] || {};
const isWorkT = (type) => type === 'work' || !!tdef(type).work;
const isOpenT = (type) => type === 'open' || !!tdef(type).open;
const isProtT = (type) => type === 'protected' || type === 'trip' || !!tdef(type).protected;
const workType = () => Object.keys(types()).find(isWorkT) || 'work';
function override(ds) { const o = P.days && P.days[ds]; return o && typeof o === 'object' ? o : null; }
function tripOn(ds) { return (Array.isArray(P.trips) ? P.trips : []).find((t) => t && t.start && t.end && ds >= t.start && ds <= t.end) || null; }
function typeOf(ds) {
  if (S.daySet[ds]) return S.daySet[ds];
  const o = P.days && P.days[ds];
  if (typeof o === 'string') return o;
  if (o && o.type) return o.type;
  const calRules = !planHorizon() || ds > planHorizon();   // the plan decides the dates it lists; after them, his calendar does
  if (calRules && calWork(ds).length) return workType();   // a shift on his calendar
  if (tripOn(ds)) return types().trip ? 'trip' : 'protected';
  const w = P.week && P.week[DK[parseYmd(ds).getDay()]];
  if (calRules && w && isWorkT(w) && lastShiftDay() && ds <= lastShiftDay()) return offType();   // his calendar has his shifts through then, and none this day
  return w || 'off';
}
function planHorizon() {   // the last date in the plan's "days"
  if (!('ph' in memo)) memo.ph = Object.keys(P.days && typeof P.days === 'object' ? P.days : {}).filter((k) => parseYmd(k)).sort().pop() || null;
  return memo.ph;
}
const offType = () => (types().off ? 'off' : Object.keys(types()).find((k) => !isWorkT(k) && !isOpenT(k) && !isProtT(k)) || 'off');
function tplSteps(type, depth) {
  const td = tdef(type);
  if (Array.isArray(td.steps)) return td.steps;
  if (td.stepsFrom && (depth || 0) < 4) return tplSteps(td.stepsFrom, (depth || 0) + 1);
  return [];
}
function rawSteps(ds) {
  const o = S.daySet[ds] ? null : override(ds);
  const own = !!(o && Array.isArray(o.steps));
  let base = skinDay(ds, own ? o.steps : tplSteps(typeOf(ds)));
  if (!own && isWorkT(typeOf(ds))) base = calTimed(base, calWork(ds));
  return retime(ds, (o && Array.isArray(o.add) ? base.concat(o.add) : base).filter((s) => s && typeof s === 'object'));
}
/* Dec 11, Angel: the day can't stay stuck on the routine. He went to bed late after an Amazon shift and gets up at
   another time, so "Change my day" saves when he sleeps and when he's up (S.reday), and the day is rebuilt here:
   - his wake-up moves to the new time, and the steps between waking and the first thing that can't move (work,
     feeding the dog, a step the plan marks "fixed") move with it, squeezed in if there's less room, dropped if none;
   - his bedtime moves, the pre-sleep routine stays the same time before it, and anything planned after he's
     asleep comes off;
   - work, the dog and fixed steps never move. */
const PRESLEEP = { sleep: 1, skinPre: 1, skinMorning: 1 };
const isAnchor = (s) => !!s.fixed || s.kind === 'shift' || s.cat === 'work' || s.cat === 'protected' || /\b(dog|dogs|puppy)\b/i.test(s.title || '');
const relMin = (ds, ms) => Math.round((ms - at(ds, 0).getTime()) / 6e4);
const r5 = (m) => Math.round(m / 5) * 5;
function redayOf(ds) { const r = S && S.reday && S.reday[ds]; return r && (r.up || r.sleep) ? r : null; }
function retime(ds, steps) {
  const rd = redayOf(ds); if (!rd) return steps;
  const tm = (s) => parseT(s.t);
  const out = steps.map((s) => { const c = Object.assign({}, s); if (!c.id && tm(c) != null) c.id = (c.kind || c.cat || 'step') + '@' + c.t; return c; });   // keeps its done/pushed marks
  const put = (s, v) => { v = Math.max(0, Math.min(2875, r5(v))); const e = parseT(s.end); if (e != null) s.end = hhmm(Math.max(v, Math.min(2879, e + v - tm(s)))); s.t = hhmm(v); };
  const gone = new Set();
  const timed = () => out.filter((s) => tm(s) != null && !gone.has(s)).sort((a, b) => tm(a) - tm(b));
  if (rd.up) {
    const nu = relMin(ds, rd.up); const list = timed();
    let wake = list.find((s) => s.kind === 'wake');
    const ou = wake ? tm(wake) : list.length ? tm(list[0]) : nu;
    const stop = list.find((s) => tm(s) > ou && (isAnchor(s) || PRESLEEP[s.kind]));
    const lim = stop ? tm(stop) : 2875;
    let seg = list.filter((s) => s !== wake && !isAnchor(s) && !PRESLEEP[s.kind] && tm(s) >= ou && tm(s) < lim);
    if (!wake) { wake = { id: 'up', kind: 'wake', title: 'Up', cat: 'sleep', t: '00:00' }; out.push(wake); }
    put(wake, nu);
    const delta = nu - ou;
    if (seg.length && tm(seg[seg.length - 1]) + delta <= lim - 15) seg.forEach((s) => put(s, tm(s) + delta));
    else if (seg.length) {   // less room than the routine has: fit what matters most (the big meal, then skin) into the gaps before work
      const endX = list.find((s) => tm(s) > nu && (s.kind === 'shift' || PRESLEEP[s.kind]));
      const endT = endX ? tm(endX) : Math.max(lim, nu + 240);
      const anc = list.filter((s) => isAnchor(s) && tm(s) < endT && tm(s) >= nu - 30);
      const busy = anc.map((s, k) => [tm(s), parseT(s.end) != null ? parseT(s.end) : s.list && anc[k + 1] ? tm(anc[k + 1]) : tm(s) + 15]);   // getting ready runs until he leaves
      const slots = []; let t = nu + 5;
      while (t + 10 <= endT && slots.length < seg.length) { const hit = busy.find((x) => t + 10 > x[0] && t < x[1]); if (hit) { t = Math.ceil(hit[1] / 5) * 5; continue; } slots.push(t); t += 15; }
      const rank = (s) => (s.habit === 'meals' ? 0 : s.cat === 'skin' ? 1 : s.cat === 'food' ? 2 : 3);
      const keep = new Set(seg.slice().sort((x, y) => rank(x) - rank(y) || tm(x) - tm(y)).slice(0, slots.length));
      seg.forEach((x) => { if (!keep.has(x)) gone.add(x); });
      seg.filter((x) => keep.has(x)).forEach((x, k) => put(x, slots[k]));
    }
  }
  if (rd.sleep) {
    const ns = relMin(ds, rd.sleep); let sl = out.find((s) => s.kind === 'sleep');
    if (sl) { const os = tm(sl); out.filter((s) => PRESLEEP[s.kind] && s !== sl && tm(s) != null).forEach((s) => put(s, ns - (os - tm(s)))); }
    else { sl = { id: 'sleep', kind: 'sleep', title: 'Sleep', cat: 'sleep', t: '00:00' }; out.push(sl); }
    put(sl, ns);
    timed().forEach((s) => { if (!PRESLEEP[s.kind] && !isAnchor(s) && tm(s) >= tm(sl)) gone.add(s); });   // he's asleep by then
  }
  if (gone.size) memo['dr' + ds] = Array.from(gone).map((s) => s.title || 'A step');
  return out.filter((s) => !gone.has(s));
}
/* When his day starts: its first step, or earlier if he tapped "I'm up" before that. */
function dayStart(ds) {
  const k = 'st' + ds; if (memo[k]) return memo[k];
  let m = null;
  rawSteps(ds).forEach((s) => { const t = parseT(s.t); if (t != null && (m == null || t < m)) m = t; });
  const rd = redayOf(ds); if (rd && rd.up) m = relMin(ds, rd.up);   // he said when he's up
  let d = at(ds, m == null ? 360 : m);
  const w = S.woke ? +S.woke[ds] || 0 : 0;
  if (w && w < d.getTime() && d.getTime() - w < 18 * 36e5) d = new Date(w);
  return (memo[k] = d);
}
function dayEnd(ds) {   // the day's last step
  const k = 'en' + ds; if (k in memo) return memo[k];
  let m = null;
  rawSteps(ds).forEach((s) => [parseT(s.t), parseT(s.end)].forEach((t) => { if (t != null && (m == null || t > m)) m = t; }));
  return (memo[k] = m == null ? null : at(ds, m));
}
/* When the app moves on to a day: when the day starts, or 3 hours after the day before ends, whichever comes
   first. So once he's slept, it shows the day he's waking up into, even when he's up before the plan says. */
function rollAt(ds) {
  const k = 'ro' + ds; if (memo[k]) return memo[k];
  const st = dayStart(ds); const pe = dayEnd(shift(ds, -1));
  return (memo[k] = pe && pe.getTime() + 3 * 36e5 < st.getTime() ? new Date(pe.getTime() + 3 * 36e5) : st);
}
function dayOf(x) { const ds = ymd(x); if (x >= rollAt(shift(ds, 1))) return shift(ds, 1); return x >= rollAt(ds) ? ds : shift(ds, -1); }
function today() { return memo.today || (memo.today = dayOf(now())); }
function dayTitle(ds) { const o = override(ds); const tr = tripOn(ds); return (o && o.title) || (tr && tr.name) || tdef(typeOf(ds)).label || 'Day'; }
function dayLine(ds) { const o = override(ds); const td = tdef(typeOf(ds)); return (o && (o.sub || o.title)) || td.sub || td.label || ''; }
function typeShort(ds) { const t = typeOf(ds); return tdef(t).short || tdef(t).label || cap(t); }

/* ---------- his calendar: angel-me.json, the same one the TV's Me screen shows ---------- */
// An entry looks like {"date": "2026-12-10", "time": "10:00 PM", "title": "Shift", "kind": "work"}. "time" is optional
// and can be a range, like "10:00 PM - 6:30 AM". "kind" is work, school, deadline, money or life.
const CALCAT = { school: 'school', deadline: 'todo', life: 'todo', money: 'money' };
const DUE_RE = /\b(due|deadlines?|exams?|tests?|quiz(zes)?|finals?|midterms?|essays?|papers?|assignments?|projects?|submit|turn in)\b/i;
const isDue = (e) => (e.due != null ? !!e.due : e.cat === 'school');
function clock(s, isEnd) {   // "9:30 PM", "10 pm", "22:00", "noon" → minutes after midnight
  s = String(s == null ? '' : s).trim().toLowerCase().replace(/\./g, '');
  if (s === 'noon') return 720;
  if (s === 'midnight') return isEnd ? 1440 : 0;
  let m = /^(\d{1,2})(?::(\d{2}))?\s*([ap])m?$/.exec(s);
  if (m && +m[1] >= 1 && +m[1] <= 12 && (m[2] == null || +m[2] < 60)) return ((+m[1] % 12) + (m[3] === 'p' ? 12 : 0)) * 60 + (+m[2] || 0);
  m = /^(\d{1,2}):(\d{2})$/.exec(s);
  return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null;
}
function calTimes(x) {   // → [start, end] in minutes after midnight of its date; the end can run past midnight
  let a = parseT(x.t); let b = parseT(x.end);
  if (a == null) {
    const p = String(x.time == null ? '' : x.time).trim().split(/\s*(?:–|—|-|\bto\b|\buntil\b|\btill\b)\s*/i).filter(Boolean);
    a = p.length ? clock(p[0]) : null; b = p.length > 1 ? clock(p[1], true) : null;
  }
  if (a == null) return [null, null];
  if (b != null && b <= a) b += 1440;
  return [a, b];
}
function readCal(j) {
  const out = []; const seen = {};
  (j && Array.isArray(j.calendar) ? j.calendar : []).slice(0, 600).forEach((x) => {
    if (!x || typeof x !== 'object') return;
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(x.date || '').trim()); if (!m) return;
    const d = new Date(+m[1], +m[2] - 1, +m[3]); if (d.getMonth() !== +m[2] - 1 || d.getDate() !== +m[3]) return;
    const kind = String(x.kind || 'life').trim().toLowerCase();
    const title = String(x.title || '').replace(/\s+/g, ' ').trim().slice(0, 120) || (kind === 'work' ? 'Shift' : 'On your calendar');
    const tm = calTimes(x); const date = ymd(d);
    const raw = tm[0] == null && typeof x.time === 'string' && !/^\s*(all[\s-]*day)?\s*$/i.test(x.time) ? x.time.trim().slice(0, 40) : '';
    let id = 'c:' + date + ':' + (title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'x') + (tm[0] != null ? '@' + tm[0] : '');
    seen[id] = (seen[id] || 0) + 1; if (seen[id] > 1) id += '~' + seen[id];
    out.push({ id, date, kind, title, start: tm[0], end: tm[1], raw });
  });
  return out;
}
const clampT = (m) => Math.max(0, Math.min(2879, Math.round(m)));
const workDay = (c) => (c.start != null && c.start < 360 ? shift(c.date, -1) : c.date);   // a shift that starts before 6 AM is the night before
const workStart = (c) => (c.start == null ? null : clampT(c.start + (c.start < 360 ? 1440 : 0)));
const workEnd = (c) => (c.end == null || c.start == null ? null : clampT(c.end + (c.start < 360 ? 1440 : 0)));
function calWorkMap() {
  if (memo.cw) return memo.cw;
  const m = {}; const st = (c) => (workStart(c) == null ? 1320 : workStart(c));
  CAL.forEach((c) => { if (c.kind === 'work') (m[workDay(c)] = m[workDay(c)] || []).push(c); });
  Object.keys(m).forEach((d) => m[d].sort((a, b) => st(a) - st(b)));
  return (memo.cw = m);
}
const calWork = (ds) => calWorkMap()[ds] || [];
function lastShiftDay() { if (!('lsd' in memo)) memo.lsd = Object.keys(calWorkMap()).sort().pop() || null; return memo.lsd; }
/* A work night on his calendar starts at the calendar's time. When that's later than the plan's shift, getting
   ready, leaving and everything after move with it. When it's earlier, his whole day moves earlier. */
function calTimed(steps, cw) {
  if (!cw.length) return steps;
  const c = cw[0]; const st = workStart(c);
  const mk = (x, id) => { const s = { id, t: hhmm(workStart(x) == null ? 1320 : workStart(x)), kind: 'shift', title: x.title, cat: 'work' }; if (workEnd(x) != null) s.end = hhmm(workEnd(x)); return s; };
  let out = steps.filter((s) => s && typeof s === 'object');
  const i = out.findIndex((s) => s.kind === 'shift' && parseT(s.t) != null);
  if (i < 0) out = out.concat([mk(c, 'shift')]);
  else {
    const t0 = parseT(out[i].t); const d = st == null ? 0 : st - t0;
    const from = out.reduce((m, s) => { const t = parseT(s.t); return s.cat === 'work' && t != null && t < m ? t : m; }, t0);
    out = out.map((s, k) => {
      const t = parseT(s.t); if (t == null) return s;
      const dd = d < 0 || t >= from ? d : 0;
      const n = Object.assign({}, s, { t: hhmm(clampT(t + dd)) });
      if (parseT(s.end) != null) n.end = hhmm(clampT(parseT(s.end) + dd));
      if (k === i) { n.title = c.title || s.title; if (workEnd(c) != null) n.end = hhmm(workEnd(c)); }
      return n;
    });
  }
  return out.concat(cw.slice(1).map((x, k) => mk(x, 'shift' + (k + 2))));
}
/* When the plan file already has something, the calendar doesn't add it twice: same date, and a word in common
   (leaving out everyday words like "shift"), or the same title. */
const STOP = /^(with|from|your|this|that|have|after|before|until|start|starts|today|tonight|tomorrow|shift|shifts|block|blocks|work|night|time|meal|class|classes|event|appointment|appt|meeting|call)$/;
const words = (s) => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !STOP.test(w));
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function planTitles(date) {
  const k = 'pt' + date; if (memo[k]) return memo[k];
  const out = [];
  (Array.isArray(P.events) ? P.events : []).forEach((e) => { if (e && e.date === date && e.title) out.push(String(e.title)); });
  const stepsOf = (o) => (o && typeof o === 'object' ? [].concat(Array.isArray(o.steps) ? o.steps : [], Array.isArray(o.add) ? o.add : []) : []);
  stepsOf(P.days && P.days[date]).forEach((s) => { if (s && s.title && !/\+1$/.test(String(s.t))) out.push(String(s.title)); });
  stepsOf(P.days && P.days[shift(date, -1)]).forEach((s) => { if (s && s.title && /\+1$/.test(String(s.t))) out.push(String(s.title)); });
  return (memo[k] = out);
}
function inPlan(c) {
  const t = planTitles(c.date); if (!t.length) return false;
  const w = words(c.title); const n = norm(c.title);
  return t.some((x) => norm(x) === n || words(x).some((y) => w.includes(y)));
}
function calEvents() {   // everything on his calendar that isn't that night's shift, and isn't in the plan already
  const tm = (m) => (m == null ? undefined : hhmm(clampT(m)));
  return CAL.map((c) => {
    const e = { id: c.id, date: c.date, t: tm(c.start), end: c.start == null ? undefined : tm(c.end), title: c.title, cat: CALCAT[c.kind] || 'todo', note: c.raw ? 'Time: ' + c.raw : '' };
    e.due = c.kind === 'deadline' || (c.kind === 'school' && DUE_RE.test(c.title)) || (c.kind === 'money' && !/pay\s?day/i.test(c.title));
    if (c.kind === 'work') {
      const d = workDay(c); const t = typeOf(d);
      if (isWorkT(t)) return null;
      e.cat = 'work'; e.title = c.title + ' (calendar only)';
      e.note = 'On your calendar, but your plan has ' + dShort(d) + ' as ' + String(tdef(t).label || t).toLowerCase() + '. Luma can tell you which is right.';
    }
    return inPlan(c) ? null : e;
  }).filter(Boolean);
}

/* ---------- skin ----------
   His face runs on the real clock, and everything else runs on his day (Angel, Dec 8): the morning routine in the
   real morning before he sleeps, sunscreen again when he gets up, the night routine at real night when it's dark.
   Actives only on nights he's off, so a work night is never an active night, and the rotation counts nights off. */
const SK = () => (P.skin && typeof P.skin === 'object' ? P.skin : null);
const restId = () => (SK() && SK().rest) || 'R';
const nightLists = () => { const sk = SK() || {}; const l = sk.night || sk.pre; return l && typeof l === 'object' ? l : {}; };   // `pre` is the old name
const morningList = () => { const sk = SK() || {}; const l = Array.isArray(sk.morning) ? sk.morning : sk.wake; return Array.isArray(l) ? l : []; };   // `wake` is the old name
const upList = () => { const sk = SK() || {}; return Array.isArray(sk.up) ? sk.up : [{ name: 'Sunscreen', note: 'Again, if you’ll be out while it’s light.' }]; };
const offNight = (ds) => !isWorkT(typeOf(ds));
function offCount(a, ds) {   // nights off from a up to ds, not counting ds (negative before a)
  const k = 'oc' + a + ds; if (k in memo) return memo[k];
  const fwd = ds >= a; let d = fwd ? a : ds; const e = fwd ? ds : a; let n = 0;
  for (let g = 0; d < e && g < 800; g++) { if (offNight(d)) n++; d = shift(d, 1); }
  return (memo[k] = fwd ? n : -n);
}
function nightOf(ds) {
  const sk = SK(); if (!sk) return null;
  if (S.calm.includes(ds)) return 'calm';
  if (!offNight(ds)) return 'work';                       // no actives on a work night
  const prev = shift(ds, -1);
  if (S.calm.includes(prev)) return restId();             // the night after a calm night is a rest night
  const okd = (n) => n && n !== 'work' && n !== 'calm';
  if (okd(S.skinSet[ds])) return S.skinSet[ds];
  if (sk.overrides && okd(sk.overrides[ds])) return sk.overrides[ds];
  const cyc = Array.isArray(sk.cycle) ? sk.cycle : []; const a = parseYmd(sk.anchor);
  if (!cyc.length || !a) return null;
  let n = offCount(sk.anchor, ds);
  n -= S.calm.filter((c) => c >= sk.anchor && c < prev && offNight(c)).length;   // each calm night slides the rotation a night
  return cyc[((n % cyc.length) + cyc.length) % cyc.length];
}
function nightDef(n) {
  const d = ((SK() || {}).nights || {})[n];
  if (n === 'calm') return Object.assign({ id: 'calm', label: 'Calm', short: 'Calm' }, d || {});
  if (n === 'work') return Object.assign({ id: 'work', label: 'Work', short: 'Work', tip: 'No actives on a work night.' }, d || {}, { active: false });
  const o = Object.assign({ id: n, label: n || 'Not set', short: n || '–' }, d || {});
  if (/^active\s*[a-z0-9]?$/i.test(String(o.label).trim())) o.label = plainNight(n, o);   // never show "Active A" (Angel, Dec 11)
  return o;
}
function plainNight(n, o) {   // name the night by its own active step, like "BHA" or "Strong active"
  const L = nightLists()[n]; const words = /tret|retin|bha|salicyl|aha|glycol|lactic|acid|exfol|active/i;
  const st = Array.isArray(L) ? L.find((s) => s && s.name && words.test(s.name) && !/hyaluron/i.test(s.name)) : null;
  if (st) { const nm = String(st.name).split(/[,(]/)[0].trim(); if (!/^active\s*[a-z0-9]?$/i.test(nm)) return nm; }
  return o.active ? 'Strong active' : 'Rest';
}
const isMask = (ds) => offNight(ds) && (!!S.mask[ds] || (Array.isArray((SK() || {}).masks) && SK().masks.includes(ds)));
function nightSteps(ds) {
  const n = nightOf(ds); const L = nightLists(); let list = L[n];
  if (n === 'work' && !Array.isArray(list)) list = L[restId()];   // a work night: the rest night's routine, no mask
  if (!Array.isArray(list)) list = n === 'calm' ? [{ name: 'Moisturizer only', note: 'Nothing else tonight. Let your skin rest.' }] : [];
  const m = isMask(ds);
  return list.map((s, i) => ({ i, name: (s && s.name) || 'Step', note: (s && s.note) || '', mask: !!(s && s.mask) })).filter((s) => !s.mask || m);
}
function morningSteps(ds) {   // the real morning at the end of his day ds, after that night's routine
  const n = nightOf(ds); const nd = nightDef(n);
  return morningList().map((s, i) => ({
    i, name: (s && s.name) || 'Step', note: (s && s.note) || '', short: (s && (s.short || s.name)) || 'step',
    skip: !!(n && s && Array.isArray(s.skipAfter) && s.skipAfter.includes(n)),
    why: (s && s.why) || 'Skip it after ' + aOrAn(nl(nd.label)) + ' night'
  }));
}
const upSteps = () => upList().map((s, i) => ({ i, name: (s && s.name) || 'Step', note: (s && s.note) || '' }));
const skipsAfter = (n) => morningList().filter((s) => n && s && Array.isArray(s.skipAfter) && s.skipAfter.includes(n)).map((s) => s.short || s.name);
const SKIN_KINDS = { skinNight: 'night', skinMorning: 'morning', skinUp: 'up' };
function stepsFor(list, ds) { return list === 'night' ? nightSteps(ds) : list === 'morning' ? morningSteps(ds) : list === 'up' ? upSteps() : []; }
/* The day's skin steps: the plan's own, with the old kinds read the new way (wake-up skin = sunscreen again,
   pre-sleep skin = the real morning's routine), and a night routine added if the plan has none. */
function skinDay(ds, steps) {
  if (!SK()) return steps;
  const out = steps.filter((s) => s && typeof s === 'object').map((s) => {
    if (s.kind === 'skinWake') { const u = upList(); return Object.assign({}, s, { kind: 'skinUp', habit: '', title: u.length === 1 ? u[0].name || 'Sunscreen' : 'Wake-up skin' }); }
    if (s.kind === 'skinUp') return Object.assign({}, s, { habit: '' });
    if (s.kind === 'skinPre') return Object.assign({}, s, { kind: 'skinMorning', habit: skinHabit('morning'), title: 'Morning skin' });
    if (s.kind === 'skinMorning') return Object.assign({}, s, { habit: skinHabit('morning') });
    if (s.kind === 'skinNight') return Object.assign({}, s, { habit: skinHabit('night') });
    return s;
  });
  if (!out.some((s) => s.kind === 'skinNight')) {
    const ready = isWorkT(typeOf(ds)) ? out.find((s) => s.cat === 'work' && s.kind !== 'shift' && parseT(s.t) != null) : null;
    const t = ready ? ready.t : parseT(SK().nightAt) != null ? SK().nightAt : '21:00';
    out.push({ id: 'skinNight', t, kind: 'skinNight', title: 'Night skin', cat: 'skin', habit: skinHabit('night') });   // last, so it leads when it's due
  }
  return out;
}
function nextNight(nid, from, start) { for (let k = start || 0; k < 35; k++) { const d = shift(from, k); if (nightOf(d) === nid) return d; } return null; }
function skinTip(ds) {
  const n = nightOf(ds); const nd = nightDef(n);
  if (!n) return '';
  if (n === 'calm') return 'Calm night: moisturizer only.';
  const ids = Object.keys((SK() || {}).nights || {});
  if (nd.active) {
    const other = ids.find((k) => k !== n && nightDef(k).active);
    if (!other) return nd.tip || '';
    const nx = nextNight(other, ds, 1);
    return nightDef(other).label + (nx ? ' is ' + whenWord(nx) + '.' : '.') + ' They never share a night.';
  }
  const nextA = range(21).map((k) => shift(ds, k + 1)).find((d) => nightDef(nightOf(d)).active);
  return (n === 'work' ? 'No actives on a work night.' : nd.label + ' night.') + (nextA ? ' Next active: ' + nightDef(nightOf(nextA)).label + ' ' + onDay(nextA) + '.' : '');
}

/* ---------- items: a day's steps plus events, in time order ---------- */
function evList() {
  if (memo.ev) return memo.ev;
  const out = [];
  const add = (e, id, mine) => {
    if (!e || !parseYmd(e.date)) return;
    const t = parseT(e.t); const en = parseT(e.end);
    out.push({ e, id, mine, date: e.date, allDay: t == null, at: at(e.date, t == null ? 0 : t), end: t != null && en != null ? at(e.date, en) : null });
  };
  (Array.isArray(P.events) ? P.events : []).forEach((e, i) => add(e, 'e:' + ((e && e.id) || i), false));
  calEvents().forEach((e) => add(e, e.id, false));
  S.adds.forEach((a) => add(a, 'a:' + a.id, true));
  return (memo.ev = out);
}
function item(ds, id, s, start, end) {
  const key = ds + '|' + id; const push = (S.push[key] || 0) * 6e4;
  const it = {
    ds, id, key, kind: s.kind || '', cat: s.cat || 'todo', fixed: !!s.fixed, title: s.title || 'Untitled', base: s.title || 'Untitled', note: s.note || '', habit: s.habit || '',
    list: Array.isArray(s.list) ? s.list.filter((x) => typeof x === 'string' && x.trim()).slice(0, 20) : null,
    at: new Date(start.getTime() + push), end: end ? new Date(end.getTime() + push) : null, pushed: !!push, allDay: false
  };
  if (it.list && !it.list.length) it.list = null;
  if (it.kind === 'skinNight' && nightOf(ds)) it.title = it.base + ' · ' + nightDef(nightOf(ds)).label + (isMask(ds) ? ' + mask' : '');
  if (it.kind === 'skinMorning') { const sk = morningSteps(ds).filter((w) => w.skip).map((w) => w.short); if (sk.length) it.title = it.base + ' · no ' + listJoin(sk); }
  it.done = !!S.done[key] || (!!it.habit && !!S.done[ds + '|h:' + it.habit]);
  return it;
}
function items(ds) {
  const k = 'it' + ds; if (memo[k]) return memo[k];
  const out = [];
  rawSteps(ds).forEach((s) => {
    const t = parseT(s.t); if (t == null) return;
    const e = parseT(s.end);
    out.push(item(ds, s.id || (s.kind || s.cat || 'step') + '@' + s.t, s, at(ds, t), e != null ? at(ds, e) : null));
  });
  const lo = rollAt(ds), hi = rollAt(shift(ds, 1));
  evList().forEach((v) => {
    if (v.allDay ? v.date !== ds : v.at < lo || v.at >= hi) return;
    const it = item(ds, v.id, v.e, v.at, v.end); it.allDay = v.allDay; it.mine = v.mine; it.event = true; it.due = isDue(v.e); out.push(it);
  });
  out.sort((a, b) => (a.allDay !== b.allDay ? (a.allDay ? -1 : 1) : a.at - b.at));
  return (memo[k] = out);
}
const shiftOf = (ds) => items(ds).find((i) => i.kind === 'shift') || null;
const minsOf = (it) => Math.round((it.at - at(it.ds, 0)) / 6e4);
function findItem(key) { const ds = String(key).split('|')[0]; return parseYmd(ds) ? items(ds).find((i) => i.key === key) || null : null; }

function nowState(D) {
  const n = now().getTime();
  const its = items(D).filter((i) => !i.allDay);
  const end = rollAt(shift(D, 1)).getTime();
  its.forEach((it, k) => {
    let j = k + 1; while (j < its.length && its[j].at.getTime() <= it.at.getTime()) j++;
    it.winEnd = Math.max(it.end ? it.end.getTime() : 0, j < its.length ? its[j].at.getTime() : end);
    if (!it.end && it.kind !== 'sleep' && it.kind !== 'wake') it.winEnd = Math.min(it.winEnd, it.at.getTime() + 2 * 36e5);   // a step stays "now" for 2 hours at most, so a long gap shows as free time
  });
  const live = its.filter((it) => !it.done && it.at.getTime() <= n && n < it.winEnd);
  const upcoming = its.filter((it) => !it.done && it.at.getTime() > n);
  return {
    cur: live.length ? live[live.length - 1] : null,
    upcoming,
    missed: its.filter((it) => !it.done && it.habit && it.winEnd <= n)
  };
}

/* ---------- sleep and habits ---------- */
const goalMin = () => (P.goals && +P.goals.sleepHours > 0 ? +P.goals.sleepHours : 7) * 60;
function sleepMin(ds) {
  const lo = dayStart(ds).getTime() - 6 * 36e5, hi = dayStart(shift(ds, 1)).getTime() - 6 * 36e5;
  let m = null; S.sleep.forEach((x) => { if (x.e >= lo && x.e < hi) m = (m || 0) + (x.e - x.s) / 6e4; });
  return m;
}
const lastSleep = () => (S.sleep.length ? S.sleep.reduce((a, b) => (b.e > a.e ? b : a)) : null);
const habits = () => (Array.isArray(P.habits) ? P.habits.filter((h) => h && h.id) : []);
function hDone(h, ds) {
  if (h.auto === 'sleep') { const m = sleepMin(ds); return m != null && m >= goalMin(); }
  return !!S.done[ds + '|h:' + h.id];
}
const OLD_LIST = { night: 'pre', morning: 'wake' };   // the habits' old names for the same lists
function skinHabit(list) {
  if (list === 'up') return '';
  const h = habits().find((x) => x.skin === list || x.skin === OLD_LIST[list]);
  return h ? h.id : list === 'night' ? 'skinNight' : 'skinMorning';
}

/* ---------- ahead: protected days, trips, events ---------- */
function bigDays(D, n) {
  const out = []; const seen = {};
  for (let k = 0; k <= n; k++) {
    const ds = shift(D, k); const tr = tripOn(ds);
    if (tr) { const id = tr.id || tr.name; if (!seen[id]) { seen[id] = 1; out.push({ ds, title: tr.name || 'Trip', trip: tr }); } continue; }
    if (isProtT(typeOf(ds))) out.push({ ds, title: dayTitle(ds) });
  }
  return out;
}
const openDays = (from, n) => range(n).map((k) => shift(from, k)).filter((d) => isOpenT(typeOf(d)));
const freeDays = (from, n) => range(n).map((k) => shift(from, k)).filter((d) => !isWorkT(typeOf(d)) && !isProtT(typeOf(d)));

/* ---------- icons ---------- */
const IC = {
  sleep: '<path d="M3 18V7"/><path d="M3 14h18v4"/><path d="M21 14v-2.5A2.5 2.5 0 0 0 18.5 9H11v5"/><circle cx="7" cy="11.2" r="1.7"/>',
  skin: '<path d="M12 3.5c3 3.8 6 7.4 6 10.5a6 6 0 0 1-12 0c0-3.1 3-6.7 6-10.5z"/>',
  habits: '<circle cx="12" cy="12" r="8.5"/><path d="M8 12.3l2.7 2.7L16 9.5"/>',
  work: '<rect x="3.5" y="7.5" width="17" height="12" rx="2"/><path d="M9 7.5v-2h6v2M3.5 12.5h17"/>',
  shield: '<path d="M12 3l7 3v5.5c0 4.4-3 8-7 9.5-4-1.5-7-5.1-7-9.5V6z"/>',
  plane: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
  food: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3zm0 0v7"/>',
  school: '<path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/>',
  social: '<path d="M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 18.5V20"/><circle cx="10" cy="8" r="3.5"/><path d="M20 20v-1.5a3.5 3.5 0 0 0-2.6-3.4"/><path d="M15 4.6a3.5 3.5 0 0 1 0 6.8"/>',
  chat: '<path d="M20.5 11.5a8 8 0 0 1-11.8 7L3.5 20l1.6-4.7A8 8 0 1 1 20.5 11.5z"/>',
  bag: '<path d="M6 7h12l1 13H5z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/>',
  list: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  chev: '<path d="M9 6l6 6-6 6"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M6.5 12.5l3.6 3.6L17.5 8.6"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.3-4.3"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  cal: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  browse: '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M3.5 9.5h17M9.5 9.5v11"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M4 7l8 6 8-6"/>',
  cash: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.6"/><path d="M6 10v4M18 10v4"/>'
};
const ic = (name, col, size, sw) => '<svg width="' + (size || 20) + '" height="' + (size || 20) + '" viewBox="0 0 24 24" fill="none" stroke="' + (col || 'currentColor') + '" stroke-width="' + (sw || 1.9) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (IC[name] || '') + '</svg>';
const CAT = { skin: ['#d6407a', 'skin'], sleep: ['#6c5ce7', 'sleep'], food: ['#2f9e5b', 'food'], work: ['#d1495b', 'work'], school: ['#0e8aa8', 'school'], trips: ['#2f7fd8', 'plane'], social: ['#9b51e0', 'social'], protected: ['#1b1a19', 'shield'], todo: ['#8a847c', 'list'], email: ['#2f7fd8', 'mail'], note: ['#8a847c', 'chat'], money: ['#0f9d8a', 'cash'] };   // Dec 12: the planner look (light cream), deep enough to read on it; no orange (Angel wants red)
const cc = (c) => (CAT[c] || CAT.todo)[0];
const ci = (c) => (CAT[c] || CAT.todo)[1];
const chev = '<span class="chev">' + ic('chev', '#a39d95', 14, 2.4) + '</span>';

/* ---------- shared pieces ---------- */
const TITLES = { summary: 'Today', plan: 'Calendar', money: 'Money', tell: 'Tell ANGEL', skin: 'Skin', habits: 'Habits', sleep: 'Sleep', trips: 'Trips', browse: 'More', brief: 'Wake-up brief', food: 'Food and steps', weeks: 'Work weeks', reday: 'Change my day' };
const TOP = ['summary', 'plan', 'money', 'habits', 'browse'];
function statusPill() {
  return SAMPLE ? '<span class="pill">Sample data</span>' : T.lockBad ? '<a class="pill warn" href="#browse">Pair again</a>' : PROBLEM ? '<a class="pill warn" href="#browse">Plan file problem</a>' : SOURCE === 'cached' ? '<span class="pill">Saved copy</span>'
    : SOURCE === 'base' && !CALSRC ? '<a class="pill warn" href="#browse">No calendar yet</a>' : '';
}
function head(title, o) {
  o = o || {};
  const D = parseYmd(today());
  const pill = statusPill();
  return '<header class="top">' +
    (o.back ? '<a class="back" href="#' + T.from + '">' + ic('back', 'currentColor', 22, 2.4) + esc(TITLES[T.from]) + '</a>' : '') +
    '<div class="dateRow"><span class="date">' + esc(DOW[D.getDay()].toUpperCase() + ', ' + MON[D.getMonth()].toUpperCase() + ' ' + D.getDate()) + '</span>' + pill + '</div>' +
    '<div class="titleRow"><h1>' + esc(title) + '</h1>' + (o.add ? '<a class="addBtn" href="#tell" aria-label="Tell ANGEL something">' + ic('plus', 'currentColor', 22, 2.4) + '</a>' : '') + '</div>' +
    (o.sub ? '<p class="sub">' + esc(o.sub) + '</p>' : '') + '</header>';
}
function btn(act, label, extra, primary) { return '<button type="button" class="btn' + (primary ? ' primary' : '') + '" data-act="' + act + '"' + (extra || '') + '>' + esc(label) + '</button>'; }
function row(it, right, plain) {
  const inner = '<span class="dot" style="background:' + cc(it.cat) + '"></span><span class="grow">' + esc(it.title) + (it.mine ? ' <span class="mine">added</span>' : '') + '</span>' +
    '<span class="time num">' + esc(right != null ? right : it.allDay ? 'Today' : fmtTime(it.at)) + '</span>';
  if (plain) return '<li>' + inner + '</li>';
  return '<li class="tap"><button type="button" class="rowbtn" data-act="open" data-key="' + esc(it.key) + '" data-k="o-' + esc(it.key) + '">' + inner + chev + '</button></li>';
}
function checkRow(key, on, name, note, extra) {
  return '<li><button type="button" class="check" data-act="toggle" data-key="' + esc(key) + '" data-k="' + esc(key) + '" aria-pressed="' + on + '"' + (extra || '') + '>' +
    '<span class="box">' + (on ? ic('check', '#fff', 18, 3) : '') + '</span><span class="grow"><span class="nm">' + esc(name) + '</span>' + (note ? '<span class="nt">' + esc(note) + '</span>' : '') + '</span></button></li>';
}
function bars(vals, opt) {
  // vals: numbers or null; opt: { w, h, max, goal, color, hi (index to highlight), label }
  const w = opt.w, h = opt.h, n = vals.length, gap = opt.gap == null ? 8 : opt.gap;
  const bw = (w - gap * (n - 1)) / n; const max = opt.max || Math.max(1, ...vals.map((v) => v || 0));
  let s = '<svg class="bars' + (opt.fixed ? '' : ' fluid') + '" viewBox="0 0 ' + w + ' ' + h + '"' + (opt.fixed ? ' width="' + w + '" height="' + h + '"' : '') + ' role="img" aria-label="' + esc(opt.label || '') + '">';
  s += '<line x1="0" x2="' + w + '" y1="' + (h - 0.5) + '" y2="' + (h - 0.5) + '" stroke="#e4ddd3" stroke-width="1"/>';
  vals.forEach((v, k) => {
    if (v == null || v <= 0) return;
    const bh = Math.max(3, Math.min(h - 2, (v / max) * (h - 2))); const x = k * (bw + gap); const y = h - 1 - bh; const r = Math.min(4, bw / 2, bh);
    s += '<path d="M' + x.toFixed(1) + ' ' + (h - 1) + 'V' + (y + r).toFixed(1) + 'Q' + x.toFixed(1) + ' ' + y.toFixed(1) + ' ' + (x + r).toFixed(1) + ' ' + y.toFixed(1) +
      'H' + (x + bw - r).toFixed(1) + 'Q' + (x + bw).toFixed(1) + ' ' + y.toFixed(1) + ' ' + (x + bw).toFixed(1) + ' ' + (y + r).toFixed(1) + 'V' + (h - 1) + 'Z" fill="' + opt.color + '"' + (k === opt.hi ? '' : ' fill-opacity="' + (opt.dim || 0.4) + '"') + '/>';
  });
  if (opt.goal) { const gy = (h - 1 - (opt.goal / max) * (h - 2)).toFixed(1); s += '<line x1="0" x2="' + w + '" y1="' + gy + '" y2="' + gy + '" stroke="#1b1a19" stroke-opacity=".45" stroke-width="1" stroke-dasharray="3 3"/>'; }
  return s + '</svg>';
}
function weekOf(ds) { const d = parseYmd(ds); const mon = addDays(d, -((d.getDay() + 6) % 7)); return range(7).map((k) => ymd(addDays(mon, k))); }
const letter = (ds) => DOW[parseYmd(ds).getDay()].charAt(0);

/* ---------- Summary (old, kept for reference: replaced by the Today screen below) ---------- */
function itemBody(it) {
  if (it.note) return it.note;
  const ds = it.ds;
  if (it.kind === 'shift' && it.end) return 'Until ' + fmtTime(it.end) + '.';
  if (it.kind === 'skinNight') {
    const n = nightOf(ds); const sk = skipsAfter(n); const c = nightSteps(ds).length;
    return c ? plural(c, 'step') + ', now that it’s dark.' + (n === 'work' ? ' No actives on a work night.' : '') + (sk.length ? ' In the morning, no ' + listJoin(sk) + '.' : '') : '';
  }
  if (it.kind === 'skinMorning') {
    const w = morningSteps(ds); const sk = w.filter((x) => x.skip); if (!w.length) return '';
    return plural(w.length - sk.length, 'step') + ' before you sleep.' + (sk.length ? ' No ' + listJoin(sk.map((x) => x.short)) + ', after last night’s ' + nightDef(nightOf(ds)).label + '.' : '');
  }
  if (it.kind === 'skinUp') { const u = upSteps(); return u.length === 1 ? u[0].note : plural(u.length, 'step') + '.'; }
  if (it.kind === 'sleep') { const w = dayStart(shift(ds, 1)); const m = (w - it.at) / 6e4; return 'Up at ' + fmtTime(w) + ': ' + dur(m) + ' of sleep' + (m < goalMin() ? ', under your ' + goalMin() / 60 + ' h goal.' : '.'); }
  if (it.kind === 'wake') return it.at > now() && !it.done ? 'Up already? Tap “I’m up” and your day starts now.' : 'Your day starts now.';
  return '';
}
function nowCard(D, st) {
  const n = now();
  if (S.sleeping && n - S.sleeping < 16 * 36e5) {
    return '<section class="card first" aria-label="Now"><div class="kicker" style="color:' + cc('sleep') + '"><span class="kdot"></span>ASLEEP · SINCE ' + esc(fmtTime(new Date(S.sleeping))) + '</div>' +
      '<div class="big">Sleep well.</div><p class="body">Tap when you’re up. It goes in your sleep log.</p><div class="btns">' + btn('up', 'I’m up', '', true) + '</div></section>';
  }
  let stale = '';
  if (S.sleeping) {
    const w = dayStart(D);
    stale = '<section class="card first" aria-label="Sleep log"><div class="kicker" style="color:' + cc('sleep') + '">SLEEP LOG</div><p class="body">Still logging sleep from ' + esc(dShort(dayOf(new Date(S.sleeping))) + ', ' + fmtTime(new Date(S.sleeping))) + '. Forgot to tap?</p>' +
      '<div class="btns">' + (w > S.sleeping ? btn('up', 'Up at ' + fmtTime(w), ' data-at="' + w.getTime() + '"', true) : '') + btn('clearsleep', 'Don’t log it') + '</div></section>';
  }
  const it = st.cur || st.upcoming[0];
  if (!it) {
    return stale + '<section class="card' + (stale ? ' gap' : ' first') + '" aria-label="Now"><div class="kicker" style="color:var(--ink2)">THAT’S THE DAY</div><div class="big">Sleep well.</div>' +
      '<p class="body">Your wake-up brief will be waiting at ' + esc(fmtTime(dayStart(shift(D, 1)))) + '.</p>' + (S.sleeping ? '' : '<div class="btns">' + btn('sleep', 'Going to sleep', '', true) + btn('up', 'I’m up', ' data-next="1"') + '</div>') + '</section>';
  }
  const isNow = it === st.cur;
  const kick = !isNow ? 'NEXT · ' + fmtTime(it.at) + ' · ' + until(it.at).toUpperCase() : it.kind === 'shift' && it.end ? 'ON SHIFT · UNTIL ' + fmtTime(it.end) : 'NOW · ' + fmtTime(it.at);
  const k = ' data-key="' + esc(it.key) + '"';
  let btns = '';
  if (it.kind === 'sleep') btns = btn('sleep', 'Going to sleep', k, true) + btn('push', 'Push 15 min', k) + '<a class="btn" href="#reday">Change time</a>';
  else if (it.kind === 'wake') btns = btn('up', 'I’m up', k, true) + (isNow ? btn('push', 'Push 15 min', k) : btn('sleep', 'Going to sleep'));
  else if (it.kind !== 'shift') btns = btn('done', 'Done', k, true) + btn('push', 'Push 15 min', k) + btn('skip', 'Didn’t do it', k);
  const freeM = !isNow && !S.sleeping ? Math.round((it.at - n) / 6e4) : 0;
  const body = (freeM >= 60 ? 'You’re free until then. ' : '') + itemBody(it);
  return stale + '<section class="card' + (stale ? ' gap' : ' first') + '" aria-label="Now">' +
    '<button type="button" class="nowOpen" data-act="open" data-key="' + esc(it.key) + '" data-k="o-now">' +
    '<span class="kicker" style="color:' + (isNow ? 'var(--tint)' : 'var(--ink2)') + '"><span class="kdot"></span>' + esc(kick) + '</span>' +
    '<span class="big">' + esc(it.title) + '</span>' + (body ? '<span class="body">' + esc(body) + '</span>' : '') +
    '<span class="more">' + esc(openHint(it)) + ic('chev', 'currentColor', 14, 2.6) + '</span></button>' +
    (btns ? '<div class="btns">' + btns + '</div>' : '') + '</section>';
}
function openHint(it) {
  if (it.kind === 'wake') return 'Open your wake-up brief';
  if (SKIN_KINDS[it.kind]) return 'Open your routine';
  if (it.cat === 'food') return 'Log what you eat';
  if (it.list) return 'Open your checklist';
  if (it.kind === 'shift') return 'Shift details';
  if (it.kind === 'sleep') return 'Sleep details';
  return 'Details';
}
function allTodos() {
  const plan = (Array.isArray(P.todos) ? P.todos : []).filter((t) => t && t.title).map((t, i) => ({ key: 'todo|' + (t.id || i), title: t.title, note: t.note || '' }));
  return plan.concat(S.todos.map((t) => ({ key: 'todo|a:' + t.id, title: t.title, note: 'Added on this phone' })));
}
function todoCard() {
  const all = allTodos(); if (!all.length) return '';
  const open = all.filter((t) => !S.done[t.key]); const done = all.filter((t) => S.done[t.key]).slice(-2);
  if (!open.length && !done.length) return '';
  return '<h2>To-dos</h2><ul class="card list checks" aria-label="To-dos">' + open.concat(done).map((t) => checkRow(t.key, !!S.done[t.key], t.title, t.note)).join('') + '</ul>';
}
function pinHead(icon, col, title, right) {
  return '<div class="ch">' + ic(icon, col, 20) + '<span class="t">' + esc(title) + '</span><span class="r">' + esc(right || '') + '</span>' + chev + '</div>';
}
function hm(min) { const h = Math.floor(min / 60), m = Math.round(min % 60); return '<span class="num metric">' + h + '<small> h </small>' + m + '<small> min</small></span>'; }
function sleepPin(D) {
  const ls = lastSleep(); const m = sleepMin(D); const g = goalMin();
  const last7 = range(7).map((k) => sleepMin(shift(D, k - 6)));
  const made = last7.filter((x) => x != null && x >= g).length; const logged = last7.filter((x) => x != null).length;
  const right = S.sleeping ? 'Asleep' : ls ? 'Up ' + fmtTime(new Date(ls.e)) : '';
  return '<a href="#sleep" class="card pin">' + pinHead('sleep', cc('sleep'), 'Sleep', right) +
    '<div class="split"><div><div class="cap">Time asleep</div>' + (m != null ? hm(m) : '<div class="metric soft">Not logged</div>') +
    '<div class="cap">Goal ' + g / 60 + ' h' + (logged ? ' · made it ' + made + ' of ' + logged : '') + '</div></div>' +
    '<div class="mini-chart">' + bars(last7.map((x) => (x == null ? null : x / 60)), { w: 148, h: 64, max: Math.max(9, ...last7.map((x) => (x || 0) / 60)), goal: g / 60, color: cc('sleep'), hi: 6, fixed: true, label: 'Sleep, last 7 days: ' + last7.map((x) => (x == null ? 'not logged' : (x / 60).toFixed(1) + ' hours')).join(', ') }) + '</div></div></a>';
}
function skinStrip(D, days) {
  return '<div class="strip" role="img" aria-label="' + esc('Skin nights: ' + days.map((d) => DOW[parseYmd(d).getDay()] + ' ' + nightDef(nightOf(d)).label + (d === D ? ' (tonight)' : '')).join(', ')) + '">' + days.map((d) => {
    const n = nightOf(d); const nd = nightDef(n); const filled = nd.active || n === 'calm';
    const bg = filled ? (n === 'calm' ? 'rgba(47,158,91,.16)' : 'rgba(214,64,122,.14)') : 'transparent';
    return '<span class="' + (d === D ? 'today' : '') + '" style="background:' + bg + (filled ? ';border-color:transparent' : '') + '"><span class="l">' + letter(d) + '</span><b' + (filled ? '' : ' class="soft"') + '>' + esc(nd.short || nd.label) + '</b></span>';
  }).join('') + '</div>';
}
function skinPin(D) {
  if (!SK() || !nightOf(D)) return '';
  const nd = nightDef(nightOf(D)); const ni = items(D).find((i) => i.kind === 'skinNight');
  return '<a href="#skin" class="card pin">' + pinHead('skin', cc('skin'), 'Skin', ni ? 'Night routine ' + fmtTime(ni.at) : '') +
    '<div class="big">' + esc(nd.label) + ' night' + (isMask(D) ? ' + mask' : '') + '</div><div class="cap">' + esc(skinTip(D)) + '</div>' + skinStrip(D, weekOf(D)) + '</a>';
}
function habitsPin(D) {
  const H = habits(); if (!H.length) return '';
  const done = H.filter((x) => hDone(x, D)).length;
  const nxt = nowState(D).upcoming.find((i) => i.habit);
  return '<a href="#habits" class="card pin">' + pinHead('habits', '#1b1a19', 'Habits', 'Today') +
    '<div class="split"><div class="num metric">' + done + '<small> of ' + H.length + ' done</small></div><div class="segs" role="img" aria-label="' + done + ' of ' + H.length + ' habits done">' +
    H.map((x) => '<span style="background:' + (hDone(x, D) ? '#1b1a19' : '#e4ddd3') + '"></span>').join('') + '</div></div>' +
    (nxt ? '<div class="cap">Next: ' + esc(nxt.title.charAt(0).toLowerCase() + nxt.title.slice(1)) + ' at ' + esc(fmtTime(nxt.at)) + '</div>' : '') + '</a>';
}
function typeStrip(D, days) {
  return '<div class="strip" role="img" aria-label="' + esc(days.map((d) => DOW[parseYmd(d).getDay()] + ' ' + typeShort(d) + (d === D ? ' (today)' : '')).join(', ')) + '">' + days.map((d) => {
    const t = typeOf(d); let st = '';
    if (isWorkT(t)) st = 'background:rgba(209,73,91,.2);border-color:transparent'; else if (isOpenT(t)) st = 'border:1.5px dashed #d1495b'; else if (isProtT(t)) st = 'background:#1b1a19;border-color:transparent;color:#fff';
    const lab = isProtT(t) ? '<b>' + ic(tripOn(d) ? 'plane' : 'shield', '#fff', 16, 2.2) + '<span class="sr">' + esc(typeShort(d)) + '</span></b>' : '<b' + (isWorkT(t) || isOpenT(t) ? '' : ' class="soft"') + '>' + esc(typeShort(d)) + '</b>';
    return '<span class="' + (d === D ? 'today' : '') + (isProtT(t) ? ' inv' : '') + '" style="' + st + '"><span class="l">' + letter(d) + '</span>' + lab + '</span>';
  }).join('') + '</div>';
}
function workPin(D) {
  const wk = weekOf(D); const shifts = wk.filter((d) => isWorkT(typeOf(d))).length;
  const open = wk.filter((d) => d >= D && isOpenT(typeOf(d)));
  return '<a href="#plan" class="card pin">' + pinHead('work', '#d1495b', 'Work and pickups', 'This week') +
    '<div class="num metric">' + shifts + '<small> ' + (shifts === 1 ? 'shift' : 'shifts') + '</small></div>' +
    '<div class="cap">' + (open.length ? 'Open for pickups: ' + esc(listJoin(open.map((d) => DOW[parseYmd(d).getDay()].slice(0, 3)))) : 'No open days left this week') + '</div>' + typeStrip(D, wk) + '</a>';
}
function comingUp(D) {
  const list = bigDays(shift(D, 1), 365).map((b) => {
    const n = between(D, b.ds);
    if (b.trip) return { ds: b.ds, href: '#trips', cat: 'trips', title: b.title + ' · ' + dShort(b.ds), sub: 'In ' + plural(n, 'day') + ' · Protected: no shifts, no pickups' };
    return { ds: b.ds, href: '#plan', cat: 'protected', title: b.title + ' · ' + dShort(b.ds), sub: 'In ' + plural(n, 'day') + ' · No shifts, no pickups' };
  });
  evList().forEach((v) => {
    const n = between(D, v.date);
    if (n >= 1 && n <= 14) list.push({ ds: v.date, href: '#plan', cat: v.e.cat || 'todo', title: (v.e.title || 'Event') + ' · ' + dShort(v.date), sub: (n === 1 ? 'Tomorrow' : 'In ' + plural(n, 'day')) + (v.allDay ? '' : ' · ' + fmtTime(v.at)) });
  });
  list.sort((a, b) => (a.ds < b.ds ? -1 : a.ds > b.ds ? 1 : 0));
  if (!list.length) return '';
  return '<h2>Coming up</h2><div class="stack">' + list.slice(0, 4).map((x) =>
    '<a href="' + x.href + '" class="card rowcard"><span class="tile" style="background:' + cc(x.cat) + '">' + ic(ci(x.cat), '#fff', 22) + '</span>' +
    '<span class="grow"><span class="nm strong">' + esc(x.title) + '</span><span class="nt">' + esc(x.sub) + '</span></span>' + chev + '</a>').join('') + '</div>';
}

/* ---------- wake-up brief: what Luma flagged, what's due, how the day goes ---------- */
const lc = (s) => (s && !/^[A-Z]{2}/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const factList = (facts, label) => (facts.length ? '<ul class="card list"' + (label ? ' aria-label="' + esc(label) + '"' : '') + '>' + facts.map((f) => '<li><span class="dot" style="background:' + cc(f[0]) + '"></span><span class="grow">' + esc(f[1]) + '</span></li>').join('') + '</ul>' : '');
const linkCard = (href, icon, cat, title, sub) => '<a href="' + href + '" class="card rowcard"><span class="tile sm" style="background:' + cc(cat) + '">' + ic(icon, '#fff', 18, 2) + '</span><span class="grow"><span class="nm strong">' + esc(title) + '</span>' + (sub ? '<span class="nt">' + esc(sub) + '</span>' : '') + '</span>' + chev + '</a>';
function greet(d) { const h = d.getHours(); return h >= 4 && h < 12 ? 'Good morning' : h >= 12 && h < 17 ? 'Good afternoon' : 'Good evening'; }
function briefFor(ds) {
  const b = P.brief;
  if (!b || typeof b !== 'object' || b.for !== ds) return null;
  const list = (Array.isArray(b.items) ? b.items : []).filter((x) => x && typeof x === 'object' && typeof x.title === 'string' && x.title.trim()).slice(0, 12);
  const w = typeof b.written === 'string' && !isNaN(Date.parse(b.written)) ? new Date(Date.parse(b.written)) : null;
  return { from: typeof b.from === 'string' && b.from.trim() ? b.from.trim() : 'Luma', note: typeof b.note === 'string' ? b.note.trim() : '', items: list, when: w };
}
function dueSoon(D) {
  const n = now();
  return evList().filter((v) => isDue(v.e) && v.date >= D && between(D, v.date) <= 7 && (v.allDay || v.at > n))
    .map((v) => findItem((v.allDay ? v.date : dayOf(v.at)) + '|' + v.id)).filter((it) => it && !it.done).slice(0, 4);
}
const dueWhen = (it) => (it.allDay ? dName(it.ds) : dName(ymd(it.at)) + ', ' + fmtTime(it.at));
function dayFacts(ds) {
  const its = items(ds); const t = typeOf(ds); const out = [];
  const sh = its.find((i) => i.kind === 'shift');
  const before = (i) => !i.event && (!sh || i.at <= sh.at);
  const ready = its.find((i) => i.list && before(i)); const leave = its.find((i) => /^leave\b/i.test(i.base) && before(i));
  if (sh) out.push(['work', 'Shift ' + fmtTime(sh.at) + (sh.end ? ' to ' + fmtTime(sh.end) : '') + '.' + (ready || leave ? ' ' + cap([ready ? 'get ready at ' + fmtTime(ready.at) : '', leave ? 'leave by ' + fmtTime(leave.at) : ''].filter(Boolean).join(', ')) + '.' : '')]);
  else if (isProtT(t)) out.push(['protected', dayTitle(ds) + ': no shifts, no pickups.']);
  else if (isOpenT(t)) out.push(['work', 'No shift. Open if you want to pick one up.']);
  else { const f = its.find((i) => i.kind === 'free'); out.push(['social', 'Day off.' + (f ? ' Free night from ' + fmtTime(f.at) + '.' : '')]); }
  const food = its.filter((i) => i.cat === 'food' && !i.event);
  if (food.length) out.push(['food', cap(listJoin(food.map((i) => lc(i.base) + ' at ' + fmtTime(i.at)))) + '.']);
  const n = nightOf(ds);
  if (n) {
    const ni = its.find((i) => i.kind === 'skinNight'); const w = skipsAfter(n);
    out.push(['skin', 'Skin tonight: ' + (n === 'work' ? 'your night routine, no actives on a work night' : nightDef(n).label + (isMask(ds) ? ' + mask' : '')) + (ni ? ', at ' + fmtTime(ni.at) : '') + '.' + (w.length ? ' In the morning, no ' + listJoin(w) + '.' : '')]);
  }
  if (ds === today()) {
    const m = sleepMin(ds); const g = goalMin();
    if (S.sleeping) out.push(['sleep', 'Still logging your sleep from ' + fmtTime(new Date(S.sleeping)) + '.']);
    else out.push(['sleep', m == null ? 'Last night’s sleep isn’t logged.' : 'You slept ' + dur(m) + (m < g ? ', under your ' + g / 60 + ' h goal.' : '. Goal met.')]);
  }
  its.filter((i) => i.event && !i.due).slice(0, 3).forEach((i) => out.push([i.cat, i.title + (i.allDay ? ', all day.' : ' at ' + fmtTime(i.at) + '.')]));
  return out;
}
function briefBody(ds, hx, inSheet) {
  const b = briefFor(ds); const isToday = ds === today();
  const H = (t) => '<' + hx + ' class="sh">' + esc(t) + '</' + hx + '>';
  let h = '';
  if (b && b.note) h += '<section class="card"><div class="kicker" style="color:' + cc('email') + '">' + ic('chat', cc('email'), 16, 2.2) + esc(('From ' + b.from + (b.when ? ' · ' + fmtTime(b.when) : '')).toUpperCase()) + '</div><p class="body ink">' + esc(b.note) + '</p></section>';
  h += H('Important');
  if (b && b.items.length) {
    h += '<ul class="card list" aria-label="Important">' + b.items.map((x) => {
      const c = CAT[x.cat] ? x.cat : 'note';
      const sub = [typeof x.from === 'string' ? x.from.trim() : '', typeof x.note === 'string' ? x.note.trim() : ''].filter(Boolean).join(' · ');
      return '<li><span class="tile sm" style="background:' + cc(c) + '">' + ic(ci(c), '#fff', 18, 2) + '</span><span class="grow"><span class="nm">' + esc(x.title) + '</span>' + (sub ? '<span class="nt">' + esc(sub) + '</span>' : '') + '</span></li>';
    }).join('') + '</ul>';
  } else {
    h += '<section class="card"><p class="body tight">' + esc(!isToday ? 'The brief for ' + dShort(ds) + ' comes that day.' : b ? 'Nothing important from ' + b.from + ' today.' : 'Nothing from Luma yet today. Emails, assignments and reminders she flags show up here.') + '</p></section>';
  }
  const due = isToday ? dueSoon(ds) : [];
  if (due.length) h += H('Due soon') + '<ul class="card list" aria-label="Due soon">' + due.map((it) => row(it, dueWhen(it), inSheet)).join('') + '</ul>';
  h += H(isToday ? 'Your day' : dLong(ds)) + factList(dayFacts(ds), 'Your day');
  return h;
}
function briefPin(D) {
  const b = briefFor(D); const due = dueSoon(D);
  if (!b && !due.length) return '';
  const names = (b ? b.items.map((x) => x.title) : []).concat(due.map((i) => i.title)); const n = names.length;
  return '<a href="#brief" class="card pin">' + pinHead('mail', cc('email'), 'Wake-up brief', b && b.when ? b.from + ' · ' + fmtTime(b.when) : '') +
    '<div class="big">' + esc(n ? plural(n, 'thing') + ' to know' : 'Nothing urgent today') + '</div>' +
    (n ? '<div class="cap">' + esc(names.slice(0, 2).join(' · ') + (n > 2 ? ' · ' + (n - 2) + ' more' : '')) + '</div>' : '') + '</a>';
}
function scrBrief() {
  const D = today(); const b = briefFor(D);
  return head('Wake-up brief', { back: true, sub: b && b.when ? 'From ' + b.from + ', ' + fmtTime(b.when) : dayLine(D) }) + '<div class="sheetBody first">' + briefBody(D, 'h2') + '</div>';
}

/* ---------- food: log what you eat ---------- */
function mealForm(key, ds, dk, q, id) {
  return '<form class="card mealForm" data-form="meal" data-key="' + esc(key) + '" data-d="' + esc(ds) + '" autocomplete="off">' +
    '<label class="q" for="' + id + '">' + esc(q) + '</label>' +
    '<textarea id="' + id + '" data-k="' + esc(dk) + '" rows="3" maxlength="300" autocapitalize="sentences" placeholder="' + (q === 'Anything else?' ? 'A drink, dessert, seconds' : 'Chicken, rice and a salad') + '">' + esc(T.drafts[dk] || '') + '</textarea>' +
    '<button type="submit" class="btn primary">Log it</button><p class="nt" data-msg></p></form>';
}
function mealRow(m) {
  return '<li><span class="grow"><span class="nm">' + esc(m.text) + '</span><span class="nt">' + esc(fmtTime(new Date(m.at)) + (m.title ? ' · ' + m.title : '')) + '</span></span>' +
    '<button type="button" class="mini" data-act="unmeal" data-id="' + esc(m.id) + '" aria-label="' + esc('Remove ' + m.text) + '">Remove</button></li>';
}
function mealPart(it) {
  const mine = S.meals.filter((m) => m.key === it.key);
  return (mine.length ? '<ul class="card list" aria-label="Logged">' + mine.map(mealRow).join('') + '</ul>' : '') +
    mealForm(it.key, it.ds, 'm-' + it.key, mine.length ? 'Anything else?' : 'What did you eat?', 'mealIn');
}
function logMeal(ds, key, text) {
  const it = key ? findItem(key) : null;
  const m = { id: uid(), ds, key: it ? it.key : '', at: now().getTime(), text, title: it ? it.base : '' };
  S.meals.push(m); if (S.meals.length > 400) S.meals = S.meals.slice(-400);
  if (it) { S.done[it.key] = S.done[it.key] > 0 ? S.done[it.key] : Date.now(); if (it.habit) S.done[it.ds + '|h:' + it.habit] = S.done[it.ds + '|h:' + it.habit] || Date.now(); }
  queue('meal', { id: m.id, day: ds, meal: m.title || 'Food', text, at: new Date(m.at).toISOString() });
}
/* ---------- Dec 11, Angel: food and weight that give something back, not just hold info ---------- */
function weekRecap(D) {
  const days = range(7).map((k) => shift(D, -k));
  let planned = 0, onTime = 0, late = 0, skipped = 0, missed = 0;
  days.forEach((d) => items(d).filter((i) => i.cat === 'food' && !i.event).forEach((it) => {
    if (d === D && it.at > now()) return;   // not due yet
    planned++; const v = S.done[it.key] || (it.habit ? S.done[d + '|h:' + it.habit] : 0);
    if (v === -1) skipped++; else if (v) { if (typeof v === 'number' && v > 1 && v - it.at.getTime() > 90 * 6e4) late++; else onTime++; } else missed++;
  }));
  const logged = S.meals.filter((m) => days.includes(m.ds)).length;
  const quiet = days.filter((d) => d !== D && !S.meals.some((m) => m.ds === d)).length;
  let read = '';
  if (!planned && !logged) read = 'Nothing to go on yet. Log a meal or two and this fills in.';
  else if (missed + skipped > planned / 2) read = 'More than half your meals got skipped or missed this week. Your big meal before work is the one to protect.';
  else if (late > onTime) read = 'You’re eating, just late. Pushing meals back stacks up, so try eating when the app says.';
  else if (quiet >= 3) read = 'Meals are mostly on track, but ' + quiet + ' days have nothing logged, so there’s not much to judge.';
  else read = 'Solid week. Meals mostly on time and logged.';
  return '<section class="card" aria-label="This week"><div class="kicker" style="color:' + cc('food') + '"><span class="kdot"></span>THIS WEEK</div>' +
    '<div class="wkstats"><span><b class="num">' + logged + '</b>logged</span><span><b class="num">' + onTime + '</b>on time</span><span><b class="num">' + late + '</b>late</span><span><b class="num">' + (missed + skipped) + '</b>missed</span></div>' +
    '<p class="body ink">' + esc(read) + '</p></section>';
}
function weightLine(pts) {   // a small trend line, last 30 days
  if (pts.length < 2) return '';
  const w = 320, h = 70, lo = Math.min(...pts.map((p) => p.lb)) - 1, hi = Math.max(...pts.map((p) => p.lb)) + 1;
  const t0 = parseYmd(pts[0].ds).getTime(), t1 = Math.max(t0 + 864e5, parseYmd(pts[pts.length - 1].ds).getTime());
  const xy = pts.map((p) => [((parseYmd(p.ds).getTime() - t0) / (t1 - t0)) * (w - 8) + 4, h - 6 - ((p.lb - lo) / (hi - lo)) * (h - 12)]);
  const d = xy.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join(' ');
  const last = xy[xy.length - 1];
  return '<svg class="wline" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="Weight, last 30 days"><path d="' + d + '" fill="none" stroke="' + cc('food') + '" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<circle cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="4.5" fill="' + cc('food') + '"/></svg>';
}
function stepsCard(D) {   // his daily steps (Dec 11: he wants daily feedback on meals and steps)
  const L = (S.steps || []); const byDay = {}; L.forEach((p) => { byDay[p.ds] = p.n; });
  const days = range(7).map((k) => shift(D, k - 6)); const vals = days.map((d) => byDay[d]);
  const got = vals.filter((v) => v != null); const avg = got.length ? Math.round(got.reduce((a, b) => a + b, 0) / got.length) : null;
  const goal = P && +P.stepsGoal > 0 ? +P.stepsGoal : null; const t = byDay[D];
  const max = Math.max(goal || 0, ...got, 1);
  const bars = '<div class="sbars" role="img" aria-label="Steps, last 7 days">' + days.map((d, i) => {
    const v = vals[i]; const hgt = v == null ? 0 : Math.max(4, Math.round(v / max * 64));
    return '<span class="sbar' + (d === D ? ' now' : '') + '"><i style="height:' + hgt + 'px' + (goal && v >= goal ? ';background:' + cc('food') : '') + '"></i><b>' + esc(DOW[parseYmd(d).getDay()].charAt(0)) + '</b></span>';
  }).join('') + '</div>';
  const fmt = (n) => Math.round(n).toLocaleString('en-US');
  let read = 'Log today’s steps and I’ll show you your week. Luma looks at them with your meals.';
  if (t != null && goal) read = t >= goal ? 'You hit your ' + fmt(goal) + ' today.' : fmt(goal - t) + ' to go for your ' + fmt(goal) + ' today.';
  else if (t != null && avg != null && got.length > 1) read = t >= avg ? 'Above your 7-day average of ' + fmt(avg) + '.' : 'Under your 7-day average of ' + fmt(avg) + '. A walk on your break would close it.';
  else if (t != null) read = 'Logged. A few more days and you’ll see your week here.';
  return '<section class="card" aria-label="Steps"><div class="ch2"><span class="t">Steps</span><span class="r">' + (avg != null ? 'Avg ' + esc(fmt(avg)) : '') + '</span></div>' +
    (t != null ? '<div class="num metric">' + esc(fmt(t)) + '<small> today</small></div>' : '') + bars +
    '<p class="body ink">' + esc(read) + '</p>' +
    '<form class="wform" data-form="steps" autocomplete="off"><label class="sr" for="sIn">Today’s steps</label><input id="sIn" type="number" inputmode="numeric" step="1" min="0" max="100000" placeholder="Steps from your Health app" data-k="s-in"><button type="submit" class="btn primary">Log</button></form>' +
    '<p class="nt" data-msg></p></section>';
}
function weightCard(D) {
  const W = (S.weights || []).slice().sort((a, b) => (a.ds < b.ds ? -1 : 1));
  const last = W[W.length - 1];
  const wk = W.filter((p) => p.ds <= shift(D, -6)).pop();
  const month = W.filter((p) => p.ds > shift(D, -30));
  let read = 'Log your weight and I’ll show you the trend.';
  if (last && wk && last !== wk) {
    const ch = Math.round((last.lb - wk.lb) * 10) / 10;
    read = ch < -2.5 ? 'Down ' + -ch + ' lb in a week. That’s fast, so make sure you’re still eating your meals.' :
      ch < 0 ? 'Down ' + -ch + ' lb from a week ago. That’s the right direction, keep it steady.' :
      ch === 0 ? 'Same as a week ago. Weight jumps around day to day, so watch the line, not one number.' :
      'Up ' + ch + ' lb from a week ago. One week isn’t a trend. Check your week above for skipped or late meals.';
  } else if (last) read = 'Logged. Weigh in again in a few days and I can show you which way it’s going.';
  return '<section class="card" aria-label="Weight"><div class="ch2"><span class="t">Weight</span><span class="r">' + (last ? esc(dShort(last.ds)) : '') + '</span></div>' +
    (last ? '<div class="num metric">' + esc(String(last.lb)) + '<small> lb</small></div>' : '') + weightLine(month) +
    '<p class="body ink">' + esc(read) + '</p>' +
    '<form class="wform" data-form="weight" autocomplete="off"><label class="sr" for="wIn">Today’s weight in pounds</label><input id="wIn" type="number" inputmode="decimal" step="0.1" min="60" max="700" placeholder="Today’s weight" data-k="w-in"><button type="submit" class="btn primary">Log</button></form>' +
    '<p class="nt" data-msg></p></section>';
}
function lumaFood(D) {   // Luma's daily take on his meals and steps (his call, Dec 11), from the plan file's foodReview
  const r = P.foodReview && typeof P.foodReview === 'object' ? P.foodReview : null;
  const txt = r && typeof r.text === 'string' ? r.text.trim().slice(0, 1200) : '';
  const tips = r && Array.isArray(r.tips) ? r.tips.filter((x) => typeof x === 'string' && x.trim()).slice(0, 5) : [];
  if (!txt && !tips.length) return '<section class="card" aria-label="Luma’s take"><div class="kicker" style="color:' + cc('note') + '"><span class="kdot"></span>LUMA’S TAKE</div><p class="body">Luma goes over your meals and steps every day. Her first take shows up here.</p></section>';
  const rd = typeof r.day === 'string' && parseYmd(r.day) ? r.day : (r.updated && !isNaN(new Date(r.updated)) ? ymd(new Date(r.updated)) : '');
  const when = !rd ? '' : rd === D ? 'Today' : rd === shift(D, -1) ? 'Yesterday' : dShort(rd);
  return '<section class="card" aria-label="Luma’s take"><div class="kicker" style="color:' + cc('social') + '"><span class="kdot"></span>LUMA’S TAKE' + (when ? ' · ' + esc(when.toUpperCase()) : '') + '</div>' +
    (txt ? '<p class="body ink">' + esc(txt) + '</p>' : '') +
    (tips.length ? '<ul class="tips">' + tips.map((t) => '<li>' + esc(t.trim().slice(0, 200)) + '</li>').join('') + '</ul>' : '') + '</section>';
}
function scrFood() {
  const D = today(); const fs = items(D).filter((i) => i.cat === 'food');
  let h = head('Food and steps', { back: true, sub: 'Log your meals and steps. Luma gives you feedback every day.' }) + '<div class="sheetBody first">';
  h += lumaFood(D) + stepsCard(D) + weekRecap(D) + weightCard(D);
  if (fs.length) {
    h += '<ul class="card list" aria-label="Today">' + fs.map((it) => {
      const ms = S.meals.filter((m) => m.key === it.key);
      return '<li class="tap"><button type="button" class="rowbtn" data-act="open" data-key="' + esc(it.key) + '" data-k="o-' + esc(it.key) + '"><span class="dot" style="background:' + cc('food') + '"></span>' +
        '<span class="grow"><span class="nm">' + esc(it.title) + '</span><span class="nt">' + esc(ms.length ? ms.map((m) => m.text).join(' · ') : it.done ? 'Done, nothing logged' : 'Not logged yet') + '</span></span>' +
        '<span class="time num">' + esc(fmtTime(it.at)) + '</span>' + chev + '</button></li>';
    }).join('') + '</ul>';
  }
  const extra = S.meals.filter((m) => !m.key && m.ds === D);
  if (extra.length) h += '<ul class="card list" aria-label="Also today">' + extra.map(mealRow).join('') + '</ul>';
  h += mealForm('', D, 'm-free', 'Ate something else?', 'mealFree');
  const past = range(7).map((k) => shift(D, -1 - k)).map((d) => ({ d, ms: S.meals.filter((m) => m.ds === d) })).filter((x) => x.ms.length);
  if (past.length) h += '<h2 class="sh">Earlier</h2>' + past.map((x) => '<ul class="card list" aria-label="' + esc(dLong(x.d)) + '"><li class="dayhd">' + esc(dLong(x.d)) + '</li>' + x.ms.map(mealRow).join('') + '</ul>').join('');
  return h + '<p class="foot">' + esc(syncLine('meals')) + '</p></div>';
}

/* ---------- tap a step: the sheet ---------- */
function sheetHtml() {
  if (!T.sheet) return '';
  const it = findItem(T.sheet.key);
  if (!it) { T.sheet = null; return ''; }
  return '<div class="scrim" data-act="close"></div><section class="panel' + (T.sheetNew ? ' rise' : '') + '" role="dialog" aria-modal="true" aria-labelledby="sheetTitle">' +
    '<div class="sheetTop"><span class="grab" aria-hidden="true"></span><button type="button" class="link" data-act="close" data-k="sheet-close">Close</button></div>' + sheetFor(it) + '</section>';
}
function sheetFor(it) {
  const D = today(); const live = it.ds === D; const k = ' data-key="' + esc(it.key) + '"';
  const kick = (it.ds !== D ? dName(it.ds) + ' · ' : '') + (it.allDay ? 'All day' : fmtTime(it.at) + (it.end ? ' to ' + fmtTime(it.end) : ''));
  let title = it.base, body = '', lead = '', main = '', btns = '', foot = '', after = '', undo = false;
  if (it.kind === 'wake') {
    title = greet(it.at); body = dayLine(it.ds);
    main = briefBody(it.ds, 'h3', true);
    if (live && !it.done) lead = '<div class="btns">' + btn('up', 'I’m up', k + ' data-stay="1"', true) + '</div>';   // tap it and keep reading
  } else if (SKIN_KINDS[it.kind]) {
    const list = SKIN_KINDS[it.kind]; const steps = stepsFor(list, it.ds);
    body = (list === 'night' && nightOf(it.ds) ? cap(nl(nightDef(nightOf(it.ds)).label)) + ' night' + (isMask(it.ds) ? ' + mask' : '') + '. ' : '') + itemBody(it);
    main = '<section class="card">' + (steps.length ? skinList(it.ds, list, steps).replace('class="checks"', 'class="checks flush"') : '<p class="body tight">Your steps show up here once Luma puts your routine in the plan.</p>') + '</section>' +
      (SK() ? linkCard('#skin', 'skin', 'skin', 'Your whole routine', 'Every night, this week, and a calm night if your skin’s irritated') : '');
    if (!steps.length) { undo = true; if (live && !it.done) btns = btn('done', 'Done', k, true) + btn('push', 'Push 15 min', k) + btn('skip', 'Didn’t do it', k); }
  } else if (it.cat === 'food') {
    body = it.note;
    main = mealPart(it); foot = syncLine('meals');
    if (live && !it.done) btns = btn('done', 'Just check it off', k) + btn('push', 'Push 15 min', k);
    undo = true;
  } else if (it.list) {
    const all = !!S.done[it.key]; const its = items(it.ds);
    const leave = its.find((i) => /^leave\b/i.test(i.base) && i.at > it.at); const sh = its.find((i) => i.kind === 'shift' && i.at > it.at);
    body = it.note || [leave ? 'Leave by ' + fmtTime(leave.at) + '.' : '', sh ? 'Shift at ' + fmtTime(sh.at) + '.' : ''].filter(Boolean).join(' ');
    main = '<section class="card"><ul class="checks flush">' + it.list.map((x, i) => { const lk = it.key + '|li:' + i; return checkRow(lk, all || !!S.done[lk], x, '', ' data-step="' + esc(it.key) + '"'); }).join('') + '</ul></section>';
    if (live && !it.done) btns = btn('push', 'Push 15 min', k);
  } else if (it.kind === 'shift') {
    const its = items(it.ds); const facts = [];
    const ready = its.find((i) => i.list && !i.event && i.at <= it.at); const leave = its.find((i) => /^leave\b/i.test(i.base) && !i.event && i.at <= it.at);
    if (it.end) facts.push(['work', fmtTime(it.at) + ' to ' + fmtTime(it.end) + ': ' + dur((it.end - it.at) / 6e4) + '.']);
    if (ready || leave) facts.push(['work', cap(listJoin([ready ? 'get ready at ' + fmtTime(ready.at) : '', leave ? 'leave by ' + fmtTime(leave.at) : ''].filter(Boolean))) + '.']);
    its.filter((i) => i.cat === 'food' && i.at >= it.at && (!it.end || i.at < it.end)).forEach((i) => facts.push(['food', i.base + ' at ' + fmtTime(i.at) + '.']));
    const sl = its.find((i) => i.kind === 'sleep'); if (sl) { const w = dayStart(shift(it.ds, 1)); facts.push(['sleep', 'Sleep at ' + fmtTime(sl.at) + ', up at ' + fmtTime(w) + ': ' + dur((w - sl.at) / 6e4) + '.']); }
    body = it.note; main = factList(facts, 'Shift');
  } else if (it.kind === 'sleep') {
    body = itemBody(it);
    if (live && !it.done && !S.sleeping) btns = btn('sleep', 'Going to sleep', k, true) + btn('push', 'Push 15 min', k) + '<a class="btn" href="#reday">Change time</a>';
    after = linkCard('#sleep', 'sleep', 'sleep', 'Your sleep log', 'The last 14 days, and add a night you missed');
  } else {
    body = itemBody(it);
    if (it.kind === 'free') after = linkCard('#tell', 'chat', 'social', 'Making plans?', 'Tell ANGEL and it checks them against your shifts.');
    if (live && !it.done) btns = btn('done', 'Done', k, true) + btn('push', 'Push 15 min', k) + btn('skip', 'Didn’t do it', k);
    undo = true;
  }
  if (it.done && undo) btns = btn('undone', 'Mark as not done', k);
  const col = cc(it.cat);
  return '<div class="kicker" style="color:' + col + '"><span class="kdot"></span>' + esc(kick.toUpperCase()) + '</div>' +
    '<h2 id="sheetTitle" class="sheetH" tabindex="-1">' + esc(title) + '</h2>' + (body ? '<p class="body">' + esc(body) + '</p>' : '') +
    (it.done && it.kind !== 'wake' ? '<p class="status">' + ic('check', '#3f9d63', 18, 2.8) + (S.done[it.key] === -1 ? 'Skipped' : 'Done') + '</p>' : '') +
    '<div class="sheetBody">' + lead + main + (btns ? '<div class="btns">' + btns + '</div>' : '') + (foot ? '<p class="foot">' + esc(foot) + '</p>' : '') + after + '</div>';
}
function closeSheet() { if (!T.sheet) return; T.refocus = T.sheetFrom; T.sheet = null; T.sheetFrom = null; T.sheetNew = false; }

/* ---------- free time and "Change my day" ---------- */
// Dec 11, Angel: "real gaps like that" — the time between things, shown as free time. A step without an end takes
// about 15 minutes; nothing's free while he's on shift or asleep.
function withFree(list, from) {
  const out = []; let busy = from == null ? null : from;
  list.forEach((i) => {
    if (i.allDay) { out.push(i); return; }
    if (busy != null && !i.done && i.at.getTime() > busy) { const g = Math.round((i.at.getTime() - busy) / 6e4); if (g >= 60) out.push({ free: true, from: busy, to: i.at.getTime(), min: g }); }
    out.push(i);
    const till = i.kind === 'sleep' ? Infinity : i.end ? i.end.getTime() : i.at.getTime() + 15 * 6e4;
    busy = busy == null ? till : Math.max(busy, till);
  });
  return out;
}
function freeRow(x) { return '<li class="free"><span class="dot ring"></span><span class="grow">Free time<span class="nt">' + esc(fmtTime(new Date(x.from)) + ' to ' + fmtTime(new Date(x.to))) + '</span></span><span class="time num">' + esc(dur(x.min)) + '</span></li>'; }
function whenAbs(ms) { const d = new Date(ms); const n = now(); const k = dayDiff(n, d); return fmtTime(d) + (k === 0 ? ' today' : k === 1 ? ' tomorrow' : k === -1 ? ' yesterday' : ' ' + DOW[d.getDay()]); }
function redayNear(D) { return [shift(D, -1), D, shift(D, 1)].filter((d) => redayOf(d)); }
function redayText(D) {
  const parts = [];
  redayNear(D).forEach((d) => { const r = redayOf(d); if (r.sleep) parts.push({ t: r.sleep, s: 'sleep at ' + whenAbs(r.sleep) }); if (r.up) parts.push({ t: r.up, s: 'up at ' + whenAbs(r.up) }); });
  parts.sort((a, b) => a.t - b.t);
  return cap(listJoin(parts.map((p) => p.s)));
}
function redayCard(D) {
  const on = redayNear(D).length;
  return linkCard('#reday', 'sleep', 'sleep', on ? 'Your day’s changed' : 'Change my day', on ? redayText(D) + '. Tap to change it again.' : 'Sleeping or getting up at another time? Your day moves around work.');
}
const hhIn = (d) => (d ? pad(d.getHours()) + ':' + pad(d.getMinutes()) : '');
function scrReday() {
  const D = today(); const n = now();
  const started = n >= dayStart(D);
  const sl = items(started ? D : shift(D, -1)).find((i) => i.kind === 'sleep');
  const up = dayStart(started ? shift(D, 1) : D);
  const sv = sl && sl.at > new Date(n.getTime() - 36e5) ? hhIn(sl.at) : '', uv = hhIn(up);
  let h = head('Change my day', { back: true, sub: 'Tell me when you’re sleeping and getting up. Work, feeding your dog and other fixed things stay put, and the rest moves around them.' }) + '<div class="sheetBody first">';
  h += '<form class="card sleepForm" data-form="reday" autocomplete="off"><div class="two">' +
    '<label>Going to sleep<input type="time" name="s" value="' + esc(sv) + '" data-was="' + esc(sv) + '" data-k="rd-s"></label>' +
    '<label>Getting up<input type="time" name="u" value="' + esc(uv) + '" data-was="' + esc(uv) + '" data-k="rd-u"></label></div>' +
    '<button type="submit" class="btn primary">Rebuild my day</button><p class="nt" data-msg>' + esc(T.redayMsg || '') + '</p></form>';
  T.redayMsg = '';
  const near = redayNear(D);
  if (near.length) h += '<section class="card"><p class="body tight">' + esc(redayText(D) + '.') + '</p><div class="btns">' + btn('unreday', 'Back to my usual routine') + '</div></section>';
  const dropped = [D, shift(D, 1)].map((d) => memo['dr' + d] || []).reduce((a, b) => a.concat(b), []);
  // the rest of today, then the next day from when he's up
  const show = (ds, label, from) => {
    const its = items(ds).filter((i) => !i.allDay && (from == null || (i.end || i.at).getTime() >= from));
    if (!its.length) return '';
    return '<h2>' + esc(label) + '</h2><section class="card"><ul class="tl">' + withFree(its).map((i) => i.free
      ? '<li class="free"><span class="num tt">' + esc(fmtTime(new Date(i.from))) + '</span><span class="dot ring"></span><span class="grow">Free time<span class="nt">' + esc(dur(i.min)) + ', until ' + esc(fmtTime(new Date(i.to))) + '</span></span></li>'
      : '<li class="' + (i.done ? 'done' : '') + '"><span class="num tt">' + esc(fmtTime(i.at)) + '</span><span class="dot" style="background:' + cc(i.cat) + '"></span><span class="grow">' + esc(i.title) + (i.kind === 'shift' && i.end ? '<span class="nt">Until ' + esc(fmtTime(i.end)) + '</span>' : '') + '</span></li>').join('') + '</ul></section>';
  };
  h += show(D, 'Rest of today', n.getTime());
  const nx = shift(D, 1);
  h += show(nx, 'When you’re up at ' + fmtTime(dayStart(nx)) + ', ' + DOW[dayStart(nx).getDay()], null);
  if (dropped.length) h += '<p class="body small">Off the plan this time, since you’ll be asleep or there’s no room: ' + esc(listJoin(dropped)) + '.</p>';
  return h + '</div>';
}

/* ---------- Plan ---------- */
function scrPlan() {
  const D = today(); const days = weekOf(D).concat(weekOf(shift(D, 7)));
  const sel = T.sel && days.includes(T.sel) ? T.sel : D;
  const a = parseYmd(days[0]), b = parseYmd(days[13]);
  const month = a.getMonth() === b.getMonth() ? MONTHS[a.getMonth()] : MON[a.getMonth()] + ' – ' + MON[b.getMonth()];
  let h = head('Plan', { add: true, sub: 'Built around your shifts' });
  h += '<section class="card first plancal" aria-label="Next two weeks"><div class="ch2"><span class="t">' + esc(month) + '</span><span class="r">' + esc(MON[a.getMonth()] + ' ' + a.getDate() + ' – ' + (a.getMonth() === b.getMonth() ? '' : MON[b.getMonth()] + ' ') + b.getDate()) + '</span></div>' +
    '<div class="grid7 wk" aria-hidden="true">' + ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((x) => '<span>' + x + '</span>').join('') + '</div><div class="grid7 days">' +
    days.map((d) => {
      const t = typeOf(d); let mk = '';
      if (tripOn(d)) mk = ic('plane', cc('trips'), 12, 2.2); else if (isProtT(t)) mk = '<svg width="11" height="11" viewBox="0 0 24 24" fill="#1b1a19" aria-hidden="true"><path d="' + 'M12 2l8 3.4v6.1c0 5-3.4 9-8 10.5-4.6-1.5-8-5.5-8-10.5V5.4z' + '"/></svg>';
      else if (isWorkT(t)) mk = '<span class="mdot"></span>'; else if (isOpenT(t)) mk = '<span class="mring"></span>';
      const cls = 'day' + (d === D ? ' today' : '') + (d < D ? ' past' : '');
      return '<button type="button" class="' + cls + '" data-act="pick" data-d="' + d + '" aria-pressed="' + (d === sel) + '" aria-label="' + esc(dLong(d) + ', ' + typeShort(d) + (d === D ? ', today' : '')) + '"><span class="n">' + parseYmd(d).getDate() + '</span><span class="mk">' + mk + '</span></button>';
    }).join('') + '</div></section>' +
    '<div class="legend" aria-hidden="true"><span><span class="mdot"></span>Work</span><span><span class="mring"></span>Open for pickups</span><span>' + '<svg width="11" height="11" viewBox="0 0 24 24" fill="#1b1a19"><path d="M12 2l8 3.4v6.1c0 5-3.4 9-8 10.5-4.6-1.5-8-5.5-8-10.5V5.4z"/></svg>' + 'Protected</span></div>';
  h += dayCard(sel);
  const open = openDays(D, 14); const big = bigDays(D, 30);
  h += '<h2>Open for pickups</h2><section class="card"><p class="body tight">' + (open.length ? esc(listJoin(open.map(dShort))) + '. Tell ANGEL when you pick one up.' : 'Nothing open in the next two weeks.') + '</p></section>';
  if (big.length) h += '<h2>Protected</h2><ul class="card list">' + big.slice(0, 4).map((x) => '<li><span class="dot" style="background:' + (x.trip ? cc('trips') : '#1b1a19') + '"></span><span class="grow">' + esc(x.title) + '</span><span class="time">' + esc(dShort(x.ds)) + '</span></li>').join('') + '</ul>';
  return h;
}
function dayCard(ds) {
  const t = typeOf(ds); const td = tdef(t); const its = items(ds); const o = override(ds);
  let chipSt = 'background:#efe9e1;color:#4a4540';
  if (isWorkT(t)) chipSt = 'background:rgba(209,73,91,.2);color:#b8324a'; else if (isOpenT(t)) chipSt = 'background:rgba(209,73,91,.1);color:#b8324a'; else if (isProtT(t)) chipSt = 'background:#1b1a19;color:#fff';
  const rule = (o && o.rule) || td.rule || '';
  return '<section class="card gap" aria-live="polite"><div class="ch2"><h2 class="in">' + esc(dLong(ds)) + '</h2><span class="chip-s" style="' + chipSt + '">' + esc(dayTitle(ds)) + '</span></div>' +
    (rule ? '<p class="body">' + esc(rule) + '</p>' : '') +
    (its.length ? '<ul class="tl">' + its.filter((i) => i.allDay).concat(withFree(its.filter((i) => !i.allDay))).map((i) => i.free ? '<li class="free"><span class="num tt">' + esc(fmtTime(new Date(i.from))) + '</span><span class="dot ring"></span><span class="grow">Free time<span class="nt">' + esc(dur(i.min)) + ', until ' + esc(fmtTime(new Date(i.to))) + '</span></span></li>' : '<li class="tap' + (i.done ? ' done' : '') + '"><button type="button" class="rowbtn tlb" data-act="open" data-key="' + esc(i.key) + '" data-k="o-' + esc(i.key) + '">' +
      '<span class="num tt">' + esc(i.allDay ? 'All day' : fmtTime(i.at)) + '</span><span class="dot" style="background:' + cc(i.cat) + '"></span><span class="grow">' + esc(i.title) +
      (i.kind === 'shift' && i.end ? '<span class="nt">Until ' + esc(fmtTime(i.end)) + '</span>' : '') + (i.mine ? ' <span class="mine">added</span>' : '') + '</span>' + (i.done ? '<span class="sr">done</span>' + ic('check', '#3f9d63', 18, 2.6) : '') + chev + '</button></li>').join('') + '</ul>' : '<p class="body">Nothing planned.</p>') + '</section>';
}

/* ---------- Tell ANGEL ---------- */
const WD = [['sunday', 'sun'], ['monday', 'mon'], ['tuesday', 'tues', 'tue'], ['wednesday', 'weds', 'wed'], ['thursday', 'thurs', 'thur', 'thu'], ['friday', 'fri'], ['saturday', 'sat']];
function parseDate(t, D) {
  const base = parseYmd(D);
  if (/\b(today|tonight|this (morning|afternoon|evening))\b/.test(t)) return D;
  if (/\b(tomorrow|tmrw|tmr)\b/.test(t)) return shift(D, 1);
  const upcoming = (mo, dd) => { let d = new Date(base.getFullYear(), mo, dd); if (d.getMonth() !== mo) return null; if (d < base) d = new Date(base.getFullYear() + 1, mo, dd); return d.getMonth() === mo ? ymd(d) : null; };
  let m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(st|nd|rd|th)?\b/.exec(t);
  if (m) return upcoming(['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(m[1]), +m[2]);
  m = /\b(\d{1,2})\/(\d{1,2})\b/.exec(t);
  if (m) return upcoming(+m[1] - 1, +m[2]);
  m = /\b(\d{1,2})(st|nd|rd|th)\b/.exec(t);
  if (m) { const dd = +m[1]; let mo = base.getMonth(); if (dd < base.getDate()) mo++; const d = new Date(base.getFullYear(), mo, dd); return d.getDate() === dd ? ymd(d) : null; }
  for (let w = 0; w < 7; w++) {
    if (new RegExp('\\b(' + WD[w].join('|') + ')\\b').test(t)) return shift(D, (w - base.getDay() + 7) % 7);
  }
  return null;
}
function parseTime(t) {
  if (/\bnoon\b/.test(t)) return 720;
  if (/\bmidnight\b/.test(t)) return 1440;
  let m = /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.|a|p)(?![a-z])/.exec(t);
  if (m && +m[1] >= 1 && +m[1] <= 12) { let hr = +m[1] % 12; if (m[3].charAt(0) === 'p') hr += 12; return hr * 60 + (+m[2] || 0); }
  m = /\bat\s+(\d{1,2})(?::(\d{2}))?\b/.exec(t);
  if (m && +m[1] <= 23) { let hr = +m[1]; if (hr >= 1 && hr <= 11) hr += 12; return (hr % 24) * 60 + (+m[2] || 0); }   // a plain "at 7" reads as evening
  return null;
}
function findNight(t) {
  const nights = (SK() || {}).nights || {};
  return Object.keys(nights).find((id) => id !== 'calm' && (Array.isArray(nights[id].aliases) ? nights[id].aliases : []).some((a) => a && new RegExp('\\b' + reEsc(String(a).toLowerCase()) + '\\b').test(t))) || null;
}
function workWord(t) {   // the plan can name his work places ("workWords"); the public code doesn't
  const w = Array.isArray(P.workWords) ? P.workWords.filter((x) => typeof x === 'string' && x.trim()) : [];
  return w.some((x) => new RegExp('\\b' + reEsc(x.toLowerCase()) + '\\b').test(t));
}
function kindOf(t) {
  if (/\b(buy|running low|ran out|out of|restock|order more|need more|need (a )?new|get more)\b/.test(t)) return 'buy';
  if (findNight(t)) return 'skin';
  if (/\bmasks?\b/.test(t)) return 'mask';
  if (/\bshifts?\b/.test(t) || workWord(t) || /\bpick(ing)?\s*up\s+(a\s+|an\s+|some\s+|extra\s+)?(shift|hours)\b/.test(t) || /\bwork(ing)?\b(?!\s+on\b)/.test(t)) return 'work';
  if (/\b(friends?|homies|the (boys|girls)|hang(ing)?( ?out)?|party|kick ?it|link up|dinner|drinks|date|birthday|bday|game night|movies?)\b/.test(t)) return 'social';
  return 'event';
}
function cleanTitle(raw) {
  let s = ' ' + raw + ' ';
  [/\b(on\s+)?(this\s+|next\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues|tue|weds|wed|thurs|thur|thu|fri|sat|sun)\b(\s+(night|morning|evening|afternoon))?/gi,
    /\b(tonight|today|tomorrow(\s+(night|morning|evening|afternoon))?|tmrw|tmr)\b/gi,
    /\b(on\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}(st|nd|rd|th)?\b/gi,
    /\b(on\s+)?(the\s+)?\d{1,2}(st|nd|rd|th)\b/gi,
    /\b(on\s+)?\d{1,2}\/\d{1,2}\b/g,
    /\b(at\s+)?\d{1,2}(:\d{2})?\s*(am|pm|a\.m\.|p\.m\.)/gi,
    /\bat\s+\d{1,2}(:\d{2})?\b/gi,
    /\b(at\s+)?(noon|midnight)\b/gi].forEach((r) => { s = s.replace(r, ' '); });
  s = s.replace(/\s+/g, ' ').replace(/^[\s,.;:–-]+|[\s,.;:–-]+$/g, '').replace(/\s+(on|at|for|the)$/i, '').trim();
  return cap(s);
}
function res(o) { T.tell = Object.assign({ fixes: [] }, o); }
function keep(label, title, body) { return { label, primary: true, fn: () => res({ tag: 'Nothing changed', tone: 'info', title: title || 'The plan stays.', body: body || '' }) }; }
function logPush(e) { e.id = uid(); e.at = Date.now(); S.log.unshift(e); S.log = S.log.slice(0, 30); memo = {}; queue('tell', { op: e.op, day: e.ds || null, text: e.text }); return e.id; }
function undoEntry(id) {
  const e = S.log.find((x) => x.id === id); if (!e) return;
  const put = (obj) => { if (e.prev == null) delete obj[e.ds]; else obj[e.ds] = e.prev; };
  if (e.op === 'day') put(S.daySet);
  if (e.op === 'skin') put(S.skinSet);
  if (e.op === 'mask') delete S.mask[e.ds];
  if (e.op === 'add') S.adds = S.adds.filter((a) => a.id !== e.ref);
  if (e.op === 'todo') S.todos = S.todos.filter((a) => a.id !== e.ref);
  if (e.op === 'buy') S.buyAdds = S.buyAdds.filter((a) => a.id !== e.ref);
  S.log = S.log.filter((x) => x.id !== id); memo = {};
  queue('undo', { text: e.text });
}
const undoFix = (id) => ({ label: 'Undo', fn: () => { undoEntry(id); res({ tag: 'Undone', tone: 'info', title: 'Undone.', body: 'Back to how it was.' }); } });

function tell(raw, forced) {
  raw = String(raw || '').trim().slice(0, 200); if (!raw) return;
  memo = {};
  const t = raw.toLowerCase(); const D = today(); T.draft = '';
  const kind = kindOf(t);
  if (kind === 'buy') return addBuy(raw);
  const ds = forced || parseDate(t, D);
  if (!ds) {
    if (kind === 'event') return addTodo(raw);
    return res({ tag: 'Which day?', tone: 'info', title: 'Which day?', body: 'Got it: “' + raw + '”. Pick the day.', days: range(7).map((k) => shift(D, k)), raw });
  }
  if (ds < D) return res({ tag: 'Nothing changed', tone: 'info', title: dShort(ds) + ' already passed.', body: 'Try a day that’s coming up.' });
  if (kind === 'work') return tellWork(ds);
  if (kind === 'skin') return tellSkin(ds, findNight(t));
  if (kind === 'mask') return tellMask(ds);
  return tellTimed(raw, ds, parseTime(t), kind);
}
function tellWork(ds) {
  const t = typeOf(ds); const name = dName(ds);
  const take = openDays(today(), 14).filter((d) => d !== ds).slice(0, 2).map((o) => ({ label: 'Take ' + lowerDay(dName(o)) + ' instead', fn: () => applyWork(o) }));
  if (isProtT(t)) return res({ tag: 'Conflict', tone: 'warn', title: name + ' is protected.', body: dayTitle(ds) + ': no shifts, no pickups.', fixes: [keep('Keep it protected', 'The plan stays.', dShort(ds) + ' stays protected.')].concat(take) });
  if (isWorkT(t)) { const sh = shiftOf(ds); return res({ tag: 'Already planned', tone: 'info', title: 'You already work ' + lowerDay(name) + '.', body: sh && sh.end ? 'Shift ' + fmtTime(sh.at) + ' to ' + fmtTime(sh.end) + '.' : '' }); }
  const nx = shift(ds, 1);
  if (isProtT(typeOf(nx))) return res({ tag: 'Conflict', tone: 'warn', title: 'That shift runs into ' + lowerDay(dName(nx)) + '.', body: 'A night shift ' + onDay(ds) + ' ends the morning of your protected day (' + dayTitle(nx) + '). You’d show up with no sleep.', fixes: [keep('Keep ' + lowerDay(dName(nx)) + ' protected', 'The plan stays.', dShort(nx) + ' stays protected, and so does the sleep before it.')].concat(take) });
  if (isOpenT(t)) return applyWork(ds);
  const opens = openDays(today(), 14).filter((d) => d !== ds);
  return res({ tag: 'Heads up', tone: 'warn', title: name + ' is a day off.', body: opens.length ? 'It’s not an open day. Open days coming up: ' + listJoin(opens.slice(0, 3).map((d) => lowerDay(dName(d)))) + '.' : 'It’s not an open day, and nothing’s open in the next two weeks.', fixes: take.concat([{ label: 'Pick it up anyway', fn: () => applyWork(ds) }]) });
}
function applyWork(ds) {
  const id = logPush({ op: 'day', ds, prev: S.daySet[ds] || null, text: dShort(ds) + ': picked up a shift' });
  S.daySet[ds] = workType(); memo = {};
  const sh = shiftOf(ds);
  const hit = sh && sh.end ? items(ds).filter((i) => i.event && !i.allDay && i.at >= new Date(sh.at.getTime() - 2 * 36e5) && i.at < sh.end) : [];
  res({ tag: 'Added', tone: 'ok', title: dName(ds) + ' is a work night now.', body: (sh && sh.end ? 'Shift ' + fmtTime(sh.at) + ' to ' + fmtTime(sh.end) + '. ' : '') + 'Meals and sleep moved around it.' +
    (hit.length ? ' Heads up: ' + listJoin(hit.map((i) => i.title + ' at ' + fmtTime(i.at))) + ' now runs into the shift.' : ''), fixes: [undoFix(id)] });
}
function tellSkin(ds, nid) {
  const cur = nightOf(ds); const cd = nightDef(cur); const nd = nightDef(nid); const nn = cap(whenWord(ds));
  if (cur === nid) return res({ tag: 'Already planned', tone: 'info', title: nn + ' is already ' + aOrAn(nd.label) + ' night.' });
  if (cur === 'work' && nd.active) {
    const nx = range(21).map((k) => shift(ds, k + 1)).find((d) => offNight(d) && !S.calm.includes(d));
    return res({ tag: 'Conflict', tone: 'warn', title: 'You work ' + whenWord(ds) + '.', body: nd.label + ' only goes on nights you’re off.' + (nx ? ' Your next night off is ' + whenWord(nx) + '.' : ''), fixes: nx ? [{ label: cap(nd.label) + ' ' + onDay(nx), fn: () => tellSkin(nx, nid) }] : [] });
  }
  if (cur === 'calm') return res({ tag: 'Conflict', tone: 'warn', title: nn + ' is a calm night.', body: 'Your skin needs the break. No actives until it settles.', fixes: [keep('Keep it calm', 'The plan stays.', 'Moisturizer only ' + whenWord(ds) + '.')] });
  if (cd.active && nd.active) {
    const nx = nextNight(nid, ds, 1);
    return res({ tag: 'Conflict', tone: 'warn', title: nn + ' is already ' + aOrAn(cd.label) + ' night.', body: nd.label + ' never shares a night with ' + cd.label + '.' + (nx ? ' Your next ' + nd.label + ' night is ' + whenWord(nx) + '.' : ''),
      fixes: [keep('Keep the plan', 'The plan stays.', cd.label + ' ' + onDay(ds) + (nx ? ', ' + nd.label + ' ' + onDay(nx) : '') + '. They never share a night.')] });
  }
  const id = logPush({ op: 'skin', ds, prev: S.skinSet[ds] || null, text: dShort(ds) + ': ' + nd.label + ' night' });
  S.skinSet[ds] = nid; memo = {};
  res({ tag: 'Added', tone: 'ok', title: nn + ' is ' + aOrAn(nd.label) + ' night now.', body: plural(nightSteps(ds).length, 'step') + ', once it’s dark.', fixes: [undoFix(id)] });
}
function tellMask(ds) {
  const cd = nightDef(nightOf(ds)); const nn = cap(whenWord(ds));
  if (isMask(ds)) return res({ tag: 'Already planned', tone: 'info', title: nn + ' is already a mask night.' });
  if (!cd.maskOK) {
    const r = range(21).map((k) => shift(ds, k + 1)).find((d) => nightDef(nightOf(d)).maskOK);
    return res({ tag: 'Conflict', tone: 'warn', title: 'Masks go on rest nights.', body: nn + ' is ' + aOrAn(cd.label) + ' night.' + (r ? ' Your next rest night is ' + whenWord(r) + '.' : ''),
      fixes: (r ? [{ label: 'Mask ' + onDay(r) + ' instead', primary: true, fn: () => applyMask(r) }] : []).concat([keep('Keep the plan', 'The plan stays.', 'No mask this time.')]) });
  }
  applyMask(ds);
}
function applyMask(ds) {
  const id = logPush({ op: 'mask', ds, text: dShort(ds) + ': mask night' });
  S.mask[ds] = true; memo = {};
  res({ tag: 'Added', tone: 'ok', title: 'Mask night ' + onDay(ds) + '.', body: 'It goes on top of your rest-night routine.', fixes: [undoFix(id)] });
}
function tellTimed(raw, ds, tm, kind) {
  const title = cleanTitle(raw) || (kind === 'social' ? 'Friends' : 'Plans');
  const cat = kind === 'social' ? 'social' : 'todo';
  let t = tm;
  if (t == null && kind === 'social') { const f = items(ds).find((i) => i.kind === 'free'); t = f ? minsOf(f) : 19 * 60; }
  if (t == null) return applyAdd({ date: ds, title, cat }, '');
  const when = at(ds, t);
  const shifts = [shiftOf(shift(ds, -1)), shiftOf(ds)].filter((x) => x && x.end);
  const clash = shifts.find((x) => when >= new Date(x.at.getTime() - 2 * 36e5) && when < x.end);
  const frees = freeDays(today(), 14).filter((d) => d !== ds).slice(0, 2);
  const freeFix = frees.map((d) => ({ label: 'Make it ' + lowerDay(dName(d)), fn: () => { const f = items(d).find((i) => i.kind === 'free'); applyAdd({ date: d, t: hhmm(tm != null ? tm : f ? minsOf(f) : 19 * 60), title, cat }, ''); } }));
  const anyway = { label: 'Add it anyway', fn: () => applyAdd({ date: ds, t: hhmm(t), title, cat }, '') };
  if (clash) return res({ tag: 'Conflict', tone: 'warn', title: 'You work ' + whenWord(clash.ds) + ' at ' + fmtTime(clash.at) + '.', body: fmtTime(when) + ' is too close to your shift.' + (frees.length ? ' Free nights coming up: ' + listJoin(frees.map((d) => lowerDay(dName(d)))) + '.' : ''), fixes: freeFix.concat([anyway]) });
  const hold = dayOf(when);
  const gap = [shift(hold, -1), hold].map((d) => ({ sl: items(d).find((i) => i.kind === 'sleep'), wake: dayStart(shift(d, 1)) })).find((g) => g.sl && when >= g.sl.at && when < g.wake);
  const wake = gap ? gap.wake : null;
  if (gap) return res({ tag: 'Heads up', tone: 'warn', title: 'You’ll be asleep then.', body: 'You’re up at ' + fmtTime(wake) + ' that day.', fixes: [{ label: 'Make it ' + fmtTime(new Date(wake.getTime() + 2 * 36e5)), primary: true, fn: () => { const w2 = new Date(wake.getTime() + 2 * 36e5); applyAdd({ date: ymd(w2), t: hhmm(w2.getHours() * 60 + w2.getMinutes()), title, cat }, ''); } }, anyway] });
  applyAdd({ date: ds, t: hhmm(t), title, cat }, isProtT(typeOf(hold)) ? 'Heads up: that’s your protected day (' + dayTitle(hold) + ').' : '');
}
function applyAdd(a, note) {
  a.id = uid(); S.adds.push(a);
  const id = logPush({ op: 'add', ref: a.id, text: dShort(a.date) + ': ' + a.title });
  const t = parseT(a.t);
  res({ tag: 'Added', tone: 'ok', title: a.title + ': ' + dShort(a.date) + (t != null ? ', ' + fmtTime(at(a.date, t)) : '') + '.', body: note || 'It’s on your plan.', fixes: [undoFix(id)] });
}
function addTodo(raw) {
  const a = { id: uid(), title: cleanTitle(raw) || raw }; S.todos.push(a);
  const id = logPush({ op: 'todo', ref: a.id, text: 'To-do: ' + a.title });
  res({ tag: 'Added', tone: 'ok', title: 'On your to-dos: ' + a.title + '.', body: 'Give it a day and it goes on your plan instead, like “' + a.title + ' Friday”.', fixes: [undoFix(id)] });
}
function addBuy(raw) {
  const name = cap(raw.replace(/^\s*(i\s+)?(need( to)?\s+(buy|get)|need\s+(more|a\s+new|new)|buy|get\s+more|order\s+more|restock|running\s+low\s+on|ran\s+out\s+of|out\s+of)\s+(more\s+|some\s+|a\s+|an\s+|new\s+)?/i, '').replace(/[.!?]+$/, '').trim()) || cap(raw);
  const a = { id: uid(), name }; S.buyAdds.push(a);
  const id = logPush({ op: 'buy', ref: a.id, text: 'To buy: ' + name });
  res({ tag: 'Added', tone: 'ok', title: 'On your to-buy list: ' + name + '.', body: 'It’s on Trips with the rest. Check it off when you’ve got it.', fixes: [undoFix(id)] });
}
function examples() {
  if (Array.isArray(P.tellExamples) && P.tellExamples.length) return P.tellExamples.slice(0, 4).map(String);
  const D = today(); const out = []; const day = (d) => DOW[parseYmd(d).getDay()];
  const o = openDays(shift(D, 1), 7)[0]; if (o) out.push('Pick up a shift ' + day(o));
  const f = freeDays(shift(D, 1), 7)[0]; if (f) out.push('Friends ' + day(f) + ' night');
  const r = range(7).map((k) => shift(D, k + 1)).find((d) => nightDef(nightOf(d)).maskOK); if (r) out.push('Mask ' + day(r));
  out.push('Need more sunscreen');
  return out;
}
function scrTell() {
  let h = head('Tell ANGEL', { back: true, sub: 'Say it like you’d text it. ANGEL adds it and checks your plan for conflicts.' });
  h += '<form class="tellForm" data-form="tell" autocomplete="off"><label class="sr" for="tellIn">Tell ANGEL</label>' +
    '<input id="tellIn" data-k="tellIn" type="text" enterkeyhint="send" autocapitalize="sentences" placeholder="Pick up a shift Saturday" maxlength="200" value="' + esc(T.draft) + '">' +
    '<button type="submit" class="btn primary">Add</button></form>';
  h += '<div class="chips" aria-label="Try one">' + examples().map((x) => '<button type="button" class="chip" data-act="chip" data-text="' + esc(x) + '">' + esc(x) + '</button>').join('') + '</div>';
  const r = T.tell;
  if (r) {
    const tone = { ok: ['#3f9d63', 'rgba(63,157,99,.14)'], warn: ['#b8324a', 'rgba(209,73,91,.16)'], info: ['#4a4540', '#efe9e1'] }[r.tone] || ['#4a4540', '#efe9e1'];
    h += '<section class="card gap result" role="status"><span class="tag" style="color:' + tone[0] + ';background:' + tone[1] + '">' + esc(String(r.tag).toUpperCase()) + '</span>' +
      '<div class="big">' + esc(r.title) + '</div>' + (r.body ? '<p class="body">' + esc(r.body) + '</p>' : '') +
      (r.days ? '<div class="chips">' + r.days.map((d) => '<button type="button" class="chip" data-act="pickday" data-d="' + d + '">' + esc(dName(d)) + '</button>').join('') + '</div>' : '') +
      (r.fixes.length ? '<div class="btns col">' + r.fixes.map((f, i) => btn('fix', f.label, ' data-i="' + i + '"', !!f.primary)).join('') + '</div>' : '') + '</section>';
  }
  if (S.log.length) h += '<h2>Added on this phone</h2><ul class="card list" aria-label="Added on this phone">' + S.log.slice(0, 8).map((e) => '<li><span class="grow">' + esc(e.text) + '</span><button type="button" class="mini" data-act="undo" data-id="' + esc(e.id) + '">Undo</button></li>').join('') + '</ul>';
  h += '<p class="foot">' + esc(SAMPLE ? 'This is the sample, so nothing is sent anywhere.' : syncOn() ? 'What you add here goes to the Pi for Luma too.' : 'What you add here stays on this phone for now. Tell Luma too until sync is on.') + '</p>';
  return h;
}

/* ---------- Skin ---------- */
function skinList(ds, list, steps) {
  const hk = ds + '|h:' + skinHabit(list); const all = !!S.done[hk];
  return '<ul class="checks">' + steps.map((s) => {
    if (s.skip) return '<li class="skipRow"><span class="box dash"></span><span class="grow"><span class="nm"><s>' + esc(s.name) + '</s> <span class="tag" style="color:#b8324a;background:rgba(209,73,91,.16)">SKIP</span></span><span class="nt">' + esc(s.why) + '</span></span></li>';
    const key = ds + '|skin:' + list + ':' + s.i;
    return checkRow(key, all || !!S.done[key], s.name, s.note, ' data-list="' + list + '" data-d="' + ds + '"');
  }).join('') + '</ul>';
}
function scrSkin() {
  const D = today();
  if (!SK()) return head('Skin', { back: true }) + '<section class="card first"><p class="body tight">No skin routine in the plan yet. Luma adds it to the plan file on the Pi.</p></section>';
  const n = nightOf(D); const nd = nightDef(n); const its = items(D);
  const ni = its.find((i) => i.kind === 'skinNight'); const mi = its.find((i) => i.kind === 'skinMorning');
  const kick = (t, it) => '<div class="kicker" style="color:' + cc('skin') + '">' + t + (it ? ' · ' + esc(fmtTime(it.at)) : '') + '</div>';
  let h = head('Skin', { back: true, sub: skinTip(D) });
  h += '<section class="card first" aria-label="Tonight">' + kick('TONIGHT, ONCE IT’S DARK', ni) +
    '<div class="big">' + esc(cap(nl(nd.label))) + ' night' + (isMask(D) ? ' + mask' : '') + '</div>' +
    (n === 'work' ? '<p class="body tight">Your night routine, no actives. Actives only go on nights you’re off.</p>' : '') + skinList(D, 'night', nightSteps(D)) +
    (n === 'calm' ? '<p class="body">Moisturizer only tonight. Your next night off is a rest night, then your rotation picks up.</p><div class="btns">' + btn('uncalm', 'Undo calm night') + '</div>'
      : '<div class="btns">' + btn('calm', 'Skin irritated tonight?') + '</div>') + '</section>';
  const ms = morningSteps(D);
  if (ms.length) {
    h += '<h2>In the morning</h2><section class="card" aria-label="Morning routine">' + kick('REAL MORNING, BEFORE YOU SLEEP', mi) +
      '<div class="big">After ' + aOrAn(nl(nd.label)) + ' night</div>' + skinList(D, 'morning', ms) + '</section>';
  }
  const up = upSteps();
  if (up.length) {
    const ui = items(shift(D, 1)).find((i) => i.kind === 'skinUp');
    h += '<h2>When you get up</h2><section class="card" aria-label="When you get up">' + kick('WAKE-UP', ui) + skinList(shift(D, 1), 'up', up) + '</section>';
  }
  const wk = weekOf(D); const counts = {};
  wk.forEach((d) => { const s = nightDef(nightOf(d)).short || nightOf(d); counts[s] = (counts[s] || 0) + 1; });
  h += '<h2>This week</h2><section class="card">' + skinStrip(D, wk).replace('class="strip"', 'class="strip flush"') + '<p class="body">' + esc(Object.keys(counts).map((k) => k + ' ' + counts[k]).join(' · ')) + '</p>' +
    '<p class="body">Your face runs on the real clock: the morning routine in the real morning, the night routine once it’s dark. Actives only on nights you’re off.</p></section>';
  const L = nightLists();
  Object.keys(L).filter((k) => k !== 'calm' && Array.isArray(L[k])).forEach((k) => {
    const d = nightDef(k);
    h += '<h2>On ' + esc(nl(d.label)) + ' nights</h2><section class="card"><ol class="steps">' + L[k].map((x) => '<li><span class="nm">' + esc((x && x.name) || 'Step') + '</span>' + (x && (x.note || x.mask) ? '<span class="nt">' + esc(x.mask ? (x.note || 'On mask nights') : x.note) + '</span>' : '') + '</li>').join('') + '</ol>' +
      (d.tip ? '<p class="body">' + esc(d.tip) + '</p>' : '') + '</section>';
  });
  h += '<a href="#tell" class="card rowcard gap2"><span class="tile" style="background:' + cc('skin') + '">' + ic('bag', '#fff', 22) + '</span><span class="grow"><span class="nm strong">Running low on something?</span><span class="nt">Tell ANGEL and it goes on your to-buy list.</span></span>' + chev + '</a>';
  return h;
}

/* ---------- Habits ---------- */
function habitNote(h, D) {
  if (h.note) return h.note;
  if ((h.skin === 'night' || h.skin === 'pre') && nightOf(D)) { const tip = skinTip(D); return 'Tonight: ' + nightDef(nightOf(D)).label + '.' + (nightDef(nightOf(D)).active && tip ? ' ' + tip.split('.')[0] + '.' : ''); }
  if (h.skin === 'morning' || h.skin === 'wake') { const sk = skipsAfter(nightOf(D)); return 'In the real morning, before you sleep.' + (sk.length ? ' No ' + listJoin(sk) + ', after tonight’s ' + nightDef(nightOf(D)).label + '.' : ''); }
  if (h.auto === 'sleep') return 'Checks itself off from your sleep log.';
  return '';
}
function scrHabits() {
  const D = today(); const H = habits();
  let h = head('Habits', { sub: 'One square a day. Tap today’s to check it off.' });
  if (!H.length) return h + '<section class="card first"><p class="body tight">No habits in the plan yet.</p></section>';
  const wk = range(7).map((k) => shift(D, k - 6));
  const counts = wk.map((d) => H.filter((x) => hDone(x, d)).length);
  h += '<section class="card first" aria-label="This week"><div class="ch2"><span class="t">Last 7 days</span><span class="r"><span class="num big2">' + counts[6] + '</span> of ' + H.length + ' today</span></div>' +
    '<div class="wkbars" role="img" aria-label="' + esc('Habits done per day, ' + DOW[parseYmd(wk[0]).getDay()] + ' to today: ' + counts.join(', ') + ', out of ' + H.length) + '">' +
    counts.map((c, k) => '<span><span style="height:' + Math.round((c / H.length) * 72) + 'px;opacity:' + (k === 6 ? 1 : 0.5) + '"></span></span>').join('') + '</div>' +
    '<div class="wkx" aria-hidden="true">' + wk.map((d, k) => '<span' + (k === 6 ? ' class="on"' : '') + '>' + letter(d) + '</span>').join('') + '</div></section>';
  h += '<h2>Last 14 days</h2><ul class="card list habits" aria-label="Habits, last 14 days">' + H.map((x) => {
    const col = cc(x.cat); const days = range(14).map((k) => shift(D, k - 13)); const on = days.map((d) => hDone(x, d));
    let s = 0; let k = on[13] ? 13 : 12; while (k >= 0 && on[k]) { s++; k--; }
    const total = on.filter(Boolean).length; const note = habitNote(x, D); const doneToday = on[13];
    const todaySq = x.auto === 'sleep'
      ? '<span class="sq auto" role="img" aria-label="' + esc(x.name + ', today: ' + (doneToday ? 'done' : 'not yet') + ' (from your sleep log)') + '" style="background:' + (doneToday ? col : 'transparent') + '"></span>'
      : '<button type="button" class="sq today" data-act="habit" data-h="' + esc(x.id) + '" data-d="' + D + '" data-k="h-' + esc(x.id) + '" aria-pressed="' + doneToday + '" aria-label="' + esc(x.name + ', today') + '" style="background:' + (doneToday ? col : 'transparent') + '"></button>';
    return '<li class="hrow"><div class="ch3"><span class="dot" style="background:' + col + '"></span><span class="grow nm strong">' + esc(x.name) + '</span><span class="r">' + (s >= 3 ? s + '-day streak' : total + ' of 14') + '</span></div>' +
      (note ? '<div class="nt indent">' + esc(note) + '</div>' : '') +
      '<div class="sqs">' + on.slice(0, 13).map((v) => '<span class="sq" style="' + (v ? 'background:' + col + ';border-color:transparent' : '') + '"></span>').join('') + todaySq + '</div></li>';
  }).join('') + '</ul><p class="foot">The blue outline is today. Sleep checks itself off from your sleep log.</p>';
  return h;
}

/* ---------- Sleep ---------- */
function scrSleep() {
  const D = today(); const g = goalMin(); const ls = lastSleep();
  let h = head('Sleep', { back: true, sub: 'Goal ' + g / 60 + ' h a night' });
  if (S.sleeping) h += '<section class="card first"><div class="kicker" style="color:' + cc('sleep') + '"><span class="kdot"></span>ASLEEP · SINCE ' + esc(fmtTime(new Date(S.sleeping))) + '</div><div class="big">Sleep well.</div><div class="btns">' + btn('up', 'I’m up', '', true) + btn('clearsleep', 'Don’t log it') + '</div></section>';
  else h += '<section class="card first"><div class="cap">Last sleep</div>' + (ls ? hm((ls.e - ls.s) / 6e4) + '<div class="cap">' + esc(fmtTime(new Date(ls.s)) + ' to ' + fmtTime(new Date(ls.e)) + ', ' + dShort(ymd(new Date(ls.e)))) + '</div>' : '<div class="metric soft">Nothing logged yet</div>') +
    '<div class="btns">' + btn('sleep', 'Going to sleep', '', true) + '</div></section>';
  const days = range(14).map((k) => shift(D, k - 13)); const vals = days.map((d) => sleepMin(d));
  const logged = vals.filter((v) => v != null); const avg = logged.length ? logged.reduce((a, b) => a + b, 0) / logged.length : null;
  h += '<h2>Last 14 days</h2><section class="card"><div class="ch2"><span class="t">Average</span><span class="r">' + (avg != null ? esc(dur(avg)) + ' · made it ' + logged.filter((v) => v >= g).length + ' of ' + logged.length : 'No nights logged yet') + '</span></div>' +
    '<div class="chartwrap">' + bars(vals.map((v) => (v == null ? null : v / 60)), { w: 320, h: 120, gap: 6, max: Math.max(10, ...vals.map((v) => (v || 0) / 60)), goal: g / 60, color: cc('sleep'), hi: 13, dim: 0.55, label: 'Sleep, last 14 days: ' + vals.map((v) => (v == null ? 'not logged' : (v / 60).toFixed(1) + ' h')).join(', ') }) + '</div>' +
    '<div class="wkx sm" aria-hidden="true">' + days.map((d, k) => '<span' + (k === 13 ? ' class="on"' : '') + '>' + letter(d) + '</span>').join('') + '</div><p class="body">The dashed line is your ' + g / 60 + ' h goal.</p></section>';
  const sl = items(D).find((i) => i.kind === 'sleep');
  if (sl) {
    const w = dayStart(shift(D, 1)); const m = (w - sl.at) / 6e4;
    h += '<h2>Tonight’s plan</h2><section class="card"><div class="big flat">' + esc(fmtTime(sl.at) + ' to ' + fmtTime(w)) + '</div><p class="body">' + esc(dur(m) + (m < g ? ', under your ' + g / 60 + ' h goal. In bed by ' + fmtTime(new Date(w.getTime() - g * 6e4)) + ' gets you the full ' + g / 60 + '.' : ' of sleep. You’re covered.')) + '</p></section>';
  }
  const big = bigDays(shift(D, 1), 14).filter((b) => !b.trip || b.ds === b.trip.start);
  if (big.length) {
    h += '<h2>Before big days</h2><ul class="card list">' + big.map((b) => {
      const prev = shift(b.ds, -1); const s2 = items(prev).find((i) => i.kind === 'sleep'); const w = dayStart(b.ds); const m = s2 ? (w - s2.at) / 6e4 : null;
      return '<li><span class="dot" style="background:#1b1a19"></span><span class="grow"><span class="nm">' + esc(b.title + ' · ' + dShort(b.ds)) + '</span><span class="nt">' + esc(s2 ? 'Asleep by ' + fmtTime(s2.at) + ' ' + whenWord(prev) + ', up at ' + fmtTime(w) + ': ' + dur(m) + (m < g ? '. That’s short.' : '.') : 'Up at ' + fmtTime(w) + '.') + '</span></span></li>';
    }).join('') + '</ul>';
  }
  h += '<h2>Missed a night?</h2><form class="card sleepForm" data-form="sleep"><div class="two"><label>Fell asleep<input type="time" name="s" required></label><label>Woke up<input type="time" name="e" required></label></div>' +
    '<button type="submit" class="btn">Add to sleep log</button><p class="nt" data-msg></p></form>';
  return h;
}

/* ---------- Trips ---------- */
function allBuy(trip) {
  const out = [];
  (Array.isArray(P.toBuy) ? P.toBuy : []).forEach((b, i) => b && b.name && out.push({ key: 'b:' + (b.id || i), name: b.name, from: b.from || '', note: b.note || '' }));
  if (trip && Array.isArray(trip.toBuy)) trip.toBuy.forEach((b, i) => b && b.name && out.push({ key: 't:' + (trip.id || 'trip') + ':' + (b.id || i), name: b.name, from: b.from || trip.name, note: b.note || '' }));
  S.buyAdds.forEach((b) => out.push({ key: 'a:' + b.id, name: b.name, from: 'Added', note: '' }));
  return out;
}
function scrTrips() {
  const D = today(); const trips = (Array.isArray(P.trips) ? P.trips : []).filter((t) => t && t.name);
  const dated = trips.filter((t) => parseYmd(t.start) && parseYmd(t.end) && t.end >= D).sort((a, b) => (a.start < b.start ? -1 : 1));
  const next = dated[0] || null; const others = trips.filter((t) => t !== next);
  let h = head('Trips', { back: true, sub: 'ANGEL lines it up. You book and pay.' });
  if (next) {
    const n = between(D, next.start); const s = parseYmd(next.start), e = parseYmd(next.end);
    h += '<section class="card first hero"><div class="kicker" style="color:' + cc('trips') + '">' + ic('plane', cc('trips'), 18) + 'NEXT TRIP</div><div class="big">' + esc(next.name) + '</div>' +
      '<div class="cap">' + esc(DOW[s.getDay()].slice(0, 3) + ' ' + MON[s.getMonth()] + ' ' + s.getDate() + ' to ' + DOW[e.getDay()].slice(0, 3) + ' ' + MON[e.getMonth()] + ' ' + e.getDate() + ', ' + e.getFullYear()) + '</div>' +
      '<div class="num metric">' + (n > 0 ? n + '<small> ' + (n === 1 ? 'day' : 'days') + ' to go</small>' : '<small>You’re there</small>') + '</div>' +
      '<ul class="facts"><li>Protected: no shifts, no pickups</li>' + (Array.isArray(next.notes) ? next.notes : next.note ? [next.note] : []).map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul></section>';
  } else h += '<section class="card first"><p class="body tight">No trip with dates yet.</p></section>';
  const buy = allBuy(next); const open = buy.filter((b) => !S.buy[b.key]); const got = buy.filter((b) => S.buy[b.key]);
  h += '<h2>To buy</h2>' + (buy.length ? '<ul class="card list checks" aria-label="To buy">' + open.concat(got).map((b) => checkRow('buy|' + b.key, !!S.buy[b.key], b.name, [b.from, b.note].filter(Boolean).join(' · '), ' data-buy="' + esc(b.key) + '"')).join('') + '</ul>' : '<section class="card"><p class="body tight">Nothing on the list.</p></section>') +
    '<p class="foot">Running low on something? <a href="#tell">Tell ANGEL</a> and it lands here.</p>';
  if (next && Array.isArray(next.outfits) && next.outfits.length) {
    const ok = next.outfits.filter((o, i) => S.outfits[(next.id || 'trip') + '|' + i]).length;
    h += '<h2>Outfits</h2><section class="card"><div class="ch2"><span class="t">' + esc(next.name) + '</span><span class="r">' + ok + ' of ' + next.outfits.length + ' planned</span></div><div class="outfits">' +
      next.outfits.map((o, i) => { const k = (next.id || 'trip') + '|' + i; const on = !!S.outfits[k]; return '<button type="button" class="of" data-act="outfit" data-o="' + esc(k) + '" aria-pressed="' + on + '"><span class="ofl">' + esc(typeof o === 'string' ? o : (o && o.label) || 'Day ' + (i + 1)) + '</span><span class="ofs">' + (on ? 'Planned' : 'Tap when set') + '</span></button>'; }).join('') + '</div></section>';
  }
  if (others.length) h += '<h2>Later</h2><ul class="card list">' + others.map((t) => '<li><span class="dot" style="background:' + cc('trips') + '"></span><span class="grow"><span class="nm">' + esc(t.name) + '</span><span class="nt">' + esc([t.when || (t.start ? dShort(t.start) : ''), t.note || ''].filter(Boolean).join(' · ')) + '</span></span></li>').join('') + '</ul>';
  return h;
}

/* ---------- Browse ---------- */
/* ---------- work weeks: one list, the same as the TV's (his ask through Luma, Dec 10) ---------- */
function weeksData() { return SAMPLE ? (P.demo && P.demo.weeks) || null : WEEKS; }
const usd = (v) => '$' + Math.round(v).toLocaleString('en-US');
const hrs = (h) => { const r = Math.round(h * 10) / 10; return (r % 1 ? r.toFixed(1) : String(r)) + (r === 1 ? ' hour' : ' hours'); };
function weekLabel(w, thisWeek) {
  if (w.week === thisWeek) return 'This week';
  if (w.week === shift(thisWeek, 7)) return 'Next week';
  if (w.week === shift(thisWeek, -7)) return 'Last week';
  return 'Week of ' + dShort(w.week).replace(/^\w+ /, '');
}
function weekCard(w, thisWeek) {
  const past = w.week < thisWeek; const days = Array.isArray(w.days) ? w.days : [];
  const pay = typeof w.pay === 'number' ? w.pay : null; const need = +w.amazonNeed || 0;
  const tone = w.onTrack === true ? 'ok' : w.onTrack === false ? (past ? 'soft' : 'bad') : '';
  const badge = w.onTrack === true ? 'On track' : w.onTrack === false ? (past ? 'Under your floor' : 'Under your floor') : '';
  const free = Array.isArray(w.freeDays) ? w.freeDays : [];
  return '<section class="card wk' + (past ? ' past' : '') + '" aria-label="' + esc(weekLabel(w, thisWeek)) + '">' +
    '<div class="wk-h"><span class="nm">' + esc(weekLabel(w, thisWeek)) + '</span><span class="nt">' + esc(dShort(w.week).replace(/^\w+ /, '') + ' – ' + dShort(w.end).replace(/^\w+ /, '')) + '</span>' +
    (badge ? '<span class="wk-b ' + tone + '">' + esc(badge) + '</span>' : '') + '</div>' +
    '<div class="wk-days">' + (days.length ? days.map((d) => '<span class="wk-d' + (d.amazon ? ' amz' : '') + '">' + esc(d.day) + (d.amazon ? ' · Amazon' : '') + '</span>').join('') : '<span class="nt">No shifts</span>') + '</div>' +
    '<div class="wk-n"><span><b class="num">' + esc(hrs(+w.hours || 0)) + '</b></span>' + (pay != null ? '<span>about <b class="num">' + esc(usd(pay)) + '</b></span>' : '') + '</div>' +
    (past ? '' : '<p class="wk-a' + (need ? ' need' : '') + '">' + (need ? 'Pick up <b>' + esc(hrs(need)) + '</b> at Amazon' + (free.length ? '. Free: ' + esc(free.join(', ')) : '') : 'Amazon hours covered') + '</p>') +
    '</section>';
}
function scrWeeks() {
  const W = weeksData(); const list = W && Array.isArray(W.weeks) ? W.weeks : [];
  const tw = W && typeof W.thisWeek === 'string' ? W.thisWeek : sundayOf(today());
  let h = head('Work weeks', { back: true, sub: 'Sunday to Saturday. A shift that runs past Saturday midnight counts in both weeks.' }) + '<div class="sheetBody first">';
  if (!list.length) h += '<section class="card"><p class="body">Your weeks show here once Luma adds your schedule on the Pi.</p></section>';
  else h += list.filter((w) => w.week >= shift(tw, -7)).map((w) => weekCard(w, tw)).join('');
  if (W && W.problem) h += '<p class="body small">' + esc(W.problem) + '</p>';
  return h + '</div>';
}
function sundayOf(ds) { const d = parseYmd(ds); return shift(ds, -d.getDay()); }   // pay weeks start Sunday

function scrBrowse() {
  const D = today(); const H = habits();
  const big = bigDays(shift(D, 1), 60).find((b) => !b.trip); const trip = bigDays(shift(D, 1), 400).find((b) => b.trip);
  const open = openDays(D, 14)[0];
  const bf = briefFor(D); const due = dueSoon(D); const ate = S.meals.filter((m) => m.ds === D).length;
  const rows = [
    ['#brief', 'mail', 'Wake-up brief', bf || due.length ? plural((bf ? bf.items.length : 0) + due.length, 'thing') + ' to know' : 'Nothing from Luma yet today'],
    ['#sleep', 'sleep', 'Sleep', (() => { const m = sleepMin(D); return m != null ? 'Last night ' + dur(m) : 'Log your sleep'; })()],
    ['#skin', 'skin', 'Skin', SK() && nightOf(D) ? nightDef(nightOf(D)).label + ' night' : ''],
    ['#food', 'food', 'Food and steps', ate ? plural(ate, 'thing') + ' logged today' : 'Meals, steps and weight, with Luma’s feedback'],
    ['#habits', 'habits', 'Habits', H.length ? H.filter((x) => hDone(x, D)).length + ' of ' + H.length + ' today' : ''],
    ['#weeks', 'work', 'Work weeks', (() => { const W = weeksData(); const tw = W && W.thisWeek; const w = W && Array.isArray(W.weeks) && W.weeks.find((x) => x.week === tw); return w ? 'This week ' + hrs(+w.hours || 0) + (w.amazonNeed ? ', pick up ' + hrs(+w.amazonNeed) + ' at Amazon' : '') : open ? 'Next open: ' + dShort(open) : ''; })()],
    ['#plan', 'protected', 'Protected days', big ? big.title + ' in ' + plural(between(D, big.ds), 'day') : 'None coming up'],
    ['#trips', 'trips', 'Trips', trip ? trip.title + ' in ' + plural(between(D, trip.ds), 'day') : ''],
    ['#trips', 'bag', 'To buy', (() => { const b = allBuy(dated()); const left = b.filter((x) => !S.buy[x.key]).length; return left ? plural(left, 'thing') + ' left' : 'All set'; })()],
    ['#tell', 'chat', 'Tell ANGEL', 'Add anything, check for conflicts']
  ];
  const col = { mail: cc('email'), sleep: cc('sleep'), skin: cc('skin'), food: cc('food'), habits: '#1b1a19', work: '#d1495b', protected: '#1b1a19', trips: cc('trips'), bag: cc('food'), chat: 'var(--tint)' };
  const icn = { protected: 'shield', trips: 'plane' };
  let h = head('Browse');
  h += '<label class="search first">' + ic('search', '#8a847c', 18, 2.2) + '<span class="sr">Search</span><input type="search" data-k="q" placeholder="Search" autocomplete="off" data-search></label>';
  h += '<ul class="card list browse" aria-label="Everything">' + rows.map((r) => '<li data-row="' + esc((r[2] + ' ' + r[3]).toLowerCase()) + '"><a href="' + r[0] + '"><span class="tile sm" style="background:' + col[r[1]] + '">' + ic(icn[r[1]] || r[1], '#fff', 18, 2) + '</span><span class="grow"><span class="nm">' + esc(r[2]) + '</span>' + (r[3] ? '<span class="nt">' + esc(r[3]) + '</span>' : '') + '</span>' + chev + '</a></li>').join('') + '</ul>';
  h += '<p class="foot" data-none hidden>Nothing matches.</p>';
  const stamp = (s) => { const d = s && !isNaN(Date.parse(s)) ? new Date(Date.parse(s)) : null; return d ? dShort(ymd(d)) + ', ' + fmtTime(d) : ''; };
  const when = stamp(P.updated); const calWhen = stamp(CALAT);
  const src = SAMPLE ? 'This is the demo: made-up data, to show how the app works. Your real plan is at the same address without ?demo.'
    : SOURCE === 'base' ? 'Your routine is the one you told Luma. Her plan file isn’t on the Pi yet. When it is, your skin nights and wake-up brief show up here too.'
    : SOURCE === 'cached' ? 'Saved copy of your plan' + (when ? ' from ' + when : '') + '.' + (PROBLEM ? '' : ' Your Pi didn’t answer just now.')
    : 'Your plan from the Pi' + (when ? ', updated ' + when : '') + '.';
  const cal = SAMPLE ? '' : CALSRC ? 'Your shifts and everything else on your calendar come from the calendar Luma keeps for your TV' + (calWhen ? ', updated ' + calWhen : '') + '.' + (CALSRC === 'cached' ? ' This is the copy saved on your phone. The Pi didn’t answer just now.' : '')
    : 'Your calendar didn’t load from the Pi, so none of your shifts show yet.';
  const sync = SAMPLE ? 'In the sample, nothing is sent anywhere.'
    : !syncOn() ? 'This phone isn’t paired with your Pi.'
    : 'Locked end to end: only this phone and your Pi have the key, so nobody else can read it, GitHub included. Check-offs, meals, sleep and what you add go to your Pi, and La Mansión shows your day. ' +
      (T.pullErr ? T.pullErr + ' ' : '') + (T.syncErr ? T.syncErr : S.syncAt ? 'Last sent ' + dShort(ymd(new Date(S.syncAt))) + ', ' + fmtTime(new Date(S.syncAt)) + '.' : 'Nothing sent yet.') +
      (Vault.stored() ? '' : ' This browser won’t keep the key, so you’ll pair again next time.');
  h += '<h2>About</h2><section class="card about">' + (cal ? '<p class="body tight">' + esc(cal) + '</p>' : '') + '<p class="body' + (cal ? '' : ' tight') + '">' + esc(src) + '</p>' + (PROBLEM ? '<p class="body warn">' + esc(PROBLEM) + '</p>' : '') +
    '<p class="body' + (T.lockBad ? ' warn' : '') + '">' + esc(sync) + '</p><p class="body">Build ' + esc(BUILD) + '</p>' +
    (SAMPLE ? '<div class="btns">' + btn('reset', 'Start the sample over') + '</div>' : syncOn() ? '<div class="btns">' + btn('unpair', 'Unpair this phone') + '</div>' : '') + '</section>';
  return h;
}
function dated() { const D = today(); return (Array.isArray(P.trips) ? P.trips : []).filter((t) => t && parseYmd(t.start) && parseYmd(t.end) && t.end >= D).sort((a, b) => (a.start < b.start ? -1 : 1))[0] || null; }

/* ---------- Today (Dec 12): the planner look ----------
   Angel sent a planner he liked ("take her idea and integrate it with my features"): a big greeting with how much
   of the day is done, the week as a strip of rings, the day's schedule with check circles, trackers you tap, and
   habits. Everything in it is his own: his plan, push 15 / done / didn't do it, work, skin, steps, Luma's take. */
const MOODS = ['Heavy', 'Low', 'Okay', 'Good', 'Bright'];
const DAY3 = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const waterGoal = () => (P && +P.waterGoal > 0 ? Math.min(16, Math.round(+P.waterGoal)) : 8);
function trim(o) { const lo = shift(today(), -60); Object.keys(o).forEach((k) => { if (k < lo) delete o[k]; }); }
function trackOf(ds) {
  const st = (S.steps || []).filter((p) => p.ds === ds).pop();
  return { water: +S.water[ds] || 0, mood: S.mood[ds] || '', energy: +S.energy[ds] || 0, steps: st ? st.n : null };
}
function progress(ds) {   // how much of a day is done: schedule, skin, habits and trackers
  const k = 'pr' + ds; if (memo[k]) return memo[k];
  const its = items(ds).filter((i) => !i.allDay && i.kind !== 'shift' && !i.event);
  const sch = its.filter((i) => !SKIN_KINDS[i.kind]); const sk = its.filter((i) => SKIN_KINDS[i.kind]);
  const H = habits(); const t = trackOf(ds); const past = ds < today();
  const parts = [
    { name: 'Schedule', col: 'var(--p1)', done: sch.filter((i) => i.done).length, of: sch.length },
    { name: 'Skin', col: 'var(--p2)', done: sk.filter((i) => i.done).length, of: sk.length },
    { name: 'Habits', col: 'var(--p3)', done: H.filter((h) => hDone(h, ds)).length, of: H.length },
    { name: 'Trackers', col: 'var(--p4)', done: [t.water >= waterGoal(), !!t.mood, !!t.energy, t.steps != null].filter(Boolean).length, of: past && !t.water && !t.mood && !t.energy && t.steps == null ? 0 : 4 }
  ].filter((x) => x.of > 0);
  const done = parts.reduce((a, x) => a + x.done, 0); const of = parts.reduce((a, x) => a + x.of, 0);
  return (memo[k] = { parts, done, of, pct: of ? done / of : 0 });
}
function ring(pct, size, sw, col, track) {   // one progress ring, pct 0..1
  const c = size / 2, r = (size - sw) / 2, len = 2 * Math.PI * r, p = Math.max(0, Math.min(1, pct || 0));
  return '<svg class="ring" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '" aria-hidden="true">' +
    '<circle cx="' + c + '" cy="' + c + '" r="' + r.toFixed(2) + '" fill="none" stroke-width="' + sw + '" style="stroke:' + (track || 'var(--track)') + '"/>' +
    (p > 0 ? '<circle cx="' + c + '" cy="' + c + '" r="' + r.toFixed(2) + '" fill="none" stroke-width="' + sw + '" stroke-linecap="round" stroke-dasharray="' + (len * p).toFixed(2) + ' ' + len.toFixed(2) + '" transform="rotate(-90 ' + c + ' ' + c + ')" style="stroke:' + col + '"/>' : '') + '</svg>';
}
function rings(pr, size) {   // one ring per part, inside each other
  const sw = 8, gap = 3; let s = '<svg class="rings" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '" aria-hidden="true">'; const c = size / 2;
  pr.parts.forEach((x, k) => {
    const r = c - sw / 2 - k * (sw + gap); if (r < sw) return; const len = 2 * Math.PI * r; const p = x.of ? x.done / x.of : 0;
    s += '<circle cx="' + c + '" cy="' + c + '" r="' + r.toFixed(2) + '" fill="none" stroke-width="' + sw + '" style="stroke:var(--track)"/>';
    if (p > 0) s += '<circle cx="' + c + '" cy="' + c + '" r="' + r.toFixed(2) + '" fill="none" stroke-width="' + sw + '" stroke-linecap="round" stroke-dasharray="' + (len * Math.min(1, p)).toFixed(2) + ' ' + len.toFixed(2) + '" transform="rotate(-90 ' + c + ' ' + c + ')" style="stroke:' + x.col + '"/>';
  });
  return s + '</svg>';
}
function heroCard(D) {
  const pr = progress(D); const d = parseYmd(D);
  const sub = [MON[d.getMonth()] + ' ' + d.getDate(), dayTitle(D)];
  if (SK() && nightOf(D)) { const nl = nightDef(nightOf(D)).label + ' night'; if (nl.toLowerCase() !== sub[1].toLowerCase()) sub.push(nl); }
  const name = P && typeof P.name === 'string' && P.name.trim() ? P.name.trim().slice(0, 24) : 'Angel';
  const pill = statusPill();
  return '<section class="card hero2" aria-label="Today">' + (pill ? '<div class="hpill">' + pill + '</div>' : '') +
    '<h1 class="greet">' + esc(greet(now())) + ',<br>' + esc(name) + '</h1><p class="sub">' + esc(sub.join(' · ')) + '</p>' +
    '<div class="hrow2"><div class="hr">' + rings(pr, 104) + '</div><div class="hnum"><b class="num pct">' + Math.round(pr.pct * 100) + '%</b><span class="cap">' + pr.done + ' of ' + pr.of + ' done</span>' +
    '<ul class="plg">' + pr.parts.map((x) => '<li><i style="background:' + x.col + '"></i>' + esc(x.name) + '<span>' + x.done + '/' + x.of + '</span></li>').join('') + '</ul></div></div></section>';
}
function weekStrip(D) {
  const wk = weekOf(D); const a = parseYmd(wk[0]), b = parseYmd(wk[6]);
  return '<section class="wstrip-w" aria-label="This week"><div class="wsh"><span>' + esc(MON[a.getMonth()] + ' ' + a.getDate() + ' – ' + (a.getMonth() === b.getMonth() ? '' : MON[b.getMonth()] + ' ') + b.getDate()) + '</span><a href="#plan">Calendar' + ic('chev', 'currentColor', 12, 2.6) + '</a></div><div class="wstrip">' +
    wk.map((ds) => {
      const dd = parseYmd(ds); const on = ds === D; const p = ds <= D ? progress(ds) : null; const t = typeOf(ds);
      const mark = tripOn(ds) ? ' trip' : isProtT(t) ? ' prot' : isWorkT(t) ? ' work' : '';
      return '<button type="button" class="wd' + (on ? ' on' : '') + (ds < D ? ' past' : '') + mark + '" data-act="goday" data-d="' + ds + '" aria-label="' + esc(dLong(ds) + ', ' + typeShort(ds) + (p && p.of ? ', ' + Math.round(p.pct * 100) + '% done' : '')) + '">' +
        '<span class="l">' + DAY3[dd.getDay()] + '</span><span class="rw">' + ring(p ? p.pct : 0, 36, 3, on ? '#fff' : 'var(--ok)', on ? 'rgba(255,255,255,.22)' : null) + '<b class="num">' + dd.getDate() + '</b></span><i class="wdot"></i></button>';
    }).join('') + '</div></section>';
}
const dash = '<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>';
const dots3 = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.8" fill="currentColor"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/><circle cx="19" cy="12" r="1.8" fill="currentColor"/></svg>';
function sRow(it, cur, n) {
  const skip = S.done[it.key] === -1; const can = it.kind !== 'shift' && !it.event && it.kind !== 'sleep';
  const late = !it.done && can && !it.allDay && it.winEnd && it.winEnd <= n;
  const circle = can
    ? '<button type="button" class="cc' + (it.done ? (skip ? ' skip' : ' on') : '') + '" data-act="' + (it.done ? 'undone' : 'done') + '" data-key="' + esc(it.key) + '" data-k="c-' + esc(it.key) + '" aria-pressed="' + it.done + '" aria-label="' + esc((it.done ? 'Undo: ' : 'Done: ') + it.title) + '">' + (it.done ? (skip ? dash : ic('check', '#fff', 14, 3.2)) : '') + '</button>'
    : '<span class="cc fix" style="--c:' + cc(it.cat) + '" aria-hidden="true"></span>';
  const note = it.kind === 'shift' && it.end ? 'Until ' + fmtTime(it.end) : skip ? 'Didn’t do it' : it.pushed && !it.done ? 'Pushed' : late ? 'Missed' : it.note ? it.note : '';
  return '<li class="srow' + (it.done ? ' done' : '') + (skip ? ' skipped' : '') + (it === cur ? ' now' : '') + (late ? ' late' : '') + '">' + circle +
    '<button type="button" class="sopen" data-act="open" data-key="' + esc(it.key) + '" data-k="o-' + esc(it.key) + '"><span class="tm num">' + esc(it.allDay ? 'All day' : fmtTime(it.at)) + '</span>' +
    '<span class="grow"><span class="nm">' + esc(it.title) + (it.mine ? ' <span class="mine">added</span>' : '') + '</span>' + (note ? '<span class="nt">' + esc(note.length > 70 ? note.slice(0, 68) + '…' : note) + '</span>' : '') + '</span>' +
    '<span class="dots" aria-hidden="true">' + dots3 + '</span><span class="sr">More for ' + esc(it.title) + '</span></button></li>';
}
function schedCard(D) {
  const st = nowState(D); const n = now().getTime(); const its = items(D);
  const timed = its.filter((i) => !i.allDay); const cnt = timed.filter((i) => i.kind !== 'shift' && !i.event && i.kind !== 'sleep');
  const rows = its.filter((i) => i.allDay).map((i) => sRow(i, st.cur, n)).concat(withFree(timed, n).map((x) => x.free
    ? '<li class="srow free"><span class="cc free" aria-hidden="true"></span><span class="sopen"><span class="tm num">' + esc(fmtTime(new Date(x.from))) + '</span><span class="grow"><span class="nm">Free time</span><span class="nt">' + esc(dur(x.min) + ', until ' + fmtTime(new Date(x.to))) + '</span></span></span></li>'
    : sRow(x, st.cur, n)));
  return '<section class="card sched" aria-label="' + esc(DOW[parseYmd(D).getDay()]) + ' schedule"><div class="ch4"><h2 class="in">' + esc(DOW[parseYmd(D).getDay()]) + ' schedule</h2><span class="r num">' + cnt.filter((i) => i.done).length + '/' + cnt.length + '</span>' +
    '<a class="plus" href="#tell" aria-label="Add something to your day">' + ic('plus', 'currentColor', 16, 2.8) + '</a></div>' +
    (rows.length ? '<ul class="slist">' + rows.join('') + '</ul>' : '<p class="body">Nothing planned today.</p>') + '</section>';
}
const drop = (on) => '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c3.2 4 6 7.4 6 10.6A6 6 0 0 1 6 13.6C6 10.4 8.8 7 12 3z" style="fill:' + (on ? 'var(--water)' : 'transparent') + ';stroke:var(--water)" stroke-width="1.8" stroke-linejoin="round"/></svg>';
function trackCard(D) {
  const t = trackOf(D); const g = waterGoal(); const sg = P && +P.stepsGoal > 0 ? +P.stepsGoal : null;
  const fmt = (x) => Math.round(x).toLocaleString('en-US');
  const done = [t.water >= g, !!t.mood, !!t.energy, t.steps != null].filter(Boolean).length;
  return '<section class="card track" aria-label="Trackers"><div class="ch4"><h2 class="in">Trackers</h2><span class="r num">' + done + '/4</span></div>' +
    '<a class="trow" href="#food"><span class="grow"><span class="nm">Steps</span><span class="nt">' + esc(t.steps != null ? fmt(t.steps) + (sg ? ' of ' + fmt(sg) : '') : 'Tap to log today’s steps') + '</span></span>' +
    (t.steps != null && sg ? ring(t.steps / sg, 30, 3.5, 'var(--p4)') : '') + chev + '</a>' +
    '<div class="tblk"><div class="tlab"><span>Water</span><span class="nt">' + t.water + ' of ' + g + ' glasses</span></div><div class="drops">' +
      range(g).map((k) => '<button type="button" class="drop" data-act="water" data-n="' + (k + 1) + '" data-k="wt-' + (k + 1) + '" aria-pressed="' + (k < t.water) + '" aria-label="' + (k + 1) + ' ' + (k ? 'glasses' : 'glass') + '">' + drop(k < t.water) + '</button>').join('') + '</div></div>' +
    '<div class="tblk"><div class="tlab"><span>Mood</span><span class="nt">' + esc(t.mood || 'How are you?') + '</span></div><div class="seg">' +
      MOODS.map((m) => '<button type="button" data-act="mood" data-m="' + m + '" data-k="md-' + m + '" aria-pressed="' + (t.mood === m) + '">' + m + '</button>').join('') + '</div></div>' +
    '<div class="tblk"><div class="tlab"><span>Energy</span><span class="nt">' + (t.energy ? t.energy + ' of 5' : 'Tap 1 to 5') + '</span></div><div class="seg n5">' +
      range(5).map((k) => '<button type="button" class="num" data-act="energy" data-n="' + (k + 1) + '" data-k="en-' + (k + 1) + '" aria-pressed="' + (t.energy === k + 1) + '">' + (k + 1) + '</button>').join('') + '</div></div></section>';
}
function habitCard(D) {
  const H = habits(); if (!H.length) return '';
  const done = H.filter((x) => hDone(x, D)).length;
  return '<section class="card hab" aria-label="Habits"><div class="ch4"><h2 class="in">Habits</h2><span class="r num">' + done + '/' + H.length + '</span><a class="plus ghost" href="#habits" aria-label="All habits">' + ic('chev', 'currentColor', 14, 2.6) + '</a></div><ul class="slist">' +
    H.map((x) => {
      const on = hDone(x, D);
      const c = x.auto === 'sleep'
        ? '<span class="cc' + (on ? ' on' : '') + ' auto" role="img" aria-label="' + esc(x.name + (on ? ', done' : ', not yet') + ', from your sleep log') + '">' + (on ? ic('check', '#fff', 14, 3.2) : '') + '</span>'
        : '<button type="button" class="cc' + (on ? ' on' : '') + '" data-act="habit" data-h="' + esc(x.id) + '" data-d="' + D + '" data-k="hh-' + esc(x.id) + '" aria-pressed="' + on + '" aria-label="' + esc(x.name) + '">' + (on ? ic('check', '#fff', 14, 3.2) : '') + '</button>';
      return '<li class="srow' + (on ? ' done' : '') + '">' + c + '<span class="sopen"><span class="grow"><span class="nm">' + esc(x.name) + '</span></span><i class="hdot" style="background:' + cc(x.cat) + '"></i></span></li>';
    }).join('') + '</ul></section>';
}
function moneyMini() {
  const M = moneyData(); if (!M) return '';
  const f = moneyFacts(M); const hide = !!S.hideMoney;
  return '<a href="#money" class="card mmini" aria-label="Money"><div class="ch4"><h2 class="in">Money</h2>' + (f.status ? '<span class="mpill ' + f.status + '">' + (f.status === 'ahead' ? 'Ahead' : 'Behind') + '</span>' : '') + chev + '</div>' +
    (f.left != null ? '<div class="mbig num">' + esc(hide ? '•••' : musd(f.left)) + '</div><div class="cap">left until ' + esc(f.pay ? 'payday, ' + dShort(f.pay.date) : 'the end of the list') + '</div>' : '<div class="cap">Waiting for your bank check</div>') + '</a>';
}
function scrSummary() {
  const D = today(); const st = nowState(D);
  let a = nowCard(D, st) + schedCard(D) + redayCard(D);
  let b = trackCard(D) + habitCard(D) + moneyMini() + lumaFood(D) + todoCard().replace('<h2>To-dos</h2>', '<h2 class="sec">To-dos</h2>') + skinPin(D) + workPin(D) + sleepPin(D) + briefPin(D);
  const cu = comingUp(D);
  // cover screen: one column, top to bottom. Open: two even columns, the gap on the fold; the week moves to the right.
  const wk = weekStrip(D);
  return '<div class="tgrid"><div class="tcol">' + heroCard(D) + '<div class="narrow-only">' + wk + '</div>' + a + '</div>' +
    '<div class="tcol"><div class="wide-only">' + wk + '</div>' + b + cu.replace('<h2>Coming up</h2>', '<h2 class="sec">Coming up</h2>') + '</div></div>';
}

/* ---------- Money (Dec 12) ----------
   From the money file the Pi already makes for the TV (pi/money): what's in the bank against the plan's Events
   tab, and the bills and paydays coming up. Nothing here is typed in on the phone. "Hide amounts" works like the
   TV's. */
function moneyData() { return SAMPLE ? (P.demo && P.demo.money) || null : MONEY; }
function musd(n) { n = Math.round(+n || 0); return (n < 0 ? '−$' : '$') + Math.abs(n).toLocaleString('en-US'); }
function moneyFacts(M) {
  const D = today();
  const up = (Array.isArray(M.upcoming) ? M.upcoming : []).filter((x) => x && parseYmd(x.date) && x.date >= D).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).slice(0, 40);
  const pay = up.find((x) => +x.in > 0) || null;
  const before = up.filter((x) => +x.out > 0 && (!pay || x.date <= pay.date));
  const bank = M.actual && isFinite(+M.actual.checking) && M.actual.checking !== null ? +M.actual.checking : null;
  const outs = before.reduce((s, x) => s + (+x.out || 0), 0);
  const status = M.status === 'ahead' || M.status === 'behind' ? M.status : '';
  return { up, pay, before, bank, outs, left: bank == null ? null : bank - outs, status, diff: isFinite(+M.diff) ? Math.abs(+M.diff) : null };
}
function agoText(s) {
  const t = s && Date.parse(s); if (!t) return '';
  const m = Math.round((now().getTime() - t) / 6e4);
  return m < 60 ? 'checked ' + Math.max(1, m) + ' min ago' : m < 48 * 60 ? 'checked ' + Math.round(m / 60) + ' h ago' : 'checked ' + Math.round(m / 1440) + ' days ago';
}
function scrMoney() {
  const M = moneyData();
  const eye = '<button type="button" class="eye" data-act="hidemoney" data-k="hidemoney" aria-pressed="' + !!S.hideMoney + '">' + (S.hideMoney ? 'Show amounts' : 'Hide amounts') + '</button>';
  let h = head('Money', { sub: 'From your bank checks and your plan' });
  if (!M) return h + '<section class="card first"><div class="big flat">Your money shows up here once your Pi sends it.</div><p class="body">It’s the same money file as the card on your TV: your bank against your plan, and the bills and paydays coming up.</p></section>';
  const f = moneyFacts(M); const hide = !!S.hideMoney; const $ = (n) => (hide ? '•••' : musd(n));
  const old = M.actual && Date.parse(M.actual.checked) && now().getTime() - Date.parse(M.actual.checked) > 2 * 864e5;
  h += '<section class="card first mhero" aria-label="Left until payday"><div class="ch4"><span class="cap">Left until ' + esc(f.pay ? 'payday · ' + dShort(f.pay.date) : 'your last bill') + '</span>' + eye + '</div>' +
    (f.left != null ? '<div class="mhuge num' + (f.left < 0 ? ' neg' : '') + '">' + esc($(f.left)) + '</div><p class="cap">In the bank ' + esc($(f.bank)) + ' − ' + esc(plural(f.before.length, 'bill')) + ' before then ' + esc($(f.outs)) + '</p>'
      : '<div class="mhuge soft">—</div><p class="cap">Waiting for the next bank check.</p>') +
    (f.status ? '<p class="mstat ' + f.status + '"><i></i>' + (f.status === 'ahead' ? 'Ahead of your plan' : 'Behind your plan') + (f.diff != null ? ' by ' + esc($(f.diff)) : '') + '</p>' : '') +
    (M.actual && M.actual.checked ? '<p class="cap' + (old ? ' warn' : '') + '">Bank ' + esc(agoText(M.actual.checked)) + '</p>' : '') + '</section>';
  const ins = f.up.filter((x) => +x.in > 0).slice(0, 3).reduce((s, x) => s + (+x.in || 0), 0);
  const tot = Math.max(1, ins + f.outs, f.bank || 0);
  if (f.before.length) {
    h += '<section class="card gap" aria-label="Bills before payday"><div class="ch4"><h2 class="in">Before payday</h2><span class="r">' + esc($(f.outs)) + '</span></div>' +
      '<div class="mbar" role="img" aria-label="' + esc(hide ? 'Bills before payday' : 'Bills before payday: ' + f.before.map((x) => x.title + ' ' + musd(x.out)).join(', ')) + '">' +
      f.before.map((x, k) => '<i style="flex:' + Math.max(0.6, (+x.out || 0) / tot * 100).toFixed(1) + ';background:var(--b' + (k % 5) + ')"></i>').join('') +
      (f.left > 0 ? '<i class="rest" style="flex:' + (f.left / tot * 100).toFixed(1) + '"></i>' : '') + '</div>' +
      '<ul class="mleg">' + f.before.slice(0, 5).map((x, k) => '<li><i style="background:var(--b' + (k % 5) + ')"></i>' + esc(x.title) + '</li>').join('') + (f.left > 0 ? '<li><i class="rest"></i>Left</li>' : '') + '</ul></section>';
  }
  h += '<h2 class="sec">Coming up</h2>';
  h += f.up.length ? '<ul class="card list mlist" aria-label="Bills and paydays coming up">' + f.up.slice(0, 14).map((x) => {
    const inn = +x.in > 0; const d = parseYmd(x.date);
    return '<li><span class="mdate"><b class="num">' + d.getDate() + '</b><span>' + esc(MON[d.getMonth()]) + '</span></span><span class="grow"><span class="nm">' + esc(x.title || (inn ? 'Money in' : 'Bill')) + '</span><span class="nt">' + esc(dName(x.date)) + '</span></span>' +
      '<span class="amt num' + (inn ? ' in' : '') + '">' + esc(hide ? '•••' : (inn ? '+' : '−') + musd(inn ? x.in : x.out).replace('−', '')) + '</span></li>';
  }).join('') + '</ul>' : '<section class="card"><p class="body tight">No bills or paydays on the list.</p></section>';
  if (M.actual && M.actual.savings != null && isFinite(+M.actual.savings)) h += '<section class="card gap"><div class="ch4"><span class="t">Savings</span><span class="r num big2">' + esc($(+M.actual.savings)) + '</span></div></section>';
  h += '<p class="foot">Your Pi works this out from your bank checks and the Events tab of your plan. To fix a bill, tell Luma.</p>';
  return h;
}

/* ---------- render ---------- */
const SCREENS = { summary: scrSummary, plan: scrPlan, money: scrMoney, tell: scrTell, skin: scrSkin, habits: scrHabits, sleep: scrSleep, trips: scrTrips, browse: scrBrowse, brief: scrBrief, food: scrFood, weeks: scrWeeks, reday: scrReday };
const PARENT = { tell: 'summary', skin: 'summary', sleep: 'summary', trips: 'browse', brief: 'summary', food: 'summary', weeks: 'browse', reday: 'summary' };
function route() { const r = location.hash.replace(/^#/, ''); return SCREENS[r] ? r : 'summary'; }
function render() {
  memo = {};
  const r = route(); if (!lastRoute) lastRoute = r;
  const fk = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.k : null;
  let html;
  try { html = SCREENS[r](); } catch (e) {
    console.error(e);
    html = '<header class="top"><div class="titleRow"><h1>ANGEL</h1></div></header><section class="card first"><div class="big">Something in the plan tripped me up.</div><p class="body">' + esc(e && e.message) + '</p><p class="body">Luma can check the plan file against PLANNER-FORMAT.md.</p></section>';
  }
  app.innerHTML = html;
  const cur = TOP.includes(r) ? r : T.from || PARENT[r];
  tabsEl.innerHTML = '<div class="pills"><span class="me" aria-hidden="true">A</span>' + TOP.map((x) =>   // Dec 12: pills along the top, after the planner Angel sent
    '<a href="#' + x + '"' + (x === cur ? ' aria-current="page"' : '') + '>' + esc(TITLES[x]) + '</a>').join('') + '</div>';
  // the sheet: a step opened by a tap. Keep its scroll spot when it redraws.
  const old = sheetEl.querySelector('.panel'); const top = old ? old.scrollTop : 0;
  let sh = '';
  try { sh = sheetHtml(); } catch (e) { console.error(e); T.sheet = null; }
  const open = !!sh;
  if (!open && sheetEl.classList.contains('open') && !sheetEl.classList.contains('closing')) {   // slide it down, then clear it
    sheetEl.classList.add('closing');
    setTimeout(() => { if (!T.sheet) { sheetEl.innerHTML = ''; sheetEl.classList.remove('open'); } sheetEl.classList.remove('closing'); }, 230);
  } else if (open || !sheetEl.classList.contains('closing')) {
    sheetEl.classList.remove('closing'); sheetEl.innerHTML = sh; sheetEl.classList.toggle('open', open);
  }
  ROOT.classList.toggle('locked', open);
  app.inert = open; tabsEl.inert = open;
  if (open && !T.sheetNew) { const p = sheetEl.querySelector('.panel'); if (p) p.scrollTop = top; }
  const byK = (k) => document.querySelector('[data-k="' + (window.CSS && CSS.escape ? CSS.escape(k) : k) + '"]');
  let el = null;
  if (open && T.sheetNew) { T.sheetNew = false; el = document.getElementById('sheetTitle'); }
  else if (T.refocus) { el = byK(T.refocus); T.refocus = null; }
  else if (fk) el = byK(fk);
  if (!el && open && (!document.activeElement || document.activeElement === document.body)) el = document.getElementById('sheetTitle');   // the tapped button went away
  if (el) el.focus({ preventScroll: true });
}

/* ---------- taps ---------- */
function toggleKey(k) { if (S.done[k]) delete S.done[k]; else S.done[k] = Date.now(); }
const iso = (ms) => new Date(ms).toISOString();
const ACT = {
  open(b) { if (!findItem(b.dataset.key)) return; if (!T.sheet) T.sheetFrom = b.dataset.k || null; T.sheet = { key: b.dataset.key }; T.sheetNew = true; },
  close() { closeSheet(); },
  done(b) {
    const it = findItem(b.dataset.key); if (!it) return;
    S.done[it.key] = Date.now(); if (it.habit) S.done[it.ds + '|h:' + it.habit] = Date.now();
    queue('done', { key: it.key, title: it.title });
  },
  undone(b) {
    const it = findItem(b.dataset.key); if (!it) return;
    delete S.done[it.key]; if (it.habit) delete S.done[it.ds + '|h:' + it.habit];
    queue('undone', { key: it.key, title: it.title });
  },
  skip(b) { S.done[b.dataset.key] = -1; queue('skip', { key: b.dataset.key }); },
  push(b) {   // Dec 11: push 15 moves the rest of the day with it, up to the next thing that can't move (a shift, leaving for work, an event)
    const it = findItem(b.dataset.key); if (!it) { const k = b.dataset.key; S.push[k] = (S.push[k] || 0) + 15; return; }
    const its = items(it.ds).filter((i) => !i.allDay); const ix = its.indexOf(it);
    const fixed = (i) => i.event || isAnchor(i);   // work, the dog, anything the plan marks fixed
    S.push[it.key] = (S.push[it.key] || 0) + 15;
    for (let j = ix + 1; j < its.length; j++) { const o = its[j]; if (fixed(o)) break; if (o.done) continue; S.push[o.key] = (S.push[o.key] || 0) + 15; }
    queue('push', { key: it.key, title: it.title, minutes: 15 });
  },
  sleep(b) { if (b.dataset.key) S.done[b.dataset.key] = Date.now(); S.sleeping = now().getTime(); queue('asleep', { at: iso(S.sleeping) }); },
  up(b) {
    const end = b.dataset.at ? +b.dataset.at : now().getTime();
    if (S.sleeping && end - S.sleeping >= 20 * 6e4) { S.sleep.push({ s: S.sleeping, e: end }); queue('sleep', { start: iso(S.sleeping), end: iso(end) }); }   // shorter than 20 min: a mis-tap, not sleep
    const was = S.sleeping; S.sleeping = null; S.sleep = S.sleep.slice(-400); memo = {};
    let D = today();
    if (!b.dataset.at) {   // up before the plan says: his day starts now
      const n = now().getTime(); const nx = shift(D, 1); const sl = items(D).find((i) => i.kind === 'sleep');
      const mainSleep = !!b.dataset.next || (!!was && (!sl || was >= sl.at.getTime() - 3 * 36e5));   // not a nap
      if (!S.woke) S.woke = {};
      if (mainSleep && n < dayStart(nx).getTime()) S.woke[nx] = n;
      else if (n < dayStart(D).getTime()) S.woke[D] = n;
      Object.keys(S.woke).forEach((x) => { if (x < shift(D, -60)) delete S.woke[x]; });
      memo = {}; D = today();
    }
    const w = items(D).find((i) => i.kind === 'wake'); if (w) S.done[w.key] = Date.now();
    if (b.dataset.key) S.done[b.dataset.key] = Date.now();
  },
  clearsleep() { S.sleeping = null; },
  unreday() { const D = today(); [shift(D, -1), D, shift(D, 1)].forEach((d) => { delete S.reday[d]; }); queue('dayplan', { cleared: true }); T.redayMsg = 'Back to your usual routine.'; },
  habit(b) { const k = b.dataset.d + '|h:' + b.dataset.h; toggleKey(k); queue('habit', { day: b.dataset.d, habit: b.dataset.h, done: !!S.done[k] }); },
  toggle(b) {
    const k = b.dataset.key;
    if (b.dataset.buy) { if (S.buy[b.dataset.buy]) delete S.buy[b.dataset.buy]; else S.buy[b.dataset.buy] = Date.now(); queue('bought', { key: b.dataset.buy, done: !!S.buy[b.dataset.buy] }); return; }
    if (b.dataset.list) {
      const ds = b.dataset.d; const list = b.dataset.list; const hb = skinHabit(list); const hk = ds + '|h:' + (hb || 'skin-' + list);
      const steps = stepsFor(list, ds).filter((s) => !s.skip).map((s) => ds + '|skin:' + list + ':' + s.i);
      if (S.done[hk]) steps.forEach((x) => { S.done[x] = S.done[x] || Date.now(); });
      toggleKey(k);
      if (steps.every((x) => S.done[x])) S.done[hk] = S.done[hk] || Date.now(); else delete S.done[hk];
      if (!hb) { const u = items(ds).find((i) => i.kind === 'skinUp'); if (u) { if (S.done[hk]) S.done[u.key] = S.done[u.key] || Date.now(); else delete S.done[u.key]; } }
      queue('check', { key: k, done: !!S.done[k], allDone: !!S.done[hk] });
      return;
    }
    if (b.dataset.step) {   // a step's own checklist, like getting ready: all checked = the step is done
      const it = findItem(b.dataset.step); if (!it || !it.list) { toggleKey(k); return; }
      const keys = it.list.map((_, i) => it.key + '|li:' + i);
      if (S.done[it.key] > 0) keys.forEach((x) => { S.done[x] = S.done[x] || Date.now(); });
      toggleKey(k);
      if (keys.every((x) => S.done[x])) { S.done[it.key] = S.done[it.key] > 0 ? S.done[it.key] : Date.now(); if (it.habit) S.done[it.ds + '|h:' + it.habit] = S.done[it.ds + '|h:' + it.habit] || Date.now(); }
      else { delete S.done[it.key]; if (it.habit) delete S.done[it.ds + '|h:' + it.habit]; }
      queue('check', { key: k, done: !!S.done[k], allDone: !!S.done[it.key] });
      return;
    }
    toggleKey(k);
    queue('check', { key: k, done: !!S.done[k] });
  },
  unmeal(b) { const id = b.dataset.id; if (!S.meals.some((m) => m.id === id)) return; S.meals = S.meals.filter((m) => m.id !== id); queue('unmeal', { id }); },
  calm() { const D = today(); if (!S.calm.includes(D)) S.calm.push(D); queue('calm', { day: D, on: true }); },
  uncalm() { const D = today(); S.calm = S.calm.filter((c) => c !== D); queue('calm', { day: D, on: false }); },
  pick(b) { T.sel = b.dataset.d; },
  goday(b) { T.sel = b.dataset.d; T.from = 'plan'; location.hash = '#plan'; },
  water(b) { const D = today(); const n = Math.max(0, Math.min(16, +b.dataset.n || 0)); S.water[D] = S.water[D] === n ? n - 1 : n; trim(S.water); queue('track', { day: D, water: S.water[D] }); },
  mood(b) { const D = today(); const m = MOODS.includes(b.dataset.m) ? b.dataset.m : ''; if (S.mood[D] === m) delete S.mood[D]; else S.mood[D] = m; trim(S.mood); queue('track', { day: D, mood: S.mood[D] || null }); },
  energy(b) { const D = today(); const n = Math.max(1, Math.min(5, +b.dataset.n || 0)); if (S.energy[D] === n) delete S.energy[D]; else S.energy[D] = n; trim(S.energy); queue('track', { day: D, energy: S.energy[D] || null }); },
  hidemoney() { S.hideMoney = !S.hideMoney; },
  outfit(b) { const k = b.dataset.o; if (S.outfits[k]) delete S.outfits[k]; else S.outfits[k] = 1; },
  fix(b) { const f = T.tell && T.tell.fixes[+b.dataset.i]; if (f) f.fn(); },
  pickday(b) { if (T.tell && T.tell.raw) tell(T.tell.raw, b.dataset.d); },
  chip(b) { tell(b.dataset.text); },
  undo(b) { undoEntry(b.dataset.id); T.tell = null; },
  reset() { S = FRESH(); memo = {}; seed(); T.tell = null; T.sel = null; T.sheet = null; T.drafts = {}; },
  unpair() {   // takes the key off this phone. What's on the phone stays; it comes back when he pairs again.
    if (!window.confirm('Unpair this phone? It stops syncing with your Pi until you pair again from your TV.')) return;
    Vault.unpair().then(() => { P = null; location.replace(location.pathname); });
  }
};
const AUTOCLOSE = { done: 1, skip: 1, push: 1, sleep: 1, up: 1 };   // these finish what the sheet was for
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (!b || !ACT[b.dataset.act] || !P) return;
  memo = {};
  const inSheet = !!b.closest('#sheet');
  ACT[b.dataset.act](b, e);
  if (inSheet && AUTOCLOSE[b.dataset.act] && !b.dataset.stay) closeSheet();
  commit();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && T.sheet) { e.preventDefault(); closeSheet(); render(); }
});
document.addEventListener('submit', (e) => {
  const f = e.target; if (!P) return;
  if (f.dataset.form === 'tell') {
    e.preventDefault(); const inp = f.querySelector('input'); const v = inp ? inp.value : '';
    if (!v.trim()) return;
    tell(v); commit();
    const el = document.getElementById('tellIn'); if (el) el.blur();
  }
  if (f.dataset.form === 'sleep') {
    e.preventDefault();
    const s = parseT(f.elements.s.value), en = parseT(f.elements.e.value); const msg = f.querySelector('[data-msg]');
    if (s == null || en == null) return;
    const n = now(); let end = new Date(n.getFullYear(), n.getMonth(), n.getDate(), 0, en); if (end > n) end = addDays(end, -1);
    let start = new Date(end.getFullYear(), end.getMonth(), end.getDate(), 0, s); if (start >= end) start = addDays(start, -1);
    const mins = (end - start) / 6e4;
    if (mins < 30 || mins > 16 * 60) { if (msg) msg.textContent = 'That’s ' + dur(mins) + '. Check the times.'; return; }
    S.sleep.push({ s: start.getTime(), e: end.getTime() }); S.sleep.sort((a, b) => a.e - b.e);
    queue('sleep', { start: iso(start.getTime()), end: iso(end.getTime()), added: true });
    commit();
  }
  if (f.dataset.form === 'reday') {   // "Change my day": when he sleeps and when he's up
    e.preventDefault();
    const sIn = f.elements.s, uIn = f.elements.u; const msg = f.querySelector('[data-msg]');
    const was = (x) => x.value && x.value === x.dataset.was;   // left as the plan had it
    const say = (t) => { if (msg) msg.textContent = t; };
    const sM = was(sIn) ? null : parseT(sIn.value), uM = was(uIn) ? null : parseT(uIn.value);   // a time left as the plan had it isn't a change
    if (sM == null && uM == null) return say(sIn.value || uIn.value ? 'Change a time first.' : 'Add when you’re going to sleep, when you’re getting up, or both.');
    const n = now(); const D = today();
    const nextAt = (min, after) => { let k = 0, d; do { d = new Date(after.getFullYear(), after.getMonth(), after.getDate() + k++, 0, min); } while (d <= after); return d; };
    let sleepAt = null, sleepDay = null, upAt = null, upDay;
    if (sM != null) {
      sleepAt = nextAt(sM, new Date(n.getTime() - 36e5));   // going to sleep now counts, up to an hour ago
      if (sleepAt - n > 18 * 36e5) return say(fmtTime(sleepAt) + ' is ' + dur((sleepAt - n) / 6e4) + ' from now. Pick a time in the next 18 hours. A sleep you already had goes in your sleep log.');
      sleepDay = sleepAt < dayStart(D) ? shift(D, -1) : D;   // before today's plan starts, it's last night's sleep
      upDay = shift(sleepDay, 1);
      const sh = shiftOf(sleepDay);
      if (sh && sh.end && sleepAt >= sh.at && sleepAt < sh.end) return say('You’re at work then, until ' + fmtTime(sh.end) + '.');
      if (uM != null) upAt = nextAt(uM, sleepAt);
      else if (sleepAt.getTime() > dayStart(upDay).getTime() - 3 * 36e5) return say(sleepAt > dayStart(upDay) ? 'That’s after you’re meant to be up at ' + fmtTime(dayStart(upDay)) + '. Add when you’re getting up too.' : 'That’s only ' + dur((dayStart(upDay) - sleepAt) / 6e4) + ' before you’re meant to be up at ' + fmtTime(dayStart(upDay)) + '. Add when you’re getting up too.');
      const m = upAt ? (upAt - sleepAt) / 6e4 : 60;
      if (m < 30 || m > 16 * 60) return say('That’s ' + dur(m) + ' of sleep. Check the times.');
    } else {
      upAt = nextAt(uM, n);
      const started = n >= dayStart(D); upDay = started ? shift(D, 1) : D;
      const bed = items(D).find((i) => i.kind === 'sleep');
      if (started && bed && upAt < bed.at) return say('That’s before you’re meant to sleep at ' + fmtTime(bed.at) + '. Add when you’re going to sleep too.');
    }
    if (sleepAt) S.reday[sleepDay] = Object.assign({}, S.reday[sleepDay], { sleep: sleepAt.getTime() });
    if (upAt) S.reday[upDay] = Object.assign({}, S.reday[upDay], { up: upAt.getTime() });
    Object.keys(S.reday).forEach((x) => { if (x < shift(D, -30)) delete S.reday[x]; });
    queue('dayplan', { sleep: sleepAt ? iso(sleepAt.getTime()) : null, up: upAt ? iso(upAt.getTime()) : null });
    T.redayMsg = 'Done. Your day’s rebuilt around it.';
    f.querySelectorAll('input').forEach((x) => x.blur());
    commit();
  }
  if (f.dataset.form === 'steps') {
    e.preventDefault();
    const inp = f.querySelector('input'); const v = inp ? Math.round(parseFloat(String(inp.value).replace(/,/g, ''))) : NaN; const msg = f.parentNode.querySelector('[data-msg]');
    if (!(v >= 0 && v <= 100000)) { if (msg) msg.textContent = 'Type today’s steps first.'; if (inp) inp.focus(); return; }
    const D = today(); S.steps = (S.steps || []).filter((p) => p.ds !== D).concat([{ ds: D, n: v, at: Date.now() }]).slice(-400);
    queue('steps', { day: D, steps: v });
    if (inp) inp.blur();
    commit();
  }
  if (f.dataset.form === 'weight') {
    e.preventDefault();
    const inp = f.querySelector('input'); const v = inp ? Math.round(parseFloat(inp.value) * 10) / 10 : NaN; const msg = f.parentNode.querySelector('[data-msg]');
    if (!(v >= 60 && v <= 700)) { if (msg) msg.textContent = 'Type your weight in pounds first.'; if (inp) inp.focus(); return; }
    const D = today(); S.weights = (S.weights || []).filter((p) => p.ds !== D).concat([{ ds: D, lb: v, at: Date.now() }]).slice(-400);
    queue('weight', { day: D, lb: v });
    if (inp) inp.blur();
    commit();
  }
  if (f.dataset.form === 'meal') {
    e.preventDefault();
    const ta = f.querySelector('textarea'); const v = ta ? ta.value.replace(/\s+/g, ' ').trim().slice(0, 300) : '';
    const msg = f.querySelector('[data-msg]');
    if (!v) { if (msg) msg.textContent = 'Type what you ate first.'; if (ta) ta.focus(); return; }
    logMeal(f.dataset.d || today(), f.dataset.key || '', v);
    if (ta) { T.drafts[ta.dataset.k] = ''; ta.blur(); }
    commit();
  }
});
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'tellIn') T.draft = t.value;
  if (t.tagName === 'TEXTAREA' && t.dataset.k) T.drafts[t.dataset.k] = t.value;
  if (t.hasAttribute && t.hasAttribute('data-search')) {
    const q = t.value.trim().toLowerCase(); let any = false;
    app.querySelectorAll('[data-row]').forEach((li) => { const hit = !q || li.dataset.row.indexOf(q) >= 0; li.hidden = !hit; any = any || hit; });
    const none = app.querySelector('[data-none]'); if (none) none.hidden = any;
  }
});
/* Dec 11, Angel: "pressing on it, it takes you to another screen, and it just feels so crappy." Screens now move like
   a phone app's: a page slides in from the right, back slides it away, tabs fade, and each tab keeps its scroll spot. */
const SCROLL = {};
let lastRoute = null;
function moveTo(r, prev) {
  const kind = TOP.includes(r) && TOP.includes(prev) ? 'tab' : TOP.includes(r) ? 'pop' : 'push';
  if (prev && TOP.includes(prev)) SCROLL[prev] = window.scrollY;
  const y = kind === 'push' ? 0 : SCROLL[r] || 0;
  const draw = () => { render(); window.scrollTo(0, y); };
  const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (calm || !prev || prev === r) { draw(); return; }
  ROOT.dataset.nav = kind;
  if (document.startViewTransition) {
    const vt = document.startViewTransition(draw);
    vt.finished.finally(() => { if (ROOT.dataset.nav === kind) delete ROOT.dataset.nav; });
  } else {
    draw(); app.classList.remove('nav-in'); void app.offsetWidth; app.classList.add('nav-in');
    setTimeout(() => { app.classList.remove('nav-in'); delete ROOT.dataset.nav; }, 320);
  }
}
document.addEventListener('toggle', (e) => { if (e.target && e.target.matches && e.target.matches('[data-more]')) T.moreOpen = e.target.open; }, true);   // stays open when the screen redraws
window.addEventListener('hashchange', () => {
  if (/(^|[#&])pair=1~/.test(location.hash)) { boot(); return; }   // a code from the TV, opened in a tab that was already here
  if (!P || !S) return;
  const r = route(); const prev = lastRoute; lastRoute = r;
  if (TOP.includes(r)) T.from = r;
  if (r !== 'tell') T.tell = null;
  T.sheet = null; T.sheetFrom = null; T.refocus = null;
  moveTo(r, prev);
});

/* ---------- his plan and calendar, from the Pi ---------- */
const validPlan = (j) => !!(j && typeof j === 'object' && j.format === 1 && j.dayTypes && typeof j.dayTypes === 'object');
function getJSON(url) { return fetch(url, { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }); }
function seed() {
  const dm = P.demo || {}; const D = today();
  Object.keys(dm.habits || {}).forEach((id) => { const b = String(dm.habits[id]); for (let k = 0; k < b.length; k++) if (b[k] === '1') S.done[shift(D, k - b.length) + '|h:' + id] = 1; });
  (dm.habitsToday || []).forEach((id) => { S.done[D + '|h:' + id] = 1; });
  (dm.doneToday || []).forEach((id) => { S.done[D + '|' + id] = 1; });
  const hrs = Array.isArray(dm.sleep) ? dm.sleep : [];
  hrs.forEach((hr, k) => { const ds = shift(D, k - hrs.length + 1); const e = dayStart(ds).getTime() - (+dm.wokeEarlyMin || 0) * 6e4; S.sleep.push({ s: Math.round(e - hr * 36e5), e }); });
  S.steps = S.steps || []; (Array.isArray(dm.steps) ? dm.steps : []).forEach((n, k, a) => { if (n != null) S.steps.push({ ds: shift(D, -(a.length - 1 - k)), n: +n, at: 0 }); });   // one a day, ending today
  (Array.isArray(dm.weights) ? dm.weights : []).forEach((lb, k, a) => { if (lb) S.weights.push({ ds: shift(D, -(a.length - 1 - k) * 2), lb: +lb, at: 0 }); });   // one every other day, ending today
  const tr = dm.track || {}; if (tr.water) S.water[D] = +tr.water; if (tr.mood) S.mood[D] = tr.mood; if (tr.energy) S.energy[D] = +tr.energy;
  S.seeded = 1;
}
function loadMoney() { const m = load('money', null); if (m && typeof m === 'object') MONEY = m; }
function loadWeeks() { const w = load('weeks', null); if (w && Array.isArray(w.weeks)) WEEKS = w; }
function loadCal() { const c = load('cal', null); if (c && Array.isArray(c.list)) { CAL = c.list; CALSRC = 'cached'; CALAT = c.at || ''; } }
/* One read of pi.bin. true when something the app shows changed. */
function pull(fresh) {
  if (!syncOn()) return Promise.resolve(false);
  return Vault.readPi(fresh).then((m) => {
    T.piOk = Date.now(); T.pullErr = ''; T.lockBad = false;
    if (!m) { if (P && SOURCE === 'cached') { SOURCE = T.piSource || 'pi'; return true; } return false; }
    let changed = false;
    if (validPlan(m.plan)) { changed = JSON.stringify(m.plan) !== JSON.stringify(P); P = m.plan; save('plan', m.plan); }
    T.piSource = m.planSource === 'base' ? 'base' : 'pi'; save('piSource', T.piSource);
    if (P) { changed = changed || SOURCE !== T.piSource; SOURCE = T.piSource; }
    const prob = typeof m.planProblem === 'string' ? m.planProblem : '';
    changed = changed || prob !== PROBLEM; PROBLEM = prob;
    if (m.cal && typeof m.cal === 'object' && Array.isArray(m.cal.calendar)) {
      const list = readCal(m.cal); const upd = typeof m.cal.updated === 'string' ? m.cal.updated : '';
      changed = changed || CALSRC !== 'pi' || JSON.stringify(list) !== JSON.stringify(CAL);
      CAL = list; CALSRC = 'pi'; CALAT = upd; save('cal', { at: upd, list });
    }
    if (m.money && typeof m.money === 'object' && (m.money.actual || m.money.plan || Array.isArray(m.money.upcoming))) {
      changed = changed || JSON.stringify(m.money) !== JSON.stringify(MONEY); MONEY = m.money; save('money', m.money);
    }
    if (m.weeks && typeof m.weeks === 'object' && Array.isArray(m.weeks.weeks)) {
      changed = changed || JSON.stringify(m.weeks) !== JSON.stringify(WEEKS); WEEKS = m.weeks; save('weeks', m.weeks);
    }
    if (S && Array.isArray(m.ack) && S.outbox.length) {   // what the Pi has picked up leaves the outbox
      const got = new Set(m.ack); const n = S.outbox.length;
      S.outbox = S.outbox.filter((x) => !got.has(x.id)); if (S.outbox.length !== n) save('state', S);
    }
    if (typeof m.got === 'number' && m.got < Vault.sentSeq() && Date.now() - (S && S.syncAt || 0) > 60000) { T.resend = true; setTimeout(flush, 500); }
    memo = {}; return changed;
  }, (e) => { T.pullErr = (e && e.message) || 'Your Pi didn’t answer just now.'; T.lockBad = !!(e && e.code === 'lock'); return true; });
}

/* ---------- pairing: the code on his TV ---------- */
const standalone = () => navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
function pairScreen(msg) {
  tabsEl.innerHTML = '';
  const copied = T.pairText && !standalone();
  app.innerHTML = '<header class="top"><div class="titleRow"><h1>App Angel</h1></div></header>' +
    (copied
      ? '<section class="card first pair"><div class="big">Paired.</div><p class="body">One more step puts App Angel on your Home Screen:</p>' +
        '<ol class="body steps"><li>Tap <b>Copy key</b>.</li><li>Tap Share, then <b>Add to Home Screen</b>.</li><li>Open App Angel from your Home Screen and tap <b>Paste key</b>.</li></ol>' +
        '<div class="btns"><button type="button" class="btn primary" id="pCopy">Copy key</button><button type="button" class="btn" id="pGo">Use it here instead</button></div>' +
        '<p class="body small" id="pNote">The key unlocks your data. It stays on this phone and your Pi.</p></section>'
      : '<section class="card first pair"><div class="big">Pair with your Pi</div>' +
        '<ol class="body steps"><li>Luma puts a code on your TV.</li><li>Point your iPhone camera at it and tap the link.</li><li>In Safari, tap <b>Copy key</b>. Then come back here and tap <b>Paste key</b>.</li></ol>' +
        '<div class="btns"><button type="button" class="btn primary" id="pPaste">Paste key</button></div>' +
        '<label class="pbox" id="pBox" hidden><span class="body small">If Paste doesn’t work, press in the box, tap Paste, then Pair.</span><textarea id="pText" rows="3" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea><button type="button" class="btn" id="pDo">Pair</button></label>' +
        '<p class="body small" id="pNote">' + esc(msg || 'Your data is locked with a key only this phone and your Pi have. Nobody else can read it, GitHub included.') + '</p></section>');
  const $ = (id) => document.getElementById(id);
  const note = (t) => { const n = $('pNote'); if (n) n.textContent = t; };
  const tryPair = (text) => {
    if (!Vault.looksLikeKey(text)) { note('That isn’t the key from your TV. Scan the code on the TV again.'); const bx = $('pBox'); if (bx) bx.hidden = false; return; }
    Vault.pair(text).then((ok) => {
      if (!ok) { note('That key didn’t work. Scan the code on the TV again.'); return; }
      try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText('').catch(() => {}); } catch (e) { /* nothing to clear */ }
      T.pairText = ''; boot();
    });
  };
  if ($('pCopy')) $('pCopy').addEventListener('click', () => {
    const done = () => note('Copied. Now Share, then Add to Home Screen. Open it and tap Paste key.');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(T.pairText).then(done, () => note('Copy didn’t work here. Use it in Safari instead.'));
  });
  if ($('pGo')) $('pGo').addEventListener('click', () => { T.pairText = ''; boot(); });
  if ($('pPaste')) $('pPaste').addEventListener('click', () => {
    if (navigator.clipboard && navigator.clipboard.readText) navigator.clipboard.readText().then(tryPair, () => { $('pBox').hidden = false; note('Paste wasn’t allowed. Use the box below.'); });
    else { $('pBox').hidden = false; }
  });
  if ($('pDo')) $('pDo').addEventListener('click', () => tryPair($('pText').value));
}
function waitScreen() {
  tabsEl.innerHTML = '';
  app.innerHTML = '<header class="top"><div class="titleRow"><h1>App Angel</h1></div></header><section class="card first"><div class="big">Waiting for your Pi…</div>' +
    '<p class="body">' + esc(T.pullErr || 'It sends your plan within a minute of pairing.') + '</p></section>';
}

function start() {
  if (SAMPLE) { const pin = parseLocal(P.demo && P.demo.now); if (pin) OFFSET = pin - Date.now(); }
  loadState();
  if (SAMPLE && !S.seeded) { memo = {}; seed(); save('state', S); }
  const r = route(); if (TOP.includes(r)) T.from = r;
  render(); flush();
}
function boot() {
  const fail = (e) => { app.innerHTML = '<section class="card first"><div class="big">App Angel couldn’t load.</div><p class="body">' + esc(e && e.message) + '</p></section>'; };
  if (FORCE_SAMPLE) {   // the demo: made-up data, never his calendar
    getJSON('planner.sample.json?v=' + encodeURIComponent(BUILD)).then((s) => { P = s; SAMPLE = true; SOURCE = 'sample'; NS = 'angel-app-sample:'; start(); }).catch(fail);
    return;
  }
  if (window.top !== window.self) { app.textContent = 'App Angel only opens on its own, not inside another page.'; return; }   // no one can frame it and steer his taps
  if (!window.Vault || !Vault.ok()) { fail(new Error('This phone’s browser can’t lock your data. Update iOS, then open App Angel again.')); return; }
  const hash = location.hash || '';
  Vault.init().then((paired) => {
    if (!/(^|[#&])pair=1~/.test(hash)) return paired;
    history.replaceState(null, '', location.pathname + location.search);   // the key never stays in the address
    return Vault.pair(hash).then((ok) => { if (ok && !standalone()) T.pairText = hash.replace(/^#/, ''); return ok || paired; });
  }).then((paired) => {
    if (T.pairText) { pairScreen(); return; }
    if (!paired) { pairScreen(); return; }
    const restore = load('state', null) ? Promise.resolve() : Vault.readPhone().then((m) => { if (m && m.state && typeof m.state === 'object' && m.state.v === 1) save('state', Object.assign(m.state, { outbox: [] })); }, () => {});
    return restore.then(() => {
      const c = load('plan', null); T.piSource = load('piSource', 'pi'); loadCal(); loadWeeks(); loadMoney();
      if (validPlan(c)) { P = c; SOURCE = 'cached'; start(); pull(false).then((ch) => { if (ch && !editing()) render(); flush(); }); return; }
      waitScreen();
      const wait = () => pull(true).then(() => { if (P) { start(); return; } if (T.lockBad) { pairScreen(T.pullErr); return; } waitScreen(); setTimeout(wait, 10000); });
      wait();
    });
  }).catch(fail);
}
function refresh() {
  if (FORCE_SAMPLE || !P) return;
  pull(false).then((changed) => { if ((changed || PROBLEM || T.syncErr) && !editing()) render(); flush(); });
}
const editing = () => { const a = document.activeElement; return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };
setInterval(() => { if (P && S && !editing()) { render(); flush(); } }, 30000);
setInterval(() => { if (!document.hidden) refresh(); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && P) { refresh(); if (!editing()) render(); flush(); } });
boot();
})();
