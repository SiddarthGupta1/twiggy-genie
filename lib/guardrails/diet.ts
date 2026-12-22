import type { Diet, VegType } from "@/lib/db/schema";

export type DietFacts = { vegType: VegType; jainFriendly: boolean };

/** The single definition of which dishes each diet permits. */
export function dietAllows(diet: Diet, dish: DietFacts): boolean {
  switch (diet) {
    case "nonveg":
      return true;
    case "eggetarian":
      return dish.vegType !== "nonveg";
    case "veg":
      return dish.vegType === "veg";
    case "jain":
      return dish.vegType === "veg" && dish.jainFriendly;
  }
}
