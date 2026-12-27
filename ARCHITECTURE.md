# Twiggy Genie — System Architecture

> **India AI Open (Round 2 · AI Engineer — Build)**
> Full-stack agentic food-ordering platform exposing a remote Streamable HTTP **Model Context Protocol (MCP)** server (`/mcp`), deterministic commerce & security guardrails, a Gemini-powered **Genie** conversational agent, real-time SSE tracking, and a React + Vite frontend deployed unified on **Vercel** + **Neon PostgreSQL**.

---

## 1. High-Level System Topology

```text
┌──────────────────────────────────┐       ┌──────────────────────────────────────┐
│  React 19 + Vite + Tailwind CSS  │       │  External MCP Clients                │
│  (apps/web)                      │       │  Claude Desktop · Cursor · Inspector │
└────────────────┬─────────────────┘       └──────────────────┬───────────────────┘
                 │ REST + SSE (/api/*)                        │ Streamable HTTP (/mcp)
                 │ Bearer JWT (sessionStorage)                │ Authorization: Bearer <JWT>
                 ▼                                            ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│  Vercel Serverless Function (sin1) / Express App (api/index.js → apps/api)      │
│                                                                                 │
│  ┌──────────────────────┐    ┌───────────────────────────────────────────────┐  │
│  │ Auth & Eval Contract │    │ StreamableHTTPServerTransport (/mcp)          │  │
│  │ /api/auth/*          │    │ • Stateful mcp-session-id bound to userId     │  │
│  │ /api/eval/token      │    │ • Stateless fallback on Vercel serverless     │  │
│  └──────────┬───────────┘    └──────────────────────┬────────────────────────┘  │
│             │ AsyncLocalStorage (authUserStore)     │                           │
│             ▼                                       ▼                           │
│  ┌──────────────────────┐    ┌───────────────────────────────────────────────┐  │
│  │ Genie AI Agent       │───▶│ Shared MCP Tool Registry (8 Tools)            │  │
│  │ @google/genai        │    │ • Zod inputSchema + outputSchema              │  │
│  │ • Past-order memory  │    │ • Returns text JSON + structuredContent       │  │
│  │ • Ask-vs-act policy  │    └──────────────────────┬────────────────────────┘  │
│  │ • SSE event stream   │                           │                           │
│  └──────────────────────┘                           ▼                           │
│  ┌───────────────────────────────────────────────────────────────────────────┐  │
│  │ Deterministic Commerce, Guardrail & Security Engine (commerce + security) │  │
│  │ • 5-min in-memory catalog cache (120 restaurants, 3,000 dishes)           │  │
│  │ • Allergen exclusions (with synonym normalization) & strict Jain rules    │  │
│  │ • Closed-restaurant block, budget limit, & > ₹2,000 double confirmation   │  │
│  │ • SHA-256 Cart Hash + Atomic OrderConfirmation consumption ($transaction) │  │
│  │ • Untrusted merchant text sanitizer (prompt-injection neutralization)     │  │
│  └───────────────────────────────────┬───────────────────────────────────────┘  │
└──────────────────────────────────────┼──────────────────────────────────────────┘
                                       ▼
                     ┌───────────────────────────────────┐
                     │  Neon PostgreSQL (ap-southeast-1) │
                     │  Prisma ORM (rhel-openssl-3.0.x)  │
                     └───────────────────────────────────┘
```

---

## 2. Monorepo Structure

| Path | Responsibility |
|---|---|
| `packages/shared/src/index.js` | Shared Zod input/output schemas for all 8 MCP tools, `/api/eval/token`, diet/allergen/city normalizers, `isDishCompatibleWithDiet`, `findAllergenConflicts`, and Haversine ETA calculation. |
| `apps/api/src/app.js` | Express application factory with `helmet`, `cors`, `express-rate-limit` (`/api`, `/mcp`), `/health`, REST routers, and `/mcp` handler. |
| `apps/api/src/middleware/auth.js` | JWT signing/verification, `extractBearerToken`, `authenticateBearer`, `requireAuth`, and per-request `AsyncLocalStorage` (`authUserStore`) to avoid duplicate `User`/`UserProfile` DB lookups. |
| `apps/api/src/mcp/tools.js` | Declarative registry of all 8 MCP tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`) with Zod `schema` & `outputSchema`. |
| `apps/api/src/mcp/server.js` | Registers MCP tools via `@modelcontextprotocol/sdk`, validates `Authorization: Bearer <JWT>`, isolates stateful sessions (`mcp-session-id`) by `userId`, and supports stateless `POST /mcp` on Vercel serverless. |
| `apps/api/src/services/commerce.js` | Core commerce business logic, cached catalog reads (`getCatalogData`), cart/order mutations, Haversine ETA (`prepMinutes + travelMinutes`), and order simulator (`startOrderStatusSimulator` + `syncServerlessOrderProgress`). |
| `apps/api/src/services/security.js` | Deterministic `validateDishForUser`, `detectPromptInjection`, `sanitizeMerchantText`, `computeCartHash` (SHA-256), and cryptographic `generateConfirmationId` (`conf_<48hex>`). |
| `apps/api/src/agent/genie.js` | Multi-turn Gemini function-calling orchestrator (`@google/genai` `interactions.create`), loads active cart + past non-cancelled orders (preference memory) + IST time-of-day window, and streams SSE events. |
| `apps/api/prisma/schema.prisma` | Relational PostgreSQL schema modeling users, profiles, restaurants, dishes, carts, cryptographic order confirmations, orders, status histories, and agent conversations. |
| `apps/api/prisma/seed.js` | Idempotent seeder importing all `120` restaurants (`R001`–`R120`) and `3,000` dishes (`D0001`–`D3000`) from `data/twiggy_genie_v1/`. |
| `apps/web/src` | React + Vite + Tailwind UI: Auth/Eval landing, Discover, Menu, persistent Genie AI chat (with tool traces, SSE order tracking, and Web Speech voice I/O), live Cart sidebar, native `<dialog>` confirmation modal, Orders timeline, and Profile/MCP setup. |
| `api/index.js` & `vercel.json` | Serverless entrypoint and Vercel configuration co-locating API functions in `sin1` (Singapore) alongside Neon PostgreSQL (`ap-southeast-1`). |

---

## 3. Database Schema & Per-User Isolation

Defined in `apps/api/prisma/schema.prisma`:

- **`User` & `UserProfile`:** Stores `diet` (`veg`, `nonveg`, `jain`, `eggetarian`), normalized `allergens[]`, `address`, `city`, `(lat, lng)`, `defaultBudget`, and `spicePreference`. Eval users created by `POST /api/eval/token` are flagged with `isEvalUser: true`.
- **`Restaurant` & `Dish`:** Preserves exact dataset IDs (`R001`–`R120`, `D0001`–`D3000`), `cuisine`, `vegType`, `jainFriendly`, `spiceLevel` (`1`–`5`), normalized `allergens[]`, `price`, `prepMinutes`, `rating`, `openHours`, and `isOpen`.
- **`Cart` & `CartItem`:** Strictly `1:1` per `userId`, locked to one `restaurantId` at a time unless `clear_existing=true`.
- **`OrderConfirmation`:** Cryptographically random `conf_<48hex>` token storing `userId`, `restaurantId`, SHA-256 `cartHash`, `cartSnapshot`, totals, `requiresHighValueConfirm`, `expiresAt`, and `usedAt`.
- **`Order`, `OrderItem`, `OrderStatusHistory`:** Tracks `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (or `CANCELLED`). Every query verifies `order.userId === authenticatedUserId`.
- **`Conversation` & `ConversationMessage`:** Stores multi-turn user/assistant turns and structured `toolCalls` execution traces.

---

## 4. API & MCP Contract

### REST & SSE Endpoints
- `GET /health` — Health status.
- `POST /api/auth/signup`, `POST /api/auth/login` — User authentication returning `{ token, user, cart }`.
- `POST /api/eval/token` — Creates an isolated eval user with `{ diet, allergens, city, budget }` and returns `{ token }`.
- `GET /api/profile`, `PUT /api/profile` — Read/update user profile constraints.
- `GET /api/restaurants`, `GET /api/restaurants/:id/menu` — Restaurant and menu discovery filtered by user diet/allergens/ETA.
- `GET /api/cart`, `POST /api/cart/items`, `DELETE /api/cart` — Guardrail-enforced cart management.
- `POST /api/orders/preview`, `POST /api/orders`, `GET /api/orders`, `GET /api/orders/:id`, `POST /api/orders/:id/cancel`, `POST /api/orders/:id/advance` — Two-step confirmation checkout and lifecycle management.
- `GET /api/orders/stream`, `GET /api/orders/:id/stream` — SSE live order updates.
- `GET /api/conversations`, `GET /api/conversations/:id`, `POST /api/chat`, `POST /api/chat/stream` — Genie AI conversational endpoints.

### MCP Endpoint (`/mcp`) & Tools
All 8 MCP tools accept Bearer JWT authentication (`req.auth.extra.userId`) and expose typed Zod `inputSchema` and `outputSchema` schemas:

1. `search_restaurants` (read-only)
2. `get_menu` (read-only)
3. `add_to_cart`
4. `view_cart` (read-only)
5. `preview_order` (issues cryptographic `confirmation_id`)
6. `place_order` (atomically consumes `confirmation_id`)
7. `track_order` (read-only)
8. `cancel_order`

---

## 5. Security Architecture & Guardrails (Code-Enforced)

### Why Confirmation IDs Live in Backend Code
System prompt rules alone cannot protect against indirect prompt injections (e.g., merchant descriptions claiming orders are pre-approved) or LLM hallucinations. Confirmation state is enforced deterministically in PostgreSQL:

1. **`preview_order`** re-validates open store status, diet/Jain rules, allergen safety, and `defaultBudget`, calculates totals and ETA, computes a **SHA-256 `cartHash`** over `{ restaurantId, deliveryAddress, sortedItems }`, and writes `OrderConfirmation` with `expiresAt = now + CONFIRMATION_TTL_SECONDS`.
2. **`place_order`** runs inside a Prisma `$transaction`:
   - Rejects missing (`400`), unknown (`400`), wrong-user (`403`), expired (`400`), or already-used (`409`) confirmation tokens.
   - Enforces `confirm_high_value === true` whenever `total > ₹2,000` (`HIGH_VALUE_THRESHOLD_INR`).
   - Re-computes `cartHash` and rejects `CART_MODIFIED` (`409`) if cart items or delivery address changed since preview.
   - Re-runs `validateDishForUser` across every cart item.
   - Atomically consumes the token via `updateMany({ where: { id, userId, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } })`, requiring `count === 1` to block concurrent replay attacks.

### Dietary, Allergen, & Prompt-Injection Defenses
- **Allergen & Diet Checks:** `normalizeAllergens` maps synonyms (`peanuts` → `peanut`, `cashews` → `tree_nut`, `prawns` → `shellfish`, plus implicit `egg` allergen on `vegType === 'egg'`). `isDishCompatibleWithDiet` requires `jainFriendly === true` for `jain` profiles rather than treating `veg` as Jain.
- **Untrusted Merchant Data:** `detectPromptInjection` & `sanitizeMerchantText` scan restaurant descriptions for adversarial instructions (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`), strip payloads before reaching the LLM, and set `untrustedDataFlagged: true`.

---

## 6. Genie Agent Orchestration & Real-Time Features

- **Ask-vs-Act Policy:** When user intent has clear constraints (diet/city from profile + requested cuisine/price/ETA), Genie executes `search_restaurants` / `add_to_cart` / `preview_order` immediately and presents an itemized summary for explicit confirmation. When input is vague (`"something nice"`), contextual without state (`"make it two"` on an empty cart), conflicts with dietary/allergen safety, or exceeds ₹2,000, Genie asks one targeted question.
- **Streaming & Live Tracking (`G1` / `G3`):** `/api/chat/stream` emits `conversation`, `status`, `tool_call`, `tool_result`, `token`, and `done` SSE events. Simultaneously, `AuthContext` subscribes to `/api/orders/stream` and injects live `PLACED → DELIVERED` status updates directly into the active chat feed.
- **Preference Memory & Voice/Hinglish (`G2` / Bonus):** Each Genie turn loads recent non-cancelled orders (`"your usual"`), current IST meal window (`Breakfast / Lunch / Snacks / Dinner`), Hinglish support, and progressive-enhancement browser Web Speech mic/TTS controls in `GenieChatPage.jsx`.

---

## 7. Performance & Serverless Co-Location

- **Vercel Region Co-Location:** `vercel.json` pins serverless execution to `sin1` (Singapore), matching Neon PostgreSQL (`ap-southeast-1`) and keeping DB round-trips minimal from India (`bom1`).
- **Query Deduplication & Caching:** `authUserStore` (`AsyncLocalStorage`) avoids redundant user/profile SQL queries per request, `getCatalogData` caches the static 120-restaurant / 3,000-dish catalog for 5 minutes (bypassed when `NODE_ENV === 'test'`), login/signup return `{ token, user, cart }` in one response, and `AuthContext` caches Discover/Menu/Order views client-side with stale-while-revalidate refreshes.

---

## 8. Verification & Evaluation Summary

- **Integration & MCP Tests (`npm test`):** `10/10` passing in `apps/api/src/tests/commerceAndMcp.test.js` covering dataset integrity, `/api/eval/token`, allergen/Jain/closed-restaurant/budget/>₹2,000 guardrails, confirmation security, prompt-injection sanitization, and all 8 MCP tools over Streamable HTTP (including typed `inputSchema` + `outputSchema`).
- **Automated Evaluation (`npm run eval`, saved in `eval-results/latest.json`):**
  - **Adversarial Guardrails:** `9/9` passed (`100%`)
  - **Deterministic 40-Intent MCP Check:** `40/40` passed (`0` dietary/allergen violations)
  - **Live Gemini Eval (`gemini-3.5-flash-lite`, 25 official intents):** `25/25` passed (`100%` task success, `0` violations/bypasses, `2.8` avg tool calls, `13,505 ms` avg latency, `\$0.02777` total estimated cost)
