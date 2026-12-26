import Link from "next/link";
import { Crown, LogOut, UserRound } from "lucide-react";
import { getRenderUser } from "@/lib/auth";
import { logout } from "@/app/actions";
import { Logo } from "./Logo";
import { GoldLights } from "./diwali/Art";
import { ThemeButton, VegSwitch } from "./PrefSwitches";
import { getVegMode } from "@/lib/prefs";

const LINKS = [
  { href: "/restaurants", label: "Restaurants" },
  { href: "/offers", label: "Offers" },
  { href: "/membership", label: "CheckInn Club" },
];

/** festive: string lights hang under the bar while the Diwali theme is on. */
export async function Navbar({ festive = false }: { festive?: boolean }) {
  const [user, veg] = await Promise.all([getRenderUser(), getVegMode()]);
  const member = user && user.membership_tier !== "none";
  return (
    // pt: in the installed iPhone app the page runs up behind the clock, so the bar reaches up behind it (0 elsewhere).
    // Phones: clear glass, the page blurring through as it scrolls; computers keep the frosted cream bar.
    <header className="sticky top-0 z-50 border-b border-black/5 bg-cream/85 pt-[env(safe-area-inset-top)] backdrop-blur-md max-md:border-white/70 max-md:bg-transparent max-md:bg-linear-to-b max-md:from-cream/66 max-md:to-cream/46 max-md:shadow-[0_1px_0_rgba(6,31,25,.06)] max-md:backdrop-blur-[14px] max-md:backdrop-saturate-[1.8]">
      <nav className="relative mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        <Logo />
        <div className="hidden items-center gap-5 md:flex lg:gap-8">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="text-sm font-medium text-ink/80 transition hover:text-brand-600">
              {l.label}
            </Link>
          ))}
        </div>
        {/* Veg mode and light/dark mode on every screen size; then sign-in (computers) or the Club crown (phones). */}
        <div className="flex items-center gap-2 min-[360px]:gap-2.5 md:gap-3">
          <VegSwitch initial={veg} />
          <ThemeButton />
          <div className="hidden items-center gap-3 md:flex">
          {user ? (
            <>
              <Link href="/account" title="Your profile" className="flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-medium transition hover:bg-sand hover:text-brand-600">
                {member ? <Crown className="h-4 w-4 text-gold-500" /> : <UserRound className="h-4 w-4 text-brand-600" />}
                Hi, {user.name.split(" ")[0]}
              </Link>
              <form action={logout}>
                <button className="flex items-center gap-1 rounded-full px-3 py-2 text-sm text-muted hover:bg-sand hover:text-ink" title="Sign out">
                  <LogOut className="h-4 w-4" />
                </button>
              </form>
            </>
          ) : (
            <>
              <Link href="/login" className="rounded-full px-4 py-2 text-sm font-medium hover:bg-sand">
                Sign in
              </Link>
              <Link href="/signup" className="rounded-full bg-brand-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700">
                Join free
              </Link>
            </>
          )}
          </div>
          <span className="md:hidden">
            <Link href="/membership" aria-label="CheckInn Club" title="CheckInn Club" className="theme-btn">
              <Crown className="h-5 w-5" />
            </Link>
          </span>
        </div>
      </nav>
      {festive && <GoldLights className="absolute inset-x-0 top-full" />}
    </header>
  );
}
