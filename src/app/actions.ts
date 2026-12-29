"use server";

import QRCode from "qrcode";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { cookies } from "next/headers";
import { PUSH_COOKIE, pushBookingConfirmed, unlinkPushDevice } from "@/lib/push";
import { db, query, transaction } from "@/lib/db";
import { destroySession, getCurrentUser, safeNext, validBookingToken } from "@/lib/auth";
import { beginSignIn } from "@/lib/twostep";
import { checkPassword, createPasswordAccount } from "@/lib/password-auth";
import { cancelUpcomingBooking, isEmail, isName, isPhone, payPendingBooking, placeBooking, releasePendingBooking } from "@/lib/booking-core";
import { HOLDS_SEAT, PAYMENT_HOLD_MINUTES } from "@/lib/restaurants";
import { upiDemo, upiId, upiLink } from "@/lib/payments";
import { upiPayLink, type CheckInnPayBody } from "@/lib/checkinnpay";
export type { CheckInnPayBody } from "@/lib/checkinnpay";
import { sendBookingConfirmation, sendCancellationEmails, sendListingReceived, sendMembershipPaymentReceived } from "@/lib/email";
import { clientIp, recentAttempts, recordAttempt } from "@/lib/limits";
import { CITIES, PLANS } from "@/lib/constants";
import { parseLocation, savePhoto } from "@/lib/images";
import { findOrCreateGoogleUser, googleConfig, verifyGoogleCredential } from "@/lib/google";
import { scratchCard } from "@/lib/offers";
import { getFestival, offerFestival } from "@/lib/festival";
import { openMembershipPayment, payMembershipFor } from "@/lib/membership";
import type { Coupon, ScratchReveal } from "@/lib/types";

/** What the booking form needs to show our own UPI QR. */
export interface UpiRequest {
  code: string;
  amount: number;
  upiId: string;
  /** upi://pay link: opens a UPI app on phones; the QR encodes the same link. */
  link: string;
  /** QR code as an SVG string. */
  qr: string;
  holdMinutes: number;
  /** Demo mode: paid in CheckInn Pay (the demo gateway) rather than real UPI. */
  demo: boolean;
}

export type FormState = { error?: string; success?: string; upi?: UpiRequest } | undefined;

const str = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();

export async function signup(_: FormState, fd: FormData): Promise<FormState> {
  const made = await createPasswordAccount({ name: str(fd, "name"), email: str(fd, "email"), phone: str(fd, "phone"), password: str(fd, "password") });
  if ("error" in made) return { error: made.error };
  // A new account confirms its email with a code (it's a new device too), then this browser is remembered.
  redirect(await beginSignIn({ kind: "user", id: made.id, method: "Sign up", welcome: "signup", next: safeNext(str(fd, "next")), quiet: true }));
}

export async function login(_: FormState, fd: FormData): Promise<FormState> {
  const user = await checkPassword(str(fd, "email"), str(fd, "password"));
  if ("error" in user) return { error: user.error };
  // On a new device this asks for a code first (see lib/twostep.ts).
  redirect(await beginSignIn({ kind: "user", id: user.id, method: "Email and password", welcome: "signin", next: safeNext(str(fd, "next")) }));
}

/**
 * Sign-in with Google's own button, inside the installed app: Google hands the page an ID token (from its account
 * picker, which stays in the app) instead of taking the visitor away to its sign-in page.
 */
export async function googleButtonSignIn(credential: string, next: string): Promise<FormState> {
  const config = googleConfig();
  if (!config || typeof credential !== "string" || credential.length > 4096) return { error: "Google sign-in isn't available. Please use your email." };
  let profile;
  try {
    profile = await verifyGoogleCredential(credential, config.clientId);
  } catch (e) {
    console.error("Google button sign-in failed:", e);
    return { error: "Google sign-in didn't work. Please try again, or use your email instead." };
  }
  let to: string;
  try {
    const userId = await findOrCreateGoogleUser(profile);
    to = await beginSignIn({ kind: "user", id: userId, method: "Continue with Google", welcome: "google", next: safeNext(next) });
  } catch (e) {
    console.error("Google button sign-in failed:", e);
    return { error: "Google sign-in didn't work. Please try again, or use your email instead." };
  }
  redirect(to);
}

export async function logout() {
  await unlinkPushDevice((await cookies()).get(PUSH_COOKIE)?.value).catch(() => {});
  await destroySession();
  redirect("/");
}

export async function createBooking(_: FormState, fd: FormData): Promise<FormState> {
  const restaurantId = Number(fd.get("restaurantId"));
  const date = str(fd, "date");
  const slot = str(fd, "slot");
  const guests = Number(fd.get("guests"));
  const name = str(fd, "name");
  const phone = str(fd, "phone");
  const email = str(fd, "email");
  const request = str(fd, "request").slice(0, 500);
  const couponCode = str(fd, "coupon");
  // The guest's choice: pay the fee now (CheckInn Pay, or UPI once a real UPI ID is set) or at the restaurant.
  const payNow = str(fd, "pay") === "now";

  const user = await getCurrentUser();
  const ip = await clientIp();
  const placed = await placeBooking({ restaurantId, date, slot, guests, name, phone, email, request, couponCode, payNow }, user, ip);
  if ("error" in placed) return { error: placed.error };
  const { booking } = placed;

  if (booking.online) {
    const note = `CheckInn ${booking.code}`;
    // Demo mode: CheckInn Pay's made-up payee, which real UPI apps refuse.
    const link = upiDemo() ? upiPayLink(booking.code, booking.amount, note) : upiLink(booking.amount, note);
    const qr = await QRCode.toString(link, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#061f19", light: "#ffffff" } });
    return {
      upi: { code: booking.code, amount: booking.amount, upiId: upiId(), link, qr, holdMinutes: PAYMENT_HOLD_MINUTES, demo: upiDemo() },
    };
  }
  const pushDevice = (await cookies()).get(PUSH_COOKIE)?.value;
  after(() => Promise.all([sendBookingConfirmation(booking.code), pushBookingConfirmed(booking.code, pushDevice)]));
  revalidatePath("/bookings");
  redirect(`/bookings/${booking.code}?new=1`);
}

/**
 * The guest paid by UPI QR and entered the UTR: confirm the table now; an admin checks the UTR against the bank
 * statement later (/admin/payments).
 */
export async function submitUtr(code: string, utr: string): Promise<FormState> {
  const clean = utr.replace(/\s/g, "");
  if (!/^\d{12}$/.test(clean)) return { error: "Enter the 12-digit UTR (UPI reference number) shown in your payment app." };
  let outcome: "confirmed" | "gone" | "full";
  try {
    outcome = await transaction(async (client) => {
      const {
        rows: [b],
      } = await client.query<{ restaurant_id: number; booking_date: string; slot_time: string; guests: number; status: string; payment_status: string }>(
        "SELECT restaurant_id, booking_date, slot_time, guests, status, payment_status FROM bookings WHERE code = $1 FOR UPDATE",
        [code],
      );
      if (!b || b.status !== "pending" || b.payment_status !== "pending") return "gone";
      // The seat hold may have run out while they were paying: check the slot still has room (same lock as createBooking).
      const {
        rows: [r],
      } = await client.query<{ capacity_per_slot: number }>("SELECT capacity_per_slot FROM restaurants WHERE id = $1 FOR UPDATE", [b.restaurant_id]);
      const {
        rows: [u],
      } = await client.query<{ seats: number }>(
        `SELECT COALESCE(SUM(guests), 0)::int AS seats FROM bookings
         WHERE restaurant_id = $1 AND booking_date = $2 AND slot_time = $3 AND code <> $4 AND ${HOLDS_SEAT}`,
        [b.restaurant_id, b.booking_date, b.slot_time, code],
      );
      const { rowCount: closed } = await client.query(
        "SELECT 1 FROM slot_blocks WHERE restaurant_id = $1 AND block_date = $2 AND slot_time = $3",
        [b.restaurant_id, b.booking_date, b.slot_time],
      );
      const fits = !closed && u.seats + b.guests <= r.capacity_per_slot;
      // Either way the UTR is kept, so an admin can match the payment (and refund it if the table was lost).
      await client.query("UPDATE bookings SET status = $2, payment_status = 'review', utr = $3 WHERE code = $1", [code, fits ? "confirmed" : "cancelled", clean]);
      return fits ? "confirmed" : "full";
    });
  } catch (e) {
    if ((e as { code?: string }).code === "23505") return { error: "This UTR has already been used for another booking." };
    throw e;
  }
  if (outcome === "gone") return { error: "This booking was released. Close this window and book again." };
  if (outcome === "full") {
    return { error: `Sorry, this time filled up while you were paying. We've saved your UTR ${clean} and will refund you. Please pick another time.` };
  }
  const pushDevice = (await cookies()).get(PUSH_COOKIE)?.value;
  after(() => Promise.all([sendBookingConfirmation(code), pushBookingConfirmed(code, pushDevice)]));
  revalidatePath("/bookings");
  redirect(`/bookings/${code}?new=1`);
}

/**
 * CheckInn Pay for a table booking fee: the table was held while the guest paid; a successful payment confirms it,
 * marks the fee paid (which unlocks the scratch card) and sends the confirmation. Only while no real UPI ID is set.
 * The booking code is only ever given to the browser that made the booking.
 */
export async function payBooking(code: string, body: CheckInnPayBody): Promise<{ paid: boolean; error?: string; invalid?: boolean }> {
  if (!upiDemo()) return { paid: false, error: "CheckInn Pay is off. Please pay by UPI." };
  const result = await payPendingBooking(code, body, null);
  if (!result.paid) return result;
  const pushDevice = (await cookies()).get(PUSH_COOKIE)?.value;
  after(() => Promise.all([sendBookingConfirmation(code), pushBookingConfirmed(code, pushDevice)]));
  revalidatePath("/bookings");
  return { paid: true };
}

/** The guest closed the UPI QR without paying: free the seats straight away. */
export async function releaseBooking(code: string): Promise<{ confirmed: boolean }> {
  return releasePendingBooking(code, null);
}

/** The booking's owner, or anyone with the signed link from the confirmation email, can cancel an upcoming table. */
export async function cancelBooking(fd: FormData) {
  const code = str(fd, "code");
  const viaEmail = validBookingToken(code, str(fd, "t"));
  const user = await getCurrentUser();
  if (!user && !viaEmail) redirect(`/login?next=/bookings/${code}`);
  if (await cancelUpcomingBooking(code, viaEmail, user?.id ?? null)) after(() => sendCancellationEmails(code, "guest"));
  revalidatePath("/bookings");
  revalidatePath(`/bookings/${code}`);
}

/** An offer as the booking form sees it, to show and apply it automatically. */
export type CouponPreview = Pick<Coupon, "code" | "title" | "kind" | "value" | "max_discount" | "min_guests">;

/** Scratches one of the signed-in guest's cards. */
export async function scratchMyCard(cardId: number): Promise<{ reveal?: ScratchReveal; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: "Please sign in again." };
  const reveal = await scratchCard(cardId, user.id, offerFestival(await getFestival()));
  if (!reveal) return { error: "This card isn't available yet: it unlocks once the booking fee is paid (or its booking was cancelled)." };
  revalidatePath("/offers");
  return { reveal };
}

/** What the membership page needs to show CheckInn's UPI checkout for a plan. */
export interface MembershipCheckout {
  id: number;
  plan: string;
  amount: number;
  upiId: string;
  link: string;
  qr: string;
  /** Demo mode: a made-up UPI ID, so no real payment is possible. */
  demo: boolean;
}

/**
 * Join or upgrade the CheckInn Club: opens a payment for the plan's yearly price, paid by UPI to the owner's UPI ID.
 * The membership starts once an admin finds the payment (Admin → UPI payments). The app does the same (lib/membership).
 */
export async function startMembership(tier: string): Promise<{ checkout?: MembershipCheckout; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: "Please sign in to join." };
  const res = await openMembershipPayment(user, tier);
  if ("error" in res) return res;
  const qr = await QRCode.toString(res.link, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#061f19", light: "#ffffff" } });
  return { checkout: { ...res, qr } };
}

/**
 * CheckInn Pay, the demo gateway, for Club membership: decides the payment the way a bank would, from the details
 * entered (lib/checkinnpay has the test cards, UPI IDs and OTP). No money moves. A paid membership starts straight away.
 * Only used while no real UPI ID is set.
 */
export async function payMembership(id: number, body: CheckInnPayBody): Promise<{ paid: boolean; error?: string; invalid?: boolean }> {
  const user = await getCurrentUser();
  if (!user) return { paid: false, error: "Please sign in again." };
  // No revalidatePath here: refreshing now would swap the Join button (and this window) for "Your current plan" before
  // the success screen shows. The window refreshes the page itself once it closes; every page reads the plan fresh.
  return payMembershipFor(user.id, id, body);
}

/** The member paid and entered the UTR: the payment waits for an admin to match it with the bank statement. */
export async function submitMembershipUtr(id: number, utr: string): Promise<{ error?: string } | undefined> {
  const user = await getCurrentUser();
  if (!user) return { error: "Please sign in again." };
  const clean = utr.replace(/\s/g, "");
  if (!/^\d{12}$/.test(clean)) return { error: "Enter the 12-digit UTR (UPI reference number) shown in your payment app." };
  const [{ used }] = await query<{ used: number }>("SELECT count(*)::int AS used FROM bookings WHERE utr = $1", [clean]);
  if (used) return { error: "This UTR has already been used. Check the number in your payment app." };
  try {
    const { rowCount } = await db().query(
      "UPDATE membership_payments SET utr = $3, status = 'review' WHERE id = $1 AND user_id = $2 AND status = 'pending'",
      [id, user.id, clean],
    );
    if (!rowCount) return { error: "This payment was already sent. Reload the page to see where it is." };
  } catch (e) {
    if ((e as { code?: string }).code === "23505") return { error: "This UTR has already been used. Check the number in your payment app." };
    throw e;
  }
  after(() => sendMembershipPaymentReceived(id));
  revalidatePath("/membership");
}

/**
 * A restaurant owner lists their restaurant from /partner. It waits in Admin → Listings and only goes on the website
 * once an admin approves it.
 */
export async function submitListing(_: FormState, fd: FormData): Promise<FormState> {
  const l = {
    name: str(fd, "name"),
    city: str(fd, "city"),
    area: str(fd, "area"),
    address: str(fd, "address"),
    cuisines: str(fd, "cuisines"),
    price_for_two: Number(str(fd, "price_for_two")),
    food_type: str(fd, "food_type"),
    opening_time: str(fd, "opening_time"),
    closing_time: str(fd, "closing_time"),
    description: str(fd, "description"),
    owner_name: str(fd, "owner_name"),
    owner_phone: str(fd, "owner_phone"),
    owner_email: str(fd, "owner_email").toLowerCase(),
  };
  const isTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
  if (l.name.length < 2 || l.name.length > 140) return { error: "Please enter the restaurant's name." };
  if (!(CITIES as readonly string[]).includes(l.city)) return { error: "Please choose the city." };
  if (l.area.length < 2 || l.area.length > 100) return { error: "Please enter the area, e.g. SG Highway." };
  if (l.address.length < 8 || l.address.length > 255) return { error: "Please enter the full address." };
  if (l.cuisines.length < 3 || l.cuisines.length > 255) return { error: "Please list the cuisines, e.g. Gujarati, Thali." };
  if (!Number.isInteger(l.price_for_two) || l.price_for_two < 100 || l.price_for_two > 100000) return { error: "Price for two must be a whole number in rupees, from 100." };
  if (l.food_type !== "veg" && l.food_type !== "nonveg") return { error: "Choose pure veg or non-veg." };
  if (!isTime(l.opening_time) || !isTime(l.closing_time) || l.opening_time === l.closing_time) return { error: "Please set opening and closing times." };
  if (l.description.length < 20 || l.description.length > 1500) return { error: "Please describe the restaurant in a few sentences (20 to 1,500 characters)." };
  if (!isName(l.owner_name)) return { error: "Please enter your name." };
  if (!isPhone(l.owner_phone)) return { error: "Please enter a valid phone number." };
  if (!isEmail(l.owner_email)) return { error: "Please enter a valid email address." };

  const ip = await clientIp();
  // Counted before the slow location and photo work, so parallel submissions can't all get through.
  await recordAttempt("listing-ip", ip);
  if ((await recentAttempts("listing-ip", ip, 24 * 60)) > 8) return { error: "Too many listings from this connection today. Please try again tomorrow." };

  const location = await parseLocation(str(fd, "location"));
  if (location === "invalid") return { error: "We couldn't read that location. Paste a Google Maps share link, or use your current location." };
  if (!location) return { error: "Please add the restaurant's location on the map." };
  const image_url = await savePhoto(str(fd, "photo"));
  if (!image_url) return { error: "Please upload a photo of the restaurant (JPG, PNG or WebP)." };

  const [row] = await query<{ id: number }>(
    `INSERT INTO listings (name, city, area, address, latitude, longitude, cuisines, price_for_two, food_type, opening_time, closing_time,
       description, image_url, owner_name, owner_phone, owner_email)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16) RETURNING id`,
    [l.name, l.city, l.area, l.address, location.latitude, location.longitude, l.cuisines, l.price_for_two, l.food_type, l.opening_time, l.closing_time,
     l.description, image_url, l.owner_name, l.owner_phone, l.owner_email],
  );
  after(() => sendListingReceived(row.id));
  return { success: `Thanks, ${l.owner_name.split(" ")[0]}! We'll check ${l.name} and email you at ${l.owner_email} once it's live, usually within 2 working days.` };
}
