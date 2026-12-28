import "server-only";
import bcrypt from "bcryptjs";
import { after } from "next/server";
import { query } from "./db";
import { isEmail, isName, isPhone } from "./booking-core";
import { sendLockoutAlert } from "./email";
import { LOGIN_LIMIT, clearAttempts, clientIp, forgetLatestAttempt, onceADay, recentAttempts, recordAttempt, requestSummary } from "./limits";

/*
 * The email-and-password checks, shared by the website's sign-in forms (actions.ts) and the phone app's own sign-in
 * screen (/api/app/auth/password). Both then go on to the second step (a code) before signing in.
 */

export type PasswordResult = { id: number } | { error: string };

/** The account for this email and password, or the error to show. Counts tries, as the site always has. */
export async function checkPassword(rawEmail: string, password: string): Promise<PasswordResult> {
  const email = rawEmail.trim().toLowerCase();
  const ip = await clientIp();
  const { perEmail, perIp, minutes } = LOGIN_LIMIT;
  // Each try is counted before the password is checked, so many guesses sent at once can't all slip under the limit.
  await Promise.all([recordAttempt("login", email), recordAttempt("login-ip", ip)]);
  if ((await recentAttempts("login", email, minutes)) > perEmail || (await recentAttempts("login-ip", ip, minutes)) > perIp) {
    return { error: `Too many wrong passwords. Please wait ${minutes} minutes and try again, or use Continue with Google.` };
  }
  const [user] = await query<{ id: number; name: string; password_hash: string | null }>(
    "SELECT id, name, password_hash FROM users WHERE email = $1",
    [email],
  );
  // One message for every failure, so the form doesn't reveal which emails have accounts.
  if (!user?.password_hash || !(await bcrypt.compare(password, user.password_hash))) {
    if (user && (await recentAttempts("login", email, minutes)) === perEmail && (await onceADay("lockout-alert", email))) {
      const req = await requestSummary();
      after(() => sendLockoutAlert({ to: email, name: user.name, minutes, ...req }));
    }
    return { error: "Incorrect email or password. If you signed up with Google, use Continue with Google." };
  }
  await Promise.all([clearAttempts("login", email), forgetLatestAttempt("login-ip", ip)]);
  return { id: Number(user.id) };
}

/** A new account with a password, or the error to show. */
export async function createPasswordAccount(a: { name: string; email: string; phone: string; password: string }): Promise<PasswordResult> {
  const name = a.name.trim();
  const email = a.email.trim().toLowerCase();
  const phone = a.phone.trim();
  if (!isName(name)) return { error: "Please enter your full name (up to 120 characters)." };
  if (!isEmail(email)) return { error: "Please enter a valid email address." };
  if (phone && !isPhone(phone)) return { error: "Please enter a valid phone number." };
  if (a.password.length < 8) return { error: "Password must be at least 8 characters." };

  const hash = await bcrypt.hash(a.password, 10);
  const [user] = await query<{ id: number }>(
    `INSERT INTO users (name, email, phone, password_hash) VALUES ($1, $2, $3, $4)
     ON CONFLICT (email) DO NOTHING RETURNING id`,
    [name, email, phone || null, hash],
  );
  if (!user) return { error: "An account with this email already exists. Try signing in." };
  return { id: Number(user.id) };
}
