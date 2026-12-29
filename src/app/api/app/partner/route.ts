import { CITIES } from "@/lib/constants";
import { createListing } from "@/lib/listings";
import { json } from "@/lib/app-api";

export const dynamic = "force-dynamic";

/** The cities a restaurant can be listed in. */
export function GET() {
  return json({ cities: CITIES });
}

/**
 * Partner with us in the app: lists a restaurant on the same rules as /partner. The photo comes as a data URL, the
 * location as "lat, lng" or a Google Maps link.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return json({ error: "Please fill in the form." }, 400);
  const res = await createListing((key) => (typeof body[key] === "string" || typeof body[key] === "number" ? String(body[key]) : ""));
  return json(res, res.error ? 400 : 200);
}
