import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { dailyPath } from '@/data/selectors';
import { markIntentionCheckIn, saveEveningReflection, useAppState } from '@/data/store';
import { dayKey, formatTime } from '@/lib/dates';
import { font, gutter, radius, useColors, useScheme } from '@/theme';

import { tap } from './button';
import { T } from './text';

/**
 * The Daily Path: today's five steps as a winding trail on the Today screen.
 * Done state comes from real data (see the dailyPath selector); tapping a
 * node selects it and the detail card below explains the step.
 */

const GREEN = '#30D158';
const GREEN_EDGE = '#248A3D';
const INNER_EDGE = { light: '#2A2996', dark: '#6A69D8' } as const;
const OUTER_EDGE = { light: '#B97F14', dark: '#B98A1F' } as const;
const BANNER_BG = '#121130'; // ultramarine night, even in light mode

const NODE = 56;
const CURRENT_NODE = 68;
const FINISH_NODE = 46;
const EDGE = 5; // darker bottom edge that gives each node its chunky coin look
const ROW = 88;
const FIRST_CY = 76; // room above step 1 for the START bubble
const FINISH_GAP = 82;
/** Node centre x as a fraction of the path width: centre, right, right-centre, left-centre, left. */
const X_FRACS = [0.5, 0.73, 0.61, 0.39, 0.27];
const FINISH_X_FRAC = 0.5;
/** How far the green overlay fills along the curve, by steps done. */
const FILL_FRACS = [0, 0.22, 0.45, 0.66, 0.85, 1];

const STEPS = [
  { glyph: '✦', title: "Set today's intention", pill: 'Intention set', cta: 'Set your intention' },
  { glyph: '◎', title: 'Check in on your intention', pill: 'Intention check-in', cta: 'It still feels true ✓' },
  { glyph: '◉', title: 'Log a sign you noticed', pill: 'Log a sign', cta: 'Log this sign ✓' },
  { glyph: '✎', title: 'Note a thread moment', pill: 'Note a thread moment', cta: 'Save thread note ✓' },
  { glyph: '☾', title: 'Evening reflection', pill: 'Evening reflection', cta: "Finish today's path ✓" },
] as const;

const FINISH = 5; // selection index of the finish star

type Point = { x: number; y: number };

/** Samples a smooth Catmull-Rom curve through the node centres. */
function curvePoints(pts: Point[], samplesPerSeg = 24): Point[] {
  const ext = [pts[0], ...pts, pts[pts.length - 1]];
  const out: Point[] = [];
  for (let i = 1; i < ext.length - 2; i++) {
    const [p0, p1, p2, p3] = [ext[i - 1], ext[i], ext[i + 1], ext[i + 2]];
    for (let j = 0; j < samplesPerSeg; j++) {
      const t = j / samplesPerSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push({
        x:
          0.5 *
          (2 * p1.x +
            (-p0.x + p2.x) * t +
            (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
            (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y:
          0.5 *
          (2 * p1.y +
            (-p0.y + p2.y) * t +
            (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
            (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

export function DailyPath() {
  const s = useAppState();
  const c = useColors();
  const scheme = useScheme();
  const { width } = useWindowDimensions();
  const pathWidth = width - gutter * 2;

  const path = useMemo(() => dailyPath(s), [s]);
  const { steps, doneCount, currentIndex, activeIntention, streak } = path;
  const complete = currentIndex === -1;

  const [selected, setSelected] = useState(() => (complete ? FINISH : currentIndex));
  const [reflection, setReflection] = useState('');

  // If the step being viewed becomes done (check-in tap, reflection save, or
  // returning from a form), advance the selection to the new current step.
  const prevDone = useRef(steps.map((x) => x.done));
  useEffect(() => {
    const was = prevDone.current;
    prevDone.current = steps.map((x) => x.done);
    if (selected < FINISH && !was[selected] && steps[selected].done) {
      setSelected(complete ? FINISH : currentIndex);
    }
  }, [steps, selected, complete, currentIndex]);

  /* ----- geometry ----- */
  const centres: Point[] = X_FRACS.map((f, i) => ({ x: f * pathWidth, y: FIRST_CY + i * ROW }));
  const finishCentre: Point = {
    x: FINISH_X_FRAC * pathWidth,
    y: FIRST_CY + 4 * ROW + FINISH_GAP,
  };
  const pathHeight = finishCentre.y + FINISH_NODE / 2 + EDGE + 8;
  const sampled = useMemo(
    () => curvePoints([...centres, finishCentre]),
    // centres/finishCentre derive from pathWidth only
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pathWidth],
  );
  const curveD = sampled.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const curveLength = sampled.reduce(
    (sum, p, i) => (i === 0 ? 0 : sum + Math.hypot(p.x - sampled[i - 1].x, p.y - sampled[i - 1].y)),
    0,
  );

  /* ----- motion: halo breathe + START bubble bob ----- */
  const [halo] = useState(() => new Animated.Value(0));
  const [bob] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (complete) return;
    const haloLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(halo, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(halo, { toValue: 0, duration: 1300, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]),
    );
    const bobLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(bob, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]),
    );
    haloLoop.start();
    bobLoop.start();
    return () => {
      haloLoop.stop();
      bobLoop.stop();
    };
  }, [complete, halo, bob]);

  /* ----- detail card content ----- */
  const detail = buildDetail({
    selected,
    steps,
    currentIndex,
    complete,
    doneCount,
    activeTitle: activeIntention?.title ?? null,
    reflectionText: s.kv.eveningReflectionText ?? null,
    reflectionDraft: reflection,
    onCta: () => {
      if (selected === 0) router.push('/intention/form');
      else if (selected === 1) {
        tap('success');
        markIntentionCheckIn();
      } else if (selected === 2) router.push('/sign/form');
      else if (selected === 3) {
        if (activeIntention) {
          router.push({ pathname: '/sign/form', params: { intentionId: activeIntention.id } });
        } else {
          router.push('/sign/form');
        }
      } else if (selected === 4) {
        tap('success');
        saveEveningReflection(reflection);
        setReflection('');
      }
    },
  });

  const pillLabel = (i: number) => {
    if (i === 0 && activeIntention && dayKey(activeIntention.createdAt) === dayKey(new Date())) {
      return `${STEPS[0].pill} · ${formatTime(activeIntention.createdAt)}`;
    }
    return STEPS[i].pill;
  };

  const nodeState = (i: number) =>
    steps[i].done ? 'completed' : i === currentIndex ? 'up now' : 'coming up';

  return (
    <View style={styles.wrap}>
      {/* Banner */}
      <View
        style={[
          styles.banner,
          { backgroundColor: scheme === 'dark' ? c.surfaceRaised : BANNER_BG },
        ]}>
        <T variant="caption" style={[styles.eyebrow, { color: c.outer }]}>
          ● Today&apos;s Path
        </T>
        <T variant="heading" style={{ color: '#FFFFFF' }}>
          {activeIntention
            ? `“${activeIntention.title}”`
            : "Set your first intention to begin today's path."}
        </T>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${(doneCount / 5) * 100}%` }]} />
        </View>
        <View style={styles.metaRow}>
          <T variant="small" style={{ color: 'rgba(255,255,255,0.82)' }}>
            {complete ? 'Path complete — day closed 🎉' : `${doneCount} of 5 steps done`}
          </T>
          {streak > 1 && (
            <T variant="small" style={{ color: '#FFFFFF' }}>
              {streak}-day streak 🔥
            </T>
          )}
        </View>
      </View>

      {/* Winding path */}
      <View style={{ width: pathWidth, height: pathHeight }}>
        <Svg width={pathWidth} height={pathHeight} style={StyleSheet.absoluteFill}>
          <Path
            d={curveD}
            fill="none"
            stroke={c.line}
            strokeWidth={8}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="0.1 13"
          />
          {doneCount > 0 && (
            <Path
              d={curveD}
              fill="none"
              stroke={GREEN}
              strokeWidth={8}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={`${FILL_FRACS[doneCount] * curveLength} ${curveLength}`}
            />
          )}
        </Svg>

        {STEPS.map((step, i) => {
          const done = steps[i].done;
          const current = i === currentIndex;
          const d = current ? CURRENT_NODE : NODE;
          const face = done ? GREEN : current ? c.inner : c.surfaceRaised;
          const edge = done ? GREEN_EDGE : current ? INNER_EDGE[scheme] : c.line;
          const glyphColor = done ? '#FFFFFF' : current ? c.onInner : c.inkSoft;
          const { x, y } = centres[i];
          return (
            <View key={step.title}>
              {current && (
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.halo,
                    {
                      left: x - (d + 18) / 2,
                      top: y - (d + 18) / 2,
                      width: d + 18,
                      height: d + 18,
                      borderRadius: (d + 18) / 2,
                      borderColor: c.inner,
                      opacity: halo.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0.12] }),
                      transform: [
                        { scale: halo.interpolate({ inputRange: [0, 1], outputRange: [1, 1.14] }) },
                      ],
                    },
                  ]}
                />
              )}
              {current && (
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.bubbleWrap,
                    {
                      left: x - 60,
                      top: y - d / 2 - 42,
                      transform: [
                        { translateY: bob.interpolate({ inputRange: [0, 1], outputRange: [0, -4] }) },
                      ],
                    },
                  ]}>
                  <View style={styles.bubble}>
                    <Text style={styles.bubbleText}>START</Text>
                  </View>
                  <View style={styles.bubblePointer} />
                </Animated.View>
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Step ${i + 1}: ${step.title}, ${nodeState(i)}`}
                accessibilityState={{ selected: selected === i }}
                hitSlop={6}
                onPress={() => {
                  tap();
                  setSelected(i);
                }}
                style={({ pressed }) => [
                  styles.node,
                  {
                    left: x - d / 2,
                    top: y - d / 2,
                    width: d,
                    height: d + EDGE,
                    transform: [{ translateY: pressed ? 3 : 0 }],
                  },
                ]}>
                <View
                  style={[
                    styles.coinEdge,
                    { width: d, height: d, borderRadius: d / 2, backgroundColor: edge },
                  ]}
                />
                <View
                  style={[
                    styles.coinFace,
                    { width: d, height: d, borderRadius: d / 2, backgroundColor: face },
                  ]}>
                  <Text
                    style={{
                      color: glyphColor,
                      fontSize: done ? 30 : current ? 28 : 24,
                      fontWeight: done ? '700' : '400',
                      lineHeight: done ? 34 : current ? 32 : 28,
                    }}>
                    {done ? '✓' : step.glyph}
                  </Text>
                </View>
              </Pressable>
              <View pointerEvents="none" style={[styles.pillWrap, { left: x - 90, top: y + d / 2 + 9 }]}>
                <View style={[styles.pill, { backgroundColor: c.surface, borderColor: c.line }]}>
                  <T
                    variant="caption"
                    style={{
                      fontSize: 11,
                      lineHeight: 14,
                      fontFamily: font.bodySemi,
                      color: done ? GREEN_EDGE : current ? c.inner : c.inkSoft,
                    }}>
                    {pillLabel(i)}
                  </T>
                </View>
              </View>
            </View>
          );
        })}

        {/* Finish star */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            complete ? "Finish: today's path complete" : "Finish: complete all five steps to close the day"
          }
          accessibilityState={{ selected: selected === FINISH }}
          hitSlop={6}
          onPress={() => {
            tap();
            setSelected(FINISH);
          }}
          style={({ pressed }) => [
            styles.node,
            {
              left: finishCentre.x - FINISH_NODE / 2,
              top: finishCentre.y - FINISH_NODE / 2,
              width: FINISH_NODE,
              height: FINISH_NODE + EDGE,
              transform: [{ translateY: pressed ? 3 : 0 }],
            },
          ]}>
          <View
            style={[
              styles.coinEdge,
              {
                width: FINISH_NODE,
                height: FINISH_NODE,
                borderRadius: FINISH_NODE / 2,
                backgroundColor: complete ? OUTER_EDGE[scheme] : c.line,
              },
            ]}
          />
          <View
            style={[
              styles.coinFace,
              {
                width: FINISH_NODE,
                height: FINISH_NODE,
                borderRadius: FINISH_NODE / 2,
                backgroundColor: complete ? c.outer : c.surfaceRaised,
              },
            ]}>
            <Text
              style={{
                color: complete ? c.onOuter : c.inkSoft,
                fontSize: 22,
                lineHeight: 26,
              }}>
              ★
            </Text>
          </View>
        </Pressable>
      </View>

      {/* Detail card */}
      <View style={[styles.detail, { backgroundColor: c.surface }]}>
        <T variant="caption" color="inner" style={styles.kicker}>
          {detail.kicker}
        </T>
        <T variant="subheading">{detail.title}</T>
        <T variant="body" color="inkSoft">
          {detail.body}
        </T>
        {detail.showReflectionInput && (
          <TextInput
            value={reflection}
            onChangeText={setReflection}
            multiline
            placeholder="What landed? What surprised you?"
            placeholderTextColor={c.inkSoft}
            selectionColor={c.inner}
            accessibilityLabel="Evening reflection"
            maxFontSizeMultiplier={1.6}
            style={[
              styles.reflectionInput,
              { color: c.ink, backgroundColor: c.bg, borderColor: c.line },
            ]}
          />
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={detail.ctaLabel}
          accessibilityState={{ disabled: detail.ctaDisabled }}
          disabled={detail.ctaDisabled}
          onPress={detail.onCta}
          style={({ pressed }) => [
            styles.cta,
            {
              backgroundColor: detail.ctaTone === 'green' ? GREEN : c.inner,
              opacity: detail.ctaDisabled
                ? detail.ctaTone === 'green'
                  ? 1
                  : 0.4
                : pressed
                  ? 0.85
                  : 1,
              transform: [{ scale: pressed && !detail.ctaDisabled ? 0.98 : 1 }],
            },
          ]}>
          <T
            variant="bodyStrong"
            style={{ color: detail.ctaTone === 'green' ? '#FFFFFF' : c.onInner }}>
            {detail.ctaLabel}
          </T>
        </Pressable>
      </View>
    </View>
  );
}

type Detail = {
  kicker: string;
  title: string;
  body: string;
  ctaLabel: string;
  ctaTone: 'inner' | 'green';
  ctaDisabled: boolean;
  showReflectionInput: boolean;
  onCta: () => void;
};

function buildDetail(args: {
  selected: number;
  steps: { done: boolean }[];
  currentIndex: number;
  complete: boolean;
  doneCount: number;
  activeTitle: string | null;
  reflectionText: string | null;
  reflectionDraft: string;
  onCta: () => void;
}): Detail {
  const { selected, steps, currentIndex, complete, doneCount, activeTitle } = args;
  const noop = () => {};

  if (selected === FINISH) {
    if (complete) {
      return {
        kicker: "Today's path · Complete",
        title: 'Day complete — streak kept 🔥',
        body: "All five steps logged. Tomorrow's path unlocks in the morning.",
        ctaLabel: 'Path complete 🎉',
        ctaTone: 'green',
        ctaDisabled: true,
        showReflectionInput: false,
        onCta: noop,
      };
    }
    const remaining = 5 - doneCount;
    return {
      kicker: "Today's path · Finish",
      title: 'Close the day',
      body: `${doneCount} of 5 steps done. Finish the path to keep the streak.`,
      ctaLabel: remaining === 1 ? '1 step to go' : `${remaining} steps to go`,
      ctaTone: 'inner',
      ctaDisabled: true,
      showReflectionInput: false,
      onCta: noop,
    };
  }

  const step = STEPS[selected];
  const done = steps[selected].done;
  const current = selected === currentIndex;
  const state = done ? 'Completed' : current ? 'Up now' : 'Coming up';

  const bodies: Record<number, { done: string; todo: string }> = {
    0: {
      done: activeTitle
        ? `“${activeTitle}” — it anchors everything on today's path.`
        : "It anchors everything on today's path.",
      todo: "Every path starts with an intention. Set the one thing you're watching for.",
    },
    1: {
      done: 'Confirmed today — no change needed.',
      todo: 'A ten-second check-in: does this intention still feel true today?',
    },
    2: {
      done: 'Logged. One sign is enough — more are always welcome.',
      todo: 'A name, a number, a coincidence — whatever caught your eye today. One line is enough.',
    },
    3: {
      done: 'Threaded. That connection is where the pattern shows itself.',
      todo: "One line on how today's sign connects to the thread so far. This is where a coincidence becomes a pattern.",
    },
    4: {
      done: args.reflectionText?.trim()
        ? `“${args.reflectionText.trim()}”`
        : 'Reflection saved. Day closed.',
      todo: "Close the day in under a minute: what landed, what surprised you, what you're watching for tomorrow.",
    },
  };

  if (done) {
    return {
      kicker: `Step ${selected + 1} of 5 · ${state}`,
      title: step.title,
      body: bodies[selected].done,
      ctaLabel: 'Done ✓',
      ctaTone: 'green',
      ctaDisabled: true,
      showReflectionInput: false,
      onCta: noop,
    };
  }

  if (!current) {
    return {
      kicker: `Step ${selected + 1} of 5 · ${state}`,
      title: step.title,
      body: bodies[selected].todo,
      ctaLabel: `Finish step ${currentIndex + 1} first`,
      ctaTone: 'inner',
      ctaDisabled: true,
      showReflectionInput: false,
      onCta: noop,
    };
  }

  return {
    kicker: `Step ${selected + 1} of 5 · ${state}`,
    title: step.title,
    body: bodies[selected].todo,
    ctaLabel: step.cta,
    ctaTone: 'inner',
    ctaDisabled: selected === 4 && args.reflectionDraft.trim().length === 0,
    showReflectionInput: selected === 4,
    onCta: args.onCta,
  };
}

const styles = StyleSheet.create({
  wrap: { marginTop: 8, gap: 4 },
  banner: { borderRadius: radius.card, padding: 18, gap: 10 },
  eyebrow: { fontFamily: font.bodySemi, fontSize: 13, letterSpacing: 0.8 },
  track: {
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.18)',
    overflow: 'hidden',
  },
  fill: { height: '100%', borderRadius: radius.pill, backgroundColor: GREEN },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  halo: { position: 'absolute', borderWidth: 3 },
  bubbleWrap: { position: 'absolute', width: 120, alignItems: 'center', zIndex: 2 },
  bubble: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 6,
    shadowColor: '#121130',
    shadowOpacity: 0.18,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  bubbleText: {
    color: '#3B3AC4',
    fontFamily: font.bodySemi,
    fontSize: 13,
    letterSpacing: 1.6,
  },
  bubblePointer: {
    width: 0,
    height: 0,
    borderLeftWidth: 7,
    borderRightWidth: 7,
    borderTopWidth: 8,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: '#FFFFFF',
    marginTop: -1,
  },
  node: { position: 'absolute', zIndex: 1 },
  coinEdge: { position: 'absolute', bottom: 0, left: 0 },
  coinFace: { position: 'absolute', top: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  pillWrap: { position: 'absolute', width: 180, alignItems: 'center' },
  pill: {
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  detail: { borderRadius: radius.card, padding: 18, gap: 8, marginTop: 4 },
  kicker: { fontFamily: font.bodySemi, letterSpacing: 1.1, textTransform: 'uppercase' },
  reflectionInput: {
    borderWidth: 1.5,
    borderRadius: radius.field,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 14,
    minHeight: 96,
    fontFamily: font.body,
    fontSize: 17,
    lineHeight: 24,
    textAlignVertical: 'top',
    marginTop: 4,
  },
  cta: {
    height: 52,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
});
