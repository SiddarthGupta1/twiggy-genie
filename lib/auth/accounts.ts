import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db/client";
import { profiles, users } from "@/lib/db/schema";
import { hashPassword, MAX_PASSWORD_BYTES, verifyPassword } from "./password";
import { accountProfileInput, toProfileRow } from "./profile";

export const signupInput = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(80),
  email: z.email("Enter a valid email address.").max(200).toLowerCase(),
  password: z
    .string()
    .min(8, "Use at least 8 characters.")
    .refine((p) => Buffer.byteLength(p) <= MAX_PASSWORD_BYTES, "That password is too long."),
  profile: accountProfileInput,
});

export const loginInput = z.object({
  email: z.string().trim().toLowerCase(),
  password: z.string(),
});

/** Creates the user and profile together. Returns null if the email is taken. */
export async function createAccount(db: Db, input: z.output<typeof signupInput>) {
  const passwordHash = await hashPassword(input.password);
  return db.transaction(async (tx) => {
    const [user] = await tx
      .insert(users)
      .values({ email: input.email, name: input.name, passwordHash })
      .onConflictDoNothing({ target: users.email })
      .returning({ id: users.id });
    if (!user) return null;
    await tx.insert(profiles).values({ userId: user.id, ...toProfileRow(input.profile) });
    return user.id;
  });
}

/** The user id, or null for a wrong email or password. */
export async function checkLogin(db: Db, input: z.output<typeof loginInput>) {
  const [user] = await db
    .select({ id: users.id, passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.email, input.email));
  const ok = await verifyPassword(input.password, user?.passwordHash);
  return ok ? user.id : null;
}

export async function updateProfile(
  db: Db,
  userId: string,
  input: z.output<typeof accountProfileInput>,
) {
  const [row] = await db
    .update(profiles)
    .set(toProfileRow(input))
    .where(eq(profiles.userId, userId))
    .returning();
  return row;
}
