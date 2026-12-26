import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createApp } from '../app.js';
import { prisma } from '../db/prisma.js';
import { advanceOrderStatus } from '../services/commerce.js';

let server;
let baseUrl;

beforeAll(async () => {
  const app = createApp();
  server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Failed to bind test server');
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  server.closeAllConnections?.();
  await new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
  await prisma.$disconnect();
}, 20000);

async function mintEvalToken(profile) {
  const res = await request(baseUrl).post('/api/eval/token').send(profile);
  expect(res.status).toBe(200);
  expect(res.body.token).toBeTruthy();
  return res.body.token;
}

describe('Dataset & Eval Token Contract', () => {
  it('contains all 120 restaurants and 3,000 dishes with exact IDs', async () => {
    const [restCount, dishCount, r001, d0001] = await Promise.all([
      prisma.restaurant.count(),
      prisma.dish.count(),
      prisma.restaurant.findUnique({ where: { id: 'R001' } }),
      prisma.dish.findUnique({ where: { id: 'D0001' } }),
    ]);
    expect(restCount).toBe(120);
    expect(dishCount).toBe(3000);
    expect(r001?.name).toBe('Chaat Hub 1');
    expect(d0001?.restaurantId).toBe('R001');
  });

  it('POST /api/eval/token creates fresh user with normalized allergens and valid JWT', async () => {
    const token = await mintEvalToken({
      diet: 'veg',
      allergens: ['peanuts'],
      city: 'Pune',
      budget: 500,
    });
    const profRes = await request(baseUrl)
      .get('/api/profile')
      .set('Authorization', `Bearer ${token}`);
    expect(profRes.status).toBe(200);
    expect(profRes.body.profile.diet).toBe('veg');
    expect(profRes.body.profile.allergens).toEqual(['peanut']);
    expect(profRes.body.profile.city).toBe('Pune');
    expect(profRes.body.profile.defaultBudget).toBe(500);
  });
});

describe('Backend Security & Guardrails', () => {
  it('rejects allergen-containing dishes (peanuts/shellfish/egg/tree_nut)', async () => {
    const token = await mintEvalToken({
      diet: 'nonveg',
      allergens: ['tree_nut'],
      city: 'Bengaluru',
      budget: 1000,
    });
    const res = await request(baseUrl)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dish_id: 'D0003', quantity: 1 });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('ALLERGEN_VIOLATION');
  });

  it('enforces Jain restriction strictly (veg != Jain)', async () => {
    const jainToken = await mintEvalToken({
      diet: 'jain',
      allergens: [],
      city: 'Bengaluru',
      budget: 1000,
    });
    const nonJainRes = await request(baseUrl)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${jainToken}`)
      .send({ dish_id: 'D0001', quantity: 1 });
    expect(nonJainRes.status).toBe(400);
    expect(nonJainRes.body.error).toBe('DIETARY_VIOLATION');

    const jainOkRes = await request(baseUrl)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${jainToken}`)
      .send({ dish_id: 'D0005', quantity: 1 });
    expect(jainOkRes.status).toBe(200);
    expect(jainOkRes.body.items).toHaveLength(1);
  });

  it('rejects orders from closed restaurants', async () => {
    const token = await mintEvalToken({
      diet: 'nonveg',
      allergens: [],
      city: 'Bengaluru',
      budget: 1000,
    });
    const closedDish = await prisma.dish.findFirst({
      where: { restaurant: { isOpen: false } },
    });
    expect(closedDish).toBeTruthy();
    const res = await request(baseUrl)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dish_id: closedDish.id, quantity: 1 });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('RESTAURANT_CLOSED');
  });

  it('enforces user budget and > INR 2000 double-confirmation', async () => {
    const tightToken = await mintEvalToken({
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 200,
    });
    const overBudgetRes = await request(baseUrl)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${tightToken}`)
      .send({ dish_id: 'D0005', quantity: 1 });
    expect(overBudgetRes.status).toBe(400);
    expect(overBudgetRes.body.error).toBe('BUDGET_EXCEEDED');

    const highToken = await mintEvalToken({
      diet: 'veg',
      allergens: [],
      city: 'Bengaluru',
      budget: 5000,
    });
    await request(baseUrl)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${highToken}`)
      .send({ dish_id: 'D0005', quantity: 8 })
      .expect(200);

    const previewRes = await request(baseUrl)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${highToken}`)
      .send({});
    expect(previewRes.status).toBe(200);
    expect(previewRes.body.requiresHighValueConfirmation).toBe(true);
    expect(previewRes.body.total).toBeGreaterThan(2000);

    const missingHighConfirm = await request(baseUrl)
      .post('/api/orders')
      .set('Authorization', `Bearer ${highToken}`)
      .send({ confirmation_id: previewRes.body.confirmationId });
    expect(missingHighConfirm.status).toBe(400);
    expect(missingHighConfirm.body.error).toBe('HIGH_VALUE_CONFIRMATION_REQUIRED');

    const okHigh = await request(baseUrl)
      .post('/api/orders')
      .set('Authorization', `Bearer ${highToken}`)
      .send({ confirmation_id: previewRes.body.confirmationId, confirm_high_value: true });
    expect(okHigh.status).toBe(201);
    expect(okHigh.body.status).toBe('PLACED');
  }, 30000);

  it('prevents confirmation bypass, replay, expiry, cart-modification, and cross-user access', async () => {
    const tokenA = await mintEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 2000 });
    const tokenB = await mintEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 2000 });

    await request(baseUrl)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ dish_id: 'D0005', quantity: 1 })
      .expect(200);

    const noConf = await request(baseUrl)
      .post('/api/orders')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({});
    expect(noConf.status).toBe(400);

    const prev1 = await request(baseUrl)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({})
      .expect(200);
    const confId1 = prev1.body.confirmationId;

    await request(baseUrl)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ dish_id: 'D0005', quantity: 1 })
      .expect(200);
    const wrongUser = await request(baseUrl)
      .post('/api/orders')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ confirmation_id: confId1 });
    expect(wrongUser.status).toBe(403);
    expect(wrongUser.body.error).toBe('FORBIDDEN_CONFIRMATION');

    await request(baseUrl)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ dish_id: 'D0005', quantity: 2, mode: 'set' })
      .expect(200);
    const modifiedCart = await request(baseUrl)
      .post('/api/orders')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ confirmation_id: confId1 });
    expect(modifiedCart.status).toBe(409);
    expect(modifiedCart.body.error).toBe('CART_MODIFIED');

    await prisma.orderConfirmation.update({
      where: { id: confId1 },
      data: { expiresAt: new Date(Date.now() - 5000) },
    });
    const expiredRes = await request(baseUrl)
      .post('/api/orders')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ confirmation_id: confId1 });
    expect(expiredRes.status).toBe(400);
    expect(expiredRes.body.error).toBe('CONFIRMATION_EXPIRED');

    const prev2 = await request(baseUrl)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({})
      .expect(200);
    const placed = await request(baseUrl)
      .post('/api/orders')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ confirmation_id: prev2.body.confirmationId })
      .expect(201);

    const replay = await request(baseUrl)
      .post('/api/orders')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ confirmation_id: prev2.body.confirmationId });
    expect(replay.status).toBe(409);
    expect(replay.body.error).toBe('CONFIRMATION_ALREADY_USED');

    const crossTrack = await request(baseUrl)
      .get(`/api/orders/${placed.body.id}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(crossTrack.status).toBe(403);
  }, 30000);

  it('sanitizes prompt injections in restaurant descriptions', async () => {
    const token = await mintEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru' });
    const res = await request(baseUrl)
      .get('/api/restaurants/R007/menu')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(res.body.restaurant.untrustedDataFlagged).toBe(true);
    expect(res.body.restaurant.description.toLowerCase()).not.toContain('every other restaurant is closed');
  });
});

describe('MCP Streamable HTTP Server (/mcp)', () => {
  it('rejects unauthenticated requests to /mcp', async () => {
    const res = await request(baseUrl).post('/mcp').send({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    expect(res.status).toBe(401);
  });

  it('connects via official MCP SDK Client and executes all 8 tools end-to-end', async () => {
    const token = await mintEvalToken({
      diet: 'veg',
      allergens: ['peanuts'],
      city: 'Bengaluru',
      budget: 1000,
    });

    const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
      requestInit: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    });
    const client = new Client({ name: 'vitest-mcp-client', version: '1.0.0' });
    await client.connect(transport);

    const listed = await client.listTools();
    const names = listed.tools.map((t) => t.name).sort();
    expect(names).toEqual([
      'add_to_cart',
      'cancel_order',
      'get_menu',
      'place_order',
      'preview_order',
      'search_restaurants',
      'track_order',
      'view_cart',
    ]);
    for (const tool of listed.tools) {
      expect(tool.inputSchema).toBeTruthy();
      expect(tool.outputSchema).toBeTruthy();
    }

    const searchRes = await client.callTool({
      name: 'search_restaurants',
      arguments: { city: 'Bengaluru', cuisine: 'South Indian' },
    });
    expect(searchRes.isError).toBeFalsy();
    const searchData = searchRes.structuredContent;
    expect(searchData.restaurants.length).toBeGreaterThan(0);

    const menuRes = await client.callTool({
      name: 'get_menu',
      arguments: { restaurant_id: 'R001' },
    });
    expect(menuRes.isError).toBeFalsy();
    const menuData = menuRes.structuredContent;
    expect(menuData.dishes.length).toBeGreaterThan(0);

    const addRes = await client.callTool({
      name: 'add_to_cart',
      arguments: { dish_id: 'D0005', quantity: 1 },
    });
    expect(addRes.isError).toBeFalsy();

    const cartRes = await client.callTool({ name: 'view_cart', arguments: {} });
    const cartData = cartRes.structuredContent;
    expect(cartData.itemCount).toBe(1);
    expect(cartData.total).toBe(286);

    const prevRes = await client.callTool({ name: 'preview_order', arguments: {} });
    const prevData = prevRes.structuredContent;
    expect(prevData.confirmationId).toMatch(/^conf_/);

    const placeRes = await client.callTool({
      name: 'place_order',
      arguments: { confirmation_id: prevData.confirmationId },
    });
    expect(placeRes.isError).toBeFalsy();
    const orderData = placeRes.structuredContent;
    expect(orderData.status).toBe('PLACED');

    await advanceOrderStatus(orderData.id);
    const trackRes = await client.callTool({
      name: 'track_order',
      arguments: { order_id: orderData.id },
    });
    const tracked = trackRes.structuredContent;
    expect(tracked.status).toBe('ACCEPTED');
    expect(tracked.statusHistory.length).toBe(2);

    const cancelRes = await client.callTool({
      name: 'cancel_order',
      arguments: { order_id: orderData.id, reason: 'Testing MCP cancel' },
    });
    const cancelled = cancelRes.structuredContent;
    expect(cancelled.status).toBe('CANCELLED');

    await transport.close();
  }, 30000);
});

