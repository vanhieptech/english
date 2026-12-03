// One combined vocabulary task per day: review quota first, then a small number of new cards.
// Review quota is sized to clear Parroto's "Due" backlog about a week before the exam,
// plus the cards that become due overnight. New cards only open once the backlog is small,
// and come from "Common TOEIC Idioms" because the main TOEIC decks were already seen once.

import { addDays, diffDays } from './dates.js';
import { vocabDay, reviewsOn, newWordsOn } from './vocab.js';

export const NEW_SOURCE = 'Common TOEIC Idioms';
export const SECS_PER_REVIEW = 7; // planning estimate for one flashcard rating on Parroto

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Typical overnight growth of "Due": first snapshot of a day minus last snapshot of the day before.
export function overnightInflow(db, dateISO, fallback = 80) {
  const snaps = db.vocab?.snaps || {};
  const days = Object.keys(snaps).filter((d) => d <= dateISO).sort();
  const deltas = [];
  for (let i = 1; i < days.length; i++) {
    if (addDays(days[i - 1], 1) !== days[i]) continue;
    const prev = snaps[days[i - 1]].last?.due;
    const cur = snaps[days[i]].first?.due;
    if (prev != null && cur != null) deltas.push(cur - prev);
  }
  if (!deltas.length) return fallback;
  const s = deltas.slice(-5).sort((a, b) => a - b);
  return clamp(Math.round(s[Math.floor(s.length / 2)]), 0, 250);
}

// allowNew: today's plan allows new words (not a test day, not the last week).
export function vocabQuota(db, dateISO, allowNew = true) {
  const v = vocabDay(db, dateISO);
  // Backlog at the start of the day: the day's first snapshot, else the latest one before today.
  const snapDays = Object.keys(db.vocab?.snaps || {}).filter((d) => d <= dateISO).sort();
  const lastDay = snapDays[snapDays.length - 1];
  const startDue = lastDay === dateISO ? db.vocab.snaps[dateISO].first?.due : lastDay ? db.vocab.snaps[lastDay].last?.due : null;
  const due = v.due ?? startDue ?? null;
  const inflow = overnightInflow(db, dateISO);
  const daysLeft = db.settings?.examDate ? diffDays(dateISO, db.settings.examDate) : 30;
  const clearBy = clamp(daysLeft - 7, 3, 10);
  const base = startDue ?? due;
  const reviewTarget = base == null ? 150 : base === 0 ? 0 : clamp(Math.round(base / clearBy + inflow), 100, 300);
  const maxNew = db.settings?.newWordsPerDay ?? 25;
  let newTarget = 0;
  let phase = 'normal';
  if (!allowNew) phase = 'review-only';
  else if (base == null || base > 600) phase = 'clear';
  else if (base > 300) { phase = 'mixed'; newTarget = Math.min(10, maxNew); }
  else newTarget = Math.min(20, maxNew);
  const reviewed = reviewsOn(db, dateISO);
  const newDone = newWordsOn(db, dateISO);
  const reviewOk = reviewTarget === 0 || reviewed >= reviewTarget || (v.hasSnapshot && v.due === 0 && reviewed > 0);
  return {
    due, startDue, inflow, clearBy, reviewTarget, newTarget, reviewed, newDone, phase,
    done: reviewOk && newDone >= newTarget,
    minutes: Math.max(10, Math.round((reviewTarget * SECS_PER_REVIEW) / 60) + newTarget),
  };
}
