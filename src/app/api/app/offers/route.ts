import { getAppUser } from "@/lib/app-auth";
import { couponBenefit } from "@/lib/constants";
import { getFestival, offerFestival } from "@/lib/festival";
import { getPublicOffers, getScratchCards, SCRATCH_VALID_DAYS } from "@/lib/offers";
import { json } from "@/lib/app-api";

export const dynamic = "force-dynamic";

/** The Offers page in the app, as on /offers: the open offers, and the guest's scratch cards (null when signed out). */
export async function GET(req: Request) {
  const [user, festival] = await Promise.all([getAppUser(req), getFestival()]);
  const [offers, cards] = await Promise.all([getPublicOffers(offerFestival(festival)), user ? getScratchCards(user.id) : null]);
  return json({
    festival: festival && !festival.preview ? { name: festival.name, day: festival.day, ends: festival.ends } : null,
    offers: offers.map((o) => ({
      id: o.id,
      title: o.title,
      benefit: couponBenefit(o),
      kind: o.kind,
      value: o.value,
      min_guests: o.min_guests,
      once_per_user: o.once_per_user,
      max_uses: o.max_uses,
      valid_until: o.valid_until,
      festive: Boolean(o.festival),
    })),
    cards,
    validDays: SCRATCH_VALID_DAYS,
  });
}
