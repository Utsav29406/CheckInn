import { getAppUser } from "@/lib/app-auth";
import { payMembershipFor } from "@/lib/membership";
import type { CheckInnPayBody } from "@/lib/checkinnpay";
import { json, signInNeeded } from "@/lib/app-api";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Pays for a Club plan through CheckInn Pay (the demo gateway), on the same rules as the website. */
export async function POST(req: Request, { params }: Ctx) {
  const user = await getAppUser(req);
  if (!user) return signInNeeded();
  let body: CheckInnPayBody;
  try {
    body = await req.json();
  } catch {
    return json({ paid: false, invalid: true, error: "Choose card or UPI." }, 400);
  }
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return json({ paid: false, error: "This payment was already made or closed. Reload the page." }, 400);
  return json(await payMembershipFor(user.id, id, body));
}
