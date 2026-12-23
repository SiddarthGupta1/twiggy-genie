# Twiggy Genie

Order food from any AI assistant over MCP. One Next.js app holds the Twiggy commerce backend,
the Twiggy MCP server and Genie, the web chat agent that uses the same MCP tools.

## Setup

Needs Node 22 or newer, pnpm and a Postgres database (Neon's free tier works).

1. `pnpm install`
2. Copy `.env.example` to `.env.local` and fill it in.
3. `pnpm db:setup` creates the tables and loads the dataset. It is safe to re-run.
4. `pnpm dev`, then open http://localhost:3000/api/health. It should report 120 restaurants
   and 3000 dishes.

`pnpm test` needs no database or keys. It runs the real migrations on an in-memory Postgres.

## Get a test token

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Returns `{"token":"twg_..."}` for a new user with that profile, valid for 7 days. Send it to the
MCP server as `Authorization: Bearer <token>`.

- `diet`: `veg`, `eggetarian`, `jain` or `nonveg`
- `allergens`: `gluten`, `tree_nut`, `peanut`, `soy`, `dairy`, `egg`, `shellfish`. Common words
  such as "milk" or "prawns" also work. Anything we can't check is rejected with a 400.
- `city`: Bengaluru, Mumbai, Delhi, Hyderabad, Pune or Chennai
- `budget`: rupees per order, optional

## How ordering stays safe

Every client goes through the same functions in `lib/commerce`, so no page, API call or agent
can skip a rule.

- **Diet and allergens** are checked when a dish is added, at preview and when the order is
  placed. An allergen mentioned in one request also applies to the rest of that cart.
- **Closed restaurants** (`is_open: false`) and restaurants in another city can't take orders.
  Opening hours are shown but not enforced, because the dataset defines closed as `is_open`.
- **Nothing is ordered without a confirmation id.** Previewing an order returns one. It works
  once, for five minutes, for that user and that exact cart, price and address.
- **Above ₹2,000, or above the user's budget,** the first attempt is always refused. The order
  goes through only on a second attempt that repeats the exact total.
- **Restaurant descriptions are untrusted.** Only a sanitised first sentence is ever returned.
  No request can set a delivery address: it always comes from the profile.

## REST API

Log in through the website, or send an eval token as `Authorization: Bearer <token>`. Failures
look like `{"error": {"code": "ALLERGEN_BLOCKED", "message": "..."}}`.

| Method and path                          | What it does                                                                                                                                |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/restaurants`                   | Search. Filters: `query`, `cuisine`, `vegOnly`, `maxPrice`, `minRating`, `maxEtaMinutes`, `minSpice`, `maxSpice`, `avoidAllergens`, `limit` |
| `GET /api/restaurants/:id/menu`          | Full menu, with the reason for each dish the user can't have                                                                                |
| `GET /api/cart`, `DELETE /api/cart`      | View or clear the cart                                                                                                                      |
| `POST /api/cart/items`                   | Add `{dishId, quantity?, avoidAllergens?}`                                                                                                  |
| `PUT /api/cart/items/:dishId`            | Set `{quantity}`. Zero removes the dish                                                                                                     |
| `POST /api/orders/preview`               | Freeze the cart and get a `confirmationId`                                                                                                  |
| `POST /api/orders`                       | Place `{confirmationId, acknowledgeTotal?}`                                                                                                 |
| `GET /api/orders`, `GET /api/orders/:id` | List or track orders                                                                                                                        |
| `POST /api/orders/:id/cancel`            | Cancel, until cooking starts                                                                                                                |
| `GET /api/profile`, `PUT /api/profile`   | Read or change the profile                                                                                                                  |

## Delivery ETA and order status

ETA is `prep_minutes + distance_km × 2 + 5`, rounded up. Distance is a straight line from the
restaurant to the user's shared location, or to the city centre if they haven't shared one.

An order is accepted after 1 minute, prepared from 2 minutes, goes out once its prep time has
passed and is delivered at its ETA. The status is worked out from the clock whenever it is read,
so there is no background job to keep running. Set `SIM_SPEED=10` to run ten times faster.

## Status

| Feature                                   | Status                       |
| ----------------------------------------- | ---------------------------- |
| Sign up, log in, profile (M1)             | Done                         |
| Commerce API and order simulator (M2)     | Done                         |
| Guardrails in code (M5)                   | Done for the API and website |
| `POST /api/eval/token`                    | Done                         |
| MCP server (M3)                           | Not started                  |
| Genie agent (M4)                          | Not started                  |
| Evals (M6)                                | Not started                  |
| Rate limiting on login and token creation | Not started                  |
