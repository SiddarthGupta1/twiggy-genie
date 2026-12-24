import { tool } from "ai";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db/client";
import { preferences } from "@/lib/db/schema";

const MAX_PREFERENCES = 20;

export function listPreferences(db: Db, userId: string) {
  return db
    .select({ id: preferences.id, note: preferences.note })
    .from(preferences)
    .where(eq(preferences.userId, userId))
    .orderBy(asc(preferences.createdAt));
}

export type Preference = Awaited<ReturnType<typeof listPreferences>>[number];

export async function removePreference(db: Db, userId: string, id: string) {
  await db.delete(preferences).where(and(eq(preferences.id, id), eq(preferences.userId, userId)));
}

/** Genie's own tools. They aren't on the MCP server, because other apps have their own memory. */
export function memoryTools(db: Db, userId: string) {
  const note = z.string().trim().min(3).max(120);
  return {
    remember_preference: tool({
      description:
        "Remember a general taste the user described, for future orders. Not for something they want in this order only, and not for allergies.",
      inputSchema: z.object({ note: note.describe("Short, such as 'prefers mild food'") }),
      execute: async ({ note }) => {
        // A note only guides the model. An allergy has to be somewhere the tools enforce it.
        if (/allerg/i.test(note)) {
          return {
            saved: false,
            reason:
              "Allergies aren't saved as preferences. Ask the user to add it on the Profile page, where Twiggy enforces it for every order. For this order, pass avoid_allergens.",
          };
        }
        const known = await listPreferences(db, userId);
        if (known.some((p) => p.note.toLowerCase() === note.toLowerCase())) return { saved: true };
        if (known.length >= MAX_PREFERENCES) {
          return { saved: false, reason: "The list is full. Ask the user which one to remove." };
        }
        await db.insert(preferences).values({ userId, note });
        return { saved: true };
      },
    }),
    forget_preference: tool({
      description: "Stop remembering something, when the user asks or changes their mind.",
      inputSchema: z.object({ note: note.describe("The exact text of the remembered note") }),
      execute: async ({ note }) => {
        const match = (await listPreferences(db, userId)).find(
          (p) => p.note.toLowerCase() === note.toLowerCase(),
        );
        if (match) await removePreference(db, userId, match.id);
        return { removed: match !== undefined };
      },
    }),
  };
}
