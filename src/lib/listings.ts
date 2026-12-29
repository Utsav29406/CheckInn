import "server-only";
import { after } from "next/server";
import { query } from "./db";
import { isEmail, isName, isPhone } from "./booking-core";
import { sendListingReceived } from "./email";
import { clientIp, recentAttempts, recordAttempt } from "./limits";
import { CITIES } from "./constants";
import { parseLocation, savePhoto } from "./images";

/**
 * A restaurant owner lists their restaurant, from /partner on the website or Partner with us in the app. It waits in
 * Admin → Listings and only goes on the website once an admin approves it. `get` reads one field of the form.
 */
export async function createListing(get: (key: string) => string): Promise<{ error?: string; success?: string }> {
  const field = (key: string) => get(key).trim();
  const l = {
    name: field("name"),
    city: field("city"),
    area: field("area"),
    address: field("address"),
    cuisines: field("cuisines"),
    price_for_two: Number(field("price_for_two")),
    food_type: field("food_type"),
    opening_time: field("opening_time"),
    closing_time: field("closing_time"),
    description: field("description"),
    owner_name: field("owner_name"),
    owner_phone: field("owner_phone"),
    owner_email: field("owner_email").toLowerCase(),
  };
  const isTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
  if (l.name.length < 2 || l.name.length > 140) return { error: "Please enter the restaurant's name." };
  if (!(CITIES as readonly string[]).includes(l.city)) return { error: "Please choose the city." };
  if (l.area.length < 2 || l.area.length > 100) return { error: "Please enter the area, e.g. SG Highway." };
  if (l.address.length < 8 || l.address.length > 255) return { error: "Please enter the full address." };
  if (l.cuisines.length < 3 || l.cuisines.length > 255) return { error: "Please list the cuisines, e.g. Gujarati, Thali." };
  if (!Number.isInteger(l.price_for_two) || l.price_for_two < 100 || l.price_for_two > 100000) return { error: "Price for two must be a whole number in rupees, from 100." };
  if (l.food_type !== "veg" && l.food_type !== "nonveg") return { error: "Choose pure veg or non-veg." };
  if (!isTime(l.opening_time) || !isTime(l.closing_time) || l.opening_time === l.closing_time) return { error: "Please set opening and closing times." };
  if (l.description.length < 20 || l.description.length > 1500) return { error: "Please describe the restaurant in a few sentences (20 to 1,500 characters)." };
  if (!isName(l.owner_name)) return { error: "Please enter your name." };
  if (!isPhone(l.owner_phone)) return { error: "Please enter a valid phone number." };
  if (!isEmail(l.owner_email)) return { error: "Please enter a valid email address." };

  const ip = await clientIp();
  // Counted before the slow location and photo work, so parallel submissions can't all get through.
  await recordAttempt("listing-ip", ip);
  if ((await recentAttempts("listing-ip", ip, 24 * 60)) > 8) return { error: "Too many listings from this connection today. Please try again tomorrow." };

  const location = await parseLocation(field("location"));
  if (location === "invalid") return { error: "We couldn't read that location. Paste a Google Maps share link, or use your current location." };
  if (!location) return { error: "Please add the restaurant's location on the map." };
  const image_url = await savePhoto(field("photo"));
  if (!image_url) return { error: "Please upload a photo of the restaurant (JPG, PNG or WebP)." };

  const [row] = await query<{ id: number }>(
    `INSERT INTO listings (name, city, area, address, latitude, longitude, cuisines, price_for_two, food_type, opening_time, closing_time,
       description, image_url, owner_name, owner_phone, owner_email)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16) RETURNING id`,
    [l.name, l.city, l.area, l.address, location.latitude, location.longitude, l.cuisines, l.price_for_two, l.food_type, l.opening_time, l.closing_time,
     l.description, image_url, l.owner_name, l.owner_phone, l.owner_email],
  );
  after(() => sendListingReceived(row.id));
  return { success: `Thanks, ${l.owner_name.split(" ")[0]}! We'll check ${l.name} and email you at ${l.owner_email} once it's live, usually within 2 working days.` };
}
