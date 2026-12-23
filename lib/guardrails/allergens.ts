/** The only allergens the dataset records, so the only ones we can check. */
export const ALLERGENS = [
  "gluten",
  "tree_nut",
  "peanut",
  "soy",
  "dairy",
  "egg",
  "shellfish",
] as const;

export type Allergen = (typeof ALLERGENS)[number];

/** Everyday words, singular and lower case. Ambiguous words map to every allergen they could mean. */
const SYNONYMS: Record<string, readonly Allergen[]> = {
  nut: ["tree_nut", "peanut"],
  groundnut: ["peanut"],
  almond: ["tree_nut"],
  cashew: ["tree_nut"],
  walnut: ["tree_nut"],
  pistachio: ["tree_nut"],
  milk: ["dairy"],
  lactose: ["dairy"],
  paneer: ["dairy"],
  cheese: ["dairy"],
  butter: ["dairy"],
  ghee: ["dairy"],
  curd: ["dairy"],
  wheat: ["gluten"],
  maida: ["gluten"],
  soya: ["soy"],
  soybean: ["soy"],
  prawn: ["shellfish"],
  shrimp: ["shellfish"],
  crab: ["shellfish"],
  lobster: ["shellfish"],
};

function lookup(word: string): readonly Allergen[] | undefined {
  const exact = ALLERGENS.find((a) => a === word);
  if (exact) return [exact];
  return Object.hasOwn(SYNONYMS, word) ? SYNONYMS[word] : undefined;
}

/**
 * Maps free-form allergen words to dataset allergens. Words we can't map come back
 * in `unknown`; callers must reject them, because dropping one would hide a risk.
 */
export function normalizeAllergens(input: readonly string[]): {
  allergens: Allergen[];
  unknown: string[];
} {
  const found = new Set<Allergen>();
  const unknown: string[] = [];
  for (const raw of input) {
    const word = raw
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, "_");
    if (!word) continue;
    const match = lookup(word) ?? lookup(word.replace(/s$/, ""));
    if (match) match.forEach((a) => found.add(a));
    else unknown.push(raw);
  }
  return { allergens: ALLERGENS.filter((a) => found.has(a)), unknown };
}

/** Allergens in the dish that the user must avoid. Empty means safe. */
export function allergenConflicts(
  dishAllergens: readonly string[],
  avoid: readonly string[],
): string[] {
  return dishAllergens.filter((a) => avoid.includes(a));
}
