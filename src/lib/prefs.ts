import "server-only";
import { cookies } from "next/headers";
import { VEG_COOKIE } from "./theme";

/** True while this browser has Veg mode on: lists then show pure veg restaurants only. */
export async function getVegMode() {
  return (await cookies()).get(VEG_COOKIE)?.value === "1";
}
