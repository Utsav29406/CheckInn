import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { secret } from "./auth";
import { query } from "./db";
import type { User } from "./types";

/*
 * Sign-in for the phone app. The app opens the website's own sign-in in a secure browser sheet (so passwords, Google
 * and the two-step codes all work as on the site); once signed in, /api/app/auth hands the app a token of its own,
 * which it sends as "Authorization: Bearer …". The token is typed "app", so it is never accepted as a website session.
 */

const APP_DAYS = 90;

export async function mintAppToken(userId: number) {
  return new SignJWT({ uid: userId, typ: "app" }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(`${APP_DAYS}d`).sign(secret());
}

/** Where the app asked to be sent back: its own scheme, or Expo Go on the local network while it is being built. */
export function appRedirectOk(uri: string) {
  return (
    uri === "checkinn://auth" ||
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
