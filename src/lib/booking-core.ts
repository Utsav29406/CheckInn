import "server-only";
import { randomBytes } from "node:crypto";
import { query, transaction } from "./db";
import { HOLDS_SEAT, PAYMENT_HOLD_MINUTES, buildSlots } from "./restaurants";
import { BOOKING_LIMIT, clientIp, forgetLatestAttempt, recentAttempts, recordAttempt } from "./limits";
import { memberExtraDiscount } from "./constants";
import { awardScratchCard, bestCoupon } from "./offers";
import { decideCheckInnPay, type CheckInnPayBody } from "./checkinnpay";
import { getFestival, offerFestival } from "./festival";
import { addDays, isRealDate, nowInIndia } from "./time";
import type { Restaurant, User } from "./types";

// Lengths match the database columns, so a long entry gets a message instead of a database error.
export const isEmail = (s: string) => s.length <= 190 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
export const isPhone = (s: string) => /^[+\d][\d\s-]{7,18}$/.test(s) && s.replace(/\D/g, "").length >= 10;
export const isName = (s: string) => s.length >= 2 && s.length <= 120;

class BookingError extends Error {}

/** "CI" + 8 characters without look-alikes (0/O, 1/I): about a trillion codes, so they can't be guessed. */
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newBookingCode = () => `CI${Array.from(randomBytes(8), (b) => CODE_CHARS[b % CODE_CHARS.length]).join("")}`;

export interface BookingInput {
  restaurantId: number;
  date: string;
  slot: string;
  guests: number;
  name: string;
  phone: string;
  email: string;
  request: string;
  couponCode: string;
  /** Pay the fee now (CheckInn Pay or UPI) rather than at the restaurant. */
  payNow: boolean;
}

export type PlacedBooking = { code: string; amount: number; restaurant: string; online: boolean };

/**
 * Books a table: checks the details, the limits against scripted bookings and the seats left, applies the best offer,
 * and saves it. Shared by the website's booking form and the phone app.
 */
export async function placeBooking(input: BookingInput, user: User | null, ip: string): Promise<{ error: string } | { booking: PlacedBooking }> {
  const { restaurantId, date, slot, guests, name, phone, email, couponCode, payNow } = input;
  const request = input.request.slice(0, 500);
  if (!Number.isInteger(restaurantId) || restaurantId < 1) return { error: "This restaurant no longer exists." };
  if (!slot) return { error: "Please pick a time slot." };
  if (!Number.isInteger(guests) || guests < 1 || guests > 20) return { error: "Guests must be between 1 and 20." };
  if (!isName(name)) return { error: "Please enter the name for the reservation (up to 120 characters)." };
  if (!isPhone(phone)) return { error: "Please enter a valid phone number." };
  if (email && !isEmail(email)) return { error: "Please enter a valid email address." };

  const now = nowInIndia();
  if (!isRealDate(date) || date < now.date || date > addDays(now.date, 30)) {
    return { error: "Please choose a date within the next 30 days." };
  }

  // Limits against scripted bookings: per connection per hour, upcoming tables per phone, bookings per email per day.
  const { perIpHour, upcomingPerPhone, perEmailDay } = BOOKING_LIMIT;
  if ((await recentAttempts("booking-ip", ip, 60)) >= perIpHour) {
    return { error: "Too many bookings from this connection. Please try again in an hour." };
  }
  const [{ upcoming }] = await query<{ upcoming: number }>(
    `SELECT count(*)::int AS upcoming FROM bookings
     WHERE right(regexp_replace(guest_phone, '\\D', '', 'g'), 10) = $1 AND booking_date >= $2 AND ${HOLDS_SEAT}`,
    [phone.replace(/\D/g, "").slice(-10), now.date],
  );
  if (upcoming >= upcomingPerPhone) {
    return { error: `This phone number already has ${upcoming} upcoming tables. Cancel one from My Bookings to book another.` };
  }
  if (email) {
    const [{ today }] = await query<{ today: number }>(
      `SELECT count(*)::int AS today FROM bookings WHERE lower(guest_email) = lower($1) AND created_at > now() - interval '1 day'
         AND (payment_status <> 'pending' OR ${HOLDS_SEAT})`,
      [email],
    );
    if (today >= perEmailDay) return { error: "This email address has been used for too many bookings today. Please try again tomorrow." };
  }

  const festival = await getFestival();
  // Tidy up payments abandoned more than a day ago (they stopped holding seats after 15 minutes).
  await query("UPDATE bookings SET status = 'cancelled' WHERE status = 'pending' AND created_at < now() - interval '1 day'");
  let booking: { code: string; amount: number; restaurant: string; online: boolean };
  try {
    booking = await transaction(async (client) => {
      // Lock the restaurant row so concurrent bookings for it are serialised while we check capacity.
      const {
        rows: [restaurant],
      } = await client.query<Restaurant>("SELECT * FROM restaurants WHERE id = $1 FOR UPDATE", [restaurantId]);
      if (!restaurant) throw new BookingError("This restaurant no longer exists.");
      if (!buildSlots(restaurant).includes(slot)) {
        throw new BookingError("That time slot isn't available.");
      }
      const [h, m] = slot.split(":").map(Number);
      if (date === now.date && h * 60 + m <= now.minutes + 30) {
        throw new BookingError("That slot is too soon — please pick a later time.");
      }

      const { rowCount: closed } = await client.query(
        "SELECT 1 FROM slot_blocks WHERE restaurant_id = $1 AND block_date = $2 AND slot_time = $3",
        [restaurantId, date, slot],
      );
      if (closed) throw new BookingError("This time is closed for booking. Please pick another slot.");

      const {
        rows: [usage],
      } = await client.query<{ seats: number }>(
        `SELECT COALESCE(SUM(guests), 0)::int AS seats FROM bookings
         WHERE restaurant_id = $1 AND booking_date = $2 AND slot_time = $3 AND ${HOLDS_SEAT}`,
        [restaurantId, date, slot],
      );
      const left = restaurant.capacity_per_slot - usage.seats;
      if (guests > left) {
        throw new BookingError(left > 0 ? `Only ${left} seats left at this time.` : "This slot is fully booked.");
      }

      const discount = restaurant.discount_percent + memberExtraDiscount(
        user?.membership_tier,
        user?.membership_expires,
        restaurant.discount_percent,
      );
      const fee = restaurant.booking_fee * guests;
      // The best offer the guest qualifies for is applied automatically (their pick from the form wins if it applies).
      // Coupons are locked after the restaurant row, in the same order every time.
      const best = await bestCoupon(client, { userId: user?.id ?? null, phone, guests, fee, festival: offerFestival(festival) }, couponCode);
      const coupon = best && { id: best.coupon.id, code: best.coupon.code, discount: best.discount };
      const amount = fee - (coupon?.discount ?? 0);
      const online = payNow && amount > 0;
      // A code clash is near impossible, but would otherwise crash the booking: try a fresh code instead.
      for (let attempt = 0; attempt < 5; attempt++) {
        const {
          rows: [row],
        } = await client.query<{ code: string }>(
          `INSERT INTO bookings
            (code, restaurant_id, user_id, guest_name, guest_phone, guest_email, booking_date, slot_time, guests,
             special_request, discount_percent, status, fee_per_guest, amount, payment_status, coupon_id, coupon_code, coupon_discount)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
           ON CONFLICT (code) DO NOTHING RETURNING code`,
          [
            newBookingCode(), restaurantId, user?.id ?? null, name, phone, email || null, date, slot, guests, request || null, discount,
            online ? "pending" : "confirmed", restaurant.booking_fee, amount, online ? "pending" : amount > 0 ? "due" : "none",
            coupon?.id ?? null, coupon?.code ?? null, coupon?.discount ?? 0,
          ],
        );
        if (row) {
          return { code: row.code, amount, restaurant: restaurant.name, online };
        }
      }
      throw new Error("Couldn't create a unique booking code");
    });
  } catch (e) {
    if (e instanceof BookingError) return { error: e.message };
    throw e;
  }
  // Counted only once a table is booked, so guests who hit a full slot a few times aren't locked out.
  await recordAttempt("booking-ip", ip);
  return { booking };
}

/**
 * Cancels an upcoming table for its owner (or anyone holding the signed email link). Same rule as canCancel(): only
 * before the table's time, and not once the fee has been paid. True if it was cancelled.
 */
export async function cancelUpcomingBooking(code: string, viaEmail: boolean, userId: number | null) {
  const now = nowInIndia();
  const cancelled = await query(
    `UPDATE bookings SET status = 'cancelled'
     WHERE code = $1 AND status = 'confirmed' AND payment_status NOT IN ('paid', 'review')
       AND (booking_date > $2 OR (booking_date = $2 AND slot_time > make_time($5, $6, 0)))
       AND ($3::boolean OR user_id = $4)
     RETURNING code`,
    [code, now.date, viaEmail, userId, Math.floor(now.minutes / 60), now.minutes % 60],
  );
  return cancelled.length > 0;
}

/**
 * Pays a table held for payment ("Pay now") through CheckInn Pay, the demo gateway: the website and the app both use
 * this, so they follow the same rules. With `userId`, only that guest's own booking can be paid. Confirms the table and
 * awards the scratch card; the caller sends the confirmation.
 */
export async function payPendingBooking(code: string, body: CheckInnPayBody, userId: number | null): Promise<{ paid: boolean; error?: string; invalid?: boolean }> {
  const decided = decideCheckInnPay(body);
  if ("error" in decided) return { paid: false, ...decided };
  const outcome = await transaction(async (client) => {
    const {
      rows: [b],
    } = await client.query<{ status: string; payment_status: string; held: boolean; user_id: number | null }>(
      // 30 seconds inside the seat hold (lib/restaurants), so a payment right at the end can't land after someone else
      // has been given the same seats.
      `SELECT status, payment_status, user_id, created_at > now() - interval '${PAYMENT_HOLD_MINUTES} minutes' + interval '30 seconds' AS held FROM bookings WHERE code = $1 FOR UPDATE`,
      [code],
    );
    if (!b || b.status !== "pending" || b.payment_status !== "pending") return "gone";
    if (userId !== null && Number(b.user_id) !== userId) return "gone";
    // The hold ran out: the seats and offer may have gone to someone else, so release it rather than take the payment.
    if (!b.held) {
      await client.query("UPDATE bookings SET status = 'cancelled' WHERE code = $1", [code]);
      return "expired";
    }
    await client.query("UPDATE bookings SET status = 'confirmed', payment_status = 'paid', payment_ref = $2 WHERE code = $1", [code, decided.ref]);
    await awardScratchCard(client, code);
    return "paid";
  });
  if (outcome === "gone") return { paid: false, error: "This booking was released. Close this window and book again." };
  if (outcome === "expired") return { paid: false, error: `The ${PAYMENT_HOLD_MINUTES}-minute hold on this table ran out, so nothing was charged. Please book again.` };
  return { paid: true };
}

/** The guest closed the payment window without paying: free the seats straight away. With `userId`, only their own. */
export async function releasePendingBooking(code: string, userId: number | null): Promise<{ confirmed: boolean }> {
  const released = await query(
    "UPDATE bookings SET status = 'cancelled' WHERE code = $1 AND status = 'pending' AND payment_status = 'pending' AND ($2::int IS NULL OR user_id = $2) RETURNING code",
    [code, userId],
  );
  // An unpaid try isn't a table, so it gives back its place in the connection's hourly booking limit.
  if (released.length) {
    await forgetLatestAttempt("booking-ip", await clientIp());
    return { confirmed: false };
  }
  // Not released: the payment may have gone through although its reply never reached the phone.
  const [b] = await query<{ status: string }>("SELECT status FROM bookings WHERE code = $1 AND ($2::int IS NULL OR user_id = $2)", [code, userId]);
  return { confirmed: b?.status === "confirmed" };
}
