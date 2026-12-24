"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { api, reloadInto } from "@/lib/http/client";
import { useCart } from "./cart-provider";
import { Logo } from "./logo";

export function SiteHeader() {
  const { cart } = useCart();
  const pathname = usePathname();
  const count = cart.items.reduce((sum, item) => sum + item.quantity, 0);
  const links = [
    { href: "/genie", label: "Genie" },
    { href: "/restaurants", label: "Restaurants" },
    { href: "/orders", label: "Orders" },
    { href: "/connect", label: "Connect" },
    { href: "/profile", label: "Profile" },
    { href: "/cart", label: count > 0 ? `Cart (${count})` : "Cart" },
  ];

  async function logOut() {
    await api("/api/auth/logout", "POST").catch(() => undefined);
    reloadInto("/login");
  }

  return (
    <header className="border-line bg-surface border-b">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-1 px-4 py-3 sm:px-6">
        <Logo href="/restaurants" />
        <nav aria-label="Main" className="flex flex-wrap items-center gap-x-5 text-sm sm:ml-auto">
          {links.map(({ href, label }) => {
            const current = pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={current ? "page" : undefined}
                className={`py-2 font-medium ${current ? "text-leaf underline decoration-2 underline-offset-8" : "text-muted hover:text-ink"}`}
              >
                {label}
              </Link>
            );
          })}
          <button
            type="button"
            className="text-muted hover:text-ink cursor-pointer py-2 font-medium"
            onClick={logOut}
          >
            Log out
          </button>
        </nav>
      </div>
    </header>
  );
}
