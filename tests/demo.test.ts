import { afterAll, beforeAll, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { checkLogin } from "@/lib/auth/accounts";
import { DEMO_ACCOUNTS, DEMO_PASSWORD, seedDemoAccounts } from "@/lib/db/demo";
import { profiles, users } from "@/lib/db/schema";
import { createTestDb } from "./helpers/db";

let ctx: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  ctx = await createTestDb();
});
afterAll(() => ctx?.close());

it("creates demo logins that work, and resets them when run again", async () => {
  await seedDemoAccounts(ctx.db);
  for (const { email } of DEMO_ACCOUNTS) {
    const id = await checkLogin(ctx.db, { email, password: DEMO_PASSWORD });
    expect(id).toBeTruthy();
    await ctx.db.update(users).set({ passwordHash: "changed" }).where(eq(users.id, id!));
    await ctx.db.update(profiles).set({ allergens: [] }).where(eq(profiles.userId, id!));
  }
  await seedDemoAccounts(ctx.db);
  const [asha] = DEMO_ACCOUNTS;
  const id = await checkLogin(ctx.db, { email: asha.email, password: DEMO_PASSWORD });
  const [profile] = await ctx.db.select().from(profiles).where(eq(profiles.userId, id!));
  expect(profile).toMatchObject({ diet: "veg", allergens: ["peanut"], defaultBudget: 500 });
  expect(await ctx.db.$count(users)).toBe(DEMO_ACCOUNTS.length);
});
