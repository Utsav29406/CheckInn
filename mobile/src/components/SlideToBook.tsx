import { useEffect, useRef, useState } from "react";
import { PanResponder, Pressable, Text, View } from "react-native";
import * as Haptics from "expo-haptics";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { brand } from "../lib/theme";
import { Icon } from "./Icon";
import { Spinner } from "./ui";

/**
 * Drag the circle to the end to book (or tap it), as on the website. Once onSubmit has finished the circle slides back,
 * unless it answered true (booked: the sheet is closing). So it also comes back after an error, a full slot, or signing in
 * first, which books nothing.
 */
export function SlideToBook({ label, disabled, busy, onSubmit }: { label: string; disabled: boolean; busy: boolean; onSubmit: () => Promise<boolean | void> | void }) {
  const [w, setW] = useState(0);
  const [done, setDone] = useState(false);
  const inFlight = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const x = useSharedValue(0);
  const max = Math.max(0, w - 46 - 10);
  const st = useRef({ max, locked: false, onSubmit });
  useEffect(() => {
    st.current = { max, locked: disabled || busy || done, onSubmit };
  });
  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const snap = (to: number) => (x.set(withTiming(to, { duration: 350, easing: Easing.bezier(0.3, 1.3, 0.5, 1) })));
  const submit = () => {
    if (inFlight.current || st.current.locked) return;
    inFlight.current = true;
    snap(st.current.max);
    setDone(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    // Let the tick show for a moment before moving on.
    timer.current = setTimeout(async () => {
      timer.current = null;
      let finished: boolean | void = false;
      try {
        finished = await st.current.onSubmit();
      } finally {
        inFlight.current = false;
        if (finished !== true) setDone(false);
      }
    }, 180);
  };
  const submitRef = useRef(submit);
  useEffect(() => {
    submitRef.current = submit;
  });

  useEffect(() => {
    if (!done && !busy) x.set(withTiming(0, { duration: 350, easing: Easing.bezier(0.3, 1.3, 0.5, 1) }));
  }, [done, busy, x]);

  // The refs are read only inside the gesture callbacks, never while rendering.
  // eslint-disable-next-line react-hooks/refs
  const [pan] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => !st.current.locked,
      onMoveShouldSetPanResponder: (_, g) => !st.current.locked && Math.abs(g.dx) > 4,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => {
        x.set(Math.max(0, Math.min(st.current.max, g.dx)));
      },
      onPanResponderRelease: (_, g) => {
        if (st.current.locked) return;
        // A plain tap books too.
        if (Math.abs(g.dx) < 6 || g.dx > st.current.max * 0.75) submitRef.current();
        else x.set(withTiming(0, { duration: 350, easing: Easing.bezier(0.3, 1.3, 0.5, 1) }));
      },
      onPanResponderTerminate: () => {
        x.set(withTiming(0, { duration: 350 }));
      },
    }),
  );

  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const text = useAnimatedStyle(() => ({ opacity: busy || done ? 1 : Math.max(0, 1 - (x.value / (max || 1)) * 1.4) }));

  return (
    <Pressable
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      onPress={() => !st.current.locked && submit()}
      style={{ height: 56, borderRadius: 999, backgroundColor: brand[600], alignItems: "center", justifyContent: "center", overflow: "hidden", opacity: disabled ? 0.5 : 1 }}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Animated.View style={text}>
        {busy ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Spinner size={16} color="#fff" />
            <Text style={{ color: "#fff", fontWeight: "600", fontSize: 16 }}>Booking…</Text>
          </View>
        ) : (
          <Text style={{ color: "#fff", fontWeight: "600", fontSize: 16 }}>{label}</Text>
        )}
      </Animated.View>
      {!busy && (
        <Animated.View
          {...pan.panHandlers}
          style={[{ position: "absolute", left: 5, top: 5, width: 46, height: 46, borderRadius: 23, backgroundColor: "#faf8f3", alignItems: "center", justifyContent: "center" }, knob]}
        >
          <Icon name={done ? "check" : "arrow-right"} size={20} color={brand[600]} strokeWidth={done ? 2.6 : 2.4} />
        </Animated.View>
      )}
    </Pressable>
  );
}
