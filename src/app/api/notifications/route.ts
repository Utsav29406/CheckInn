import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { CITIES } from "@/lib/constants";
import { query } from "@/lib/db";
import { getFestival } from "@/lib/festival";
import { getPublicOffers } from "@/lib/offers";
import { getVegMode } from "@/lib/prefs";
import { addDays, fmtDate, fmtTime, nowInIndia } from "@/lib/time";

export const dynamic = "force-dynamic";

/** One thing the phone can tell you about. `key` stays the same while the thing is unchanged, so the phone only
 *  shows keys it hasn't seen before (a restaurant raising its discount gets a new key). */
export type Note = { key: string; kind: "offer" | "booked"; title: string; line: string; href: string };

/**
 * What the in-app notifications (AppNotifications) compare against what this phone has already seen:
 * restaurants in the chosen city running a discount, offers anyone can use, and the signed-in guest's confirmed
 * upcoming bookings. `scope` names what the list covers, so the phone can take in a new city or account quietly
 * the first time instead of announcing everything that already exists.
 */
export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get("city") ?? "";
  const city = (CITIES as readonly string[]).includes(raw) ? raw : "Ahmedabad";
  const [user, veg, festival] = await Promise.all([getCurrentUser(), getVegMode(), getFestival()]);
  const today = nowInIndia().date;

  const [discounts, coupons, bookings] = await Promise.all([
    query<{ id: number; slug: string; name: string; area: string; discount_percent: number }>(
      `SELECT id, slug, name, area, discount_percent FROM restaurants
       WHERE city = $1 AND discount_percent > 0${veg ? " AND food_type = 'veg'" : ""}
       ORDER BY discount_percent DESC, rating DESC, id LIMIT 40`,
      [city],
    ),
    getPublicOffers(festival ? "diwali" : null),
    user
      ? query<{ code: string; name: string; day: string; slot: string; guests: number }>(
          `SELECT b.code, r.name, to_char(b.booking_date, 'YYYY-MM-DD') AS day, b.slot_time::text AS slot, b.guests
           FROM bookings b JOIN restaurants r ON r.id = b.restaurant_id
           WHERE b.user_id = $1 AND b.status = 'confirmed' AND b.booking_date >= $2
           ORDER BY b.created_at DESC LIMIT 10`,
          [user.id, today],
        )
      : Promise.resolve([]),
  ]);

  const day = (d: string) => (d === today ? "Today" : d === addDays(today, 1) ? "Tomorrow" : fmtDate(d));
  const notes: Note[] = [
    ...bookings.map((b) => ({
      key: `b:${b.code}`,
      kind: "booked" as const,
      title: "Booking confirmed",
      line: `${b.name} · ${day(b.day)}, ${fmtTime(b.slot)} · ${b.guests} ${b.guests === 1 ? "guest" : "guests"}`,
      href: `/bookings/${b.code}`,
    })),
    ...discounts.map((r) => ({
      key: `d:${r.id}:${r.discount_percent}`,
      kind: "offer" as const,
      title: `${r.name}: ${r.discount_percent}% off`,
      line: `Flat ${r.discount_percent}% off when you book a table · ${r.area}`,
      href: `/restaurants/${r.slug}`,
    })),
    ...coupons.map((c) => ({
      key: `c:${c.id}`,
      kind: "offer" as const,
      title: `New offer: ${c.title}`,
      line: `Taken off your booking fee automatically when you book`,
      href: "/offers",
    })),
  ];

  return NextResponse.json(
    { scope: { city: `${city}${veg ? ":veg" : ""}`, user: user ? String(user.id) : null }, notes },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
