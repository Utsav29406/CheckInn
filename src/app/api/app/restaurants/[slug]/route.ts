import { buildSlots, getOpenSlots, getRestaurant, getSimilar } from "@/lib/restaurants";
import { getAppUser } from "@/lib/app-auth";
import { memberExtraDiscount } from "@/lib/constants";
import { fmtTime, nowInIndia } from "@/lib/time";
import { getUsableCoupons } from "@/lib/offers";
import { getFestival, offerFestival } from "@/lib/festival";
import { upiDemo } from "@/lib/payments";
import { json, toCard } from "@/lib/app-api";

export const dynamic = "force-dynamic";

/** A restaurant's page in the app, with its booking times. Seats left per date come from /api/availability. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const r = await getRestaurant((await params).slug);
  if (!r) return json({ error: "This restaurant no longer exists." }, 404);
  const veg = new URL(req.url).searchParams.get("veg") === "1";
  const [user, similar, open, festival] = await Promise.all([getAppUser(req), getSimilar(r, veg), getOpenSlots([r], 4), getFestival()]);
  // Offers the guest can use, as on the website's booking form: the best one that fits is applied automatically.
  const coupons = r.booking_fee > 0 ? await getUsableCoupons(user?.id ?? null, offerFestival(festival)) : [];
  const now = nowInIndia();
  return json({
    restaurant: {
      ...toCard(r),
      address: r.address,
      description: r.description,
      highlights: r.highlights ? r.highlights.split(",").map((h) => h.trim()).filter(Boolean) : [],
      latitude: r.latitude,
      longitude: r.longitude,
      opening_time: r.opening_time.slice(0, 5),
      closing_time: r.closing_time.slice(0, 5),
      hours:
        r.break_start && r.break_end
          ? [`${fmtTime(r.opening_time)} – ${fmtTime(r.break_start)}`, `${fmtTime(r.break_end)} – ${fmtTime(r.closing_time)}`]
          : [`${fmtTime(r.opening_time)} – ${fmtTime(r.closing_time)}`],
      capacity_per_slot: r.capacity_per_slot,
      booking_fee: r.booking_fee,
      member_extra: memberExtraDiscount(user?.membership_tier, user?.membership_expires, r.discount_percent),
    },
    slots: buildSlots(r),
    open: open[r.id] ?? null,
    now: { date: now.date, minutes: now.minutes },
    similar: similar.map(toCard),
    coupons: coupons.map((c) => ({
      code: c.code,
      title: c.title,
      kind: c.kind,
      value: c.value,
      max_discount: c.max_discount,
      min_guests: c.min_guests,
      mine: c.user_id !== null,
    })),
    // The fee can be paid now through CheckInn Pay (the demo gateway) while no real UPI ID is set, as on the website.
    payNow: upiDemo(),
  });
}
