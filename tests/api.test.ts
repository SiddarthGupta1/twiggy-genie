import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as signup } from "@/app/api/auth/signup/route";
import { GET as getCart } from "@/app/api/cart/route";
import { POST as addItem } from "@/app/api/cart/items/route";
import { POST as evalToken } from "@/app/api/eval/token/route";
import { GET as trackOrder } from "@/app/api/orders/[id]/route";
import { POST as placeOrder } from "@/app/api/orders/route";
import { POST as previewOrder } from "@/app/api/orders/preview/route";
import { GET as getProfile, PUT as putProfile } from "@/app/api/profile/route";
import { GET as search } from "@/app/api/restaurants/route";
import type { Db } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { createSeededDb } from "./helpers/db";

let ctx: Awaited<ReturnType<typeof createSeededDb>>;
let db: Db;
vi.mock("@/lib/db/client", () => ({ getDb: () => db }));

beforeAll(async () => {
  vi.stubEnv("SESSION_SECRET", "test-secret-test-secret-test-secret!");
  ctx = await createSeededDb();
  db = ctx.db;
});
afterAll(() => ctx?.close());

function request(path: string, init: { body?: unknown; cookie?: string; bearer?: string } = {}) {
  const headers = new Headers();
  if (init.cookie) headers.set("cookie", init.cookie);
  if (init.bearer !== undefined) headers.set("authorization", `Bearer ${init.bearer}`);
  const hasBody = init.body !== undefined;
  return new NextRequest(`http://test${path}`, {
    method: hasBody ? "POST" : "GET",
    headers,
    ...(hasBody && { body: JSON.stringify(init.body) }),
  });
}
const noParams = { params: Promise.resolve({}) };

const account = {
  name: "Asha",
  email: "Asha@Example.com",
  password: "correct horse",
  profile: {
    diet: "veg",
    allergens: ["peanuts"],
    city: "Bengaluru",
    budget: 500,
    address: "12 MG Road",
  },
};
const cookieFrom = (response: Response) => response.headers.get("set-cookie")!.split(";")[0];

beforeEach(async () => {
  await db.delete(users).where(eq(users.email, "asha@example.com"));
});

describe("accounts", () => {
  it("signs up, then logs in with a secure cookie", async () => {
    const created = await signup(request("/", { body: account }));
    expect(created.status).toBe(201);
    expect(created.headers.get("set-cookie")).toMatch(/HttpOnly/i);
    expect(created.headers.get("set-cookie")).toMatch(/SameSite=lax/i);

    const loggedIn = await login(
      request("/", { body: { email: "ASHA@example.com", password: account.password } }),
    );
    const profile = await getProfile(request("/", { cookie: cookieFrom(loggedIn) }), noParams);
    expect(await profile.json()).toMatchObject({
      diet: "veg",
      allergens: ["peanut"],
      addressText: "12 MG Road",
      defaultBudget: 500,
    });
  });

  it("never stores the password", async () => {
    await signup(request("/", { body: account }));
    const [user] = await db.select().from(users).where(eq(users.email, "asha@example.com"));
    expect(user.passwordHash).toMatch(/^\$2[aby]\$/);
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    await signup(request("/", { body: account }));
    const wrong = await login(request("/", { body: { email: account.email, password: "nope" } }));
    const unknown = await login(request("/", { body: { email: "x@y.zz", password: "nope" } }));
    expect([wrong.status, unknown.status]).toEqual([401, 401]);
    expect(await wrong.json()).toEqual(await unknown.json());
  });

  it("refuses a duplicate email and invalid details", async () => {
    await signup(request("/", { body: account }));
    expect((await signup(request("/", { body: account }))).status).toBe(409);

    const bad = await signup(
      request("/", { body: { ...account, email: "nope", password: "short" } }),
    );
    expect(bad.status).toBe(400);
    const { error } = await bad.json();
    expect(error.issues.map((i: { field: string }) => i.field)).toEqual(["email", "password"]);
  });

  it("refuses a location outside the chosen city", async () => {
    const cookie = cookieFrom(await signup(request("/", { body: account })));
    const moved = { ...account.profile, location: { lat: 19.05, lng: 72.87 } };
    const response = await putProfile(request("/", { cookie, body: moved }), noParams);
    expect(response.status).toBe(400);
  });
});

describe("authentication", () => {
  it.each([
    ["no credentials", {}],
    ["a forged session", { cookie: "twiggy_session=eyJhbGciOiJub25lIn0.eyJzdWIiOiIxIn0." }],
    ["a bad bearer token", { bearer: "twg_wrong" }],
    ["an empty bearer token", { bearer: "" }],
  ])("refuses %s", async (_name, credentials) => {
    expect((await getCart(request("/", credentials), noParams)).status).toBe(401);
  });

  it("doesn't fall back to the session when a bearer token is wrong", async () => {
    const cookie = cookieFrom(await signup(request("/", { body: account })));
    const response = await getCart(request("/", { cookie, bearer: "twg_wrong" }), noParams);
    expect(response.status).toBe(401);
  });
});

describe("ordering over HTTP with an eval token", () => {
  it("searches, adds, previews, places and tracks", async () => {
    const body = { diet: "veg", allergens: [], city: "Bengaluru", budget: 500 };
    const { token: bearer } = await (await evalToken(request("/", { body }))).json();

    const found = await search(request("/?query=dosa&maxPrice=350", { bearer }), noParams);
    expect((await found.json()).results.length).toBeGreaterThan(0);

    const added = await addItem(request("/", { bearer, body: { dishId: "D0001" } }), noParams);
    expect((await added.json()).total).toBe(343);

    const blocked = await addItem(request("/", { bearer, body: { dishId: "D0002" } }), noParams);
    expect(blocked.status).toBe(409);
    expect((await blocked.json()).error.code).toBe("DIET_BLOCKED");

    const preview = await (await previewOrder(request("/", { bearer, body: {} }), noParams)).json();
    const placed = await placeOrder(
      request("/", { bearer, body: { confirmationId: preview.confirmationId } }),
      noParams,
    );
    expect(placed.status).toBe(200);
    const { id } = await placed.json();
    const tracked = await trackOrder(request("/", { bearer }), { params: Promise.resolve({ id }) });
    expect(await tracked.json()).toMatchObject({ id, status: "PLACED", canCancel: true });
  });

  it("rejects bad filters with a 400", async () => {
    const body = { diet: "veg", allergens: [], city: "Pune" };
    const { token: bearer } = await (await evalToken(request("/", { body }))).json();
    const response = await search(request("/?maxPrice=cheap", { bearer }), noParams);
    expect(response.status).toBe(400);
  });
});
