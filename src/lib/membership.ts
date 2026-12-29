import "server-only";
import { after } from "next/server";
import { query, transaction } from "@/lib/db";
import { PLANS } from "@/lib/constants";
import { upiDemo, upiEnabled, upiId, upiLink } from "@/lib/payments";
import { decideCheckInnPay, upiPayLink, type CheckInnPayBody } from "@/lib/checkinnpay";
import { sendMembershipDecision } from "@/lib/email";
import { nowInIndia } from "@/lib/time";

/** CheckInn Club joining, shared by the website's membership page (actions) and the phone app (api/app/club). */

/** The membership page's questions, on the website and in the app. */
export const CLUB_FAQ: [string, string][] = [
  ["How does the extra discount work?", "Your club discount stacks on top of the restaurant's own CheckInn offer and is applied automatically to every booking you make while signed in."],
  ["How do I pay?", "By UPI: scan the QR (or open your UPI app on your phone), pay the plan's price, then enter the 12-digit UTR from your payment app. Your membership starts as soon as we confirm the payment, usually within a few hours, and we email you."],
  ["Can I upgrade my plan?", "Yes — choose a higher tier at any time and pay its price. Your new benefits start once the payment is confirmed, and your one-year term restarts from then."],
  ["Is there a limit on bookings?", "No. Book as often as you like; the club discount applies to every reservation."],
];

type Member = { id: number; membership_tier: string; membership_expires: string | null };

/** Whether a member's plan is still running today. */
export const activeTier = (u: Pick<Member, "membership_tier" | "membership_expires">) =>
  u.membership_tier !== "none" && Boolean(u.membership_expires && u.membership_expires >= nowInIndia().date) ? u.membership_tier : "none";

/** A payment waiting for an admin to match its UTR, if any. */
export async function waitingPayment(userId: number) {
  const [w] = await query<{ tier: string; amount: number; utr: string }>(
    "SELECT tier, amount, utr FROM membership_payments WHERE user_id = $1 AND status = 'review' ORDER BY id DESC LIMIT 1",
    [userId],
  );
  return w ?? null;
}

/** Opens (or reuses) a payment for the plan's yearly price. */
export async function openMembershipPayment(user: Member, tier: string) {
  if (!upiEnabled()) return { error: "Joining opens soon. Please check back in a day or two." };
  const plan = PLANS.find((p) => p.tier === tier);
  if (!plan) return { error: "Please pick a plan." };
  const current = PLANS.findIndex((p) => p.tier === activeTier(user));
  if (current >= PLANS.indexOf(plan)) return { error: `Your plan already includes ${plan.name}.` };
  const [waiting] = await query<{ tier: string }>("SELECT tier FROM membership_payments WHERE user_id = $1 AND status = 'review'", [user.id]);
  if (waiting) return { error: "We're still checking your last payment. Your membership starts as soon as it's confirmed, usually within a few hours." };
  // Reuse an unfinished payment for the same plan, so going back and forth doesn't pile up rows.
  let [row] = await query<{ id: number }>(
    "UPDATE membership_payments SET amount = $3 WHERE id = (SELECT max(id) FROM membership_payments WHERE user_id = $1 AND tier = $2 AND status = 'pending') RETURNING id",
    [user.id, plan.tier, plan.price],
  );
  if (!row) [row] = await query<{ id: number }>("INSERT INTO membership_payments (user_id, tier, amount) VALUES ($1, $2, $3) RETURNING id", [user.id, plan.tier, plan.price]);
  const note = `CheckInn Club ${plan.name} M${row.id}`;
  // Demo mode: CheckInn Pay's made-up payee, which real UPI apps refuse.
  const link = upiDemo() ? upiPayLink(`M${row.id}`, plan.price, note) : upiLink(plan.price, note);
  return { id: row.id, plan: plan.name, amount: plan.price, upiId: upiId(), link, demo: upiDemo() };
}

/**
 * CheckInn Pay, the demo gateway: decides the payment the way a bank would, from the details entered (lib/checkinnpay
 * has the test cards, UPI IDs and OTP). No money moves; card numbers are checked and dropped, only the last four are
 * kept. A paid membership starts straight away. Only used while no real UPI ID is set.
 */
export async function payMembershipFor(userId: number, id: number, body: CheckInnPayBody): Promise<{ paid: boolean; error?: string; invalid?: boolean }> {
  if (!upiDemo()) return { paid: false, error: "CheckInn Pay is off. Please pay by UPI." };
  const decided = decideCheckInnPay(body);
  if ("error" in decided) return { paid: false, ...decided };
  const { ref } = decided;

  const today = nowInIndia().date;
  const paid = await transaction(async (client) => {
    const {
      rows: [p],
    } = await client.query<{ tier: string }>("SELECT tier FROM membership_payments WHERE id = $1 AND user_id = $2 AND status = 'pending' FOR UPDATE", [id, userId]);
    if (!p) return false;
    // A checkout left open in another tab must not swap a better plan, bought since, for this one.
    const {
      rows: [u],
    } = await client.query<{ membership_tier: string; membership_expires: string | null }>(
      "SELECT membership_tier, to_char(membership_expires, 'YYYY-MM-DD') AS membership_expires FROM users WHERE id = $1 FOR UPDATE",
      [userId],
    );
    const rank = (tier: string) => PLANS.findIndex((x) => x.tier === tier);
    if (rank(p.tier) < rank(activeTier(u))) {
      await client.query("UPDATE membership_payments SET status = 'rejected', reviewed_at = now() WHERE id = $1", [id]);
      return "lower";
    }
    await client.query("UPDATE membership_payments SET status = 'verified', ref = $2, reviewed_at = now() WHERE id = $1", [id, ref]);
    // Any other unfinished checkout of theirs is now out of date.
    await client.query("UPDATE membership_payments SET status = 'rejected', reviewed_at = now() WHERE user_id = $1 AND status = 'pending' AND id <> $2", [userId, id]);
    // Same rule as an admin verifying a UPI payment: a year from today, or a year added to the same plan's time left.
    await client.query(
      `UPDATE users SET membership_tier = $2::varchar,
         membership_expires = (CASE WHEN membership_tier = $2::varchar AND membership_expires >= $3::date THEN membership_expires ELSE $3::date END + INTERVAL '1 year')::date
       WHERE id = $1`,
      [userId, p.tier, today],
    );
    return true;
  });
  if (paid === "lower") return { paid: false, error: "You're already on a higher plan, so nothing was charged. Reload the page to see it." };
  if (!paid) return { paid: false, error: "This payment was already made or closed. Reload the page." };
  after(() => sendMembershipDecision(id));
  return { paid: true };
}
