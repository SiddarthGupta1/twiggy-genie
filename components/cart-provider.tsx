"use client";

import { createContext, use, useState, type ReactNode } from "react";
import type { CartView } from "@/lib/commerce/cart";
import { api, asFailure } from "@/lib/http/client";

type CartProblem = {
  message: string;
  /** Set when the dish is from another restaurant, so the panel can offer to start over. */
  replaceWith?: string;
};

type CartContextValue = {
  cart: CartView;
  busy: boolean;
  problem: CartProblem | null;
  add: (dishId: string) => Promise<void>;
  setQuantity: (dishId: string, quantity: number) => Promise<void>;
  clear: () => Promise<void>;
  /** Empties the cart, then adds this dish. */
  startOverWith: (dishId: string) => Promise<void>;
  reload: () => Promise<void>;
};

const CartContext = createContext<CartContextValue | null>(null);

export function useCart(): CartContextValue {
  const value = use(CartContext);
  if (!value) throw new Error("useCart must be used inside CartProvider");
  return value;
}

/** Holds the cart for every shop page. The server's reply is always the source of truth. */
export function CartProvider({ initial, children }: { initial: CartView; children: ReactNode }) {
  const [cart, setCart] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<CartProblem | null>(null);

  async function run(work: () => Promise<CartView>, dishId?: string) {
    setBusy(true);
    setProblem(null);
    try {
      setCart(await work());
    } catch (error) {
      const failure = asFailure(error);
      const replaceWith = failure.code === "OTHER_RESTAURANT" ? dishId : undefined;
      setProblem({ message: failure.message, replaceWith });
    } finally {
      setBusy(false);
    }
  }

  const post = (dishId: string) => api<CartView>("/api/cart/items", "POST", { dishId });
  const value: CartContextValue = {
    cart,
    busy,
    problem,
    add: (dishId) => run(() => post(dishId), dishId),
    setQuantity: (dishId, quantity) =>
      run(() => api<CartView>(`/api/cart/items/${dishId}`, "PUT", { quantity })),
    clear: () => run(() => api<CartView>("/api/cart", "DELETE")),
    startOverWith: (dishId) =>
      run(async () => {
        await api<CartView>("/api/cart", "DELETE");
        return post(dishId);
      }),
    reload: () => run(() => api<CartView>("/api/cart")),
  };
  return <CartContext value={value}>{children}</CartContext>;
}
