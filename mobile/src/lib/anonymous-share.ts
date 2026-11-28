import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

import { anonymousNumbers, ELLIS_OPTIONS, parseEllis } from '@/data/launch';
import type { AppState } from '@/data/store';
import { dayKey } from '@/lib/dates';

import { appVersion } from './feedback';

/**
 * Voluntary anonymous sharing.
 *
 * There is no server and no analytics: tapping "Share anonymously" opens
 * the phone's own share sheet with a plain-text summary the user can send
 * (or not send) wherever they choose. What is shared contains ONLY totals
 * and the one-tap survey answer — no name, no email, no device details,
 * no journal text, and none of the survey's free-text answers.
 */

export function anonymousShareText(s: AppState): string {
  const n = anonymousNumbers(s);
  const ellis = parseEllis(s.kv.ellis);
  const disappointed = ellis
    ? ELLIS_OPTIONS.find((o) => o.key === ellis.disappointed)?.label ?? ''
    : 'Not answered';
  return [
    'Synchros — anonymous feedback',
    `App version: ${appVersion()}`,
    '',
    `Intentions: ${n.intentions} · Signs: ${n.signs} · Threads: ${n.threads}`,
    `Signs this week: ${n.signsThisWeek} · Day streak: ${n.streak} · Days practised: ${n.practiceDays}`,
    `Journey stages started: ${n.journeyStarts} · Intentions manifested: ${n.manifested}`,
    '',
    `How would you feel if you could no longer use Synchros? ${disappointed}`,
    '',
    'Shared anonymously from Synchros. No name, email, device details, or journal text was included.',
  ].join('\n');
}

export async function shareAnonymous(s: AppState): Promise<'shared' | 'unavailable'> {
  const text = anonymousShareText(s);
  const name = `synchros-anonymous-${dayKey(new Date())}.txt`;
  if (Platform.OS === 'web') {
    const blob = new Blob([text], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    return 'shared';
  }
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  // SDK 58: File.write() is async — await it so the share sheet never opens an empty file.
  await file.write(text);
  if (!(await Sharing.isAvailableAsync())) return 'unavailable';
  await Sharing.shareAsync(file.uri, {
    mimeType: 'text/plain',
    dialogTitle: 'Share anonymously',
    UTI: 'public.plain-text',
  });
  return 'shared';
}
