import { useEffect } from "react";
import { View } from "react-native";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useFonts, PlayfairDisplay_700Bold, PlayfairDisplay_700Bold_Italic } from "@expo-google-fonts/playfair-display";
import { ThemeProvider, useTheme } from "../lib/theme";
import { SessionProvider, useSession } from "../lib/session";
import { FxProvider } from "../components/Fx";
import { Opening } from "../components/Opening";
import { refreshReminders, useNotificationTaps } from "../lib/notify";

export default function RootLayout() {
  const [loaded, error] = useFonts({ PlayfairDisplay_700Bold, PlayfairDisplay_700Bold_Italic });
  // Wait for the headline font (or carry on with the system one if it could not load).
  if (!loaded && !error) return <View style={{ flex: 1, backgroundColor: "#061f19" }} />;
  return (
    <ThemeProvider>
      <FxProvider>
        <SessionProvider>
          <Screens />
        </SessionProvider>
      </FxProvider>
    </ThemeProvider>
  );
}

function Screens() {
  const t = useTheme();
  const { ready, token } = useSession();
  useNotificationTaps(ready);
  // Bookings made or cancelled on the website get their reminders set or removed when the app opens.
  useEffect(() => {
    if (token) refreshReminders(token).catch(() => {});
  }, [token]);
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <StatusBar style={t.dark ? "light" : "dark"} />
      {ready && (
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg } }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="restaurant/[slug]" />
          <Stack.Screen name="booking/[code]" />
          <Stack.Screen name="club" />
          <Stack.Screen name="offers" />
          <Stack.Screen name="partner" />
          <Stack.Screen name="security" />
          <Stack.Screen name="sign-in" options={{ presentation: "modal" }} />
        </Stack>
      )}
      {/* The table is set: plays over the app as it opens (the app loads underneath). */}
      <Opening />
    </View>
  );
}
