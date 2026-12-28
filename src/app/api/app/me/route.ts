import { getAppUser } from "@/lib/app-auth";
import { json, signInNeeded, toUser } from "@/lib/app-api";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await getAppUser(req);
  return user ? json({ user: toUser(user) }) : signInNeeded();
}
