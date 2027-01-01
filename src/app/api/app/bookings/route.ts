import { after } from "next/server";
import { getAppUser } from "@/lib/app-auth";
import { getUserBookings } from "@/lib/bookings";
import { placeBooking } from "@/lib/booking-core";
import { clientIp } from "@/lib/limits";
import { sendBookingConfirmation } from "@/lib/email";
import { pushBookingConfirmed } from "@/lib/push";
import { nowInIndia } from "@/lib/time";
import { upiDemo } from "@/lib/payments";
import { PAYMENT_HOLD_MINUTES } from "@/lib/restaurants";
import { json, signInNeeded, toBooking } from "@/lib/app-api";

export const dynamic = "force-dynamic";

/** My bookings: upcoming (soonest first) and past or cancelled, as on the website. */
export async function GET(req: Request) {
  const user = await getAppUser(req);
  if (!user) return signInNeeded();
  const all = await getUserBookings(user.id);
  const today = nowInIndia().date;
  const upcoming = all.filter((b) => b.status === "confirmed" && b.booking_date >= today).reverse();
  const past = all.filter((b) => !upcoming.includes(b));
  return json({ upcoming: upcoming.map(toBooking), past: past.map(toBooking) });
}

/**
 * Books a table from the app. The fee is paid at the restaurant, or with `pay: "now"` through CheckInn Pay: the table is
 * then held for the payment (POST …/[code]/pay) and only confirmed once paid.
 */
export async function POST(req: Request) {
  const user = await getAppUser(req);
  if (!user) return signInNeeded();
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Something went wrong. Please try again." }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ error: "Something went wrong. Please try again." }, 400);
  }
  const s = (k: string) => (typeof body[k] === "string" ? (body[k] as string).trim() : "");
  const placed = await placeBooking(
    {
      restaurantId: Number(body.restaurantId),
      date: s("date"),
      slot: s("slot"),
      guests: Number(body.guests),
      name: s("name"),
      phone: s("phone"),
      email: s("email"),
      request: s("request"),
      couponCode: s("coupon"),
      payNow: s("pay") === "now" && upiDemo(),
    },
    user,
    await clientIp(),
  );
  if ("error" in placed) return json({ error: placed.error }, 400);
  const { code, amount, online } = placed.booking;
  if (online) return json({ code, pay: { amount, holdMinutes: PAYMENT_HOLD_MINUTES } });
  after(() => Promise.all([sendBookingConfirmation(code), pushBookingConfirmed(code, undefined)]));
  return json({ code });
}
