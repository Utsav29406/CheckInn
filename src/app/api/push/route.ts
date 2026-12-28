import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getCurrentUser } from "@/lib/auth";
import { CITIES } from "@/lib/constants";
import { getVegMode } from "@/lib/prefs";
import { deletePushSubscription, PUSH_COOKIE, pushEndpointOk, pushPublicKey, savePushSubscription } from "@/lib/push";

export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "private, no-store" };

/** The key a phone needs to turn notifications on. */
export async function GET() {
  return NextResponse.json({ key: await pushPublicKey() }, { headers: noStore });
}

type Body = { subscription?: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }; city?: unknown };

/**
 * Saves this phone's push address, with what it should hear about: its account's bookings and offers in the city it
 * last picked (Veg mode: pure veg places only). Sent again whenever the app opens, so these stay current.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Body | null;
  const s = body?.subscription;
  const endpoint = typeof s?.endpoint === "string" ? s.endpoint : "";
  const p256dh = typeof s?.keys?.p256dh === "string" ? s.keys.p256dh : "";
  const auth = typeof s?.keys?.auth === "string" ? s.keys.auth : "";
  if (!pushEndpointOk(endpoint) || endpoint.length > 1000 || !p256dh || p256dh.length > 200 || !auth || auth.length > 100) {
    return NextResponse.json({ error: "Not a push address this site can use." }, { status: 400 });
  }
  const city = typeof body?.city === "string" && (CITIES as readonly string[]).includes(body.city) ? body.city : null;
  const [user, veg, jar] = await Promise.all([getCurrentUser(), getVegMode(), cookies()]);
  const device = await savePushSubscription({ endpoint, p256dh, auth, userId: user?.id ?? null, city, veg, device: jar.get(PUSH_COOKIE)?.value });
  const res = NextResponse.json({ ok: true }, { headers: noStore });
  res.cookies.set(PUSH_COOKIE, device, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 400 });
  return res;
}

/** Turning notifications off on this phone. */
export async function DELETE(req: Request) {
  const body = (await req.json().catch(() => null)) as { endpoint?: unknown } | null;
  const jar = await cookies();
  await deletePushSubscription(typeof body?.endpoint === "string" ? body.endpoint : null, jar.get(PUSH_COOKIE)?.value ?? null);
  const res = NextResponse.json({ ok: true }, { headers: noStore });
  res.cookies.delete(PUSH_COOKIE);
  return res;
}
