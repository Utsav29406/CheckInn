import { NextResponse } from "next/server";
import { getCityOffers, getCityPopular, getOpenSlots, getTopOffers } from "@/lib/restaurants";
import { CITIES, CUISINES, unsplash } from "@/lib/constants";
import { toCard } from "@/lib/app-api";

export const dynamic = "force-dynamic";

/** Home screen data for the CheckInn phone app (same lists as the phone home page). */
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const city = (CITIES as readonly string[]).includes(sp.get("city") ?? "") ? sp.get("city")! : "Ahmedabad";
  const veg = sp.get("veg") === "1";
  const [offers, cityOffers, popular] = await Promise.all([getTopOffers(veg), getCityOffers(city, veg), getCityPopular(city, 5, veg)]);
  const open = await getOpenSlots(popular);
  return NextResponse.json(
    {
      city,
      cities: CITIES,
      cuisines: CUISINES.map((c) => ({ name: c.name, image: unsplash(c.image, 160) })),
      offers: (cityOffers.length ? cityOffers : offers).map(toCard),
      popular: popular.map((r) => ({ ...toCard(r), open: open[r.id] ?? null })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
