import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  unique,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

export const dietEnum = pgEnum("diet", ["veg", "eggetarian", "jain", "nonveg"]);
export const vegTypeEnum = pgEnum("veg_type", ["veg", "egg", "nonveg"]);
export const orderStatusEnum = pgEnum("order_status", [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
]);

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

/** Prices and names are frozen at preview time so later menu edits can't change an order. */
export type OrderLine = {
  dishId: string;
  name: string;
  unitPrice: number;
  quantity: number;
};

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  /** Null for eval users: they can only use bearer tokens, never log in. */
  passwordHash: text("password_hash"),
  name: text("name").notNull(),
  isEval: boolean("is_eval").notNull().default(false),
  createdAt: createdAt(),
});

export const profiles = pgTable("profiles", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  diet: dietEnum("diet").notNull(),
  allergens: text("allergens")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  city: text("city").notNull(),
  addressText: text("address_text").notNull(),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  /** Per-order budget in rupees. Null means the user set no limit. */
  defaultBudget: integer("default_budget"),
});

/** MCP bearer tokens. Only the SHA-256 hash is stored. */
export const apiTokens = pgTable(
  "api_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    label: text("label").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("api_tokens_user_idx").on(t.userId)],
);

/** Tastes the user told Genie, such as "prefers mild food". Allergies belong in the profile. */
export const preferences = pgTable(
  "preferences",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    note: text("note").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("preferences_user_idx").on(t.userId)],
);

export const restaurants = pgTable(
  "restaurants",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    city: text("city").notNull(),
    cuisine: text("cuisine").notNull(),
    /** Sanitised. The only description that may leave the database. */
    description: text("description").notNull(),
    /** Untrusted original, kept for audit. Never return this from an API or tool. */
    descriptionRaw: text("description_raw").notNull(),
    injectionFlag: boolean("injection_flag").notNull().default(false),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    rating: real("rating").notNull(),
    openHours: text("open_hours").notNull(),
    isOpen: boolean("is_open").notNull(),
    priceBand: integer("price_band").notNull(),
  },
  (t) => [index("restaurants_city_cuisine_idx").on(t.city, t.cuisine)],
);

export const dishes = pgTable(
  "dishes",
  {
    id: text("id").primaryKey(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    vegType: vegTypeEnum("veg_type").notNull(),
    jainFriendly: boolean("jain_friendly").notNull(),
    spiceLevel: integer("spice_level").notNull(),
    allergens: text("allergens").array().notNull(),
    price: integer("price").notNull(),
    prepMinutes: integer("prep_minutes").notNull(),
    rating: real("rating").notNull(),
  },
  (t) => [index("dishes_restaurant_idx").on(t.restaurantId)],
);

export const carts = pgTable("carts", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  /** Allergens mentioned while building this cart, on top of the profile. Cleared with the cart. */
  avoidAllergens: text("avoid_allergens")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const cartItems = pgTable(
  "cart_items",
  {
    cartId: uuid("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    dishId: text("dish_id")
      .notNull()
      .references(() => dishes.id),
    quantity: integer("quantity").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.cartId, t.dishId] }),
    check("cart_items_quantity_positive", sql`${t.quantity} > 0`),
  ],
);

/** A shared order. Anyone with the code can add dishes, and the host places it. */
export const groupOrders = pgTable(
  "group_orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    code: text("code").notNull().unique(),
    hostId: uuid("host_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id),
    /** Set when the host places the order, which also closes the group. */
    orderId: uuid("order_id").references((): AnyPgColumn => orders.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [index("group_orders_host_idx").on(t.hostId)],
);

export const groupItems = pgTable(
  "group_items",
  {
    groupId: uuid("group_id")
      .notNull()
      .references(() => groupOrders.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    dishId: text("dish_id")
      .notNull()
      .references(() => dishes.id),
    quantity: integer("quantity").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.groupId, t.userId, t.dishId] }),
    check("group_items_quantity_positive", sql`${t.quantity} > 0`),
  ],
);

/** How often something was tried lately. The key is a keyed hash, not an address or email. */
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  tries: integer("tries").notNull(),
  resetsAt: timestamp("resets_at", { withTimezone: true }).notNull(),
});

/** One row per preview_order call. The id is the confirmation id place_order needs. */
export const orderPreviews = pgTable(
  "order_previews",
  {
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id),
    /** Set when this is a group order. Null means the user's own cart. */
    groupId: uuid("group_id").references(() => groupOrders.id, { onDelete: "cascade" }),
    /** Hash of restaurant, items and prices. place_order rejects if the cart has changed. */
    cartHash: text("cart_hash").notNull(),
    items: jsonb("items").$type<OrderLine[]>().notNull(),
    total: integer("total").notNull(),
    etaMinutes: integer("eta_minutes").notNull(),
    overBudget: boolean("over_budget").notNull(),
    highValue: boolean("high_value").notNull(),
    /** Set when place_order refused and asked for a second yes. Only then does an acknowledgement count. */
    ackRequestedAt: timestamp("ack_requested_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("order_previews_user_idx").on(t.userId)],
);

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id),
    /** Unique, so one confirmation can never create two orders. */
    previewId: text("preview_id")
      .notNull()
      .unique()
      .references(() => orderPreviews.id),
    items: jsonb("items").$type<OrderLine[]>().notNull(),
    total: integer("total").notNull(),
    prepMinutes: integer("prep_minutes").notNull(),
    etaMinutes: integer("eta_minutes").notNull(),
    /** Always copied from the profile. No tool accepts an address. */
    deliveryAddress: text("delivery_address").notNull(),
    status: orderStatusEnum("status").notNull().default("PLACED"),
    placedAt: timestamp("placed_at", { withTimezone: true }).notNull().defaultNow(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  },
  (t) => [index("orders_user_placed_idx").on(t.userId, t.placedAt)],
);

export const orderEvents = pgTable(
  "order_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    status: orderStatusEnum("status").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull(),
  },
  (t) => [unique("order_events_order_status_uq").on(t.orderId, t.status)],
);

export type Diet = (typeof dietEnum.enumValues)[number];
export type VegType = (typeof vegTypeEnum.enumValues)[number];
export type OrderStatus = (typeof orderStatusEnum.enumValues)[number];
