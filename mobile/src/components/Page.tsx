import { useEffect, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import Animated, { Easing, FadeInDown, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { brand, fonts, shadow } from "../lib/theme";
import { Icon, type IconName } from "./Icon";
import { Press } from "./ui";

/** The round back button over a page's green top, as on the Club page. */
export function BackButton({ top }: { top: number }) {
  return (
    <Press
      onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
      label="Back"
      scale={0.92}
      style={[{ position: "absolute", top: top + 8, left: 16, width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.9)", alignItems: "center", justifyContent: "center" }, shadow.sm]}
    >
      <Icon name="chevron-left" size={20} color="#121614" />
    </Press>
  );
}

/**
 * The deep green top with a gold glow, a gently floating icon, a small gold line above the title and the title with
 * its italic gold part ("Save on every *table*"), like the website's page heroes.
 */
export function GreenHero({
  top,
  icon,
  eyebrow,
  title,
  italic,
  after = "",
  text,
  bottom = 40,
  children,
}: {
  top: number;
  icon: IconName;
  eyebrow: string;
  title: string;
  italic: string;
  after?: string;
  text?: string;
  /** Space under the text, for cards that overlap the hero. */
  bottom?: number;
  children?: ReactNode;
}) {
  const float = useSharedValue(0);
  useEffect(() => {
    float.set(withRepeat(withSequence(withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 1600, easing: Easing.inOut(Easing.sin) })), -1));
  }, [float]);
  const bob = useAnimatedStyle(() => ({ transform: [{ translateY: -6 * float.value }] }));
  return (
    <View style={{ backgroundColor: brand[900], paddingTop: top + 64, paddingBottom: bottom, paddingHorizontal: 24, alignItems: "center", overflow: "hidden" }}>
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
        <Defs>
          <RadialGradient id="heroglow" cx="50%" cy="0%" rx="70%" ry="60%">
            <Stop offset="0" stopColor={brand.gold500} stopOpacity={0.26} />
            <Stop offset="1" stopColor={brand.gold500} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#heroglow)" />
      </Svg>
      <Animated.View entering={FadeInDown.duration(600)} style={bob}>
        <Icon name={icon} size={40} color={brand.gold400} />
      </Animated.View>
      <Animated.Text entering={FadeInDown.duration(600).delay(60)} style={{ marginTop: 16, fontSize: 12, fontWeight: "700", letterSpacing: 2.4, color: brand.gold300 }}>
        {eyebrow.toUpperCase()}
      </Animated.Text>
      <Animated.Text entering={FadeInDown.duration(600).delay(120)} style={{ marginTop: 8, textAlign: "center", fontFamily: fonts.display, fontSize: 32, lineHeight: 40, color: "#fff" }}>
        {title} <Text style={{ fontFamily: fonts.displayItalic, color: brand.gold300 }}>{italic}</Text>
        {after}
      </Animated.Text>
      {text ? (
        <Animated.Text entering={FadeInDown.duration(600).delay(180)} style={{ marginTop: 10, textAlign: "center", fontSize: 15, lineHeight: 22, color: "rgba(255,255,255,0.72)" }}>
          {text}
        </Animated.Text>
      ) : null}
      {children}
    </View>
  );
}

export const enter = (i: number) => FadeInDown.duration(500).delay(120 + i * 90);
