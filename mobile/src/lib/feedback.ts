import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { Alert, Linking, Platform } from 'react-native';

import { SUPPORT_EMAIL } from '@/content/app-info';

/** App version as declared in app.json (1.0.0 in the v1.1 launch edition). */
export function appVersion(): string {
  return Constants.expoConfig?.version ?? '1.0.0';
}

/**
 * Device line for a feedback email. Model and OS only — never the device's
 * personal name (Device.deviceName can contain the owner's name).
 */
export function deviceLine(): string {
  const model = Device.modelName ?? 'Unknown device';
  const os = [Device.osName, Device.osVersion].filter(Boolean).join(' ');
  return `${model}${os ? ` (${os})` : ''} · ${Platform.OS}`;
}

/**
 * Concierge feedback: a single "Tell Erik" button. Opens the mail app with
 * the existing support address, app version and device prefilled, and
 * nothing else. No account, no form, no tracking.
 */
export async function tellErik() {
  const subject = `Synchros feedback (v${appVersion()})`;
  const body = `Hi Erik,\n\n[Write your feedback here]\n\n—\nSynchros ${appVersion()}\n${deviceLine()}`;
  const url = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert('Email Erik', SUPPORT_EMAIL);
  }
}
