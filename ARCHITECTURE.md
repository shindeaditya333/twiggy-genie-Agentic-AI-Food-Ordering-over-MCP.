# Twiggy Genie — Architecture

Twiggy Genie is a full-stack agentic food-ordering platform built on **React + Vite + Tailwind**, **Node.js + Express**, **PostgreSQL (Neon) + Prisma**, the official **MCP SDK** (`/mcp`), and the **Gemini API**.

## 1. System Overview

```text
  External AI Clients (Claude / Cursor)        Twiggy Web App (React + Vite)
                 │                                          │
       POST /mcp │ (Bearer JWT)                   REST/SSE  │ (/api/*)
                 ▼                                          ▼
┌───────────────────────────────────────────────────────────────────────────┐
│  Express API (api/index.js → apps/api, hosted in Vercel sin1)             │
│                                                                           │
│  Auth & Eval (/api/eval/token) ─▶ AsyncLocalStorage user/profile context  │
│  Genie Agent (@google/genai)   ─▶ 8 Shared MCP Tools (Zod input/output)   │
│                                           │                               │
│                                           ▼                               │
│  Deterministic Commerce & Security Guardrail Engine                       │
│  (Allergens · Diet/Jain · Closed Store · Budget · SHA-256 Confirmation)   │
└───────────────────────────────────────────┬───────────────────────────────┘
                                            ▼
                     Neon PostgreSQL (ap-southeast-1 · Prisma)
```

## 2. Core Components

- **`packages/shared`:** Zod schemas (including typed MCP tool `inputSchema` & `outputSchema`), diet/allergen/city normalizers, and Haversine ETA calculation (`prepMinutes + travelMinutes`).
- **`apps/api`:**
  - **Auth & Eval (`routes/auth.js`, `middleware/auth.js`):** JWT + `bcryptjs` auth, user profiles (`veg`, `nonveg`, `jain`, `eggetarian`, allergens, city, budget), and `POST /api/eval/token`.
  - **MCP Server (`mcp/server.js`, `mcp/tools.js`):** Remote Streamable HTTP endpoint at `/mcp` exposing `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, and `cancel_order` with per-user session isolation and serverless stateless fallback.
  - **Commerce & Security (`services/commerce.js`, `services/security.js`):** Enforces all guardrails deterministically in code, caches the static 120-restaurant / 3,000-dish catalog, sanitizes prompt injections (`R007`, `R023`, `R041`, etc.), and runs the `PLACED → DELIVERED` order simulator.
  - **Genie Agent (`agent/genie.js`):** Multi-turn Gemini function calling with past-order memory, clarifying questions, SSE streaming (`/api/chat/stream`), Hinglish support, and IST meal context.
- **`apps/web`:** React SPA with restaurant discovery, Genie AI chat (live tool trace, SSE order updates, Web Speech voice I/O), persistent cart sidebar, `<dialog>` order preview modal, live SSE order tracking, and profile/MCP config page.

## 3. Confirmation & Security Flow

Prompt rules are never trusted alone for transactions or safety:

1. **`preview_order`:** Re-validates open restaurant, diet/Jain (`jainFriendly === true`), allergens, and budget; hashes `{ restaurantId, deliveryAddress, sortedItems }` with **SHA-256**; stores an `OrderConfirmation` (`conf_*`) with a short expiry TTL.
2. **`place_order`:** Inside a Prisma `$transaction`, rejects missing, wrong-user (`403`), expired, modified-cart (`409`), or >₹2,000 unconfirmed (`confirm_high_value !== true`) requests, then atomically marks `usedAt` (`updateMany` where `usedAt: null`) to prevent replay/duplicate orders.

## 4. Database, Deployment & Verification

- **Database (`prisma/schema.prisma`):** Models `User`, `UserProfile`, `Restaurant` (`R001`–`R120`), `Dish` (`D0001`–`D3000`), `Cart`, `CartItem`, `OrderConfirmation`, `Order`, `OrderItem`, `OrderStatusHistory`, `Conversation`, and `ConversationMessage`.
- **Deployment:** Unified frontend + serverless API (`/api/*`, `/mcp`) on **Vercel** (`sin1` Singapore) co-located with **Neon PostgreSQL** (`ap-southeast-1`).
- **Verification:** `10/10` Vitest tests (`npm test`), `9/9` adversarial guardrail tests, `40/40` deterministic MCP checks, and `25/25` live Gemini intent evals (`eval-results/latest.json`).
