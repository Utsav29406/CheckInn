import { after } from "next/server";
import { getAppUser } from "@/lib/app-auth";
import { getBooking } from "@/lib/bookings";
import { cancelUpcomingBooking } from "@/lib/booking-core";
import { sendCancellationEmails } from "@/lib/email";
import { json, signInNeeded, toBooking } from "@/lib/app-api";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ code: string }> };

/** One of the signed-in guest's bookings. */
export async function GET(req: Request, { params }: Ctx) {
  const user = await getAppUser(req);
  if (!user) return signInNeeded();
  const b = await getBooking((await params).code);
  if (!b || b.user_id !== user.id || b.status === "pending") return json({ error: "Booking not found." }, 404);
  return json({ booking: toBooking(b) });
}

/** Cancels it, on the same terms as the website. */
export async function DELETE(req: Request, { params }: Ctx) {
  const user = await getAppUser(req);
  if (!user) return signInNeeded();
  const { code } = await params;
  if (!(await cancelUpcomingBooking(code, false, user.id))) return json({ error: "This booking can no longer be cancelled." }, 400);
  after(() => sendCancellationEmails(code, "guest"));
  const b = await getBooking(code);
  return json({ booking: b && toBooking(b) });
}
