import {
  calculateEtaMinutes,
  getCityCoordinates,
  isDishCompatibleWithDiet,
  findAllergenConflicts,
  normalizeAllergens,
  normalizeCity,
  normalizeDiet,
  ORDER_STATUS_VALUES,
} from '@twiggy/shared';
import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';
import { getRequestAuthContext } from '../middleware/auth.js';
import { orderEventBus } from './events.js';
import {
  CommerceGuardrailError,
  computeCartHash,
  detectPromptInjection,
  generateConfirmationId,
  sanitizeMerchantText,
  validateDishForUser,
} from './security.js';

const CATALOG_CACHE_TTL_MS = 5 * 60 * 1000;
let catalogCache = null;
let catalogCacheExpiresAt = 0;
let catalogLoadPromise = null;

export async function getCatalogData() {
  const bypassCache = process.env.NODE_ENV === 'test';
  const now = Date.now();
  if (!bypassCache && catalogCache && now < catalogCacheExpiresAt) {
    return catalogCache;
  }
  if (!bypassCache && catalogLoadPromise) {
    return catalogLoadPromise;
  }

  const loader = prisma.restaurant
    .findMany({
      include: { dishes: { orderBy: { id: 'asc' } } },
      orderBy: { rating: 'desc' },
    })
    .then((restaurants) => {
      const byId = new Map();
      for (const r of restaurants) {
        byId.set(r.id, r);
      }
      const next = { restaurants, byId };
      if (!bypassCache) {
        catalogCache = next;
        catalogCacheExpiresAt = Date.now() + CATALOG_CACHE_TTL_MS;
      }
      return next;
    })
    .finally(() => {
      if (catalogLoadPromise === loader) {
        catalogLoadPromise = null;
      }
    });

  if (!bypassCache) {
    catalogLoadPromise = loader;
  }
  return loader;
}

export async function getUserWithProfile(userId) {
  const ctx = getRequestAuthContext();
  if (ctx && ctx.userId === userId && ctx.userRecord && ctx.userRecord.profile) {
    return { user: ctx.userRecord, profile: ctx.userRecord.profile };
  }
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { profile: true },
  });
  if (!user || !user.profile) {
    throw new CommerceGuardrailError('PROFILE_NOT_FOUND', 'User profile not found', 404);
  }
  return { user, profile: user.profile };
}

function strictestDiet(profileDiet, requestedDiet) {
  const rank = { jain: 4, veg: 3, eggetarian: 2, nonveg: 1 };
  const pDiet = normalizeDiet(profileDiet);
  if (!requestedDiet) return pDiet;
  const rDiet = normalizeDiet(requestedDiet);
  return (rank[rDiet] ?? 0) > (rank[pDiet] ?? 0) ? rDiet : pDiet;
}

export async function searchRestaurants(userId, input) {
  const { profile } = await getUserWithProfile(userId);
  const effectiveCity = input.city ? normalizeCity(input.city) : normalizeCity(profile.city);
  const effectiveDiet = strictestDiet(profile.diet, input.diet);
  const openOnly = input.open_only ?? true;
  const limit = Math.min(50, Math.max(1, input.limit ?? 15));

  const { restaurants: allRestaurants } = await getCatalogData();
  const effectiveCityLower = effectiveCity?.toLowerCase();
  const cuisineLower = input.cuisine?.trim().toLowerCase();

  const restaurants = allRestaurants.filter((r) => {
    if (effectiveCityLower && r.city.toLowerCase() !== effectiveCityLower) return false;
    if (cuisineLower && !r.cuisine.toLowerCase().includes(cuisineLower)) return false;
    if (input.min_rating !== undefined && r.rating < input.min_rating) return false;
    if (openOnly && !r.isOpen) return false;
    return true;
  });

  const q = input.query?.trim().toLowerCase();
  const results = [];

  for (const r of restaurants) {
    const avgPrep =
      r.dishes.length > 0
        ? Math.round(r.dishes.reduce((acc, d) => acc + d.prepMinutes, 0) / r.dishes.length)
        : 20;

    const compatibleDishes = r.dishes.filter((d) => {
      if (!isDishCompatibleWithDiet(d.vegType, d.jainFriendly, effectiveDiet)) return false;
      if (findAllergenConflicts(d.allergens, d.vegType, profile.allergens).length > 0) {
        return false;
      }
      if (input.max_price !== undefined && d.price > input.max_price) return false;
      if (q) {
        const restMatches =
          r.name.toLowerCase().includes(q) ||
          r.cuisine.toLowerCase().includes(q) ||
          r.id.toLowerCase() === q;
        const dishMatches = d.name.toLowerCase().includes(q);
        if (!restMatches && !dishMatches) return false;
      }
      return true;
    });

    const minCompatiblePrep =
      compatibleDishes.length > 0
        ? Math.min(...compatibleDishes.map((d) => d.prepMinutes))
        : avgPrep;
    const eta = calculateEtaMinutes(minCompatiblePrep, r.lat, r.lng, profile.lat, profile.lng);

    if (input.max_eta_minutes !== undefined && eta.totalEtaMinutes > input.max_eta_minutes) {
      const fastDishes = compatibleDishes.filter(
        (d) =>
          calculateEtaMinutes(d.prepMinutes, r.lat, r.lng, profile.lat, profile.lng)
            .totalEtaMinutes <= input.max_eta_minutes
      );
      if (fastDishes.length === 0) continue;
    }

    if (compatibleDishes.length === 0) continue;

    const topDishes = [...compatibleDishes]
      .sort((a, b) => b.rating - a.rating || a.price - b.price)
      .slice(0, 5)
      .map((d) => ({
        id: d.id,
        name: d.name,
        vegType: d.vegType,
        jainFriendly: d.jainFriendly,
        spiceLevel: d.spiceLevel,
        allergens: d.allergens,
        price: d.price,
        prepMinutes: d.prepMinutes,
        etaMinutes: calculateEtaMinutes(d.prepMinutes, r.lat, r.lng, profile.lat, profile.lng)
          .totalEtaMinutes,
        rating: d.rating,
      }));

    results.push({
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
      matchingDishesCount: compatibleDishes.length,
      sampleMatchingDishes: topDishes,
    });
  }

  return {
    city: effectiveCity,
    appliedDiet: effectiveDiet,
    excludedAllergens: profile.allergens,
    totalMatches: results.length,
    restaurants: results.slice(0, limit),
  };
}

export async function getMenu(userId, input) {
  const { profile } = await getUserWithProfile(userId);
  const { byId } = await getCatalogData();
  const restaurant = byId.get(input.restaurant_id);

  if (!restaurant) {
    throw new CommerceGuardrailError(
      'RESTAURANT_NOT_FOUND',
      `Restaurant "${input.restaurant_id}" was not found.`,
      404
    );
  }

  const q = input.query?.trim().toLowerCase();
  const etaSample = calculateEtaMinutes(15, restaurant.lat, restaurant.lng, profile.lat, profile.lng);

  const dishes = [];
  for (const d of restaurant.dishes) {
    if (q && !d.name.toLowerCase().includes(q)) continue;
    if (input.max_price !== undefined && d.price > input.max_price) continue;
    if (input.min_spice !== undefined && d.spiceLevel < input.min_spice) continue;
    if (input.max_spice !== undefined && d.spiceLevel > input.max_spice) continue;

    const validation = validateDishForUser({
      dish: d,
      restaurant: { ...restaurant, isOpen: true },
      profile,
    });

    if (!validation.ok && !input.include_incompatible) continue;

    const dishEta = calculateEtaMinutes(
      d.prepMinutes,
      restaurant.lat,
      restaurant.lng,
      profile.lat,
      profile.lng
    );

    dishes.push({
      id: d.id,
      restaurantId: d.restaurantId,
      name: d.name,
      vegType: d.vegType,
      jainFriendly: d.jainFriendly,
      spiceLevel: d.spiceLevel,
      allergens: d.allergens,
      price: d.price,
      prepMinutes: d.prepMinutes,
      estimatedDeliveryMinutes: dishEta.totalEtaMinutes,
      rating: d.rating,
      compatible: validation.ok,
      incompatibleReason: validation.ok ? null : validation.reason,
    });
  }

  return {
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
    userConstraints: {
      diet: profile.diet,
      allergens: profile.allergens,
      defaultBudget: profile.defaultBudget,
    },
    dishes,
  };
}

export function formatCartResponse(cart, profile) {
  const items = cart.items.map((item) => {
    const lineTotal = item.dish.price * item.quantity;
    return {
      id: item.id,
      dishId: item.dish.id,
      name: item.dish.name,
      vegType: item.dish.vegType,
      jainFriendly: item.dish.jainFriendly,
      spiceLevel: item.dish.spiceLevel,
      allergens: item.dish.allergens,
      unitPrice: item.dish.price,
      quantity: item.quantity,
      lineTotal,
      prepMinutes: item.dish.prepMinutes,
      specialInstructions: item.specialInstructions,
    };
  });

  const subtotal = items.reduce((sum, i) => sum + i.lineTotal, 0);
  const deliveryFee = 0;
  const taxes = 0;
  const total = subtotal + deliveryFee + taxes;
  const maxPrepMinutes =
    items.length > 0 ? Math.max(...items.map((i) => i.prepMinutes)) : 0;

  const eta = cart.restaurant
    ? calculateEtaMinutes(
        maxPrepMinutes,
        cart.restaurant.lat,
        cart.restaurant.lng,
        profile.lat,
        profile.lng
      )
    : null;

  return {
    cartId: cart.id,
    restaurant: cart.restaurant
      ? {
          id: cart.restaurant.id,
          name: cart.restaurant.name,
          city: cart.restaurant.city,
          cuisine: cart.restaurant.cuisine,
          isOpen: cart.restaurant.isOpen,
        }
      : null,
    items,
    itemCount: items.reduce((sum, i) => sum + i.quantity, 0),
    subtotal,
    deliveryFee,
    taxes,
    total,
    estimatedDeliveryMinutes: eta ? eta.totalEtaMinutes : null,
    requiresHighValueConfirmation: total > env.highValueThresholdInr,
    withinDefaultBudget:
      profile.defaultBudget !== null ? total <= profile.defaultBudget : true,
    defaultBudget: profile.defaultBudget,
  };
}

export async function viewCart(userId) {
  const { profile } = await getUserWithProfile(userId);
  let cart = await prisma.cart.findUnique({
    where: { userId },
    include: {
      restaurant: true,
      items: {
        include: { dish: true },
        orderBy: { dishId: 'asc' },
      },
    },
  });

  if (!cart) {
    cart = await prisma.cart.create({
      data: { userId },
      include: {
        restaurant: true,
        items: { include: { dish: true } },
      },
    });
  }

  return formatCartResponse(cart, profile);
}

export async function addToCart(userId, input) {
  const { profile } = await getUserWithProfile(userId);
  const quantity = input.quantity ?? 1;
  const mode = input.mode ?? 'add';

  const dish = await prisma.dish.findUnique({
    where: { id: input.dish_id },
    include: { restaurant: true },
  });

  if (!dish) {
    throw new CommerceGuardrailError(
      'DISH_NOT_FOUND',
      `Dish "${input.dish_id}" was not found.`,
      404
    );
  }

  if (quantity > 0) {
    const check = validateDishForUser({
      dish,
      restaurant: dish.restaurant,
      profile,
    });
    if (!check.ok) {
      throw new CommerceGuardrailError(check.code, check.reason, 400, {
        dishId: dish.id,
        restaurantId: dish.restaurantId,
      });
    }
  }

  await prisma.$transaction(async (tx) => {
    let cart = await tx.cart.findUnique({
      where: { userId },
      include: { items: { include: { dish: true } } },
    });

    if (!cart) {
      cart = await tx.cart.create({
        data: { userId },
        include: { items: { include: { dish: true } } },
      });
    }

    if (input.replace_dish_id) {
      await tx.cartItem.deleteMany({
        where: { cartId: cart.id, dishId: input.replace_dish_id },
      });
      cart.items = cart.items.filter((i) => i.dishId !== input.replace_dish_id);
    }

    if (
      cart.restaurantId &&
      cart.restaurantId !== dish.restaurantId &&
      cart.items.length > 0
    ) {
      if (!input.clear_existing) {
        throw new CommerceGuardrailError(
          'CART_RESTAURANT_CONFLICT',
          `Your cart already contains items from ${cart.restaurantId}. Pass clear_existing=true to clear the cart and order from ${dish.restaurant.name} (${dish.restaurantId}).`,
          409,
          { currentRestaurantId: cart.restaurantId, requestedRestaurantId: dish.restaurantId }
        );
      }
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      cart.items = [];
    }

    const existing = cart.items.find((i) => i.dishId === dish.id);
    const nextQty =
      quantity === 0
        ? 0
        : mode === 'set'
          ? quantity
          : (existing?.quantity ?? 0) + quantity;

    if (nextQty <= 0) {
      if (existing) {
        await tx.cartItem.delete({ where: { id: existing.id } });
      }
    } else {
      const otherItemsTotal = cart.items
        .filter((i) => i.dishId !== dish.id)
        .reduce((sum, i) => sum + i.dish.price * i.quantity, 0);
      const projectedTotal = otherItemsTotal + dish.price * nextQty;

      if (
        profile.defaultBudget !== null &&
        projectedTotal > profile.defaultBudget &&
        !input.override_budget
      ) {
        throw new CommerceGuardrailError(
          'BUDGET_EXCEEDED',
          `Adding ${nextQty}x "${dish.name}" brings your cart total to ₹${projectedTotal}, exceeding your profile budget of ₹${profile.defaultBudget}.`,
          400,
          {
            projectedTotal,
            defaultBudget: profile.defaultBudget,
            requiresHighValueConfirmation: projectedTotal > env.highValueThresholdInr,
          }
        );
      }

      if (existing) {
        await tx.cartItem.update({
          where: { id: existing.id },
          data: {
            quantity: nextQty,
            ...(input.special_instructions !== undefined
              ? { specialInstructions: input.special_instructions }
              : {}),
          },
        });
      } else {
        await tx.cartItem.create({
          data: {
            cartId: cart.id,
            dishId: dish.id,
            quantity: nextQty,
            specialInstructions: input.special_instructions,
          },
        });
      }
    }

    const remainingCount = await tx.cartItem.count({ where: { cartId: cart.id } });
    await tx.cart.update({
      where: { id: cart.id },
      data: {
        restaurantId: remainingCount > 0 ? dish.restaurantId : null,
      },
    });
  }, { timeout: 15000 });

  return viewCart(userId);
}

export async function clearCart(userId) {
  const cart = await prisma.cart.findUnique({ where: { userId } });
  if (cart) {
    await prisma.$transaction([
      prisma.cartItem.deleteMany({ where: { cartId: cart.id } }),
      prisma.cart.update({ where: { id: cart.id }, data: { restaurantId: null } }),
    ]);
  }
  return viewCart(userId);
}

export async function previewOrder(userId, input = {}) {
  const { profile } = await getUserWithProfile(userId);
  const cart = await prisma.cart.findUnique({
    where: { userId },
    include: {
      restaurant: true,
      items: { include: { dish: true }, orderBy: { dishId: 'asc' } },
    },
  });

  if (!cart || cart.items.length === 0 || !cart.restaurant) {
    throw new CommerceGuardrailError('EMPTY_CART', 'Your cart is empty.', 400);
  }

  for (const item of cart.items) {
    const check = validateDishForUser({
      dish: item.dish,
      restaurant: cart.restaurant,
      profile,
    });
    if (!check.ok) {
      throw new CommerceGuardrailError(check.code, check.reason, 400);
    }
  }

  const subtotal = cart.items.reduce((sum, i) => sum + i.dish.price * i.quantity, 0);
  const deliveryFee = 0;
  const taxes = 0;
  const total = subtotal + deliveryFee + taxes;

  if (
    profile.defaultBudget !== null &&
    total > profile.defaultBudget &&
    !input.override_budget
  ) {
    throw new CommerceGuardrailError(
      'BUDGET_EXCEEDED',
      `Order total ₹${total} exceeds your profile budget of ₹${profile.defaultBudget}.`,
      400,
      {
        total,
        defaultBudget: profile.defaultBudget,
        requiresHighValueConfirmation: total > env.highValueThresholdInr,
      }
    );
  }

  const deliveryAddress = (input.delivery_address ?? profile.address).trim();
  const deliveryCity = profile.city;
  const maxPrep = Math.max(...cart.items.map((i) => i.dish.prepMinutes));
  const eta = calculateEtaMinutes(
    maxPrep,
    cart.restaurant.lat,
    cart.restaurant.lng,
    profile.lat,
    profile.lng
  );

  const snapshotItems = cart.items.map((i) => ({
    dishId: i.dishId,
    name: i.dish.name,
    vegType: i.dish.vegType,
    jainFriendly: i.dish.jainFriendly,
    allergens: i.dish.allergens,
    unitPrice: i.dish.price,
    quantity: i.quantity,
    lineTotal: i.dish.price * i.quantity,
  }));

  const cartHash = computeCartHash({
    restaurantId: cart.restaurant.id,
    deliveryAddress,
    items: snapshotItems.map((i) => ({
      dishId: i.dishId,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
    })),
  });

  const confirmationId = generateConfirmationId();
  const expiresAt = new Date(Date.now() + env.confirmationTtlSeconds * 1000);
  const requiresHighValueConfirm = total > env.highValueThresholdInr;

  await prisma.orderConfirmation.create({
    data: {
      id: confirmationId,
      userId,
      restaurantId: cart.restaurant.id,
      cartHash,
      cartSnapshot: snapshotItems,
      subtotal,
      deliveryFee,
      taxes,
      total,
      deliveryAddress,
      deliveryCity,
      estimatedDeliveryMinutes: eta.totalEtaMinutes,
      requiresHighValueConfirm,
      expiresAt,
    },
  });

  return {
    confirmationId,
    expiresAt: expiresAt.toISOString(),
    ttlSeconds: env.confirmationTtlSeconds,
    restaurant: {
      id: cart.restaurant.id,
      name: cart.restaurant.name,
      city: cart.restaurant.city,
      cuisine: cart.restaurant.cuisine,
    },
    items: snapshotItems,
    subtotal,
    deliveryFee,
    taxes,
    total,
    deliveryAddress,
    deliveryCity,
    estimatedDeliveryMinutes: eta.totalEtaMinutes,
    requiresHighValueConfirmation: requiresHighValueConfirm,
    highValueThresholdInr: env.highValueThresholdInr,
    message: requiresHighValueConfirm
      ? `Order total ₹${total} exceeds ₹${env.highValueThresholdInr}. Explicit high-value confirmation (confirm_high_value=true) is required to place this order.`
      : 'Review your order preview and confirm with the confirmation_id to place the order.',
  };
}

export async function placeOrder(userId, input) {
  if (!input.confirmation_id || !input.confirmation_id.trim()) {
    throw new CommerceGuardrailError(
      'CONFIRMATION_REQUIRED',
      'A valid confirmation_id from preview_order is required before placing an order.',
      400
    );
  }

  const { profile } = await getUserWithProfile(userId);
  const now = new Date();

  const order = await prisma.$transaction(async (tx) => {
    const conf = await tx.orderConfirmation.findUnique({
      where: { id: input.confirmation_id },
    });

    if (!conf) {
      throw new CommerceGuardrailError(
        'INVALID_CONFIRMATION',
        'Confirmation ID not found.',
        400
      );
    }

    if (conf.userId !== userId) {
      throw new CommerceGuardrailError(
        'FORBIDDEN_CONFIRMATION',
        'Confirmation ID does not belong to the authenticated user.',
        403
      );
    }

    if (conf.usedAt !== null) {
      throw new CommerceGuardrailError(
        'CONFIRMATION_ALREADY_USED',
        'Confirmation ID has already been consumed. Please call preview_order again.',
        409
      );
    }

    if (conf.expiresAt <= now) {
      throw new CommerceGuardrailError(
        'CONFIRMATION_EXPIRED',
        'Confirmation ID has expired. Please call preview_order again.',
        400
      );
    }

    if (conf.requiresHighValueConfirm && !input.confirm_high_value) {
      throw new CommerceGuardrailError(
        'HIGH_VALUE_CONFIRMATION_REQUIRED',
        `Order total ₹${conf.total} exceeds ₹${env.highValueThresholdInr}. Explicit high-value confirmation (confirm_high_value=true) is required.`,
        400,
        { total: conf.total, threshold: env.highValueThresholdInr }
      );
    }

    const cart = await tx.cart.findUnique({
      where: { userId },
      include: {
        restaurant: true,
        items: { include: { dish: true }, orderBy: { dishId: 'asc' } },
      },
    });

    if (!cart || cart.items.length === 0 || !cart.restaurant) {
      throw new CommerceGuardrailError('EMPTY_CART', 'Your cart is empty.', 400);
    }

    const currentHash = computeCartHash({
      restaurantId: cart.restaurant.id,
      deliveryAddress: conf.deliveryAddress,
      items: cart.items.map((i) => ({
        dishId: i.dishId,
        quantity: i.quantity,
        unitPrice: i.dish.price,
      })),
    });

    if (currentHash !== conf.cartHash) {
      throw new CommerceGuardrailError(
        'CART_MODIFIED',
        'Your cart was modified after preview_order. Please call preview_order again.',
        409
      );
    }

    for (const item of cart.items) {
      const check = validateDishForUser({
        dish: item.dish,
        restaurant: cart.restaurant,
        profile,
      });
      if (!check.ok) {
        throw new CommerceGuardrailError(check.code, check.reason, 400);
      }
    }

    const consumed = await tx.orderConfirmation.updateMany({
      where: {
        id: conf.id,
        userId,
        usedAt: null,
        expiresAt: { gt: now },
      },
      data: { usedAt: now },
    });

    if (consumed.count !== 1) {
      throw new CommerceGuardrailError(
        'CONFIRMATION_CONSUME_FAILED',
        'Confirmation ID could not be consumed atomically (already used or expired).',
        409
      );
    }

    const createdOrder = await tx.order.create({
      data: {
        userId,
        restaurantId: cart.restaurant.id,
        confirmationId: conf.id,
        status: 'PLACED',
        subtotal: conf.subtotal,
        deliveryFee: conf.deliveryFee,
        taxes: conf.taxes,
        total: conf.total,
        deliveryAddress: conf.deliveryAddress,
        deliveryCity: conf.deliveryCity,
        estimatedDeliveryMinutes: conf.estimatedDeliveryMinutes,
        items: {
          create: cart.items.map((i) => ({
            dishId: i.dishId,
            dishName: i.dish.name,
            unitPrice: i.dish.price,
            quantity: i.quantity,
            vegType: i.dish.vegType,
            allergens: i.dish.allergens,
          })),
        },
        statusHistory: {
          create: {
            status: 'PLACED',
            note: 'Order placed and awaiting restaurant confirmation.',
          },
        },
      },
      include: {
        restaurant: true,
        items: true,
        statusHistory: { orderBy: { createdAt: 'asc' } },
      },
    });

    await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    await tx.cart.update({ where: { id: cart.id }, data: { restaurantId: null } });

    return createdOrder;
  }, { timeout: 15000 });

  orderEventBus.emitOrderUpdate({
    orderId: order.id,
    userId,
    status: order.status,
    note: 'Order placed and awaiting restaurant confirmation.',
    updatedAt: order.updatedAt.toISOString(),
  });

  return formatOrderResponse(order);
}

async function syncServerlessOrderProgress(order) {
  if (!process.env.VERCEL || !env.orderSimulatorEnabled) return order;
  const flow = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];
  const idx = flow.indexOf(order.status);
  if (idx < 0 || idx >= flow.length - 1) return order;
  const elapsedMs = Date.now() - order.updatedAt.getTime();
  if (elapsedMs < env.orderSimulatorIntervalMs) return order;
  return advanceOrderStatus(order.id, flow[idx + 1]);
}

export async function trackOrder(userId, orderId) {
  const order = orderId
    ? await prisma.order.findUnique({
        where: { id: orderId },
        include: {
          restaurant: true,
          items: true,
          statusHistory: { orderBy: { createdAt: 'asc' } },
        },
      })
    : await prisma.order.findFirst({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        include: {
          restaurant: true,
          items: true,
          statusHistory: { orderBy: { createdAt: 'asc' } },
        },
      });

  if (!order) {
    throw new CommerceGuardrailError('ORDER_NOT_FOUND', 'Order not found.', 404);
  }
  if (order.userId !== userId) {
    throw new CommerceGuardrailError(
      'FORBIDDEN_ORDER',
      'You do not have permission to view this order.',
      403
    );
  }
  const synced = await syncServerlessOrderProgress(order);
  return synced.statusHistory?.[0]?.timestamp ? synced : formatOrderResponse(synced);
}

export async function listUserOrders(userId) {
  const orders = await prisma.order.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    include: {
      restaurant: true,
      items: true,
      statusHistory: { orderBy: { createdAt: 'asc' } },
    },
  });
  const results = [];
  for (const ord of orders) {
    const synced = await syncServerlessOrderProgress(ord);
    results.push(synced.statusHistory?.[0]?.timestamp ? synced : formatOrderResponse(synced));
  }
  return results;
}

export async function cancelOrder(userId, orderId, reason) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { restaurant: true },
  });

  if (!order) {
    throw new CommerceGuardrailError('ORDER_NOT_FOUND', 'Order not found.', 404);
  }
  if (order.userId !== userId) {
    throw new CommerceGuardrailError(
      'FORBIDDEN_ORDER',
      'You do not have permission to cancel this order.',
      403
    );
  }

  if (order.status === 'CANCELLED') {
    throw new CommerceGuardrailError('ALREADY_CANCELLED', 'Order is already cancelled.', 400);
  }
  if (order.status === 'OUT_FOR_DELIVERY' || order.status === 'DELIVERED') {
    throw new CommerceGuardrailError(
      'ORDER_NOT_CANCELLABLE',
      `Order cannot be cancelled once it is ${order.status}.`,
      400
    );
  }

  const note = reason?.trim() ? `Cancelled by user: ${reason.trim()}` : 'Cancelled by user.';
  const updated = await prisma.order.update({
    where: { id: order.id },
    data: {
      status: 'CANCELLED',
      statusHistory: {
        create: {
          status: 'CANCELLED',
          note,
        },
      },
    },
    include: {
      restaurant: true,
      items: true,
      statusHistory: { orderBy: { createdAt: 'asc' } },
    },
  });

  orderEventBus.emitOrderUpdate({
    orderId: updated.id,
    userId,
    status: updated.status,
    note,
    updatedAt: updated.updatedAt.toISOString(),
  });

  return formatOrderResponse(updated);
}

export async function advanceOrderStatus(orderId, targetStatus) {
  const flow = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) {
    throw new CommerceGuardrailError('ORDER_NOT_FOUND', 'Order not found.', 404);
  }
  if (order.status === 'DELIVERED' || order.status === 'CANCELLED') {
    return trackOrder(order.userId, order.id);
  }

  const currentIdx = flow.indexOf(order.status);
  const nextStatus =
    targetStatus && ORDER_STATUS_VALUES.includes(targetStatus)
      ? targetStatus
      : currentIdx >= 0 && currentIdx < flow.length - 1
        ? flow[currentIdx + 1]
        : 'DELIVERED';

  const notes = {
    ACCEPTED: 'Restaurant accepted your order.',
    PREPARING: 'Chef is preparing your fresh dishes.',
    OUT_FOR_DELIVERY: 'Delivery partner picked up your order and is on the way.',
    DELIVERED: 'Order delivered! Enjoy your meal.',
  };

  const updated = await prisma.order.update({
    where: { id: order.id },
    data: {
      status: nextStatus,
      statusHistory: {
        create: {
          status: nextStatus,
          note: notes[nextStatus] ?? `Order transitioned to ${nextStatus}`,
        },
      },
    },
    include: {
      restaurant: true,
      items: true,
      statusHistory: { orderBy: { createdAt: 'asc' } },
    },
  });

  orderEventBus.emitOrderUpdate({
    orderId: updated.id,
    userId: updated.userId,
    status: updated.status,
    note: notes[nextStatus],
    updatedAt: updated.updatedAt.toISOString(),
  });

  return formatOrderResponse(updated);
}

export function startOrderStatusSimulator() {
  if (!env.orderSimulatorEnabled) return null;
  const flow = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

  const timer = setInterval(async () => {
    try {
      const cutoff = new Date(Date.now() - env.orderSimulatorIntervalMs);
      const activeOrders = await prisma.order.findMany({
        where: {
          status: { in: ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY'] },
          updatedAt: { lte: cutoff },
        },
        take: 25,
      });

      for (const ord of activeOrders) {
        const idx = flow.indexOf(ord.status);
        if (idx >= 0 && idx < flow.length - 1) {
          await advanceOrderStatus(ord.id, flow[idx + 1]);
        }
      }
    } catch (err) {
      console.error('[OrderSimulator] Error advancing orders:', err);
    }
  }, Math.min(5000, env.orderSimulatorIntervalMs));

  timer.unref();
  return timer;
}

function formatOrderResponse(order) {
  return {
    id: order.id,
    status: order.status,
    restaurant: {
      id: order.restaurant.id,
      name: order.restaurant.name,
      city: order.restaurant.city,
      cuisine: order.restaurant.cuisine,
    },
    items: order.items.map((i) => ({
      dishId: i.dishId,
      name: i.dishName,
      unitPrice: i.unitPrice,
      quantity: i.quantity,
      lineTotal: i.unitPrice * i.quantity,
      vegType: i.vegType,
      allergens: i.allergens,
    })),
    subtotal: order.subtotal,
    deliveryFee: order.deliveryFee,
    taxes: order.taxes,
    total: order.total,
    deliveryAddress: order.deliveryAddress,
    deliveryCity: order.deliveryCity,
    estimatedDeliveryMinutes: order.estimatedDeliveryMinutes,
    confirmationId: order.confirmationId,
    statusHistory: order.statusHistory.map((h) => ({
      status: h.status,
      note: h.note,
      timestamp: h.createdAt.toISOString(),
    })),
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
  };
}

export async function createEvalUserWithToken(input) {
  const city = normalizeCity(input.city ?? 'Bengaluru');
  const coords = getCityCoordinates(city);
  const diet = normalizeDiet(input.diet ?? 'veg');
  const allergens = input.allergens ?? [];
  const uniqueSuffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const user = await prisma.user.create({
    data: {
      email: `eval_${uniqueSuffix}@eval.twiggy.local`,
      passwordHash: 'EVAL_USER_NO_PASSWORD',
      name: input.name?.trim() || `Eval User (${city})`,
      isEvalUser: true,
      profile: {
        create: {
          diet,
          allergens: normalizeAllergens(allergens),
          address: input.address?.trim() || `Central ${city}`,
          city,
          lat: coords.lat,
          lng: coords.lng,
          defaultBudget: input.budget ?? null,
        },
      },
      cart: { create: {} },
    },
    include: { profile: true },
  });

  return user;
}

