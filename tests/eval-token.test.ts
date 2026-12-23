import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { POST } from "@/app/api/eval/token/route";
import { resolveToken } from "@/lib/auth/tokens";
import type { Db } from "@/lib/db/client";
import { apiTokens, users } from "@/lib/db/schema";
import { createTestDb } from "./helpers/db";

let ctx: Awaited<ReturnType<typeof createTestDb>>;
let db: Db;

vi.mock("@/lib/db/client", () => ({ getDb: () => db }));

beforeAll(async () => {
  ctx = await createTestDb();
  db = ctx.db;
});
afterAll(() => ctx?.close());

function post(body: unknown) {
  return POST(
    new Request("http://test/api/eval/token", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

async function tokenFor(body: unknown): Promise<string> {
  const response = await post(body);
  expect(response.status).toBe(200);
  const json = await response.json();
  expect(Object.keys(json)).toEqual(["token"]);
  return json.token;
}

describe("POST /api/eval/token", () => {
  it("creates a user with the given profile and a working token", async () => {
    const token = await tokenFor({
      diet: "veg",
      allergens: ["peanuts"],
      city: "bangalore",
      budget: 500,
    });
    expect(await resolveToken(db, token)).toMatchObject({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      defaultBudget: 500,
    });
  });

  it("accepts a profile with no budget, like most sample intents", async () => {
    const token = await tokenFor({ diet: "jain", allergens: [], city: "Mumbai" });
    expect((await resolveToken(db, token))?.defaultBudget).toBeNull();
  });

  it("creates a separate user every time", async () => {
    const body = { diet: "eggetarian", allergens: [], city: "Delhi", budget: 300 };
    const [a, b] = [await tokenFor(body), await tokenFor(body)];
    const [userA, userB] = [await resolveToken(db, a), await resolveToken(db, b)];
    expect(userA?.userId).toBeTruthy();
    expect(userA?.userId).not.toBe(userB?.userId);
  });

  it.each([
    ["unknown diet", { diet: "vegan", allergens: [], city: "Pune" }, "diet"],
    ["allergen we can't check", { diet: "veg", allergens: ["sesame"], city: "Pune" }, "allergens"],
    ["city we don't serve", { diet: "veg", allergens: [], city: "Jaipur" }, "city"],
    ["negative budget", { diet: "veg", allergens: [], city: "Pune", budget: -1 }, "budget"],
    ["malformed JSON", "{oops", "body"],
  ])("rejects %s without creating a user", async (_name, body, field) => {
    const before = await db.$count(users);
    const response = await post(body);
    expect(response.status).toBe(400);
    expect((await response.json()).error.issues[0].field).toBe(field);
    expect(await db.$count(users)).toBe(before);
  });
});

describe("resolveToken", () => {
  const body = { diet: "veg", allergens: [], city: "Pune" };

  it("rejects unknown tokens", async () => {
    expect(await resolveToken(db, "twg_nope")).toBeNull();
    expect(await resolveToken(db, "")).toBeNull();
  });

  it("stores only a hash", async () => {
    const token = await tokenFor(body);
    const rows = await db.select().from(apiTokens);
    expect(JSON.stringify(rows)).not.toContain(token);
  });

  it.each([
    ["expired", { expiresAt: new Date(Date.now() - 1000) }],
    ["revoked", { revokedAt: new Date() }],
  ])("rejects %s tokens", async (_name, change) => {
    const token = await tokenFor(body);
    const user = await resolveToken(db, token);
    await db.update(apiTokens).set(change).where(eq(apiTokens.userId, user!.userId));
    expect(await resolveToken(db, token)).toBeNull();
  });
});
