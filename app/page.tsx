import Link from "next/link";
import { Logo } from "@/components/logo";
import { VegMark } from "@/components/marks";
import { getPageUser } from "@/lib/auth/current-user";
import type { VegType } from "@/lib/db/schema";

/** What a vegetarian with a peanut allergy sees. */
const EXAMPLE: { name: string; type: VegType; blocked?: string }[] = [
  { name: "Masala Dosa", type: "veg" },
  { name: "Lemon Rice", type: "veg", blocked: "Contains peanuts" },
  { name: "Idli Sambar", type: "veg" },
  { name: "Chettinad Chicken", type: "nonveg", blocked: "Not vegetarian" },
  { name: "Medu Vada", type: "veg" },
];

export default async function Home() {
  const user = await getPageUser();
  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6">
      <header className="flex items-center justify-between py-4">
        <Logo href="/" />
        <Link href={user ? "/restaurants" : "/login"} className="link py-2 text-sm">
          {user ? "Go to restaurants" : "Log in"}
        </Link>
      </header>
      <main className="grid items-center gap-10 py-12 lg:grid-cols-2 lg:gap-16 lg:py-24">
        <div>
          <h1 className="text-4xl leading-tight font-extrabold tracking-tight sm:text-5xl">
            Order food that&apos;s safe for you to eat
          </h1>
          <p className="text-muted mt-5 max-w-prose text-lg">
            Tell Twiggy your diet, allergies and budget once. Dishes that break your rules
            can&apos;t go in your cart, and nothing is ordered until you confirm it.
          </p>
          <Link href={user ? "/restaurants" : "/signup"} className="btn btn-primary mt-8 px-6">
            {user ? "Find something to eat" : "Create an account"}
          </Link>
          <p className="text-muted mt-6 text-sm">
            Bengaluru, Mumbai, Delhi, Hyderabad, Pune and Chennai.
          </p>
        </div>
        <figure className="card p-5 sm:p-6">
          <figcaption className="text-muted text-sm">
            A menu for a vegetarian with a peanut allergy
          </figcaption>
          <ul className="divide-line mt-2 divide-y">
            {EXAMPLE.map(({ name, type, blocked }) => (
              <li key={name} className="flex items-center justify-between gap-4 py-3.5">
                <span className="flex items-center gap-3 font-medium">
                  <VegMark type={type} />
                  <span className={blocked ? "text-muted decoration-chilli line-through" : ""}>
                    {name}
                  </span>
                </span>
                <span className={`text-sm font-medium ${blocked ? "text-chilli" : "text-leaf"}`}>
                  {blocked ?? "Safe to order"}
                </span>
              </li>
            ))}
          </ul>
        </figure>
      </main>
    </div>
  );
}
