import type { AuthedUser } from "@/lib/auth/tokens";
import type { Menu } from "@/lib/commerce/menu";
import { allergenLabel, DIET_LABELS } from "@/lib/format";
import { allergenConflicts } from "@/lib/guardrails/allergens";

/** Why this user can't have a dish, short enough to sit beside it on a menu. */
export function blockedLabel(user: AuthedUser, dish: Menu["dishes"][number]): string | undefined {
  if (!dish.blocked) return undefined;
  if (dish.blocked.code === "DIET_BLOCKED") return `Not ${DIET_LABELS[user.diet].toLowerCase()}`;
  const conflicts = allergenConflicts(dish.allergens, user.allergens);
  return `Contains ${conflicts.map(allergenLabel).join(", ").toLowerCase()}`;
}
