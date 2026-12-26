# Twiggy Genie — Order Food from Any AI Assistant over MCP

A production-ready agentic food ordering platform built for the **India AI Open Round 2** challenge. Twiggy Genie exposes a Streamable HTTP **Model Context Protocol (MCP)** server backed by PostgreSQL + Prisma, deterministic server-side dietary/allergen/confirmation guardrails, a Gemini-powered **Genie** conversational agent, real-time SSE order tracking, and a modern React + Vite + Tailwind CSS JavaScript interface.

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
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Pune","budget":500}'
```

Response (`200 OK`):

```json
{
  "token": "JWT_TOKEN"
}
```

---

## Streamable HTTP MCP Server (`/mcp`)

- **Endpoint:** `POST /mcp`, `GET /mcp`, `DELETE /mcp`
- **Authentication:** `Authorization: Bearer <JWT_TOKEN>` (required on every request; user identity is derived strictly from the verified JWT, never from tool arguments).
- **Session Isolation:** Stateful sessions (`mcp-session-id`) are bound to the originating `userId` (cross-user access returns `403`). Stateless single-request `POST /mcp` calls are also supported.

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

