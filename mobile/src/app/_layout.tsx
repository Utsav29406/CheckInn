import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useFonts, PlayfairDisplay_700Bold, PlayfairDisplay_700Bold_Italic } from "@expo-google-fonts/playfair-display";
import { useTheme } from "../lib/theme";

export default function RootLayout() {
  const t = useTheme();
  const [loaded, error] = useFonts({ PlayfairDisplay_700Bold, PlayfairDisplay_700Bold_Italic });
  // Wait for the headline font (or carry on with the system one if it could not load).
  if (!loaded && !error) return null;
  return (
    <>
      <StatusBar style={t.dark ? "light" : "dark"} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg } }} />
    </>
  );
}
