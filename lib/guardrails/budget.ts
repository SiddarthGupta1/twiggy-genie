/** Above this total, every order needs a second yes, whatever the user's budget. */
export const HIGH_VALUE_RUPEES = 2000;

export function budgetFlags(total: number, budget: number | null) {
  return {
    overBudget: budget !== null && total > budget,
    highValue: total > HIGH_VALUE_RUPEES,
  };
}
