import { after } from "next/server";
import { getAppUser } from "@/lib/app-auth";
import { payPendingBooking, releasePendingBooking } from "@/lib/booking-core";
import { upiDemo } from "@/lib/payments";
import { sendBookingConfirmation } from "@/lib/email";
import { pushBookingConfirmed } from "@/lib/push";
import type { CheckInnPayBody } from "@/lib/checkinnpay";
import { json, signInNeeded } from "@/lib/app-api";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ code: string }> };

/** Pays the guest's held table through CheckInn Pay (the demo gateway), on the same rules as the website. */
export async function POST(req: Request, { params }: Ctx) {
  const user = await getAppUser(req);
  if (!user) return signInNeeded();
  if (!upiDemo()) return json({ paid: false, error: "CheckInn Pay is off. Please pay at the restaurant." }, 400);
  let body: CheckInnPayBody;
  try {
    body = await req.json();
  } catch {
    return json({ paid: false, invalid: true, error: "Choose card or UPI." }, 400);
  }
  const { code } = await params;
  const result = await payPendingBooking(code, body, user.id);
  if (result.paid) after(() => Promise.all([sendBookingConfirmation(code), pushBookingConfirmed(code, undefined)]));
  return json(result);
}

/** The guest closed CheckInn Pay without paying: the held seats are freed straight away. */
export async function DELETE(req: Request, { params }: Ctx) {
  const user = await getAppUser(req);
  if (!user) return signInNeeded();
  return json(await releasePendingBooking((await params).code, user.id));
}
