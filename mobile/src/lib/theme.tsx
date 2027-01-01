import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Appearance, Platform, useColorScheme } from "react-native";
import * as SecureStore from "expo-secure-store";

/** CheckInn's colours, the same as the website's. */
export const brand = {
  50: "#edf4f1",
  100: "#d3e4dd",
  500: "#1d6650",
  600: "#12493b",
  700: "#0b372c",
  900: "#061f19",
  gold300: "#e9dcb8",
  gold400: "#d6bf8a",
  gold500: "#bb9d5e",
  gold600: "#957a42",
  veg: "#15803d",
  nonveg: "#b42318",
};

/** Light and dark exactly as the website's (globals.css: html.dark). */
const light = {
  dark: false,
  bg: "#faf8f3", // cream
  sand: "#efeadf",
  card: "#ffffff",
  text: "#121614", // ink
  muted: "#646a66",
  line: "rgba(0,0,0,0.1)", // border-black/10
  hair: "rgba(0,0,0,0.05)", // ring-black/5
  field: "rgba(118,118,128,0.12)", // iPhone search field
  green: brand[600], // text-brand-600
  green500: brand[500],
  brand50: brand[50],
  gold: brand.gold600, // text-gold-600
  goldTint: "rgba(233,220,184,0.4)", // bg-gold-300/40
  goldTint20: "rgba(233,220,184,0.2)",
  red: "#b42318",
  redBg: "#fef2f2",
  vegText: "#15803d",
  vegBg: "rgba(21,128,61,0.1)",
  ink80: "rgba(18,22,20,0.8)",
  bar: "rgba(250,248,243,0.66)",
};

const dark: typeof light = {
  dark: true,
  bg: "#0c1311",
  sand: "#1a2421",
  card: "#151e1b",
  text: "#eceae4",
  muted: "#9aa49f",
  line: "rgba(255,255,255,0.1)",
  hair: "rgba(255,255,255,0.07)",
  field: "rgba(118,118,128,0.24)",
  green: "#74d1ab",
  green500: "#74d1ab",
  brand50: "#143029",
  gold: brand.gold400,
  goldTint: "rgba(214,191,138,0.14)",
  goldTint20: "rgba(214,191,138,0.14)",
  red: "#f4a39a",
  redBg: "rgba(180,35,24,0.16)",
  vegText: "#4ade80",
  vegBg: "rgba(74,222,128,0.1)",
  ink80: "rgba(236,234,228,0.82)",
  bar: "rgba(12,19,17,0.6)",
};

export type Theme = typeof light;

const KEY = "checkinn_theme";

interface ThemeCtx {
  t: Theme;
  /** Switches light/dark and remembers it (until then the phone's own setting is followed). */
  toggle: () => void;
}

const Ctx = createContext<ThemeCtx | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [picked, setPicked] = useState<"light" | "dark" | null>(null);

  useEffect(() => {
    SecureStore.getItemAsync(KEY)
      .then((v) => (v === "light" || v === "dark") && setPicked(v))
      .catch(() => {});
  }, []);

  // The phone's own parts (tab bar glass, blur, pickers) follow the app's choice too, not only the phone setting.
  useEffect(() => {
    Appearance.setColorScheme(picked ?? "unspecified");
  }, [picked]);

  const isDark = (picked ?? system) === "dark";
  const toggle = useCallback(() => {
    const next = isDark ? "light" : "dark";
    setPicked(next);
    SecureStore.setItemAsync(KEY, next).catch(() => {});
  }, [isDark]);

  const value = useMemo(() => ({ t: isDark ? dark : light, toggle }), [isDark, toggle]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTheme(): Theme {
  return useContext(Ctx)?.t ?? light;
}

export function useThemeToggle() {
  return useContext(Ctx)!.toggle;
}

export const fonts = {
  display: "PlayfairDisplay_700Bold",
  displayItalic: "PlayfairDisplay_700Bold_Italic",
  mono: Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" }),
};

/** Shadows that match the website's (CSS box-shadow). */
export const shadow = {
  sm: { shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  card: { shadowColor: "#061f19", shadowOpacity: 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: 6 } },
  lg: { shadowColor: "#061f19", shadowOpacity: 0.3, shadowRadius: 18, shadowOffset: { width: 0, height: 12 } },
};
