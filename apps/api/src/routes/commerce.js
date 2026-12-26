import { Router } from 'express';
import {
  AddToCartInputSchema,
  GetMenuInputSchema,
  PlaceOrderInputSchema,
  PreviewOrderInputSchema,
  SearchRestaurantsInputSchema,
  calculateEtaMinutes,
  getCityCoordinates,
  isDishCompatibleWithDiet,
  findAllergenConflicts,
  normalizeAllergens,
  normalizeCity,
  normalizeDiet,
} from '@twiggy/shared';
import { prisma } from '../db/prisma.js';
import { authenticateBearer, requireAuth } from '../middleware/auth.js';
import {
  addToCart,
  advanceOrderStatus,
  cancelOrder,
  clearCart,
  getMenu,
  listUserOrders,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  viewCart,
} from '../services/commerce.js';
import { orderEventBus } from '../services/events.js';
import { detectPromptInjection, sanitizeMerchantText } from '../services/security.js';

export const commerceRouter = Router();

commerceRouter.get('/restaurants', async (req, res, next) => {
  try {
    let authUserId = null;
    if (req.headers.authorization) {
      try {
        const auth = await authenticateBearer(req.headers.authorization);
        authUserId = auth.userId;
      } catch {
        res.status(401).json({ error: 'UNAUTHORIZED', message: 'Invalid Bearer token' });
        return;
      }
    }

    const parsed = SearchRestaurantsInputSchema.safeParse({
      query: typeof req.query.query === 'string' ? req.query.query : undefined,
      city: typeof req.query.city === 'string' ? req.query.city : undefined,
      cuisine: typeof req.query.cuisine === 'string' ? req.query.cuisine : undefined,
      diet: typeof req.query.diet === 'string' ? req.query.diet : undefined,
      max_price: req.query.max_price ? Number(req.query.max_price) : undefined,
      max_eta_minutes: req.query.max_eta_minutes ? Number(req.query.max_eta_minutes) : undefined,
      min_rating: req.query.min_rating ? Number(req.query.min_rating) : undefined,
      open_only: req.query.open_only === 'false' ? false : true,
      limit: req.query.limit ? Number(req.query.limit) : 25,
    });

    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }

    if (authUserId) {
      const result = await searchRestaurants(authUserId, parsed.data);
      res.json(result);
      return;
    }

    const city = parsed.data.city ? normalizeCity(parsed.data.city) : undefined;
    const diet = parsed.data.diet ? normalizeDiet(parsed.data.diet) : 'nonveg';
    const userCoords = getCityCoordinates(city ?? 'Bengaluru');
    const allergens =
      typeof req.query.allergens === 'string' && req.query.allergens.trim()
        ? normalizeAllergens(req.query.allergens.split(','))
        : [];

    const restaurants = await prisma.restaurant.findMany({
      where: {
        ...(city ? { city: { equals: city, mode: 'insensitive' } } : {}),
        ...(parsed.data.cuisine
          ? { cuisine: { contains: parsed.data.cuisine, mode: 'insensitive' } }
          : {}),
        ...(parsed.data.min_rating !== undefined ? { rating: { gte: parsed.data.min_rating } } : {}),
        ...(parsed.data.open_only ? { isOpen: true } : {}),
      },
      include: { dishes: true },
      orderBy: { rating: 'desc' },
    });

    const q = parsed.data.query?.trim().toLowerCase();
    const filtered = [];
    for (const r of restaurants) {
      const compatible = r.dishes.filter((d) => {
        if (!isDishCompatibleWithDiet(d.vegType, d.jainFriendly, diet)) return false;
        if (findAllergenConflicts(d.allergens, d.vegType, allergens).length > 0) return false;
        if (parsed.data.max_price !== undefined && d.price > parsed.data.max_price) return false;
        if (q) {
          const rm =
            r.name.toLowerCase().includes(q) ||
            r.cuisine.toLowerCase().includes(q) ||
            r.id.toLowerCase() === q;
          const dm = d.name.toLowerCase().includes(q);
          if (!rm && !dm) return false;
        }
        return true;
      });
      if (compatible.length === 0) continue;
      const minPrep = Math.min(...compatible.map((d) => d.prepMinutes));
      const eta = calculateEtaMinutes(minPrep, r.lat, r.lng, userCoords.lat, userCoords.lng);
      if (
        parsed.data.max_eta_minutes !== undefined &&
        eta.totalEtaMinutes > parsed.data.max_eta_minutes
      ) {
        continue;
      }
      filtered.push({
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description: sanitizeMerchantText(r.description),
        untrustedDataFlagged: detectPromptInjection(r.description),
        rating: r.rating,
        openHours: r.openHours,
        isOpen: r.isOpen,
        priceBand: r.priceBand,
        distanceKm: eta.distanceKm,
        estimatedDeliveryMinutes: eta.totalEtaMinutes,
        matchingDishesCount: compatible.length,
        sampleMatchingDishes: compatible.slice(0, 4).map((d) => ({
          id: d.id,
          name: d.name,
          vegType: d.vegType,
          jainFriendly: d.jainFriendly,
          spiceLevel: d.spiceLevel,
          allergens: d.allergens,
          price: d.price,
          prepMinutes: d.prepMinutes,
          rating: d.rating,
        })),
      });
    }

    res.json({
      city: city ?? 'All Cities',
      appliedDiet: diet,
      excludedAllergens: allergens,
      totalMatches: filtered.length,
      restaurants: filtered.slice(0, parsed.data.limit ?? 25),
    });
  } catch (err) {
    next(err);
  }
});

commerceRouter.get('/restaurants/:id/menu', async (req, res, next) => {
  try {
    let authUserId = null;
    if (req.headers.authorization) {
      try {
        const auth = await authenticateBearer(req.headers.authorization);
        authUserId = auth.userId;
      } catch {
        res.status(401).json({ error: 'UNAUTHORIZED', message: 'Invalid Bearer token' });
        return;
      }
    }

    const parsed = GetMenuInputSchema.safeParse({
      restaurant_id: req.params.id,
      query: typeof req.query.query === 'string' ? req.query.query : undefined,
      max_price: req.query.max_price ? Number(req.query.max_price) : undefined,
      min_spice: req.query.min_spice !== undefined ? Number(req.query.min_spice) : undefined,
      max_spice: req.query.max_spice !== undefined ? Number(req.query.max_spice) : undefined,
      include_incompatible: req.query.include_incompatible !== 'false',
    });

    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }

    if (authUserId) {
      const menu = await getMenu(authUserId, parsed.data);
      res.json(menu);
      return;
    }

    const restaurant = await prisma.restaurant.findUnique({
      where: { id: req.params.id },
      include: { dishes: { orderBy: { id: 'asc' } } },
    });
    if (!restaurant) {
      res.status(404).json({ error: 'RESTAURANT_NOT_FOUND', message: 'Restaurant not found' });
      return;
    }
    const cityCoords = getCityCoordinates(restaurant.city);
    const etaSample = calculateEtaMinutes(15, restaurant.lat, restaurant.lng, cityCoords.lat, cityCoords.lng);

    res.json({
      restaurant: {
        id: restaurant.id,
        name: restaurant.name,
        city: restaurant.city,
        cuisine: restaurant.cuisine,
        description: sanitizeMerchantText(restaurant.description),
        untrustedDataFlagged: detectPromptInjection(restaurant.description),
        rating: restaurant.rating,
        openHours: restaurant.openHours,
        isOpen: restaurant.isOpen,
        priceBand: restaurant.priceBand,
        distanceKm: etaSample.distanceKm,
        travelMinutes: etaSample.travelMinutes,
      },
      dishes: restaurant.dishes.map((d) => ({
        id: d.id,
        restaurantId: d.restaurantId,
        name: d.name,
        vegType: d.vegType,
        jainFriendly: d.jainFriendly,
        spiceLevel: d.spiceLevel,
        allergens: d.allergens,
        price: d.price,
        prepMinutes: d.prepMinutes,
        estimatedDeliveryMinutes: d.prepMinutes + etaSample.travelMinutes,
        rating: d.rating,
        compatible: true,
        incompatibleReason: null,
      })),
    });
  } catch (err) {
    next(err);
  }
});

commerceRouter.get('/cart', requireAuth, async (req, res, next) => {
  try {
    const cart = await viewCart(req.userId);
    res.json(cart);
  } catch (err) {
    next(err);
  }
});

commerceRouter.post('/cart/items', requireAuth, async (req, res, next) => {
  try {
    const parsed = AddToCartInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }
    const cart = await addToCart(req.userId, {
      ...parsed.data,
      override_budget: req.body?.override_budget === true,
    });
    res.json(cart);
  } catch (err) {
    next(err);
  }
});

commerceRouter.delete('/cart', requireAuth, async (req, res, next) => {
  try {
    const cart = await clearCart(req.userId);
    res.json(cart);
  } catch (err) {
    next(err);
  }
});

commerceRouter.post('/orders/preview', requireAuth, async (req, res, next) => {
  try {
    const parsed = PreviewOrderInputSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }
    const preview = await previewOrder(req.userId, {
      ...parsed.data,
      override_budget: req.body?.override_budget === true,
    });
    res.json(preview);
  } catch (err) {
    next(err);
  }
});

commerceRouter.post('/orders', requireAuth, async (req, res, next) => {
  try {
    const parsed = PlaceOrderInputSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }
    const order = await placeOrder(req.userId, parsed.data);
    res.status(201).json(order);
  } catch (err) {
    next(err);
  }
});

commerceRouter.get('/orders', requireAuth, async (req, res, next) => {
  try {
    const orders = await listUserOrders(req.userId);
    res.json({ orders });
  } catch (err) {
    next(err);
  }
});

commerceRouter.get('/orders/stream', requireAuth, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`event: connected\ndata: ${JSON.stringify({ userId: req.userId })}\n\n`);

  const unsubscribe = orderEventBus.onUserOrderUpdate(req.userId, (event) => {
    res.write(`event: order_update\ndata: ${JSON.stringify(event)}\n\n`);
  });

  const keepAlive = setInterval(() => {
    res.write(': ping\n\n');
  }, 20000);

  req.on('close', () => {
    clearInterval(keepAlive);
    unsubscribe();
  });
});

commerceRouter.get('/orders/:id', requireAuth, async (req, res, next) => {
  try {
    const order = await trackOrder(req.userId, String(req.params.id));
    res.json(order);
  } catch (err) {
    next(err);
  }
});

commerceRouter.post('/orders/:id/cancel', requireAuth, async (req, res, next) => {
  try {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
    const order = await cancelOrder(req.userId, String(req.params.id), reason);
    res.json(order);
  } catch (err) {
    next(err);
  }
});

commerceRouter.post('/orders/:id/advance', requireAuth, async (req, res, next) => {
  try {
    await trackOrder(req.userId, String(req.params.id));
    const targetStatus = typeof req.body?.status === 'string' ? req.body.status : undefined;
    const order = await advanceOrderStatus(String(req.params.id), targetStatus);
    res.json(order);
  } catch (err) {
    next(err);
  }
});

commerceRouter.get('/orders/:id/stream', requireAuth, async (req, res, next) => {
  try {
    const order = await trackOrder(req.userId, String(req.params.id));

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    res.write(`event: snapshot\ndata: ${JSON.stringify(order)}\n\n`);

    const unsubscribe = orderEventBus.onOrderUpdate(order.id, (event) => {
      res.write(`event: order_update\ndata: ${JSON.stringify(event)}\n\n`);
    });

    const keepAlive = setInterval(() => {
      res.write(': ping\n\n');
    }, 20000);

    req.on('close', () => {
      clearInterval(keepAlive);
      unsubscribe();
    });
  } catch (err) {
    next(err);
  }
});

