import type { Diet, OrderStatus } from "@/lib/db/schema";
import type { Allergen } from "@/lib/guardrails/allergens";

export function rupees(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

export function clockTime(date: Date | string): string {
  return new Date(date).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}

export function shortDate(date: Date | string): string {
  return new Date(date).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  });
}

export const DIET_LABELS: Record<Diet, string> = {
  veg: "Vegetarian",
  eggetarian: "Eggetarian",
  jain: "Jain",
  nonveg: "Non-vegetarian",
};

export const ALLERGEN_LABELS: Record<Allergen, string> = {
  gluten: "Gluten",
  tree_nut: "Tree nuts",
  peanut: "Peanuts",
  soy: "Soy",
  dairy: "Dairy",
  egg: "Egg",
  shellfish: "Shellfish",
};

export function allergenLabel(allergen: string): string {
  return ALLERGEN_LABELS[allergen as Allergen] ?? allergen;
}

export const STATUS_LABELS: Record<OrderStatus, string> = {
  PLACED: "Order placed",
  ACCEPTED: "Accepted by the restaurant",
  PREPARING: "Being prepared",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};
