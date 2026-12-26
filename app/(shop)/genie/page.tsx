import type { Metadata } from "next";
import { GenieChat } from "@/components/genie/chat";
import { requirePageUser } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db/client";
import { listPreferences } from "@/lib/genie/memory";
import { indiaHour, mealAt } from "@/lib/genie/prompt";
import { listUsuals } from "@/lib/genie/usuals";

export const metadata: Metadata = { title: "Genie" };

/** Ideas for the time of day. */
const IDEAS: Record<ReturnType<typeof mealAt>, string> = {
  breakfast: "A light breakfast under ₹200",
  lunch: "Lunch that arrives in 30 minutes",
  "an evening snack": "An evening snack under ₹150",
  dinner: "A filling dinner under ₹350",
};

export default async function GeniePage() {
  const { profile } = await requirePageUser();
  const [preferences, usuals] = await Promise.all([
    listPreferences(getDb(), profile.userId),
    listUsuals(getDb(), profile),
  ]);
  const usual = usuals.find((u) => u.blocked === null);
  const starters = [
    ...(usual
      ? [`${usual.times > 1 ? "My usual" : "Same as last time"} from ${usual.restaurant.name}`]
      : []),
    IDEAS[mealAt(indiaHour(new Date()))],
    "Something spicy under ₹300",
    "Kuch meetha chahiye, 200 ke andar",
  ];
  return (
    <GenieChat
      userId={profile.userId}
      starters={starters}
      preferences={preferences}
      usuals={usuals}
    />
  );
}
