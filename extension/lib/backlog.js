// "Việc còn nợ": important tasks from the last few days that were neither done on their day
// nor made up later. Only tests count here (full, half, checkpoint, Part sets from Parroto);
// redo items, vocabulary and dictation already roll over on their own.

import { addDays, planDay } from './dates.js';
import { buildDay } from './plan.js';
import { isCheckpoint } from './progress.js';
import { LISTENING_PARTS, READING_PARTS } from './constants.js';

const RANK = { full: 0, checkpoint: 1, halfL: 2, halfR: 2 };
const rank = (id) => RANK[id] ?? 3;
const isTest = (id) => id in RANK || id === 'L' || id === 'R' || /^XP\d$/.test(id);

const hasParts = (r, parts) => parts.every((p) => (r.kind === 'part' && r.part === p) || (r.parts && r.parts[p] && r.parts[p].total > 0));

// Part sets: cleared once that exact set + test + part has a result on any date.
function clearedPartSet(db, a) {
  return a && a.parts?.length && (db.results || []).some((r) => r.set === a.set && Number(r.test) === Number(a.test) && hasParts(r, a.parts));
}

function firstPlanDay(db) {
  // planDay(d) === 1 for the first day of the 30-day plan.
  let d = addDays(db.settings.examDate, -29);
  while (planDay(d, db.settings.examDate) > 1) d = addDays(d, -1);
  while (planDay(d, db.settings.examDate) < 1) d = addDays(d, 1);
  return d;
}

export function backlog(db, dateISO, lookback = 4) {
  if (!db.settings?.examDate) return [];
  const ignored = new Set(db.ignore?.backlog || []);
  const missed = [];
  for (let k = lookback; k >= 1; k--) {
    const d = addDays(dateISO, -k);
    if (planDay(d, db.settings.examDate) < 1) continue;
    const day = buildDay(db, d);
    for (const t of day.tasks || []) {
      if (!isTest(t.id) || t.done || ignored.has(`${d}|${t.id}`)) continue;
      if (t.id === 'L' || t.id === 'R' || t.id.startsWith('X')) {
        const a = db.assign?.[d]?.[t.id];
        if (!a || clearedPartSet(db, a)) continue; // never shown that day, or made up later
      }
      missed.push({ date: d, id: t.id, title: t.title, link: t.link, linkLabel: t.linkLabel, detail: t.detail, key: `${d}|${t.id}` });
    }
  }
  // Full / half / checkpoint: count how many of each kind were due on the plan so far (day 1 up to
  // yesterday) and how many you have done at any date up to today, including ones done early,
  // before the plan started. Only the most recent "owed" missed items stay on the list.
  const kinds = {
    full: (r) => r.kind === 'full',
    halfL: (r) => r.kind !== 'full' && hasParts(r, LISTENING_PARTS),
    halfR: (r) => r.kind !== 'full' && hasParts(r, READING_PARTS),
    checkpoint: isCheckpoint,
  };
  const due = {};
  for (let d = firstPlanDay(db); d && d < dateISO; d = addDays(d, 1)) {
    for (const t of buildDay(db, d).tasks || []) if (kinds[t.id]) due[t.id] = (due[t.id] || 0) + 1;
  }
  const out = [];
  const keepFrom = {};
  for (const k of Object.keys(kinds)) {
    const done = (db.results || []).filter((r) => r.date <= dateISO && kinds[k](r)).length;
    const owed = Math.max(0, (due[k] || 0) - done);
    const ofKind = missed.filter((m) => m.id === k);
    keepFrom[k] = new Set(ofKind.slice(Math.max(0, ofKind.length - owed)));
  }
  for (const m of missed) if (!kinds[m.id] || keepFrom[m.id].has(m)) out.push(m);
  return out.sort((a, b) => rank(a.id) - rank(b.id) || (a.date < b.date ? -1 : 1));
}
