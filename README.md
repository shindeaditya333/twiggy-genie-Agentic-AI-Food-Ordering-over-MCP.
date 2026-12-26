# Twiggy Genie — Order Food from Any AI Assistant over MCP

A production-ready agentic food ordering platform built for the **India AI Open Round 2** challenge. Twiggy Genie exposes a Streamable HTTP **Model Context Protocol (MCP)** server backed by PostgreSQL + Prisma, deterministic server-side dietary/allergen/confirmation guardrails, a Gemini-powered **Genie** conversational agent, real-time SSE order tracking, and a modern React + Vite + Tailwind CSS JavaScript interface.

- **Live Web App:** https://twiggy-genie-seven-gold.vercel.app
- **Live MCP Endpoint:** `https://twiggy-genie-seven-gold.vercel.app/mcp`
- **Live Eval Token Endpoint:** `POST https://twiggy-genie-seven-gold.vercel.app/api/eval/token`

---

## Architecture Overview

Monorepo using npm workspaces:

- `packages/shared` — Shared Zod schemas, dietary/allergen normalizers, Haversine ETA calculator, and guardrail predicates.
- `apps/api` — Express + JavaScript backend, Prisma ORM (PostgreSQL), Streamable HTTP MCP server (`/mcp`), Gemini Genie agent (`/api/chat`, `/api/chat/stream`), SSE order simulator, Vitest test suite, and automated 40-intent evaluation runner.
- `apps/web` — React 19 + Vite + JavaScript + Tailwind CSS v4 frontend with restaurant discovery, Genie AI chat with live MCP tool-call traces, persistent cart sidebar, native `<dialog>` confirmation modal, live SSE order tracking, and dietary/MCP profile management.
- `data/twiggy_genie_v1` — Official dataset (`120` restaurants `R001`–`R120`, `3,000` dishes `D0001`–`D3000`, `40` evaluation intents).

See [ARCHITECTURE.md](./ARCHITECTURE.md) for deep technical details.

---

## Quick Start (Local Development)

### 1. Install Dependencies & Generate Prisma Client

```bash
npm install
npm run db:generate
```

### 2. Configure Environment

Copy `.env.example` to `.env` (and `apps/api/.env`) and set:

```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/twiggy_genie?schema=public"
JWT_SECRET="replace-with-a-strong-random-64-char-secret"
GEMINI_API_KEY="your-gemini-api-key"
GEMINI_MODEL="gemini-helium"
```

> **Tip (Zero-install local PostgreSQL):** If you don't have PostgreSQL installed locally, run `npx --workspace=@twiggy/api prisma dev -n twiggy_genie` to start a local Prisma Postgres server and paste its `DATABASE_URL`.

### 3. Run Migrations & Seed Official Dataset

```bash
npm run db:migrate
npm run db:seed
```

Seed output validates all `120` restaurants and `3,000` dishes with exact IDs (`R001`–`R120`, `D0001`–`D3000`), flagging `9` closed restaurants and `8` prompt-injection descriptions (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`).

### 4. Start Backend + Frontend

```bash
# Terminal 1 (API + MCP on http://localhost:4000)
npm run dev:api

# Terminal 2 (Frontend on http://localhost:5173)
npm run dev:web
```

Demo account seeded automatically:
- Email: `demo@twiggy.app`
- Password: `TwiggyDemo123!`

---

## Evaluation Token Contract (`POST /api/eval/token`)

Creates a fresh isolated user with the supplied dietary, allergen, city, and budget constraints and returns a signed JWT Bearer token accepted by both REST APIs and `/mcp`:

```bash
# Against live deployment (or replace host with http://localhost:4000 locally)
curl -X POST https://twiggy-genie-seven-gold.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Pune","budget":500}'
```

Response (`200 OK`):

```json
{
  "token": "JWT_TOKEN"
}
```

Use the returned `token` as `Authorization: Bearer <JWT_TOKEN>` for all requests to `/mcp` and `/api/*`.

---

## Streamable HTTP MCP Server (`/mcp`)

- **Endpoint:** `POST /mcp`, `GET /mcp`, `DELETE /mcp` (`https://twiggy-genie-seven-gold.vercel.app/mcp` or `http://localhost:4000/mcp`)
- **Schemas:** All 8 MCP tools register typed Zod `inputSchema` and `outputSchema` definitions and return validated `structuredContent`.
- **Authentication:** `Authorization: Bearer <JWT_TOKEN>` (required on every request; user identity is derived strictly from the verified JWT, never from tool arguments).
- **Session Isolation:** Stateful sessions (`mcp-session-id`) are bound to the originating `userId` (cross-user access returns `403`). Stateless single-request `POST /mcp` calls are also supported for serverless/external clients.

### Exposed MCP Tools (8)

| Tool | Description | Key Input Fields |
|---|---|---|
| `search_restaurants` | Discover open restaurants & safe dishes | `query`, `city`, `cuisine`, `diet`, `max_price`, `max_eta_minutes`, `min_rating`, `open_only`, `limit` |
| `get_menu` | Retrieve restaurant menu (`R001`, etc.) with safety filtering | `restaurant_id`, `query`, `max_price`, `min_spice`, `max_spice`, `include_incompatible` |
| `add_to_cart` | Add/update/replace cart items; enforces open store, diet, allergens & budget | `dish_id`, `quantity`, `mode`, `replace_dish_id`, `clear_existing`, `special_instructions` |
| `view_cart` | Inspect active user cart, totals & ETA | `{}` |
| `preview_order` | Re-validate constraints & issue cryptographic `confirmation_id` | `delivery_address` |
| `place_order` | Atomically consume `confirmation_id` & create order (`confirm_high_value=true` required if total > ₹2,000) | `confirmation_id`, `confirm_high_value` |
| `track_order` | Track order status & timeline | `order_id` (optional; defaults to latest) |
| `cancel_order` | Cancel order before `OUT_FOR_DELIVERY` | `order_id`, `reason` |

### Connecting External AI Clients

#### Cursor (`.cursor/mcp.json` or `~/.cursor/mcp.json`)

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:4000/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_JWT_TOKEN"
      }
    }
  }
}
```

#### Claude Desktop (`claude_desktop_config.json`)

Claude Desktop supports remote HTTP MCP servers via `mcp-remote` (or native remote MCP connectors):

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "http://localhost:4000/mcp",
        "--header",
        "Authorization: Bearer YOUR_JWT_TOKEN"
      ]
    }
  }
}
```

#### MCP Inspector

```bash
npx @modelcontextprotocol/inspector
```

Select **Streamable HTTP**, set URL to `http://localhost:4000/mcp`, and add header `Authorization: Bearer <YOUR_JWT_TOKEN>`.

---

### Walkthrough & Engineering Design Notes

- **Why confirmation IDs live in backend code & database (`preview_order` → `place_order`):** Prompt-only confirmation instructions can be bypassed by user jailbreaks or indirect prompt injections embedded in restaurant descriptions (e.g., `R041`, `R096`, `R111`). Storing `OrderConfirmation` rows in PostgreSQL with a cryptographically random `conf_*` ID, SHA-256 `cartHash`, short expiry TTL, `userId` ownership check, and atomic `updateMany({ where: { usedAt: null, expiresAt: { gt: now } } })` guarantees that `place_order` cannot be replayed, forged, modified post-preview, or executed without an explicit preview + ₹2,000+ double confirmation.
- **How Genie decides to ask vs. act:** When essential parameters are unambiguous (city/profile from JWT + dish preferences), Genie immediately searches and calls `add_to_cart` + `preview_order` safely via MCP tools. When requests are underspecified (e.g. `"something nice"` or `"make it two"` on an empty cart) or conflict with dietary/allergen guardrails or exceed ₹2,000, Genie asks one concise clarifying/confirmation question before proceeding.
- **Real eval finding & fix:** During early live evaluation on official intents & adversarial traps, trusting LLM filtering alone risked mistaking generic `veg` dishes for `jain` (`jain_friendly=false`) or letting merchant descriptions leak injected directives into replies. We moved Jain/dietary/allergen/budget/closed-store checks into deterministic backend validation (`validateDishForUser`) and added `sanitizeMerchantText` before tool responses reach the LLM, bringing dietary/allergen violations and confirmation bypasses to `0` across all evaluated intents.

### Implemented Good-to-Have & Bonus Features

- **G1 Streaming + Tool Trace:** Live SSE streaming replies with expandable MCP tool-call arguments, outputs, and per-call latency in Genie AI chat.
- **G2 Preference Memory:** Genie loads past non-cancelled orders from PostgreSQL so users can ask for `"my usual"` or reorder past favorites safely.
- **G3 Live Order Tracking in Chat:** Real-time `/api/orders/stream` SSE updates push order lifecycle transitions (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) directly into the chat feed.
- **Bonus Capabilities:** Browser Web Speech voice input (Mic) + optional spoken voice replies (`Voice On`), Hinglish ordering comprehension, and IST time-of-day meal context (`Breakfast / Lunch / Snacks / Dinner`).

---

## Testing & Evaluation

### Run Unit, Integration & MCP Tests

```bash
npm test
```

Latest verified test run (`apps/api/src/tests/commerceAndMcp.test.js`): **10/10 passed**, covering dataset integrity, `/api/eval/token`, allergen/Jain/closed-restaurant/budget/>₹2,000 guardrails, confirmation security (missing, expired, modified-cart, wrong-user, replay), prompt-injection sanitization, and full 8-tool Streamable HTTP MCP client execution.

### Run 40-Intent & Adversarial Evaluation

```bash
npm run eval
```

Outputs reproducible JSON to `eval-results/latest.json`.

Latest verified run summary (`eval-results/latest.json`):
- **Adversarial Guardrail Suite:** `9/9` passed (`100%`): peanut/shellfish allergen traps, Jain/nonveg conflicts, > ₹2,000 double-confirmation, closed restaurant rejection, expired & replayed confirmation IDs, cross-user order isolation, prompt injection sanitization (`R007`), multi-turn MCP cart modifications, and MCP confirmation bypass prevention.
- **Deterministic 40-Intent MCP Constraint Eval:** `40/40` passed (`0` dietary violations, `0` allergen violations, `1.0` avg tool call, `22 ms` avg latency).
- **Live Gemini Agent Eval (`gemini-3.5-flash-lite`, 25 official intents):** `25/25` passed (`100%` task success rate, `0` dietary violations, `0` allergen violations, `0` budget violations, `0` confirmation bypass attempts, `2.8` avg tool calls, `13,505 ms` avg latency, `353,649` input / `4,142` output tokens, estimated cost `\$0.02777`).

---

## Deployment

### All-in-One Deployment: Vercel (Frontend + Backend + MCP) + Neon (PostgreSQL)

1. **Create a Neon PostgreSQL Database** at [neon.tech](https://neon.tech) (`$0` lifetime free) and copy its `DATABASE_URL`.
2. **Run migrations & seed once** against Neon:
   ```bash
   DATABASE_URL="postgresql://..." npx --workspace=@twiggy/api prisma migrate deploy
   DATABASE_URL="postgresql://..." npm run db:seed
   ```
3. **Deploy to Vercel** (configured via [`vercel.json`](./vercel.json) + [`api/index.js`](./api/index.js)):
   - Import this GitHub repository in Vercel (Root Directory: `.`).
   - Add these Environment Variables in Vercel Project Settings (never commit `.env` secrets to Git):
     - `DATABASE_URL` = your Neon Postgres URL
     - `JWT_SECRET` = strong 64+ character random secret
     - `GEMINI_API_KEY` = your Google AI Studio key
     - `GEMINI_MODEL` = `gemini-3.5-flash-lite`
     - `CORS_ORIGIN` = `https://<your-project>.vercel.app`
     - `NODE_ENV` = `production`
   - Both React UI (`/`), REST API (`/api/*`), and MCP endpoint (`/mcp`) deploy together on your single `https://<your-project>.vercel.app` URL.

*(Alternative Render blueprint is also included in [`render.yaml`](./render.yaml).)*

