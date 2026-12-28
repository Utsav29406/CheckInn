import { useColorScheme } from "react-native";

/** CheckInn's colours, the same as the website's. */
export const brand = {
  50: "#edf4f1",
  500: "#1d6650",
  600: "#12493b",
  700: "#0b372c",
  900: "#061f19",
  gold300: "#e9dcb8",
  gold400: "#d6bf8a",
  gold500: "#bb9d5e",
  gold600: "#957a42",
  veg: "#1f8a3b",
  nonveg: "#b3261e",
};

const light = {
  dark: false,
  bg: "#faf8f3",
  card: "#ffffff",
  text: "#121614",
  muted: "#646a66",
  line: "rgba(0,0,0,0.07)",
  field: "rgba(118,118,128,0.12)",
  accent: brand[600],
};

const dark: typeof light = {
  dark: true,
  bg: "#0b100e",
  card: "#161c19",
  text: "#eef1ef",
  muted: "#9aa29d",
  line: "rgba(255,255,255,0.08)",
  field: "rgba(118,118,128,0.24)",
  accent: "#7cc4a8",
};

export type Theme = typeof light;

export function useTheme(): Theme {
  return useColorScheme() === "dark" ? dark : light;
}

export const fonts = {
  display: "PlayfairDisplay_700Bold",
  displayItalic: "PlayfairDisplay_700Bold_Italic",
};
