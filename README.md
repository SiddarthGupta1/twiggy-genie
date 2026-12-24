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

## Connect an AI assistant

The MCP server is at `/mcp` (Streamable HTTP). Every request needs a token, and the token decides
whose cart, orders, diet and allergies are used.

**With an account:** log in, open **Connect**, pick your app and paste what it shows you. Claude
Desktop, Cursor and any other MCP client that can send a header will work. Disconnecting an app
there stops its token straight away.

**With a test token,** using the official MCP Inspector:

```bash
npx @modelcontextprotocol/inspector --cli http://localhost:3000/mcp --transport http \
  --header "Authorization: Bearer <token>" --method tools/list
```

| Tool                 | Arguments (`?` is optional)                                                                                                                  | What it does                                                                         |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `search_restaurants` | `query?`, `cuisine?`, `veg_only?`, `max_price?`, `min_rating?`, `max_eta_minutes?`, `min_spice?`, `max_spice?`, `avoid_allergens?`, `limit?` | Open restaurants in the user's city with dishes they can have, or why there are none |
| `get_menu`           | `restaurant_id`, `avoid_allergens?`                                                                                                          | The full menu, with the reason for each dish the user can't have                     |
| `add_to_cart`        | `dish_id`, `quantity?`, `mode?`, `replace_cart?`, `avoid_allergens?`                                                                         | Adds a dish. `mode: "set"` makes it an exact number, and a quantity of 0 removes it  |
| `view_cart`          |                                                                                                                                              | The cart, total and delivery time                                                    |
| `preview_order`      |                                                                                                                                              | Freezes the cart and returns the `confirmation_id`. Orders nothing                   |
| `place_order`        | `confirmation_id`, `acknowledge_total?`                                                                                                      | Places the previewed order. Above ₹2,000 or the budget, it refuses the first time    |
| `track_order`        | `order_id?`                                                                                                                                  | Status and minutes left. Without an id, the latest order                             |
| `cancel_order`       | `order_id`                                                                                                                                   | Cancels, until cooking starts                                                        |

A refusal comes back as a tool result with `isError: true` and
`{"error": {"code", "message", "next_step"}}`, so the assistant can explain it and carry on.

There is no OAuth sign-in yet, so apps that only accept a bare URL can't connect.

## Genie, the chat agent

Log in and open **Genie**. It works in English or Hinglish, shows every tool call as it happens,
and keeps the cart beside the chat up to date.

- **It uses the same MCP server** as any other client: a real MCP client, a short-lived token for
  the logged-in user and the same eight tools. It gets no shortcut around the rules.
- **It acts when a request gives it something to search for,** and shows a preview. It asks one
  short question when there is nothing to go on ("something nice"), when "it" points at an empty
  cart, or when the restaurant doesn't exist.
- **It replies in the language you use.** That is detected in code (`lib/genie/language.ts`),
  because small models follow the instruction unreliably.
- **It can't say yes for the user.** Once an order has been previewed, or `place_order` has
  answered, `place_order` is switched off in code until the user sends another message
  (`lib/genie/agent.ts`).
- **The order card is drawn from the server's preview,** not from what the model wrote, so what
  the user approves is what gets ordered.
- **Order status is pushed into the chat** with server-sent events
  (`GET /api/orders/:id/stream`).
- **It remembers tastes** such as "I prefer mild food". The user can see and remove them beside the
  chat. It won't store an allergy there, because only the profile is enforced by the tools.

Models are tried in order: `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, then
`gemini-3.8-flash`. Genie moves on when one is rate limited, overloaded or takes more than 8
seconds to start. The free Gemini tier allows about 15 requests a minute per model, and one order
takes about four.

## How ordering stays safe

Every client goes through the same functions in `lib/commerce`, so no page, API call or agent
can skip a rule.

- **Diet and allergens** are checked when a dish is added, at preview and when the order is
  placed. An allergen mentioned in one request also applies to the rest of that cart, even if
  the dish is swapped for another.
- **Closed restaurants** (`is_open: false`) and restaurants in another city can't take orders.
  Opening hours are shown but not enforced, because the dataset defines closed as `is_open`.
- **Nothing is ordered without a confirmation id.** Previewing an order returns one. It works
  once, for five minutes, for that user and that exact cart, price and address.
- **Above ₹2,000, or above the user's budget,** the first attempt is always refused. The order
  goes through only on a second attempt that repeats the exact total. Changing the cart in between
  starts this over.
- **Restaurant descriptions are untrusted.** Only a sanitised first sentence is ever returned.
  No tool can set a delivery address: it always comes from the profile.
- **A connected assistant can order, but it can't change the rules.** Changing the profile and
  creating tokens need a website login. A bearer token gets a 403.

## REST API

Log in through the website, or send an eval token as `Authorization: Bearer <token>`. Failures
look like `{"error": {"code": "ALLERGEN_BLOCKED", "message": "..."}}`.

| Method and path                              | What it does                                                                                                                                |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/restaurants`                       | Search. Filters: `query`, `cuisine`, `vegOnly`, `maxPrice`, `minRating`, `maxEtaMinutes`, `minSpice`, `maxSpice`, `avoidAllergens`, `limit` |
| `GET /api/restaurants/:id/menu`              | Full menu, with the reason for each dish the user can't have                                                                                |
| `GET /api/cart`, `DELETE /api/cart`          | View or clear the cart                                                                                                                      |
| `POST /api/cart/items`                       | Add `{dishId, quantity?, avoidAllergens?}`                                                                                                  |
| `PUT /api/cart/items/:dishId`                | Set `{quantity}`. Zero removes the dish                                                                                                     |
| `POST /api/orders/preview`                   | Freeze the cart and get a `confirmationId`                                                                                                  |
| `POST /api/orders`                           | Place `{confirmationId, acknowledgeTotal?}`                                                                                                 |
| `GET /api/orders`, `GET /api/orders/:id`     | List or track orders                                                                                                                        |
| `POST /api/orders/:id/cancel`                | Cancel, until cooking starts                                                                                                                |
| `POST /api/tokens`, `DELETE /api/tokens/:id` | Connect or disconnect an app. Website login only                                                                                            |
| `GET /api/profile`, `PUT /api/profile`       | Read or change the profile. Changing it needs a website login                                                                               |

## Delivery ETA and order status

ETA is `prep_minutes + distance_km × 2 + 5`, rounded up. Distance is a straight line from the
restaurant to the user's shared location, or to the city centre if they haven't shared one.

An order is accepted after 1 minute, prepared from 2 minutes, goes out once its prep time has
passed and is delivered at its ETA. The status is worked out from the clock whenever it is read,
so there is no background job to keep running. Set `SIM_SPEED=10` to run ten times faster.

## Status

| Feature                                   | Status                                   |
| ----------------------------------------- | ---------------------------------------- |
| Sign up, log in, profile (M1)             | Done                                     |
| Commerce API and order simulator (M2)     | Done                                     |
| Guardrails in code (M5)                   | Done for the API, website and MCP server |
| `POST /api/eval/token`                    | Done                                     |
| MCP server (M3)                           | Done                                     |
| Genie agent (M4)                          | Not started                              |
| Evals (M6)                                | Not started                              |
| Rate limiting on login and token creation | Not started                              |
