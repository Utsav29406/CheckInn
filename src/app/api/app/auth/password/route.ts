import { NextResponse } from "next/server";
import { startAppCode } from "@/lib/app-auth";
import { checkPassword, createPasswordAccount } from "@/lib/password-auth";

export const dynamic = "force-dynamic";

const s = (v: unknown) => (typeof v === "string" ? v.slice(0, 500) : "");

/**
 * The app's own sign-in and sign-up with email and password (the same checks and limits as the website's forms).
 * Right password: the next step is a code, as on a new device on the website. Answers with that step's ticket.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 400 });
  const signup = body.mode === "signup";
  const password = s(body.password).trim();
  const found = signup
    ? await createPasswordAccount({ name: s(body.name), email: s(body.email), phone: s(body.phone), password })
    : await checkPassword(s(body.email), password);
  if ("error" in found) return NextResponse.json({ error: found.error }, { status: 400 });
  const step = await startAppCode(found.id, signup ? "Sign up" : "Email and password", signup);
  return NextResponse.json(step, { status: "error" in step ? 429 : 200, headers: { "Cache-Control": "no-store" } });
}
