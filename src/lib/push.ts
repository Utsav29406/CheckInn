import "server-only";
import { randomBytes } from "node:crypto";
import * as webpush from "web-push";
import { query } from "./db";
import { addDays, fmtDate, fmtTime, nowInIndia } from "./time";

/*
 * Real phone notifications (Web Push), on Android and on iPhone (iOS 16.4+, once CheckInn is on the Home Screen).
 * Each phone that turns them on leaves its push address here; the phone's own push service (Google's or Apple's,
 * both free) delivers what we send even while the app is closed. The service worker (public/sw.js) shows it.
 *
 * The signing keys (VAPID) come from VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY when set; otherwise a pair is made once and
 * kept in site_settings. They must never change afterwards, or every phone has to turn notifications on again.
 */

/** Cookie naming this browser's push address, so a booking made on this phone is announced here even when signed out. */
export const PUSH_COOKIE = "checkinn_push";

/** Push services phones actually use. Anything else is refused, so the server only ever sends to these. */
const HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /^web\.push\.apple\.com$/, /\.push\.apple\.com$/, /\.push\.services\.mozilla\.com$/, /^updates\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];
export function pushEndpointOk(endpoint: string) {
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && HOSTS.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
}

let ready: Promise<void> | null = null;
/** Creates the table the first time it's needed (and on a fresh database), once per server process. */
function ensureTable() {
  ready ??= query(
    `CREATE TABLE IF NOT EXISTS push_subscriptions (
       id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
       device     VARCHAR(32) NOT NULL UNIQUE,
       endpoint   TEXT NOT NULL UNIQUE,
       p256dh     TEXT NOT NULL,
       auth       TEXT NOT NULL,
       user_id    BIGINT REFERENCES users(id) ON DELETE SET NULL,
       city       VARCHAR(40),
       veg        BOOLEAN NOT NULL DEFAULT FALSE,
       created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
       updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
     );
     CREATE INDEX IF NOT EXISTS idx_push_user ON push_subscriptions (user_id) WHERE user_id IS NOT NULL;
     CREATE INDEX IF NOT EXISTS idx_push_city ON push_subscriptions (city);`,
  ).then(
    () => undefined,
    (e) => {
      ready = null;
      throw e;
    },
  );
  return ready;
}

let keys: Promise<{ publicKey: string; privateKey: string }> | null = null;
function vapid() {
  keys ??= (async () => {
    const { VAPID_PUBLIC_KEY: pub, VAPID_PRIVATE_KEY: priv } = process.env;
    if (pub && priv) return { publicKey: pub, privateKey: priv };
    // Two servers starting at once may both make a pair: only the first one saved is ever used.
    await query("INSERT INTO site_settings (key, value) VALUES ('vapid', $1) ON CONFLICT (key) DO NOTHING", [JSON.stringify(webpush.generateVAPIDKeys())]);
    const [row] = await query<{ value: string }>("SELECT value FROM site_settings WHERE key = 'vapid'");
    return JSON.parse(row.value) as { publicKey: string; privateKey: string };
  })().catch((e) => {
    keys = null;
    throw e;
  });
  return keys;
}

/** The public half, which the phone needs to subscribe. */
export async function pushPublicKey() {
  return (await vapid()).publicKey;
}

/** Saves (or refreshes) this phone's push address. Returns the device id to keep in PUSH_COOKIE. */
export async function savePushSubscription(s: { endpoint: string; p256dh: string; auth: string; userId: number | null; city: string | null; veg: boolean; device?: string }) {
  await ensureTable();
  const device = s.device && /^[a-f0-9]{32}$/.test(s.device) ? s.device : randomBytes(16).toString("hex");
  // Same phone, new address (the browser renewed it): the row named by the cookie takes the new address.
  const [row] = await query<{ device: string }>(
    `INSERT INTO push_subscriptions (device, endpoint, p256dh, auth, user_id, city, veg) VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (endpoint) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, user_id = EXCLUDED.user_id,
       city = EXCLUDED.city, veg = EXCLUDED.veg, updated_at = now()
     RETURNING device`,
    [device, s.endpoint, s.p256dh, s.auth, s.userId, s.city, s.veg],
  ).catch(async (e) => {
    if ((e as { code?: string }).code !== "23505") throw e;
    // The device id exists with an older address: move it to this one.
    await query("DELETE FROM push_subscriptions WHERE endpoint = $1 AND device <> $2", [s.endpoint, device]);
    return query<{ device: string }>(
      `UPDATE push_subscriptions SET endpoint = $2, p256dh = $3, auth = $4, user_id = $5, city = $6, veg = $7, updated_at = now()
       WHERE device = $1 RETURNING device`,
      [device, s.endpoint, s.p256dh, s.auth, s.userId, s.city, s.veg],
    );
  });
  return row?.device ?? device;
}

export async function deletePushSubscription(endpoint: string | null, device: string | null) {
  await ensureTable();
  await query("DELETE FROM push_subscriptions WHERE endpoint = $1 OR device = $2", [endpoint ?? "", device ?? ""]);
}

/** Signing out: this phone stops getting the account's booking notifications. */
export async function unlinkPushDevice(device: string | undefined) {
  if (!device) return;
  await ensureTable();
  await query("UPDATE push_subscriptions SET user_id = NULL WHERE device = $1", [device]);
}

export type PushMessage = { title: string; body: string; url: string; tag: string };

/** Sends one message to every matching phone. Addresses the push service says are gone are removed. Never throws. */
async function send(where: string, params: unknown[], msg: PushMessage) {
  try {
    await ensureTable();
    const subs = await query<{ id: number; endpoint: string; p256dh: string; auth: string }>(
      `SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE ${where} LIMIT 5000`,
      params,
    );
    if (!subs.length) return 0;
    const { publicKey, privateKey } = await vapid();
    const subject = process.env.SITE_URL || "https://getcheckinn.vercel.app";
    const payload = JSON.stringify(msg);
    const gone: number[] = [];
    let sent = 0;
    for (let i = 0; i < subs.length; i += 50) {
      await Promise.all(
        subs.slice(i, i + 50).map((s) =>
          webpush
            .sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, {
              vapidDetails: { subject, publicKey, privateKey },
              TTL: 60 * 60 * 24,
              urgency: msg.tag.startsWith("b:") ? "high" : "normal",
              timeout: 8000,
            })
            .then(
              () => void sent++,
              (e: { statusCode?: number }) => {
                if (e.statusCode === 404 || e.statusCode === 410) gone.push(s.id);
              },
            ),
        ),
      );
    }
    if (gone.length) await query("DELETE FROM push_subscriptions WHERE id = ANY($1)", [gone]);
    return sent;
  } catch (e) {
    console.error("push failed", e);
    return 0;
  }
}

/** "Booking confirmed" to the guest's phones: the one that booked (device), and every phone signed in to their account. */
export async function pushBookingConfirmed(code: string, device: string | undefined) {
  const [b] = await query<{ user_id: number | null; name: string; day: string; slot: string; guests: number; status: string }>(
    `SELECT b.user_id, r.name, to_char(b.booking_date, 'YYYY-MM-DD') AS day, b.slot_time::text AS slot, b.guests, b.status
     FROM bookings b JOIN restaurants r ON r.id = b.restaurant_id WHERE b.code = $1`,
    [code],
  );
  if (!b || b.status !== "confirmed") return;
  const today = nowInIndia().date;
  const day = b.day === today ? "Today" : b.day === addDays(today, 1) ? "Tomorrow" : fmtDate(b.day);
  await send("(user_id = $1 OR device = $2)", [b.user_id ?? -1, device ?? ""], {
    title: "Booking confirmed",
    body: `${b.name} · ${day}, ${fmtTime(b.slot)} · ${b.guests} ${b.guests === 1 ? "guest" : "guests"}`,
    url: `/bookings/${code}`,
    tag: `b:${code}`,
  });
}

/** A restaurant starts (or raises) its discount: phones following that city hear about it (pure veg phones: veg places only). */
export async function pushDiscount(r: { id: number; slug: string; name: string; area: string; city: string; discount_percent: number; food_type: string }) {
  await send(`city = $1${r.food_type === "veg" ? "" : " AND NOT veg"}`, [r.city], {
    title: `${r.name}: ${r.discount_percent}% off`,
    body: `Flat ${r.discount_percent}% off when you book a table · ${r.area}`,
    url: `/restaurants/${r.slug}`,
    tag: `d:${r.id}:${r.discount_percent}`,
  });
}

/** A new offer anyone can use: every phone hears about it. */
export async function pushOffer(o: { id: number; title: string }) {
  await send("TRUE", [], {
    title: `New offer: ${o.title}`,
    body: "Taken off your booking fee automatically when you book",
    url: "/offers",
    tag: `c:${o.id}`,
  });
}
