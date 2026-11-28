import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { ELLIS_OPTIONS, parseEllis, type EllisDisappointed, type EllisResponse } from '@/data/launch';
import { setKV, useAppState } from '@/data/store';
import { nowIso } from '@/lib/dates';
import { shareAnonymous } from '@/lib/anonymous-share';
import { Button, tap } from '@/ui/button';
import { ChipPicker } from '@/ui/chips';
import { Field } from '@/ui/field';
import { FormBody, Section } from '@/ui/screen';
import { T } from '@/ui/text';

/**
 * v1.1 — in-app Ellis survey (Superhuman's four questions).
 *
 * Answers are stored on this phone only, in KV. Nothing is sent anywhere
 * until the user taps "Share anonymously" — and then only totals and the
 * one-tap answer leave the phone, via the phone's own share sheet
 * (see src/lib/anonymous-share.ts). The free-text answers never leave
 * the device through this screen.
 */
export default function Survey() {
  const s = useAppState();
  const existing = parseEllis(s.kv.ellis);
  const [disappointed, setDisappointed] = useState<EllisDisappointed | null>(
    existing?.disappointed ?? null,
  );
  const [whoBenefits, setWhoBenefits] = useState(existing?.whoBenefits ?? '');
  const [mainBenefit, setMainBenefit] = useState(existing?.mainBenefit ?? '');
  const [improve, setImprove] = useState(existing?.improve ?? '');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const shared = !!s.kv.ellisSharedAt;
  const canSave = disappointed !== null;

  const save = () => {
    if (!disappointed) return;
    const response: EllisResponse = {
      disappointed,
      whoBenefits: whoBenefits.trim(),
      mainBenefit: mainBenefit.trim(),
      improve: improve.trim(),
      answeredAt: nowIso(),
    };
    setKV('ellis', JSON.stringify(response));
    setKV('ellisDismissedAt', null);
    tap('success');
    setSaved(true);
  };

  const share = async () => {
    setBusy(true);
    try {
      const r = await shareAnonymous(s);
      if (r === 'unavailable') {
        Alert.alert('Sharing isn’t available on this device.');
        return;
      }
      setKV('ellisSharedAt', nowIso());
      Alert.alert(
        'Thank you',
        'Shared anonymously — only your totals and your one-tap answer left this phone. No name, email, or journal text was included.',
      );
    } catch {
      Alert.alert('Sharing failed', 'Nothing was sent. Try again when you’re ready.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormBody>
      <T variant="body" color="inkSoft">
        Four quick questions. Your answers stay on this phone unless you choose to share them
        anonymously.
      </T>

      <ChipPicker
        label="How would you feel if you could no longer use Synchros?"
        options={ELLIS_OPTIONS.map((o) => o.label)}
        value={disappointed ? ELLIS_OPTIONS.find((o) => o.key === disappointed)?.label ?? null : null}
        onChange={(v) => {
          const found = ELLIS_OPTIONS.find((o) => o.label === v);
          setDisappointed(found?.key ?? null);
        }}
      />
      <Field
        label="What type of people would benefit most from Synchros?"
        value={whoBenefits}
        onChangeText={setWhoBenefits}
        multiline
        minHeight={90}
        maxLength={280}
      />
      <Field
        label="What is the main benefit for you?"
        value={mainBenefit}
        onChangeText={setMainBenefit}
        multiline
        minHeight={90}
        maxLength={280}
      />
      <Field
        label="How can we improve Synchros?"
        value={improve}
        onChangeText={setImprove}
        multiline
        minHeight={110}
        maxLength={280}
      />

      {!saved ? (
        <Button label="Save my answers" size="lg" disabled={!canSave} onPress={save} />
      ) : (
        <Section title="Your answers are saved — on this phone only" style={{ marginTop: 4 }}>
          <Button
            label={shared ? 'Shared anonymously ✓' : 'Share anonymously'}
            icon="share-2"
            disabled={shared}
            loading={busy}
            onPress={share}
          />
          <T variant="small" color="inkSoft">
            Sharing sends only your totals and your one-tap answer — no name, email, device
            details, or journal text. Your written answers stay on this phone.
          </T>
          <Button tone="quiet" label="Done" onPress={() => router.back()} />
        </Section>
      )}

      <View>
        <Button
          tone="quiet"
          label="Not now"
          onPress={() => {
            setKV('ellisDismissedAt', nowIso());
            router.back();
          }}
        />
      </View>
    </FormBody>
  );
}
