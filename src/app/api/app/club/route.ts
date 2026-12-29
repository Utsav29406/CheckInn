import { getAppUser } from "@/lib/app-auth";
import { PLANS } from "@/lib/constants";
import { upiDemo, upiEnabled } from "@/lib/payments";
import { activeTier, CLUB_FAQ, openMembershipPayment, waitingPayment } from "@/lib/membership";
import { json, signInNeeded } from "@/lib/app-api";

export const dynamic = "force-dynamic";

/** The CheckInn Club page in the app: the plans, the member's plan and any payment being checked, as on /membership. */
export async function GET(req: Request) {
  const user = await getAppUser(req);
  const current = user ? activeTier(user) : "none";
  return json({
    plans: PLANS.map((p) => ({ tier: p.tier, name: p.name, price: p.price, extra: p.extraDiscount, perks: p.perks, popular: Boolean(p.popular) })),
    current,
    expires: current !== "none" ? user!.membership_expires : null,
    waiting: user ? await waitingPayment(user.id) : null,
    open: upiEnabled(),
    demo: upiDemo(),
    faq: CLUB_FAQ,
  });
}

/** Join or upgrade: opens the payment for a plan, paid in the app with CheckInn Pay. */
export async function POST(req: Request) {
  const user = await getAppUser(req);
  if (!user) return signInNeeded();
  const body = await req.json().catch(() => null);
  const res = await openMembershipPayment(user, typeof body?.tier === "string" ? body.tier : "");
  if ("error" in res) return json({ error: res.error }, 400);
  return json({ id: res.id, plan: res.plan, amount: res.amount, demo: res.demo });
}
