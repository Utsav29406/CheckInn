import { NextResponse } from "next/server";
import { finishAppSignIn, openTicket } from "@/lib/app-auth";
import { checkEmailCode, checkSecondFactor, TOTP_LIMIT } from "@/lib/twostep";

export const dynamic = "force-dynamic";

const no = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** The code from the email (or the authenticator app) is checked here; right: the app gets its token. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { ticket?: unknown; code?: unknown } | null;
  const t = await openTicket(body?.ticket);
  if (!t) return no("This sign-in has run out. Please sign in again.", 401);
  const code = typeof body?.code === "string" ? body.code.slice(0, 40) : "";
  if (t.via === "email") {
    if (!t.codeId) return no("This sign-in has run out. Please sign in again.", 401);
    const r = await checkEmailCode("user", t.uid, t.codeId, code);
    if (r === "wrong") return no("That code isn't right. Check the email and try again.");
    if (r === "used") return no("That code has run out. Tap Resend code for a new one.", 410);
  } else {
    const r = await checkSecondFactor("user", t.uid, code);
    if (r === "wrong") return no("That code isn't right. Try the newest code in your authenticator app, or a backup code.");
    if (r === "locked") return no(`Too many wrong codes. Please wait ${TOTP_LIMIT.minutes} minutes and try again.`, 429);
  }
  return NextResponse.json(await finishAppSignIn(t.uid, t.method, t.quiet), { headers: { "Cache-Control": "no-store" } });
}
