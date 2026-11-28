import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { ComponentRef, useRef, useState } from 'react';
import { Alert, PixelRatio, Platform, StyleSheet, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { signsFor } from '@/data/selectors';
import { setKV, useAppState } from '@/data/store';
import { formatDayInline } from '@/lib/dates';
import { gutter, radius, useColors } from '@/theme';
import { Button, tap } from '@/ui/button';
import { Mark, Rings } from '@/ui/motif';
import { FormBody } from '@/ui/screen';
import { T } from '@/ui/text';

/**
 * v1.1 — Share a thread.
 *
 * One exportable image of the user's two circles and a manifested
 * intention, made by the user from their data, carrying the app name.
 * The card below is the VISIBLE preview — captureRef screenshots it —
 * and sharing happens only when the user taps "Share image", through
 * the phone's own share sheet. Nothing is sent automatically.
 */
export default function ShareThread() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useAppState();
  const c = useColors();
  const cardRef = useRef<ComponentRef<typeof View>>(null);
  const [busy, setBusy] = useState(false);

  const item = s.intentions.find((i) => i.id === id);
  const signs = item ? signsFor(s, item.id) : [];

  if (!item) {
    return (
      <FormBody>
        <T variant="heading">This intention is gone</T>
        <Button label="Back" tone="outline" onPress={() => router.back()} />
      </FormBody>
    );
  }

  const shareImage = async () => {
    if (!cardRef.current) return;
    setBusy(true);
    try {
      // Target ~1080px wide: captureRef sizes in logical points.
      const target = 1080 / PixelRatio.get();
      let uri: string;
      if (Platform.OS === 'web') {
        const dataUrl = await captureRef(cardRef, {
          format: 'png',
          quality: 1,
          result: 'data-uri',
          width: target,
        });
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = 'synchros-thread.png';
        a.click();
        return;
      }
      uri = await captureRef(cardRef, {
        format: 'png',
        quality: 1,
        result: 'tmpfile',
        width: target,
      });
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert('Sharing isn’t available on this device.');
        return;
      }
      await Sharing.shareAsync(uri, {
        mimeType: 'image/png',
        dialogTitle: 'Share your thread',
        UTI: 'public.png',
      });
      const count = Number(s.kv.shareCount ?? '0') || 0;
      setKV('shareCount', String(count + 1));
      tap('success');
    } catch {
      Alert.alert('Sharing failed', 'The image couldn’t be made. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormBody>
      <T variant="body" color="inkSoft" center>
        This is the image that will be shared — nothing else from your journal goes with it.
      </T>

      <View
        ref={cardRef}
        collapsable={false}
        style={[styles.card, { backgroundColor: c.surface, borderColor: c.line }]}>
        <Mark size={52} />
        <T variant="heading" center>
          Synchros
        </T>
        <Rings inner={1} outer={signs.length} threads={signs.length} size={300} />
        <T variant="title" center>
          {item.title}
        </T>
        {item.outcome ? (
          <T variant="reading" color="inkSoft" center>
            {item.outcome}
          </T>
        ) : null}
        <T variant="small" color="inner" center>
          {item.status === 'manifested' && item.completedAt
            ? `Manifested ${formatDayInline(item.completedAt)} · ${signs.length} ${signs.length === 1 ? 'sign' : 'signs'} threaded`
            : `${signs.length} ${signs.length === 1 ? 'sign' : 'signs'} threaded`}
        </T>
        <T variant="caption" color="inkSoft" center>
          Made with Synchros — synchros, by EPICWORLD
        </T>
      </View>

      <Button label="Share image" icon="share-2" size="lg" loading={busy} onPress={shareImage} />
      <Button tone="quiet" label="Not yet" onPress={() => router.back()} />
    </FormBody>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    gap: 12,
    paddingVertical: 28,
    paddingHorizontal: gutter,
    borderRadius: radius.card,
    borderWidth: 1.5,
  },
});
