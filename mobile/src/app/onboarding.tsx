import { router } from 'expo-router';
import { ReactNode, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { createIntention, createSign, setKV, updateIntention } from '@/data/store';
import { nowIso } from '@/lib/dates';
import { remindersSupported, scheduleDailyReminder } from '@/lib/reminders';
import { gutter, useColors } from '@/theme';
import { Button, tap } from '@/ui/button';
import { Field } from '@/ui/field';
import { Mark, Rings } from '@/ui/motif';
import { IntentionMarker, SignMarker } from '@/ui/rows';
import { T } from '@/ui/text';
import { TimeStepper } from '@/ui/time-stepper';

/**
 * v1.1 — 60-second first session.
 *
 * Onboarding now has 5 steps and ends ONLY when the user has created one
 * intention and logged one sign — or been walked through an example sign.
 * Activation (intention + first sign in session 1) is the product, so the
 * front door does not close before it happens. The nine-stage Journey is
 * still in the app for retained users; it is deliberately not introduced
 * here, per the v1.1 spec (cut from the launch story).
 */
const TOTAL_STEPS = 5;

export default function Onboarding() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [remind, setRemind] = useState(remindersSupported);
  const [hour, setHour] = useState(21);
  const [minute, setMinute] = useState(0);
  const [busy, setBusy] = useState(false);

  // First session.
  const [intentionTitle, setIntentionTitle] = useState('');
  const [intentionScript, setIntentionScript] = useState('');
  const [intentionId, setIntentionId] = useState<string | null>(null);
  const [signTitle, setSignTitle] = useState('');
  const [showExample, setShowExample] = useState(false);

  const saveNameAndReminder = async () => {
    if (name.trim()) setKV('name', name.trim());
    setKV('reminderHour', String(hour));
    setKV('reminderMinute', String(minute));
    if (remind) {
      const ok = await scheduleDailyReminder(hour, minute).catch(() => false);
      setKV('reminderEnabled', ok ? '1' : null);
    }
  };

  const finish = async (mode: 'sign' | 'walkthrough') => {
    setBusy(true);
    await saveNameAndReminder();
    setKV('firstActivationAt', nowIso());
    setKV('activationMode', mode);
    setKV('onboarded', '1');
    tap('success');
    router.replace('/');
  };

  /** Step 3 → 4: create (or update) the first intention, then move on. */
  const saveIntention = () => {
    const title = intentionTitle.trim();
    if (!title) return;
    if (intentionId) {
      updateIntention(intentionId, { title, script: intentionScript.trim() });
    } else {
      const created = createIntention({
        title,
        script: intentionScript.trim(),
        category: null,
        emotion: null,
        keywords: null,
      });
      setIntentionId(created.id);
    }
    tap('success');
    setStep(4);
  };

  /** Step 4: log a real first sign, threaded to the intention just set. */
  const saveSign = async () => {
    const title = signTitle.trim();
    if (!title || !intentionId) return;
    createSign({ title, description: '', kind: null, intentionId, intensity: 3 });
    await finish('sign');
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={[
          styles.body,
          { paddingTop: insets.top + 32, paddingBottom: insets.bottom + 24 },
        ]}
        keyboardShouldPersistTaps="handled">
        <View style={styles.progress} accessibilityLabel={`Step ${step + 1} of ${TOTAL_STEPS}`}>
          {Array.from({ length: TOTAL_STEPS }, (_, i) => (
            <View
              key={i}
              style={[styles.pip, { backgroundColor: i <= step ? c.inner : c.line }]}
            />
          ))}
        </View>

        {step === 0 && (
          <View style={styles.page}>
            <Mark size={72} />
            <T variant="hero">Synchros</T>
            <T variant="reading" color="inkSoft">
              A quiet place to notice when your inner world and the outer world line up.
            </T>
            <View style={{ alignItems: 'center', marginTop: 12 }}>
              <Rings inner={3} outer={7} threads={4} size={300} />
            </View>
            <T variant="body" color="inkSoft">
              Set an intention. Log the signs that show up. Over time, you’ll see the threads.
            </T>
          </View>
        )}

        {step === 1 && (
          <View style={styles.page}>
            <T variant="title">How it works</T>
            <Explainer
              marker={<IntentionMarker status="active" />}
              title="Intentions"
              body="What you want to bring into your life, written in your own words."
            />
            <Explainer
              marker={<SignMarker threaded={false} />}
              title="Signs"
              body="Coincidences, repeated numbers, well-timed conversations, dreams. Log them the moment they happen."
            />
            <Explainer
              marker={<SignMarker threaded />}
              title="Threads"
              body="Connect a sign to the intention it speaks to. Threads are where the meaning shows up."
            />
            <T variant="small" color="inkSoft">
              Everything stays on this phone. No account, no tracking.
            </T>
          </View>
        )}

        {step === 2 && (
          <View style={styles.page}>
            <T variant="title">Make it yours</T>
            <Field
              label="What should we call you?"
              hint="Optional. Only shown on your Today screen."
              value={name}
              onChangeText={setName}
              placeholder="Your first name"
              autoCapitalize="words"
              returnKeyType="done"
              maxLength={40}
            />
            {remindersSupported && (
              <View style={{ gap: 12 }}>
                <View style={styles.switchRow}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T variant="bodyStrong">Evening reminder</T>
                    <T variant="small" color="inkSoft">
                      One gentle nudge a day to log what you noticed.
                    </T>
                  </View>
                  <Switch
                    value={remind}
                    onValueChange={setRemind}
                    trackColor={{ true: c.inner, false: c.line }}
                    accessibilityLabel="Daily reminder"
                  />
                </View>
                {remind && (
                  <TimeStepper
                    hour={hour}
                    minute={minute}
                    onChange={(h, m) => {
                      setHour(h);
                      setMinute(m);
                    }}
                  />
                )}
              </View>
            )}
          </View>
        )}

        {step === 3 && (
          <View style={styles.page}>
            <T variant="title">Your first intention</T>
            <T variant="body" color="inkSoft">
              Sixty seconds, and you’re in. Write one thing you want to bring into your life, as
              if it’s already real.
            </T>
            <Field
              label="Intention"
              hint="Short and in the present tense works best."
              placeholder="I land a creative role I love"
              value={intentionTitle}
              onChangeText={setIntentionTitle}
              autoFocus
              maxLength={120}
              returnKeyType="next"
            />
            <Field
              label="How does it feel?"
              hint="Optional. One line, as if it has already happened."
              placeholder="It’s a Tuesday morning and I’m walking into the studio…"
              value={intentionScript}
              onChangeText={setIntentionScript}
              multiline
              minHeight={110}
            />
          </View>
        )}

        {step === 4 &&
          (showExample ? (
            <View style={styles.page}>
              <T variant="title">How a sign threads</T>
              <T variant="body" color="inkSoft">
                Here’s an example, threaded to the intention you just set. This one isn’t saved —
                it’s just to show you how it works.
              </T>
              <View style={[styles.example, { backgroundColor: c.surface, borderColor: c.thread }]}>
                <View style={styles.exampleRow}>
                  <SignMarker threaded />
                  <T variant="bodyStrong">Saw 11:11 on three clocks in a row</T>
                </View>
                <T variant="small" color="thread">
                  ↳ {intentionTitle.trim()}
                </T>
                <T variant="caption" color="inkSoft">
                  Example — not saved to your journal
                </T>
              </View>
              <T variant="body" color="inkSoft">
                When something feels connected to your intention, log it the same way and it will
                thread itself to it.
              </T>
            </View>
          ) : (
            <View style={styles.page}>
              <T variant="title">Log your first sign</T>
              <T variant="body" color="inkSoft">
                Has anything already shown up around this intention — a number, a conversation, a
                well-timed coincidence? Log it now and it threads straight to it.
              </T>
              <Field
                label="What happened?"
                hint="One line is enough."
                placeholder="Saw 11:11 on three clocks in a row"
                value={signTitle}
                onChangeText={setSignTitle}
                autoFocus
                maxLength={140}
                returnKeyType="done"
              />
              <T variant="small" color="thread">
                ↳ Threaded to: {intentionTitle.trim()}
              </T>
              <Button
                tone="quiet"
                label="Nothing yet — show me an example"
                onPress={() => setShowExample(true)}
              />
            </View>
          ))}

        <View style={styles.actions}>
          {step < 3 ? (
            <Button label="Continue" size="lg" onPress={() => setStep(step + 1)} />
          ) : step === 3 ? (
            <Button
              label="Continue"
              size="lg"
              disabled={!intentionTitle.trim()}
              onPress={saveIntention}
            />
          ) : showExample ? (
            <Button
              label="Got it — I’ll log a real one later"
              size="lg"
              loading={busy}
              onPress={() => finish('walkthrough')}
            />
          ) : (
            <Button
              label="Log this sign — begin"
              size="lg"
              loading={busy}
              disabled={!signTitle.trim()}
              onPress={saveSign}
            />
          )}
          {step > 0 && (
            <Button
              label="Back"
              tone="outline"
              onPress={() => {
                setShowExample(false);
                setStep(step - 1);
              }}
            />
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Explainer({ marker, title, body }: { marker: ReactNode; title: string; body: string }) {
  return (
    <View style={styles.explainer}>
      <View style={styles.markerCol}>{marker}</View>
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="subheading">{title}</T>
        <T variant="body" color="inkSoft">
          {body}
        </T>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flexGrow: 1, paddingHorizontal: gutter, gap: 24 },
  progress: { flexDirection: 'row', gap: 6 },
  pip: { flex: 1, height: 4, borderRadius: 2 },
  page: { flex: 1, gap: 18 },
  explainer: { flexDirection: 'row', gap: 16 },
  markerCol: { width: 20, alignItems: 'center', paddingTop: 4 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  actions: { gap: 10 },
  example: { borderRadius: 22, padding: 18, gap: 10, borderLeftWidth: 3 },
  exampleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
