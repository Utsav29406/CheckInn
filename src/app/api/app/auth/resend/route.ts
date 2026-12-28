import { NextResponse } from "next/server";
import { emailAppCode, openTicket } from "@/lib/app-auth";

export const dynamic = "force-dynamic";

/** Emails a new code (one a minute, five an hour); the app swaps its ticket for the new one. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { ticket?: unknown } | null;
  const t = await openTicket(body?.ticket);
  if (!t || t.via !== "email") return NextResponse.json({ error: "This sign-in has run out. Please sign in again." }, { status: 401 });
  const step = await emailAppCode(t);
  return NextResponse.json(step, { status: "error" in step ? 429 : 200, headers: { "Cache-Control": "no-store" } });
}
