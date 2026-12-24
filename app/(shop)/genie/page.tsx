import type { Metadata } from "next";
import { GenieChat } from "@/components/genie/chat";
import { requirePageUser } from "@/lib/auth/current-user";
import { getDb } from "@/lib/db/client";
import { listPreferences } from "@/lib/genie/memory";
import { indiaHour, mealAt } from "@/lib/genie/prompt";

export const metadata: Metadata = { title: "Genie" };

/** One idea for the time of day, then two that always make sense. */
const IDEAS: Record<ReturnType<typeof mealAt>, string> = {
  breakfast: "A light breakfast under ₹200",
  lunch: "Lunch that arrives in 30 minutes",
  "an evening snack": "An evening snack under ₹150",
  dinner: "A filling dinner under ₹350",
};

export default async function GeniePage() {
  const { profile } = await requirePageUser();
  const preferences = await listPreferences(getDb(), profile.userId);
  const starters = [
    IDEAS[mealAt(indiaHour(new Date()))],
    "Something spicy under ₹300",
    "Kuch meetha chahiye, 200 ke andar",
  ];
  return <GenieChat userId={profile.userId} starters={starters} preferences={preferences} />;
}
