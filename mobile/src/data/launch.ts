import { daysBetween } from '@/lib/dates';

import { currentStreak, patterns, weekSummary } from './selectors';
import type { AppState } from './store';

/**
 * v1.1 MVP Launch Edition — learning layer.
 *
 * Everything here is computed from data already on the device. There is no
 * analytics SDK, no tracking and no backend: counters are derived from the
 * journal, the Ellis survey is stored in KV, and nothing leaves the phone
 * unless the user explicitly taps "Share anonymously" (see
 * src/lib/anonymous-share.ts).
 */

/* ---------- Ellis survey (Superhuman / Sean Ellis 40% test) ---------- */

export type EllisDisappointed = 'very' | 'somewhat' | 'not';

export const ELLIS_OPTIONS: { key: EllisDisappointed; label: string }[] = [
  { key: 'very', label: 'Very disappointed' },
  { key: 'somewhat', label: 'Somewhat disappointed' },
  { key: 'not', label: 'Not disappointed' },
];

export type EllisResponse = {
  disappointed: EllisDisappointed;
  /** What type of people would benefit most from Synchros? */
  whoBenefits: string;
  /** What is the main benefit for you? */
  mainBenefit: string;
  /** How can we improve Synchros? */
  improve: string;
  answeredAt: string; // ISO
};

export function parseEllis(raw?: string): EllisResponse | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Partial<EllisResponse>;
    if (p.disappointed !== 'very' && p.disappointed !== 'somewhat' && p.disappointed !== 'not')
      return null;
    return {
      disappointed: p.disappointed,
      whoBenefits: typeof p.whoBenefits === 'string' ? p.whoBenefits : '',
      mainBenefit: typeof p.mainBenefit === 'string' ? p.mainBenefit : '',
      improve: typeof p.improve === 'string' ? p.improve : '',
      answeredAt: typeof p.answeredAt === 'string' ? p.answeredAt : '',
    };
  } catch {
    return null;
  }
}

/** Earliest journal activity: first session, first intention, or first sign. */
export function firstActivityAt(s: AppState): string | null {
  const dates = [
    s.kv.firstActivationAt,
    ...s.intentions.map((i) => i.createdAt),
    ...s.signs.map((x) => x.createdAt),
  ].filter((d): d is string => !!d);
  if (dates.length === 0) return null;
  return dates.sort()[0];
}

/**
 * The survey is due after the seventh day or the tenth sign — whichever
 * comes first — once, and not again for 7 days after it is dismissed.
 */
export function ellisDue(s: AppState, now = new Date()): boolean {
  if (parseEllis(s.kv.ellis)) return false;
  if (s.kv.ellisDismissedAt && daysBetween(s.kv.ellisDismissedAt, now) < 7) return false;
  if (s.signs.length >= 10) return true;
  const first = firstActivityAt(s);
  if (!first) return false;
  return daysBetween(first, now) >= 7;
}

/* ---------- On-device counters ---------- */

export type LaunchCounter = { key: string; label: string; value: string };

export function launchCounters(s: AppState, now = new Date()): LaunchCounter[] {
  const week = weekSummary(s, now);
  const streak = currentStreak(s, now);
  const activeDays = patterns(s, now).activeDays;
  const journeyStarts = s.stages.filter((x) => x.startedAt).length;
  const manifested = s.intentions.filter((i) => i.status === 'manifested').length;
  const threads = s.signs.filter((x) => x.intentionId).length;
  return [
    { key: 'intentions', label: 'Intentions set', value: String(s.intentions.length) },
    { key: 'signs', label: 'Signs logged', value: String(s.signs.length) },
    { key: 'threads', label: 'Threads (signs linked to an intention)', value: String(threads) },
    { key: 'signsWeek', label: 'Signs this week', value: String(week.signs) },
    { key: 'streak', label: 'Day streak', value: streak > 0 ? `${streak} ${streak === 1 ? 'day' : 'days'}` : '—' },
    { key: 'practiceDays', label: 'Days you practised', value: String(activeDays) },
    { key: 'journey', label: 'Journey stages started', value: String(journeyStarts) },
    { key: 'manifested', label: 'Intentions manifested', value: String(manifested) },
    {
      key: 'firstSession',
      label: 'First session',
      value: s.kv.firstActivationAt
        ? `Done${s.kv.activationMode === 'walkthrough' ? ' (walkthrough)' : ''}`
        : 'Not yet',
    },
  ];
}

/** Raw numbers for the anonymous share payload (counts only, no journal text). */
export function anonymousNumbers(s: AppState, now = new Date()) {
  const week = weekSummary(s, now);
  return {
    intentions: s.intentions.length,
    signs: s.signs.length,
    threads: s.signs.filter((x) => x.intentionId).length,
    signsThisWeek: week.signs,
    streak: currentStreak(s, now),
    practiceDays: patterns(s, now).activeDays,
    journeyStarts: s.stages.filter((x) => x.startedAt).length,
    manifested: s.intentions.filter((i) => i.status === 'manifested').length,
  };
}
