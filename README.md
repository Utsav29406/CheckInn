# CheckInn

**Restaurant table booking and fine-dining club for India.**

CheckInn lets diners find a restaurant, see which time slots still have room, and book a table in a few taps. Restaurants
can run offers through CheckInn, members of the CheckInn Club get extra discounts, and every booking can win a scratch
card. The same site works as a computer website and as an installable phone app on iPhone and Android, each with its
own native-feeling design.

Built with **Next.js 16** (App Router, Server Actions), **React 19**, **Tailwind CSS v4** and **PostgreSQL**.

---

## Contents

1. [Features](#features)
2. [Tech stack](#tech-stack)
3. [Getting started](#getting-started)
4. [Environment variables](#environment-variables)
5. [Scripts](#scripts)
6. [Project structure](#project-structure)
7. [Database](#database)
8. [How the main flows work](#how-the-main-flows-work)
9. [Sign-in and security](#sign-in-and-security)
10. [Payments](#payments)
11. [Emails](#emails)
12. [Admin panel](#admin-panel)
13. [Phone app (PWA)](#phone-app-pwa)
14. [Design system](#design-system)
15. [Festival themes](#festival-themes)
16. [Notes and limits](#notes-and-limits)
17. [Author](#author)

---

## Features

### For diners

- **Home**: pick a city, search restaurants, cuisines or areas, browse cuisines, tonight's offers, popular places,
  how it works and the Club.
- **Explore**: filter by city, cuisine, pure veg or non-veg, price for two and keyword, and sort the results.
- **Restaurant page**: photos, details, hours, map directions, the current offer and **live slot availability**.
  Slots that are full, past or closed by the restaurant can't be picked.
- **Booking**: choose date, time and guests, add a special request and apply a coupon. Seats are checked inside a
  Postgres transaction, so two people can never take the same last seats.
- **Booking confirmation**: a booking code, an animated confirmation screen, a PDF invoice, a share button and
  directions.
- **My bookings**: upcoming and past bookings, with cancellation.
- **Offers**: the restaurants' own offers, public coupons and the coupons a diner has won.
- **Scratch cards**: every booking earns a scratch card that can win a coupon for the next table
  (₹25 off, ₹50 off, half-price or free booking).
- **CheckInn Club**: Silver, Gold and Platinum memberships that add 5%, 10% or 15% on top of a restaurant's offer.
- **Accounts**: email and password, or **Continue with Google**, with two-step sign-in (see below).
- **Partner with us**: restaurant owners can send a request, or list their restaurant for admin approval.

### For the business

- A separate **admin panel** at `/admin` for bookings, slots, restaurants, listings, offers, users and payments.
- **Confirmation, cancellation and reminder emails**, with the invoice attached.
- **Sign-in alerts** that say which browser and roughly where a sign-in came from.
- **Rate limits** on sign-in and booking to stop abuse.

### On phones

- **Installable app** (PWA): an install button installs straight from Chrome on Android; on iPhone it names Safari's
  Share → Add to Home Screen.
- **Platform designs**: Material-style bars on Android and capsule bars on iPhone, detected before the page paints.
- **Floating frosted-white tab bar** (Home, Explore, Bookings, Profile) with a pill that slides to the tapped tab.
  On restaurant pages it sinks away and a floating **Book a table** bar rises in its place.
- **Opening animation**, "the table is set": a plate drops, fork and knife slide in, a tick appears and the name rises,
  then the plate floods the screen cream. It plays once per visit and is skipped when the device asks for reduced
  motion.
- **iPhone launch images** for 13 screen sizes, matching the first frame of the opening.

---

## Tech stack

| Part | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router, Server Components, Server Actions) |
| UI | React 19, Tailwind CSS v4, lucide-react icons |
| Database | PostgreSQL through `pg` (no ORM, plain SQL) |
| Sessions | Signed JWT cookies with `jose` |
| Passwords | `bcryptjs` |
| Email | `nodemailer` (Gmail app password, or any SMTP server) |
| Invoices | `pdfkit`, with the site's fonts embedded |
| QR codes | `qrcode` (UPI payment links) |
| Language | TypeScript 5.9 |

Fonts are **Inter** for text and **Playfair Display** for headings.

---

## Getting started

### Requirements

- **Node.js 22** or newer (the scripts use `node --env-file`)
- **PostgreSQL 14** or newer, local or hosted (Neon, Supabase, RDS and so on)

### 1. Clone and install

```bash
git clone git@github.com:Utsav29406/Check-Inn.git
cd Check-Inn
npm install
```

### 2. Configure the environment

```bash
cp .env.example .env.local
```

At minimum set `DATABASE_URL` and `AUTH_SECRET`. To make a secret:

```bash
openssl rand -base64 32
```

Every variable is described in [Environment variables](#environment-variables). `.env.local` is git-ignored: never
commit it.

### 3. Create the tables and sample data

```bash
npm run db:setup
```

This creates the database if it doesn't exist, applies `db/schema.sql` and upserts the sample restaurants and offers
from `scripts/seed-data.mjs` (79 restaurants across six cities). It's safe to run again at any time: the schema only
adds what's missing.

### 4. Create the first admin

Either set `ADMIN_SETUP_CODE` in `.env.local` and open `/admin/setup`, or use the script:

```bash
npm run admin:create -- you@example.com "Your Name"
```

The script prints a generated password. Running it again for the same email resets that admin's password and clears
their authenticator app.

### 5. Run

```bash
npm run dev          # http://localhost:3000
```

For a production build on your own machine:

```bash
npm run build
npm start
```

`next build` doesn't need database credentials: the database pool is created on first use.

---

## Environment variables

| Variable | Required | What it does |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string. Hosted databases need `?sslmode=require`. |
| `AUTH_SECRET` | Yes | Long random string that signs sessions, pending sign-ins and email links. |
| `GOOGLE_CLIENT_ID` | No | Google OAuth client ID. The Google button only shows when both Google values are set. |
| `GOOGLE_CLIENT_SECRET` | No | Google OAuth client secret. |
| `GMAIL_USER` | No | Gmail address that sends emails and receives admin notices. |
| `GMAIL_APP_PASSWORD` | No | A Google "App password" for that account (16 letters). |
| `SMTP_HOST`, `SMTP_PORT` | No | Send through another SMTP server instead of Gmail (used by local tests). |
| `SITE_URL` | No | Site address used in email links. |
| `ADMIN_SETUP_CODE` | No | One-time code for `/admin/setup`. Only works while there are no admins. |
| `UPI_ID` | No | UPI ID that receives payments. Without it, Club payments run in demo mode. |
| `UPI_NAME` | No | Payee name shown in the UPI app (default `CheckInn`). |
| `CRON_SECRET` | No | Protects the daily reminder job at `/api/cron/reminders`. |

### Google sign-in

1. In Google Cloud Console, open **APIs & Services → OAuth consent screen**. Set the app name to CheckInn, add the
   scopes `openid`, `email` and `profile`, and publish it.
2. Under **Credentials → Create credentials → OAuth client ID**, choose **Web application** and add these
   authorised redirect URIs:
   - `https://<your-domain>/api/auth/google/callback`
   - `http://localhost:3000/api/auth/google/callback`
3. Put the client ID and secret in `.env.local` and restart.

A Google account whose verified email matches an existing account signs into that account. Sign-in always starts from
the site's main address, so Google's return address matches exactly. The installed iPhone app uses Google's full page,
because its pop-up never returns there.

### Gmail app password

Turn on 2-Step Verification for the sending Google account, then create an app password at
https://myaccount.google.com/apppasswords. Gmail allows about 500 emails a day.

---

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server with hot reload |
| `npm run build` | Production build |
| `npm start` | Serve the production build |
| `npm run typecheck` | TypeScript check without emitting files |
| `npm run db:setup` | Create the database and tables, then seed sample data (safe to re-run) |
| `npm run admin:create -- <email> [name]` | Create an admin, or reset one's password and authenticator |

---

## Project structure

```
db/
  schema.sql                 Every table, index and migration (idempotent)
scripts/
  setup-db.mjs               Creates the database, applies the schema, seeds data
  seed-data.mjs              Sample restaurants and offers
  create-admin.mjs           Creates or resets an admin from the command line
assets/fonts/                Fonts embedded in PDF invoices
public/
  icons/                     App icons
  splash/                    iPhone launch images (13 sizes)
  sw.js                      Service worker
  offline.html               Page shown when the app is offline
src/
  app/
    layout.tsx               Root layout: fonts, metadata, iPhone app settings, inline head scripts
    globals.css              Tailwind theme, ios:/android: variants, animations, glass styles
    manifest.ts              Web app manifest (name, icons, shortcuts)
    actions.ts               Server actions: sign-up, sign-in, booking, cancel, coupons, Club, partner
    twostep-actions.ts       Server actions for two-step sign-in
    (site)/                  Public pages
      page.tsx               Home
      restaurants/           Explore and restaurant pages
      bookings/              My bookings and a single booking
      offers/  membership/  partner/  account/
      (auth)/login  (auth)/signup  verify/
    admin/                   Admin login, setup, two-step and the panel
      (panel)/               Dashboard, bookings, slots, restaurants, listings, offers, users, payments
    api/
      auth/google/           Google OAuth start and callback
      availability/          Live slot availability
      cron/reminders/        Daily booking reminders
      images/[id]/           Serves uploaded restaurant photos
      preview/               Festival theme preview link
  components/                UI: Navbar, MobileTabBar, BookingPanel, BookingForm, RestaurantCard,
                             OpeningAnimation, ScratchCard, CheckInnPay, InstallApp, admin/, twostep/, diwali/
  lib/
    db.ts                    PostgreSQL pool and transaction helper
    auth.ts                  Customer sessions, safe redirects, signed email links
    admin.ts                 Admin sessions (separate cookie, 12 hours, /admin only)
    twostep.ts               Two-step sign-in: email codes, authenticator app, remembered devices
    google.ts                Google OAuth helpers
    bookings.ts              Slot capacity and booking rules
    restaurants.ts           Restaurant queries and filters
    offers.ts                Coupons and scratch-card prizes
    payments.ts              How fees are paid, UPI links
    checkinnpay.ts           CheckInn Pay demo gateway rules
    email.ts                 Confirmation, cancellation, reminder and alert emails
    invoice.ts               PDF invoices
    limits.ts                Rate limits and sign-in device descriptions
    images.ts                Photo upload checks, map coordinates
    festival.ts              Festival themes and preview
    platform.ts              Marks iPhone or Android before paint
    opening.ts               Decides whether the opening animation plays
    install.ts               App install button logic
    time.ts                  India time and date formatting
    constants.ts             Cities, cuisines, Club plans
    types.ts                 Shared types
```

---

## Database

All tables live in `db/schema.sql`, written so it can run again safely (`CREATE TABLE IF NOT EXISTS`,
`ADD COLUMN IF NOT EXISTS`).

| Table | Holds |
| --- | --- |
| `users` | Diners: name, email, phone, password hash (empty for Google-only), Google ID, Club tier and expiry, authenticator secret, backup codes |
| `restaurants` | Listing details, hours and break, seats per slot, offer %, booking fee, food type, map pin, featured |
| `bookings` | Code, restaurant, guest, date, slot, guests, status, discounts, coupon, fee and payment status, reminder time |
| `slot_blocks` | Slots or days an admin has closed for a restaurant |
| `coupons` | Flat or percent coupons: limits, expiry, per-user or public, festival coupons |
| `scratch_cards` | One per booking: the prize and when it was scratched |
| `listings` | Restaurants submitted by owners, waiting for approval |
| `partner_requests` | "Partner with us" requests and their status |
| `membership_payments` | Club payments and their review status |
| `admins` | Admin accounts, with authenticator secret and backup codes |
| `login_codes` | Hashed one-time sign-in codes sent by email |
| `attempts` | Sign-in and booking attempts, for rate limits |
| `images` | Uploaded restaurant photos |
| `site_settings` | Switches such as the festival theme |

Booking `status` is `pending`, `confirmed` or `cancelled`. `payment_status` is `none`, `due`, `pending`, `review`,
`paid` or `rejected`.

---

## How the main flows work

### Booking a table

1. The restaurant page asks `/api/availability` for the day's slots. Each slot shows as open, full, past or closed.
2. The booking server action locks the slot in a transaction, counts the seats already taken and refuses the booking
   if the guests don't fit in `capacity_per_slot`.
3. Discounts stack in this order: the restaurant's offer, then the Club extra (only on restaurants that run an offer),
   then a coupon.
4. The diner gets a booking code, a confirmation screen, a scratch card and a confirmation email with the PDF invoice.
   The email is sent after the response, so a failed email never blocks a booking.
5. Cancelling gives back the coupon the booking used. A coupon won from that booking's scratch card stops working.

### Booking rules

- Up to 20 guests per booking.
- From one IP address, at most 10 bookings an hour.
- At most 4 upcoming bookings per phone number and 5 bookings a day per email.

### Scratch cards

| Prize | Chance |
| --- | --- |
| ₹25 off the next table | 30% |
| ₹50 off the next table | 25% |
| Half-price booking (up to ₹150) | 15% |
| Free booking (up to ₹500) | 7% |
| Better luck next time | 23% |

During Diwali the prizes become shagun amounts (₹51, ₹101, ₹251) with better odds. Won coupons expire after a set
number of days.

### CheckInn Club

| Plan | Price a year | Extra discount | Perks |
| --- | --- | --- | --- |
| Silver | ₹999 | 5% | Priority waitlist, birthday dessert |
| Gold | ₹2,499 | 10% | Welcome drink, priority prime-time slots, tasting events |
| Platinum | ₹4,999 | 15% | Chef's table, WhatsApp concierge, +1 to club events |

### Restaurant listings

Owners fill in the listing form with photos and a map pin (coordinates or any Google Maps link). Photos are resized in
the browser, checked on the server to really be JPEG, PNG or WebP, and stored in `images`. An admin approves the
listing, which creates the restaurant, or rejects it with a reason.

---

## Sign-in and security

### Two-step sign-in

After the password or Google step:

- A diner on a device verified in the last 30 days goes straight in.
- Otherwise they enter a code from their **authenticator app**, if they've turned one on, or a **6-digit code emailed**
  to them. The device is then remembered for 30 days.
- **Admins always** enter an authenticator code. An admin without one first confirms an emailed code, then sets the
  app up.
- Between the two steps the visitor holds only a short-lived signed "pending" cookie, never a session.
- Authenticator users get **backup codes** for a lost phone. Account → Security manages the authenticator.
- A sign-in from a new device sends an **alert email** with the browser and rough location.

### Other protections

- Passwords are hashed with bcrypt. Sessions are signed JWT cookies.
- Admin sessions use their own cookie, last 12 hours and are only sent to `/admin`.
- Signing out everywhere works through `sessions_valid_after`, which ends every older session.
- Sign-in is limited to 5 tries per email and 20 per IP address in 15 minutes.
- Redirects after sign-in only go to local paths, so `/\evil.com` style tricks are refused.
- Email links (such as cancelling) carry a signed token, so they work without an account and can't be forged.
- Uploaded photos are checked by their file signature, not just their name.

---

## Payments

- **Table booking fee**: each restaurant has a per-guest `booking_fee` (seeded as ₹98, ₹198, ₹298 or ₹398 from its
  price for two). It's **paid at the restaurant**: the booking is confirmed straight away and admins can mark the fee as
  received. An online UPI path for table fees is still in the code, switched off.
- **Club membership** is paid online:
  - **Without `UPI_ID`**, it goes through **CheckInn Pay**, a built-in demo gateway. No money moves. It acts like a real
    gateway, with card payments (including a bank OTP step) and UPI approval, and test details that succeed or fail.
    The server decides the result with the same rules as the window, so the browser can't fake a success.
  - **With `UPI_ID`**, the member scans a UPI QR for the exact amount, or opens their UPI app on a phone, and enters the
    12-digit UTR. An admin checks it against the bank statement at `/admin/payments`. A UTR can only be used once.
- The booking fee isn't refunded when a booking is cancelled.

---

## Emails

With `GMAIL_USER` and `GMAIL_APP_PASSWORD` set, CheckInn sends:

- **Booking confirmations** with the code, restaurant, date, time, guests, offer, fee, the PDF invoice, and links to
  the booking and directions
- **Cancellation** emails to the guest and to admins
- **Reminders** before the booking, from the daily job at `/api/cron/reminders` (protected by `CRON_SECRET`)
- **Sign-in codes** and **new-device sign-in alerts**

Emails never throw: a failed email is logged and the booking or sign-in still goes through.

---

## Admin panel

`/admin` is completely separate from diner accounts. It has its own `admins` table, its own sign-in at `/admin/login`
and required two-step sign-in.

| Section | What it does |
| --- | --- |
| **Dashboard** | Today's bookings and guests, the next 7 days, fees due, payments to check, new requests |
| **Bookings** | Filter by date, restaurant, status or search; cancel; mark a fee received; send a reminder |
| **Slots** | Seats taken per slot for each restaurant and day; close or reopen one slot or a whole day |
| **Restaurants** | Add or edit details, food type, fee, offer, hours, break, seats per slot, featured |
| **Listings** | Approve or reject restaurants submitted by owners |
| **Offers** | Create and manage coupons; switch the festival theme on or off |
| **Users & partners** | Diners, partner requests (New, Contacted, Done) and admin accounts |
| **Payments** | Verify or reject UPI payments by UTR |

---

## Phone app (PWA)

- `src/app/manifest.ts` describes the app: name, icons, standalone display and shortcuts (Find a table, My bookings,
  Offers).
- `public/sw.js` is the service worker; `public/offline.html` shows when there's no connection.
- `lib/install.ts` handles the install button. Chrome only offers its install after a tap and about 30 seconds on the
  site, so a tap that comes earlier waits a few seconds for the offer and then installs.
- Small scripts run in `<head>` before the first paint:
  - `lib/platform.ts` sets `html[data-os="ios"]` or `"android"`, used by the `ios:` and `android:` Tailwind variants
  - `lib/opening.ts` decides whether the opening animation plays, and marks the installed iPhone app with
    `data-ios-app`
  - `lib/install-early.ts` keeps Chrome's install offer if it arrives before the page's scripts
- On the installed iPhone app the page runs behind the clock (`black-translucent` status bar). Bars pad themselves
  with `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)`.

---

## Design system

Colours are defined as Tailwind theme tokens in `src/app/globals.css`:

| Token | Use |
| --- | --- |
| `brand-*` | Deep green: buttons, links, the opening screen |
| `gold-*` | Gold accents: "Inn" in the logo, Club, highlights |
| `cream` | Page background (`#faf8f3`) |

- **Computer**: a cream top bar and the standard layout.
- **Phones** (`max-md:`): a glass top bar, the floating frosted-white tab bar and Book a table bar (`.frosted-glass`,
  `.frosted-pill`), bottom sheets for filters and pickers.
- **Animations**: the opening, the envelope that opens on the sign-in code boxes, cards dealt onto the list,
  a confirmation with paper confetti, skeleton loaders and scroll reveals. Every animation is switched off under
  `prefers-reduced-motion`.

---

## Festival themes

`lib/festival.ts` holds dated festival themes (Recently we have do it on Diwali). An admin switch in **Offers** turns a theme on for
everyone until its end date. `/api/preview` sets a cookie so one browser can see a theme before it goes live. While a
theme is on, the site shows its banner and art, and scratch cards use the festival prizes.

---

## Notes and limits

- Restaurant photos load from Unsplash. If one fails, a branded placeholder shows instead.
- Restaurant data lives in Postgres. Edit it in the admin panel, or change `scripts/seed-data.mjs` and run
  `npm run db:setup` again.
- All dates and times use India time (`Asia/Kolkata`).
- Gmail limits sending to about 500 emails a day.
- Never commit `.env.local` or any other secrets. The `.gitignore` already excludes them.

---

## Author

**Utsav Mewada** ([@Utsav29406](https://github.com/Utsav29406)): creator and owner

---

© 2026 CheckInn. All rights reserved.
