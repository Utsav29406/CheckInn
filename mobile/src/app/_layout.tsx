import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useFonts, PlayfairDisplay_700Bold, PlayfairDisplay_700Bold_Italic } from "@expo-google-fonts/playfair-display";
import { useTheme } from "../lib/theme";
import { SessionProvider, useSession } from "../lib/session";

export default function RootLayout() {
  const [loaded, error] = useFonts({ PlayfairDisplay_700Bold, PlayfairDisplay_700Bold_Italic });
  // Wait for the headline font (or carry on with the system one if it could not load).
  if (!loaded && !error) return null;
  return (
    <SessionProvider>
      <Screens />
    </SessionProvider>
  );
}

function Screens() {
  const t = useTheme();
  const { ready } = useSession();
  if (!ready) return null;
  return (
    <>
      <StatusBar style={t.dark ? "light" : "dark"} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="restaurant/[slug]" />
        <Stack.Screen name="book/[slug]" options={{ presentation: "modal" }} />
        <Stack.Screen name="booking/[code]" />
      </Stack>
    </>
  );
}
