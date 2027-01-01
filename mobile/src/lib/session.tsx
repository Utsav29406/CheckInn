import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import * as Linking from "expo-linking";
import Constants from "expo-constants";
import { router } from "expo-router";
import { SITE, api, ApiError, type User } from "./api";
import { clearReminders } from "./notify";
import { useFx } from "../components/Fx";

/** How many non-veg places the screen in front shows, for the Veg mode message ("3 non-veg places hidden"). */
export const nonVegOnScreen = { count: 0 };

/*
 * The signed-in guest and the app's preferences (city, Veg mode), kept on the phone.
 * Signing in opens the app's own sign-in screen (app/sign-in.tsx): email and password with a code, as on the website,
 * or Google, whose page opens in a secure browser sheet. Either way the site sends the app a token of its own.
 */

const TOKEN = "checkinn_token";
const PREFS = "checkinn_prefs";

interface Session {
  ready: boolean;
  token: string | null;
  user: User | null;
  /** Opens the sign-in screen; true once signed in, false if it was closed. */
  signIn: () => Promise<boolean>;
  /** Google's page in a secure browser sheet: the app's token, or null if it was closed. */
  googleToken: () => Promise<string | null>;
  /** The sign-in screen got a token: keep it, show the welcome card and close the screen. */
  finishSignIn: (token: string, close?: boolean) => Promise<boolean>;
  /** The sign-in screen closed without signing in. */
  endSignIn: () => void;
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
  const loadGen = useRef(0);
  const loadUser = useCallback(async (t: string | null): Promise<User | null> => {
    const gen = ++loadGen.current;
    if (!t) {
      setUser(null);
      return null;
    }
    try {
      const u = (await api<{ user: User }>("/api/app/me", { token: t })).user;
      if (gen !== loadGen.current) return null;
      setUser(u);
      return u;
    } catch (e) {
      if (gen !== loadGen.current) return null;
      // Signed out on the site (or the token ran out): forget it. Offline: keep it and try again later.
      if (e instanceof ApiError && e.status === 401) {
        await SecureStore.deleteItemAsync(TOKEN);
        clearReminders();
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

  // The caller waiting on signIn(), answered when the sign-in screen finishes or closes.
  const waiting = useRef<((ok: boolean) => void) | null>(null);
  const settle = (ok: boolean) => {
    waiting.current?.(ok);
    waiting.current = null;
  };

  const signIn = useCallback(() => {
    settle(false);
    return new Promise<boolean>((resolve) => {
      waiting.current = resolve;
      router.push("/sign-in");
    });
  }, []);

  const googleToken = useCallback(async () => {
    // Published to Expo and opened in Expo Go, the app's address is a long one; the site only accepts its fixed form.
    // The browser sheet hands back whatever exp:// address it is sent to, so the fixed one works the same.
    const made = Linking.createURL("auth");
    const project = Constants.expoConfig?.extra?.eas?.projectId;
    const back = made.startsWith("exp://u.expo.dev/") && project ? `exp://u.expo.dev/${project}/--/auth` : made;
    const result = await WebBrowser.openAuthSessionAsync(`${SITE}/api/app/auth?with=google&redirect=${encodeURIComponent(back)}`, back);
    if (result.type !== "success") return null;
    const t = Linking.parse(result.url).queryParams?.token;
    return typeof t === "string" && t ? t : null;
  }, []);

  const finishSignIn = useCallback(
    async (t: string, close = true) => {
      const u = await loadUser(t);
      if (!u) return false;
      await SecureStore.setItemAsync(TOKEN, t);
      setToken(t);
      if (close && router.canGoBack()) router.back();
      // The welcome card, as on the website after signing in.
      fx.welcome(u.name);
      settle(true);
      return true;
    },
    [loadUser, fx],
  );

  const endSignIn = useCallback(() => settle(false), []);

  const signOut = useCallback(async () => {
    loadGen.current++;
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
      googleToken,
      finishSignIn,
      endSignIn,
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
    [ready, token, user, signIn, googleToken, finishSignIn, endSignIn, signOut, loadUser, city, veg],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useSession outside SessionProvider");
  return s;
}
