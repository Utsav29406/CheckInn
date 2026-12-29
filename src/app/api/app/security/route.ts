import { after } from "next/server";
import { getAppUser } from "@/lib/app-auth";
import { sendAuthenticatorChanged } from "@/lib/email";
import { requestSummary } from "@/lib/limits";
import {
  TOTP_LIMIT,
  accountContact,
  backupCodesLeft,
  checkSecondFactor,
  decrypt,
  disableAuthenticator,
  enableAuthenticator,
  encrypt,
  groupedKey,
  hasAuthenticator,
  matchTotp,
  newBackupCodesFor,
  newTotpSecret,
  otpauthUrl,
} from "@/lib/twostep";
import { json, signInNeeded } from "@/lib/app-api";

export const dynamic = "force-dynamic";

const SETUP_MINUTES = 15;
const WRONG = "That code isn't right. Please check it and try again.";
const LOCKED = `Too many wrong codes. Please wait ${TOTP_LIMIT.minutes} minutes and try again.`;

/** Profile → Two-step sign-in in the app: whether the authenticator app is on, and how many backup codes are left. */
export async function GET(req: Request) {
  const user = await getAppUser(req);
  if (!user) return signInNeeded();
  const on = await hasAuthenticator("user", user.id);
  return json({ on, backupLeft: on ? await backupCodesLeft("user", user.id) : 0 });
}

async function alertChange(id: number, on: boolean) {
  const who = await accountContact("user", id);
  const where = await requestSummary();
  if (who) after(() => sendAuthenticatorChanged({ to: who.email, name: who.name, on, admin: false, ...where }));
}

/** The secret being set up travels as a sealed token (the website keeps it in a cookie), bound to this account and time. */
function openSetup(token: unknown, userId: number) {
  if (typeof token !== "string" || token.length > 500) return null;
  try {
    const [tag, id, secret, at] = decrypt(token).split("|");
    if (tag !== "app-setup" || Number(id) !== userId || Date.now() - Number(at) > SETUP_MINUTES * 60_000) return null;
    return secret;
  } catch {
    return null;
  }
}

/**
 * The same steps as the website's AuthenticatorSettings:
 * start (a new secret to scan), confirm (the first code turns it on and gives backup codes),
 * off and codes (both need a current code or a backup code, so a borrowed signed-in phone can't do them).
 */
export async function POST(req: Request) {
  const user = await getAppUser(req);
  if (!user) return signInNeeded();
  const body = await req.json().catch(() => null);
  const code = String(body?.code ?? "").trim().slice(0, 20);

  switch (body?.action) {
    case "start": {
      if (await hasAuthenticator("user", user.id)) return json({ error: "The authenticator app is already on." }, 400);
      const s = newTotpSecret();
      return json({ setup: encrypt(`app-setup|${user.id}|${s}|${Date.now()}`), url: otpauthUrl(s, user.email, false), key: groupedKey(s) });
    }
    case "confirm": {
      if (await hasAuthenticator("user", user.id)) return json({ error: "The authenticator app is already on." }, 400);
      const s = openSetup(body.setup, user.id);
      if (!s) return json({ error: "This setup timed out. Please start again.", expired: true }, 400);
      const step = matchTotp(s, code.replace(/\s/g, ""));
      if (step === null) return json({ error: "That code doesn't match. Make sure you added this key, and use the newest code from the app." }, 400);
      const backupCodes = await enableAuthenticator("user", user.id, s, step);
      await alertChange(user.id, true);
      return json({ backupCodes });
    }
    case "off":
    case "codes": {
      const r = await checkSecondFactor("user", user.id, code);
      if (r === "locked") return json({ error: LOCKED }, 400);
      if (r === "wrong") return json({ error: WRONG }, 400);
      if (body.action === "codes") return json({ backupCodes: await newBackupCodesFor("user", user.id) });
      await disableAuthenticator("user", user.id);
      await alertChange(user.id, false);
      return json({ success: "Authenticator app turned off. New devices will get a code by email." });
    }
  }
  return json({ error: "Unknown request." }, 400);
}
