import "server-only";
import { after } from "next/server";
import { SignJWT, jwtVerify } from "jose";
import { secret } from "./auth";
import { query } from "./db";
import { emailEnabled, sendSignInAlert } from "./email";
import { requestSummary } from "./limits";
import { accountContact, hasAuthenticator, maskEmail, sendEmailCode } from "./twostep";
import type { User } from "./types";

/*
 * Sign-in for the phone app. Email and password are typed into the app's own sign-in screen (/api/app/auth/password),
 * followed by a code, as on a new device on the website. Google opens Google's page in a secure browser sheet, and
 * /api/app/auth hands the app its token when that is done. The app sends the token as "Authorization: Bearer …"; it
 * is typed "app", so it is never accepted as a website session.
 */

const APP_DAYS = 90;

export async function mintAppToken(userId: number) {
  return new SignJWT({ uid: userId, typ: "app" }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(`${APP_DAYS}d`).sign(secret());
}

/** The app as published to Expo (expo.dev project @utsav2904/checkinn), opened in Expo Go without the computer. */
const EXPO_PROJECT = "070abbb1-5605-494c-9628-2149ef8d4cd0";

/**
 * Where the app asked to be sent back: its own scheme, the published app in Expo Go, or Expo Go on the local network
 * while it is being built.
 */
export function appRedirectOk(uri: string) {
  return (
    uri === "checkinn://auth" ||
    uri === `exp://u.expo.dev/${EXPO_PROJECT}/--/auth` ||
    /^exp:\/\/(127\.0\.0\.1|localhost|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d{1,5})?\/--\/auth$/.test(uri)
  );
}

/** The signed-in app user, or null. Signing out everywhere (sessions_valid_after) ends app tokens too. */
export async function getAppUser(req: Request): Promise<User | null> {
  const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    if (payload.typ !== "app" || typeof payload.uid !== "number") return null;
    const [user] = await query<User>(
      `SELECT id, name, email, phone, membership_tier, membership_expires FROM users
       WHERE id = $1 AND (sessions_valid_after IS NULL OR $2 >= floor(extract(epoch FROM sessions_valid_after)) - 5)`,
      [payload.uid, payload.iat ?? 0],
    );
    return user ?? null;
  } catch {
    return null;
  }
}

// ---------- The second step in the app (a code), after the password is right ----------

/** Between the password and the code the app holds this short-lived signed ticket, never a token. */
interface Ticket {
  uid: number;
  via: "email" | "totp";
  /** The emailed code waiting to be entered (login_codes.id). */
  codeId?: number;
  /** For the sign-in alert: "Email and password", "Sign up". */
  method: string;
  /** No alert for a brand-new account. */
  quiet?: boolean;
}

const TICKET = "app-2fa";

const sealTicket = (t: Ticket) =>
  new SignJWT({ ...t, typ: TICKET }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("10m").sign(secret());

export async function openTicket(raw: unknown): Promise<Ticket | null> {
  if (typeof raw !== "string" || raw.length > 2000) return null;
  try {
    const { payload } = await jwtVerify(raw, secret());
    if (payload.typ !== TICKET || typeof payload.uid !== "number" || (payload.via !== "email" && payload.via !== "totp")) return null;
    return {
      uid: payload.uid,
      via: payload.via,
      codeId: typeof payload.codeId === "number" ? payload.codeId : undefined,
      method: String(payload.method ?? "Email and password"),
      quiet: payload.quiet === true,
    };
  } catch {
    return null;
  }
}

export type AppStep =
  | { token: string; name: string }
  | { step: "email"; ticket: string; to: string; sendFailed?: boolean }
  | { step: "totp"; ticket: string }
  | { error: string };

/**
 * The password was right: ask for the authenticator code if they have one turned on, or else email a code.
 * (Without email set up on the server, sign in straight away, as the website does.)
 */
export async function startAppCode(uid: number, method: string, quiet = false): Promise<AppStep> {
  if (await hasAuthenticator("user", uid)) return { step: "totp", ticket: await sealTicket({ uid, via: "totp", method, quiet }) };
  if (!emailEnabled()) return finishAppSignIn(uid, method, quiet);
  return emailAppCode({ uid, via: "email", method, quiet });
}

/** Emails a (new) code and returns the ticket for it. */
export async function emailAppCode(t: Ticket): Promise<AppStep> {
  const sent = await sendEmailCode("user", t.uid);
  if ("wait" in sent) return { error: `A code was sent a moment ago. Please wait ${sent.wait} seconds before asking for another.` };
  if ("tooMany" in sent) return { error: "Too many codes were asked for. Please try again in an hour." };
  const who = await accountContact("user", t.uid);
  return {
    step: "email",
    ticket: await sealTicket({ ...t, via: "email", codeId: sent.codeId }),
    to: maskEmail(who?.email ?? ""),
    ...(sent.sent ? {} : { sendFailed: true }),
  };
}

/** The code was right (or wasn't needed): the app's token, and the email alert about a new sign-in. */
export async function finishAppSignIn(uid: number, method: string, quiet?: boolean): Promise<AppStep> {
  const who = await accountContact("user", uid);
  if (who && !quiet) {
    const where = await requestSummary();
    after(() => sendSignInAlert({ to: who.email, name: who.name, method: `${method} (CheckInn app)`, ...where }));
  }
  return { token: await mintAppToken(uid), name: who?.name ?? "" };
}
