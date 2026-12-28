import { NextResponse } from "next/server";
import { getCityOffers, getCityPopular, getOpenSlots, getTopOffers } from "@/lib/restaurants";
import { CITIES, CUISINES, unsplash } from "@/lib/constants";

export const dynamic = "force-dynamic";

/** Home screen data for the CheckInn phone app (same lists as the phone home page). */
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const city = (CITIES as readonly string[]).includes(sp.get("city") ?? "") ? sp.get("city")! : "Ahmedabad";
  const veg = sp.get("veg") === "1";
  const [offers, cityOffers, popular] = await Promise.all([getTopOffers(veg), getCityOffers(city, veg), getCityPopular(city, 5, veg)]);
  const open = await getOpenSlots(popular);
  const card = (r: (typeof popular)[number]) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    area: r.area,
    cuisines: r.cuisines,
    rating: Number(r.rating),
    price_for_two: r.price_for_two,
    discount_percent: r.discount_percent,
    food_type: r.food_type,
    image_url: r.image_url,
  });
  return NextResponse.json(
    {
      city,
      cities: CITIES,
      cuisines: CUISINES.map((c) => ({ name: c.name, image: unsplash(c.image, 160) })),
      offers: (cityOffers.length ? cityOffers : offers).map(card),
      popular: popular.map((r) => ({ ...card(r), open: open[r.id] ?? null })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
