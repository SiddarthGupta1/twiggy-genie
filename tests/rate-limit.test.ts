import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as evalToken } from "@/app/api/eval/token/route";
import { createAccount, signupInput } from "@/lib/auth/accounts";
import type { Db } from "@/lib/db/client";
import { rateLimits, users } from "@/lib/db/schema";
import { limitTries, TooManyRequests } from "@/lib/http/rate-limit";
import { createTestDb } from "./helpers/db";

let ctx: Awaited<ReturnType<typeof createTestDb>>;
let db: Db;
vi.mock("@/lib/db/client", () => ({ getDb: () => db }));
beforeAll(async () => {
  vi.stubEnv("SESSION_SECRET", "test-secret-test-secret-test-secret!");
  ctx = await createTestDb();
  db = ctx.db;
});
afterAll(() => ctx?.close());
beforeEach(async () => {
  await db.delete(rateLimits);
  await db.delete(users);
});

const NOW = new Date("2026-12-26T10:00:00Z");
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

describe("limitTries", () => {
  it("allows the limit, then refuses until the window is over", async () => {
    for (let i = 0; i < 10; i++) await limitTries(db, "login", "a", NOW);
    await expect(limitTries(db, "login", "a", later(5))).rejects.toMatchObject({
      retryAfterSeconds: 600,
      message: "Too many tries. Wait 10 minutes and try again.",
    });
    await expect(limitTries(db, "login", "a", later(15))).resolves.toBeUndefined();
  });

  it("counts each person and action separately", async () => {
    for (let i = 0; i < 10; i++) await limitTries(db, "login", "a", NOW);
    await limitTries(db, "login", "b", NOW);
    await limitTries(db, "chat", "a", NOW);
    await expect(limitTries(db, "login", "A", NOW)).rejects.toBeInstanceOf(TooManyRequests);
  });

  it("counts tries made at the same moment", async () => {
    const tries = Array.from({ length: 14 }, () => limitTries(db, "login", "a", NOW));
    const results = await Promise.allSettled(tries);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(4);
  });

  it("stores no addresses or emails", async () => {
    await limitTries(db, "login", "203.0.113.9 asha@example.com", NOW);
    expect(JSON.stringify(await db.select().from(rateLimits))).not.toMatch(/203\.0|asha/);
  });
});

describe("logging in", () => {
  const post = (password: string, ip = "203.0.113.9") =>
    login(
      new Request("http://test/", {
        method: "POST",
        headers: { "x-forwarded-for": `${ip}, 10.0.0.1` },
        body: JSON.stringify({ email: "asha@example.com", password }),
      }),
    );

  it("stops guessing, without locking out the owner elsewhere", async () => {
    const profile = { diet: "veg", city: "Pune", address: "12 MG Road" };
    const account = { name: "Asha", email: "asha@example.com", password: "correct horse", profile };
    await createAccount(db, signupInput.parse(account));

    for (let i = 0; i < 10; i++) expect((await post("wrong")).status).toBe(401);
    const blocked = await post("correct horse");
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await blocked.json()).error.code).toBe("RATE_LIMITED");
    expect((await post("correct horse", "198.51.100.7")).status).toBe(200);
  });

  it("starts the count again after the right password", async () => {
    const profile = { diet: "veg", city: "Pune", address: "12 MG Road" };
    const account = { name: "Asha", email: "asha@example.com", password: "correct horse", profile };
    await createAccount(db, signupInput.parse(account));
    for (let i = 0; i < 9; i++) await post("wrong");
    expect((await post("correct horse")).status).toBe(200);
    expect((await post("wrong")).status).toBe(401);
  });
});

it("leaves plenty of room for test scripts asking for tokens", async () => {
  const body = JSON.stringify({ diet: "veg", allergens: [], city: "Pune" });
  for (let i = 0; i < 100; i++) {
    const response = await evalToken(new Request("http://test/", { method: "POST", body }));
    expect(response.status).toBe(200);
  }
});
