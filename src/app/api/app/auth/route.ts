import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { appRedirectOk, mintAppToken } from "@/lib/app-auth";

export const dynamic = "force-dynamic";

/**
 * The app's sign-in hand-off, opened in a secure browser sheet. Not signed in on the site yet: go through the site's
 * own sign-in (with=google: straight to Google's page) and come back here. Signed in: send the app its token on its
 * own address, which closes the sheet.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const back = url.searchParams.get("redirect") ?? "";
  if (!appRedirectOk(back)) return NextResponse.json({ error: "Invalid redirect" }, { status: 400 });
  const user = await getCurrentUser();
  if (!user) {
    const here = `/api/app/auth?redirect=${encodeURIComponent(back)}`;
    const start = url.searchParams.get("with") === "google" ? "/api/auth/google" : "/login";
    return NextResponse.redirect(new URL(`${start}?next=${encodeURIComponent(here)}`, url.origin));
  }
  const token = await mintAppToken(user.id);
  return new Response(null, { status: 302, headers: { Location: `${back}?token=${encodeURIComponent(token)}`, "Cache-Control": "no-store" } });
}
