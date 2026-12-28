import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import * as Linking from "expo-linking";
import { SITE, api, ApiError, type User } from "./api";
import { useFx } from "../components/Fx";

/** How many non-veg places the screen in front shows, for the Veg mode message ("3 non-veg places hidden"). */
export const nonVegOnScreen = { count: 0 };

/*
 * The signed-in guest and the app's preferences (city, Veg mode), kept on the phone.
 * Signing in opens the website's own sign-in in a secure browser sheet; the site then sends the app a token.
 */

const TOKEN = "checkinn_token";
const PREFS = "checkinn_prefs";

interface Session {
  ready: boolean;
  token: string | null;
  user: User | null;
  signIn: () => Promise<boolean>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
  city: string;
  setCity: (c: string) => void;
  veg: boolean;
  setVeg: (v: boolean) => void;
}

const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [city, setCityState] = useState("Ahmedabad");
  const [veg, setVegState] = useState(false);

  const fx = useFx();
  const loadUser = useCallback(async (t: string | null): Promise<User | null> => {
    if (!t) {
      setUser(null);
      return null;
    }
    try {
      const u = (await api<{ user: User }>("/api/app/me", { token: t })).user;
      setUser(u);
      return u;
    } catch (e) {
      // Signed out on the site (or the token ran out): forget it. Offline: keep it and try again later.
      if (e instanceof ApiError && e.status === 401) {
        await SecureStore.deleteItemAsync(TOKEN);
        setToken(null);
        setUser(null);
      }
      return null;
    }
  }, []);

  useEffect(() => {
    (async () => {
      const [t, p] = await Promise.all([SecureStore.getItemAsync(TOKEN), SecureStore.getItemAsync(PREFS)]);
      if (p) {
        try {
          const prefs = JSON.parse(p);
          if (typeof prefs.city === "string") setCityState(prefs.city);
          if (typeof prefs.veg === "boolean") setVegState(prefs.veg);
        } catch {}
      }
      setToken(t);
      setReady(true);
      await loadUser(t);
    })();
  }, [loadUser]);

  const savePrefs = (c: string, v: boolean) => SecureStore.setItemAsync(PREFS, JSON.stringify({ city: c, veg: v })).catch(() => {});

  const signIn = useCallback(async () => {
    const back = Linking.createURL("auth");
    const result = await WebBrowser.openAuthSessionAsync(`${SITE}/api/app/auth?redirect=${encodeURIComponent(back)}`, back);
    if (result.type !== "success") return false;
    const t = Linking.parse(result.url).queryParams?.token;
    if (typeof t !== "string" || !t) return false;
    await SecureStore.setItemAsync(TOKEN, t);
    setToken(t);
    const u = await loadUser(t);
    // The welcome card, as on the website after signing in.
    if (u) fx.welcome(u.name);
    return true;
  }, [loadUser, fx]);

  const signOut = useCallback(async () => {
    await SecureStore.deleteItemAsync(TOKEN);
    setToken(null);
    setUser(null);
  }, []);

  const value = useMemo<Session>(
    () => ({
      ready,
      token,
      user,
      signIn,
      signOut,
      refreshUser: async () => {
        await loadUser(token);
      },
      city,
      setCity: (c) => {
        setCityState(c);
        savePrefs(c, veg);
      },
      veg,
      setVeg: (v) => {
        setVegState(v);
        savePrefs(city, v);
      },
    }),
    [ready, token, user, signIn, signOut, loadUser, city, veg],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useSession outside SessionProvider");
  return s;
}
