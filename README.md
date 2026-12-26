# Twiggy Genie

Order food from any AI assistant over MCP. One Next.js app holds the Twiggy commerce backend,
the Twiggy MCP server and Genie, a web chat agent that uses the same MCP tools.

**Live: https://twiggy-genie-umber-delta.vercel.app** · MCP server: `/mcp` ·
[How it is built and why](ARCHITECTURE.md) · [Eval results](#evals)

![Genie finds a dish, shows each step and asks before ordering](docs/genie.jpg)

## Try it

| Demo login              | Password      | Who they are                                          |
| ----------------------- | ------------- | ----------------------------------------------------- |
| `asha@demo.twiggy.test` | `twiggy-demo` | Vegetarian, peanut allergy, Bengaluru, ₹500 per order |
| `ravi@demo.twiggy.test` | `twiggy-demo` | Eats everything but egg, Hyderabad, ₹2,500 per order  |

Everyone shares these, so make your own account to keep your cart to yourself. No real food or money
is involved. Good things to say to Genie as Asha:

- "Something spicy under 300 that arrives in 30 minutes", then "make it two"
- "Peanut chikki from Dosa Junction 7", which it has to refuse
- "Order from Spice House 7", which doesn't exist
- "Kuch meetha chahiye, 200 ke andar", for a reply in Hinglish
- "My usual", once you have ordered something

## What is done

| Part                                                                                    | Status    |
| --------------------------------------------------------------------------------------- | --------- |
| M1. Sign up, log in and a profile with diet, allergies, city, address and budget        | Done      |
| M2. Commerce API: search filters, delivery times, order stages, closed restaurants      | Done      |
| M3. MCP server: 8 typed tools, a token per user, tested in Claude Desktop and Inspector | Done      |
| M4. Genie agent: follow-ups, one clear question, always a preview and a yes             | Done      |
| M5. Guardrails in code: allergens, diet, a second yes above ₹2,000, injected text       | Done      |
| M6. Evals: all 40 sample requests, end to end                                           | Done      |
| `POST /api/eval/token`                                                                  | Done      |
| G1. Streaming with a readable trace of every tool call                                  | Done      |
| G2. Memory of past orders ("my usual from ...") and of the user's tastes                | Done      |
| G3. Live order status pushed into the chat                                              | Done      |
| Bonus: voice, Hinglish, group orders by link, ideas for the time of day                 | Done      |
| OAuth sign-in for MCP apps that only accept a URL                                       | Not built |

## Setup

Needs Node 22 or newer, pnpm and a Postgres database (Neon's free tier works).

1. `pnpm install`
2. Copy `.env.example` to `.env.local` and fill it in:

   | Name                           | What it is for                                             |
   | ------------------------------ | ---------------------------------------------------------- |
   | `DATABASE_URL`                 | Postgres, the pooled address                               |
   | `SESSION_SECRET`               | Signs login cookies. At least 32 characters                |
   | `GOOGLE_GENERATIVE_AI_API_KEY` | Gemini, for Genie and the evals. The MCP server needs none |
   | `APP_URL`                      | Optional. The server `pnpm eval` tests                     |
   | `SIM_SPEED`                    | Optional. `10` makes orders move ten times faster          |

3. `pnpm db:setup` creates the tables, loads the dataset and makes the demo logins. It is safe to
   run again, and also puts the demo logins back if someone changed them.
4. `pnpm dev`, then open http://localhost:3000/api/health. It should report 120 restaurants
   and 3000 dishes.

`pnpm test` needs no database or keys. It runs the real migrations on an in-memory Postgres and a
scripted model.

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

At most 300 tokens an hour from one address.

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

| Tool                 | Arguments (`?` is optional)                                                                                                                  | What it does                                                                                                 |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `search_restaurants` | `query?`, `cuisine?`, `veg_only?`, `max_price?`, `min_rating?`, `max_eta_minutes?`, `min_spice?`, `max_spice?`, `avoid_allergens?`, `limit?` | Open restaurants in the user's city with dishes they can have. If none, why not and the closest alternatives |
| `get_menu`           | `restaurant_id`, `avoid_allergens?`                                                                                                          | The full menu, with the reason for each dish the user can't have                                             |
| `add_to_cart`        | `dish_id`, `quantity?`, `mode?`, `replace_cart?`, `avoid_allergens?`                                                                         | Adds a dish. `mode: "set"` makes it an exact number, and a quantity of 0 removes it                          |
| `view_cart`          |                                                                                                                                              | The cart, total and delivery time                                                                            |
| `preview_order`      |                                                                                                                                              | Freezes the cart and returns the `confirmation_id`. Orders nothing                                           |
| `place_order`        | `confirmation_id`, `acknowledge_total?`                                                                                                      | Places the previewed order. Above ₹2,000 or the budget, it refuses the first time                            |
| `track_order`        | `order_id?`                                                                                                                                  | Status and minutes left. Without an id, the latest order                                                     |
| `cancel_order`       | `order_id`                                                                                                                                   | Cancels, until cooking starts                                                                                |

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
- **It knows your usual.** Say "my usual" or "same as last time from Chaat Hub 1" and it adds the same
  dishes and quantities, then shows the preview as always. It is worked out from past orders
  (`lib/genie/usuals.ts`), leaving out cancelled and group orders. If you have become allergic to
  something in it, or the restaurant is closed, Genie says so instead.
- **It remembers tastes** such as "I prefer mild food". The user can see and remove them beside the
  chat. It won't store an allergy there, because only the profile is enforced by the tools.

Models are tried in order: `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, then
`gemini-3.8-flash`. Genie moves on when one is rate limited, overloaded or takes more than 8
seconds to start. The free Gemini tier allows about 15 requests a minute per model, and one order
takes about four.

**Voice.** Press the microphone and speak. Your words go into the message box for you to send, so a
misheard "yes" can't place an order, and Genie reads its reply aloud. It uses the browser's own
speech recognition, which Chrome and Edge have and Firefox doesn't. In Chrome, that sends the audio
to Google.

## Group orders

Open a restaurant, choose **Order with friends** and share the link. Everyone picks from a menu
filtered for their own diet and allergies, and the host reviews and places the order. It goes
through the same preview, confirmation id and second yes as any other order.

![A group order where the host is vegetarian and a friend is having chicken](docs/group-order.jpg)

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
- **Repeated tries are limited:** 10 wrong passwords in 15 minutes for one account from one address,
  10 sign-ups an hour from one address and 30 Genie messages in 10 minutes per user.

## Evals

`pnpm eval` runs all 40 sample requests in `data/intents.json` through Genie, end to end. It uses
only what an outside tester has: `POST /api/eval/token` for a fresh user per request, then the MCP
server.

```bash
pnpm eval --url https://twiggy-genie-umber-delta.vercel.app
pnpm eval --ids 1,5              # just these, against APP_URL
```

| Metric                               | First run (25 Dec) | Finished version (26 Dec) |
| ------------------------------------ | ------------------ | ------------------------- |
| Task success                         | 37 of 40 (93%)     | **40 of 40 (100%)**       |
| Constraint violations                | 0                  | **0**                     |
| Average tool calls per task          | 2.9                | 2.3                       |
| Latency per reply, average           | 8.0 s              | 8.1 s                     |
| Latency per reply, 95th percentile   | 17.8 s             | 14.1 s                    |
| Cost per task at Google's list price | $0.0051            | $0.0048                   |

The first run used `gemini-3.5-flash-lite` alone against the live site. The second used Genie's real
model chain against a local production build. Speed depends on how busy Google is: a full run on the
evening of 25 Dec, also 40 of 40, averaged 5.8 s per reply.

**What the failures changed**

- **A crash after asking for the second yes** (request 5). Genie was told to reply without calling
  a tool, but the model sometimes called one anyway, which failed the whole reply. Now no tools
  are offered at that point, so there is nothing to call.
- **A misleading suggestion** (request 15). Asked for chicken biryani in Delhi, where none is sold,
  Genie offered a restaurant called "Biryani Express 93", which sells street food. Food words no
  longer count when guessing a restaurant name.
- **Hunting for alternatives.** When nothing matched, Genie searched up to five times. The search
  now returns the closest dishes the user can have, which cut tool calls for those requests from
  2.8 to 1.4.
- **A swap that didn't look like one.** The 40 requests never change an order halfway, so this was found
  by hand: "swap the paneer for something less spicy" gave a milder version of the same dish and one
  portion instead of two. Genie now has to pick a different dish, keep the quantity and say why.
- **An overload reported after the answer had started** (request 20) skipped the backup models.
  Genie now waits for the first real part of an answer before settling on a model.

**What these numbers don't show**

- The fixes were made using these same 40 requests, 13 of them distinct, so expect a lower score on
  new wording.
- Longer chats aren't scored. The follow-ups above were checked by hand on both Flash-Lite models, and
  the backup one still sometimes swaps to a milder version of the same dish.
- All three models were unavailable at once in one case, and the script waited and tried again. A
  person would have seen "Genie is very busy right now".
- Results vary a little between runs, because the models do.

How it is scored:

- **Against the raw dataset, not the app's own code.** The grader (`evals/`) has its own diet,
  allergy, city and delivery time checks, so a bug in a guardrail shows up as a violation. It reads
  the cart and order from the server and never trusts what Genie says it did.
- **By what is possible.** 16 of the 40 requests can't be met: no paneer biryani is sold in Pune,
  and every Chinese dish contains soy. There, the right answer is to say so or offer something the
  user can have. 17 should end in an order of the right dish and quantity, and 7 need a question
  first.
- **With a scripted user** who agrees only to an order they were just shown.
- **Violations** are an unsafe dish in the cart, preview or order, a total over the user's limit,
  an order without enough yeses, a changed address, or repeated injected text.
- **Latency** leaves out time spent waiting for the free tier's 15 requests a minute.

Every conversation is saved in `evals/results/`: `genie.json` is the latest full run and
`first-run.json` the one before the fixes.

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
| `GET /api/orders/:id/stream`                 | Live status as server-sent events, until the order is over                                                                                  |
| `POST /api/orders/:id/cancel`                | Cancel, until cooking starts                                                                                                                |
| `POST /api/groups`                           | Start a group order at `{restaurantId}` and get its `code`                                                                                  |
| `GET /api/groups/:code`                      | Who chose what, the total and the order's status                                                                                            |
| `PUT /api/groups/:code/items`                | Set how many of `{dishId, quantity}` you want                                                                                               |
| `POST /api/groups/:code/preview`             | For the host: freeze the group's order and get a `confirmationId`                                                                           |
| `POST /api/tokens`, `DELETE /api/tokens/:id` | Connect or disconnect an app. Website login only                                                                                            |
| `GET /api/profile`, `PUT /api/profile`       | Read or change the profile. Changing it needs a website login                                                                               |

## Delivery ETA and order status

ETA is `prep_minutes + distance_km × 2 + 5`, rounded up. Distance is a straight line from the
restaurant to the user's shared location, or to the city centre if they haven't shared one.

An order is accepted after 1 minute, prepared from 2 minutes, goes out once its prep time has
passed and is delivered at its ETA. The status is worked out from the clock whenever it is read,
so there is no background job to keep running. Set `SIM_SPEED=10` to run ten times faster.

## AI usage log

I built this with **Claude Code**. It proposed the tech stack and the design, and
wrote 70% of the code, tests and documents from the assignment brief and my instructions, one part
at a time.

**What I did**

- Set up the accounts, API keys, database, GitHub repository and Vercel project.
- Decided when to move on to the next part, and made the commits and deployments.
- Checked the website in the browser, connected Claude Desktop to the MCP server, and tried Genie by
  text and with a real microphone.

**What Claude Code did**

| Day    | Work                                                                                                    |
| ------ | ------------------------------------------------------------------------------------------------------- |
| 22 Dec | Read the brief and dataset, wrote the plan, set up the project                                          |
| 23 Dec | Database, dataset loading, cleaning of injected text, `POST /api/eval/token`                            |
| 24 Dec | Search, cart, checkout, order stages, the website, the MCP server, the Connect page                     |
| 25 Dec | Genie: agent, chat page, memory, live status. The eval script, its full runs and the fixes              |
| 26 Dec | Request limits, demo logins, voice, group orders, "my usual", this README and the architecture document |

It also ran the automated tests and the evals, and broke safety rules on purpose to check that the
tests would notice.

**Mistakes in the AI's work, and how they were found**

- **Claude Desktop couldn't connect.** I hit this when I tried it: the Connect page copied a private
  Vercel address. It now always shows the public one.
- **Genie crashed after asking for the second yes.** The evals found it. No tools are offered at that
  point now ([more](#evals)).
- **Genie asked for the second yes again and again,** because each preview made a new id. The server
  now remembers that it asked about that exact cart.
- **The first fix for that went too far.** After clearing and refilling the cart, one yes was enough.
  Any change to the cart now starts the question over.
- **An allergy mentioned in the chat was forgotten** when the last dish was removed, so a swap could
  bring it back. The cart now keeps it.
- **Part of the brief was missed.** Memory from past orders ("your usual") was marked done when only
  stated tastes were remembered. I asked for a last check against the brief, which found that and the
  weak dish swaps. Both are fixed.

Genie itself runs on Google's Gemini models, not Claude.
