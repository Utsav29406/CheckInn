/** The CheckInn website: the app reads the same data from it. */
export const SITE = "https://getcheckinn.vercel.app";

export type FoodType = "veg" | "nonveg";

export interface Card {
  id: number;
  slug: string;
  name: string;
  area: string;
  cuisines: string;
  rating: number;
  price_for_two: number;
  discount_percent: number;
  food_type: FoodType;
  image_url: string;
}

export interface OpenSlots {
  date: string;
  today: boolean;
  slots: string[];
}

export interface HomeData {
  city: string;
  cities: string[];
  cuisines: { name: string; image: string }[];
  offers: Card[];
  popular: (Card & { open: OpenSlots | null })[];
}

export async function getHome(city: string, veg: boolean): Promise<HomeData> {
  const res = await fetch(`${SITE}/api/app/home?city=${encodeURIComponent(city)}&veg=${veg ? 1 : 0}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** Photos the restaurants uploaded are stored on the site, so their paths start with "/". */
export const img = (url: string) => (url.startsWith("/") ? SITE + url : url);

export const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/** "19:30" → "7:30 PM" */
export function fmtTime(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
