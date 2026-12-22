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

## Delivery ETA

`prep_minutes + distance_km × 2 + 5`, rounded up. Distance is a straight line from the restaurant
to the user's address, or to the city centre if we have no exact address.

## Status

| Feature | Status |
|---|---|
| Schema, dataset seed, description sanitising | Done |
| `POST /api/eval/token` | Done |
| Diet and allergen rules | Written and tested, not yet used by a cart |
| Sign up, log in, profile (M1) | Not started |
| Commerce API and order simulator (M2) | Not started |
| MCP server (M3) | Not started |
| Genie agent (M4) | Not started |
| Evals (M6) | Not started |
