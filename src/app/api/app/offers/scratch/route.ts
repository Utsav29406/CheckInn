import { getAppUser } from "@/lib/app-auth";
import { getFestival, offerFestival } from "@/lib/festival";
import { scratchCard } from "@/lib/offers";
import { json, signInNeeded } from "@/lib/app-api";

export const dynamic = "force-dynamic";

/** Scratches one of the guest's cards, on the same rules as the website: the prize is drawn here, once. */
export async function POST(req: Request) {
  const user = await getAppUser(req);
  if (!user) return signInNeeded();
  const body = await req.json().catch(() => null);
  const id = Number(body?.id);
  if (!Number.isInteger(id) || id <= 0) return json({ error: "This card isn't available." }, 400);
  const reveal = await scratchCard(id, user.id, offerFestival(await getFestival()));
  if (!reveal) return json({ error: "This card isn't available yet: it unlocks once the booking fee is paid (or its booking was cancelled)." }, 400);
  return json({ reveal });
}
