import "server-only";
import { NextResponse } from "next/server";
import { canCancel } from "./constants";
import type { Booking, Restaurant, User } from "./types";

/** Shapes the phone app reads. */

export const toCard = (r: Restaurant) => ({
  id: r.id,
  slug: r.slug,
  name: r.name,
  area: r.area,
  city: r.city,
  cuisines: r.cuisines,
  rating: Number(r.rating),
  reviews_count: r.reviews_count,
  price_for_two: r.price_for_two,
  discount_percent: r.discount_percent,
  food_type: r.food_type,
  image_url: r.image_url,
});

export const toUser = (u: User) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  phone: u.phone,
  membership_tier: u.membership_tier,
  membership_expires: u.membership_expires,
});

export const toBooking = (b: Booking) => ({
  code: b.code,
  status: b.status,
  payment_status: b.payment_status,
  date: b.booking_date,
  slot: b.slot_time.slice(0, 5),
  guests: b.guests,
  name: b.guest_name,
  phone: b.guest_phone,
  email: b.guest_email,
  request: b.special_request,
  discount_percent: b.discount_percent,
  fee_per_guest: b.fee_per_guest,
  amount: b.amount,
  coupon_code: b.coupon_code,
  coupon_discount: b.coupon_discount,
  can_cancel: canCancel(b),
  restaurant: {
    name: b.restaurant_name,
    slug: b.restaurant_slug,
    area: b.restaurant_area,
    city: b.restaurant_city,
    image_url: b.restaurant_image,
    address: b.restaurant_address,
  },
});

export const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
export const signInNeeded = () => json({ error: "Please sign in." }, 401);
