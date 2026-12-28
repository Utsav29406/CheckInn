import { PixelRatio } from "react-native";
/** The CheckInn website: the app reads the same data from it. */
export const SITE = "https://getcheckinn.vercel.app";

export type FoodType = "veg" | "nonveg";
export type Tier = "none" | "silver" | "gold" | "platinum";

export interface Card {
  id: number;
  slug: string;
  name: string;
  area: string;
  city?: string;
  cuisines: string;
  rating: number;
  reviews_count?: number;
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

export interface RestaurantDetail {
  restaurant: Card & {
    address: string;
    description: string;
    highlights: string[];
    latitude: number | null;
    longitude: number | null;
    opening_time: string;
    closing_time: string;
    capacity_per_slot: number;
    booking_fee: number;
    member_extra: number;
    /** "12:00 PM – 3:00 PM", "7:00 PM – 11:00 PM" (one line per sitting). */
    hours: string[];
  };
  coupons: Coupon[];
  /** The fee can be paid now through CheckInn Pay (the demo gateway), as on the website. */
  payNow?: boolean;
  slots: string[];
  open: OpenSlots | null;
  now: { date: string; minutes: number };
  similar: Card[];
}

/** An offer the guest can use; the best one that fits is applied automatically (their scratch-card wins are "mine"). */
export interface Coupon {
  code: string;
  title: string;
  kind: "flat" | "percent";
  value: number;
  max_discount: number | null;
  min_guests: number;
  mine: boolean;
}

/** What an offer takes off the booking fee (as on the website). */
export function couponDiscount(c: Pick<Coupon, "kind" | "value" | "max_discount">, fee: number) {
  const off = c.kind === "flat" ? c.value : Math.floor((fee * c.value) / 100);
  return Math.max(0, Math.min(off, c.max_discount ?? Infinity, fee));
}

export interface User {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  membership_tier: Tier;
  membership_expires: string | null;
}

export interface Booking {
  code: string;
  status: "pending" | "confirmed" | "cancelled";
  payment_status: "none" | "due" | "pending" | "review" | "paid" | "rejected";
  date: string;
  slot: string;
  guests: number;
  name: string;
  phone: string;
  email: string | null;
  request: string | null;
  discount_percent: number;
  fee_per_guest: number;
  amount: number;
  coupon_code: string | null;
  coupon_discount: number;
  can_cancel: boolean;
  restaurant: { name: string; slug: string; area: string; city: string; image_url: string; address: string };
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/** Calls the site's app API; the error message is the site's own, ready to show. */
export async function api<T>(path: string, opts: { token?: string | null; method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(SITE + path, {
      method: opts.method ?? "GET",
      headers: {
        ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
        ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError("No internet connection. Please try again.", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? "Something went wrong. Please try again.", res.status);
  return data as T;
}

export const getHome = (city: string, veg: boolean) => api<HomeData>(`/api/app/home?city=${encodeURIComponent(city)}&veg=${veg ? 1 : 0}`);

/** Photos the restaurants uploaded are stored on the site, so their paths start with "/". */
/**
 * A photo's address. With `pt` (its width on screen), Unsplash photos are asked for at that size instead of 1200px,
 * so small pictures do not download and decode a full-size image.
 */
export const img = (url: string, pt?: number) => {
  const full = url.startsWith("/") ? SITE + url : url;
  if (!pt || !full.includes("images.unsplash.com")) return full;
  const px = Math.min(2000, Math.ceil((pt * PixelRatio.get()) / 40) * 40);
  return /[?&]w=\d+/.test(full) ? full.replace(/([?&])w=\d+/, `$1w=${px}`) : `${full}${full.includes("?") ? "&" : "?"}w=${px}`;
};

export const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/** "19:30" → "7:30 PM" */
export function fmtTime(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-28" → "Mon, 28 Dec" */
export function fmtDate(ymd: string) {
  const d = new Date(`${ymd}T00:00:00Z`);
  return `${DAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

export function addDays(ymd: string, n: number) {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};
