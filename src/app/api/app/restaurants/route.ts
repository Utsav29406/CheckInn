import { getOpenSlots, searchRestaurants } from "@/lib/restaurants";
import { json, toCard } from "@/lib/app-api";

export const dynamic = "force-dynamic";

/** Explore: the same search and filters as the website's restaurant list, with each place's open tables. */
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const get = (k: string) => (sp.get(k) ?? "").trim().slice(0, 80) || undefined;
  const veg = sp.get("veg") === "1";
  const list = await searchRestaurants({ city: get("city"), cuisine: get("cuisine"), q: get("q"), sort: get("sort"), price: get("price"), food: veg ? "veg" : get("food") });
  const open = await getOpenSlots(list);
  return json({ restaurants: list.map((r) => ({ ...toCard(r), open: open[r.id] ?? null })) });
}
