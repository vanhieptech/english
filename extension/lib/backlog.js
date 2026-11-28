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

// Was this missed task made up on a later day?
// Full / half / checkpoint: each later result clears one missed task of that kind, oldest first.
// Part sets: cleared once that exact set + test + part has a result on any date.
function clearedPartSet(db, a) {
  return a && a.parts?.length && (db.results || []).some((r) => r.set === a.set && Number(r.test) === Number(a.test) && hasParts(r, a.parts));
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
  // Make-ups for full / half / checkpoint, matched oldest first.
  const after = (d, test) => (db.results || []).filter((r) => r.date > d && r.date <= dateISO && test(r));
  const kinds = {
    full: (r) => r.kind === 'full',
    halfL: (r) => r.kind !== 'full' && hasParts(r, LISTENING_PARTS),
    halfR: (r) => r.kind !== 'full' && hasParts(r, READING_PARTS),
    checkpoint: isCheckpoint,
  };
  const usedResult = new Set();
  const out = [];
  for (const m of missed) {
    const test = kinds[m.id];
    if (test) {
      const makeup = after(m.date, test).find((r) => !usedResult.has(r));
      if (makeup) { usedResult.add(makeup); continue; }
    }
    out.push(m);
  }
  return out.sort((a, b) => rank(a.id) - rank(b.id) || (a.date < b.date ? -1 : 1));
}
