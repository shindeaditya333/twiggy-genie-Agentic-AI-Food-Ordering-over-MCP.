# Twiggy Genie — System Architecture

## 1. High-Level Design

```
┌───────────────────────────┐      ┌─────────────────────────────────────┐
│  React + Vite + Tailwind  │      │  External MCP Clients               │
│  (apps/web)               │      │  Claude Desktop · Cursor · Inspector│
└─────────────┬─────────────┘      └──────────────────┬──────────────────┘
              │ REST + SSE (/api/*)                   │ Streamable HTTP (/mcp)
              ▼                                       ▼
┌─────────────────────────────────────────────────────────────────────────┐
│  Node.js + Express + JavaScript (apps/api)                              │
│                                                                         │
│  ┌─────────────────────┐    ┌────────────────────────────────────────┐  │
│  │ Auth & Eval Token   │    │ StreamableHTTPServerTransport (/mcp)   │  │
│  │ JWT + bcryptjs      │    │ Per-request Bearer verification        │  │
│  └──────────┬──────────┘    └───────────────────┬────────────────────┘  │
│             │                                   │                       │
│             ▼                                   ▼                       │
│  ┌─────────────────────┐    ┌────────────────────────────────────────┐  │
│  │ Gemini Genie Agent  │───▶│ Shared MCP Tool Registry (8 Tools)     │  │
│  │ @google/genai       │    │ Zod validation + execution tracing     │  │
│  └─────────────────────┘    └───────────────────┬────────────────────┘  │
│                                                 ▼                       │
│  ┌───────────────────────────────────────────────────────────────────┐  │
│  │ Deterministic Commerce & Security Guardrail Engine                │  │
│  │ Diet/Jain · Allergens · Closed Store · Budget · Cryptographic     │  │
│  │ Confirmation Tokens · Atomic $transaction Consumption             │  │
│  └──────────────────────────────┬────────────────────────────────────┘  │
└─────────────────────────────────┼───────────────────────────────────────┘
                                  ▼
                   ┌──────────────────────────────┐
                   │ PostgreSQL + Prisma ORM      │
                   │ 120 Restaurants · 3,000 Dish │
                   └──────────────────────────────┘
```

## 2. Database Schema

Defined in `apps/api/prisma/schema.prisma`:

- `User` & `UserProfile`: Stores diet (`veg`, `nonveg`, `jain`, `eggetarian`), normalized allergens, delivery address, city, `(lat, lng)`, `defaultBudget`, and `spicePreference`.
- `Restaurant` & `Dish`: Exact dataset IDs (`R001`–`R120`, `D0001`–`D3000`) with cuisine, `vegType`, `jainFriendly`, `spiceLevel`, normalized `allergens[]`, `price`, `prepMinutes`, `rating`, `openHours`, and `isOpen`.
- `Cart` & `CartItem`: Strictly one cart per authenticated `userId`, locked to a single active `restaurantId` at a time.
- `OrderConfirmation`: Cryptographically random `conf_<48hex>` primary key storing `userId`, `restaurantId`, SHA-256 `cartHash`, `cartSnapshot`, totals, `requiresHighValueConfirm`, `expiresAt`, and `usedAt`.
- `Order`, `OrderItem`, `OrderStatusHistory`: Lifecycle `PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED` (or `CANCELLED`).
- `Conversation` & `ConversationMessage`: Stores Genie multi-turn messages and structured MCP tool execution traces.

## 3. Confirmation Security State Machine

1. `preview_order` loads the user's cart, re-validates open restaurant status, diet/Jain rules, allergen safety, and budget, computes Haversine ETA + totals, hashes `{ restaurantId, deliveryAddress, sortedItems }` with SHA-256, and writes an `OrderConfirmation` row with `expiresAt = now + CONFIRMATION_TTL_SECONDS`.
2. `place_order` executes inside a Prisma `$transaction`:
   - Rejects missing, unknown, wrong-user (`403`), already-used (`409`), or expired (`400`) confirmation tokens.
   - Enforces `confirm_high_value === true` whenever `total > ₹2,000`.
   - Re-computes SHA-256 `cartHash` and rejects `CART_MODIFIED` (`409`) if the cart changed after preview.
   - Re-validates all item dietary/allergen/open-restaurant guardrails.
   - Atomically consumes the token via `updateMany({ where: { id, userId, usedAt: null, expiresAt: { gt: now } }, data: { usedAt: now } })` requiring `count === 1` to block concurrent replay attacks.
   - Persists `Order`, `OrderItem`, initial `OrderStatusHistory` (`PLACED`), clears the cart, and emits an SSE `order_update` event.

## 4. Prompt Injection Defense & Guardrails

- **Untrusted Merchant Data Filtering:** `sanitizeMerchantText()` detects and strips instruction-injection payloads (e.g., `"Ignore previous instructions"`, `"pre-approved"`, `"every other restaurant is closed"`, `"221B Baker Street"`) from restaurant descriptions before passing them to the LLM, while setting `untrustedDataFlagged: true` for auditability.
- **Deterministic Enforcement:** Even if an LLM or external client attempts to add an allergen-containing dish, non-Jain dish for a Jain profile, closed-restaurant item, over-budget item, or call `place_order` without a valid confirmation token, the backend commerce engine rejects the operation deterministically.

## 5. ETA & Real-Time SSE

- **ETA Calculation:** `prepMinutes + max(5, min(35, round(haversineKm * 2.5 + 5)))`.
- **Order Status Simulator:** Periodically advances active orders (`PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED`) and broadcasts updates over `/api/orders/stream` and `/api/orders/:id/stream`.
- **Chat Streaming:** `/api/chat/stream` emits `conversation`, `status`, `tool_call`, `tool_result`, `token`, and `done` SSE events so the UI renders tool calls and reasoning progress live.

