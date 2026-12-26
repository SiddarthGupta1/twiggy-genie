import { eq } from "drizzle-orm";
import { signupInput } from "@/lib/auth/accounts";
import { hashPassword } from "@/lib/auth/password";
import { toProfileRow } from "@/lib/auth/profile";
import type { Db } from "./client";
import { profiles, users } from "./schema";

/**
 * Public logins for trying the site, listed in the README. Not a secret: anyone may use them,
 * and `pnpm db:setup` puts their password and profile back if someone changes them.
 */
export const DEMO_PASSWORD = "twiggy-demo";
export const DEMO_ACCOUNTS = [
  {
    name: "Asha",
    email: "asha@demo.twiggy.test",
    profile: {
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 500,
      address: "12 MG Road, Bengaluru",
    },
  },
  {
    name: "Ravi",
    email: "ravi@demo.twiggy.test",
    profile: {
      diet: "nonveg",
      allergens: ["egg"],
      city: "Hyderabad",
      budget: 2500,
      address: "8 Banjara Hills, Hyderabad",
    },
  },
];

export async function seedDemoAccounts(db: Db) {
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  for (const account of DEMO_ACCOUNTS) {
    const { name, email, profile } = signupInput.parse({ ...account, password: DEMO_PASSWORD });
    await db.transaction(async (tx) => {
      await tx
        .insert(users)
        .values({ name, email, passwordHash })
        .onConflictDoUpdate({ target: users.email, set: { name, passwordHash } });
      const [{ id }] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email));
      const row = toProfileRow(profile);
      await tx
        .insert(profiles)
        .values({ userId: id, ...row })
        .onConflictDoUpdate({ target: profiles.userId, set: row });
    });
  }
}
