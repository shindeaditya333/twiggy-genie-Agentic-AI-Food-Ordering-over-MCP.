import { z } from 'zod';

export const DIET_VALUES = ['veg', 'nonveg', 'jain', 'eggetarian'];

export const ORDER_STATUS_VALUES = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
];

export const SUPPORTED_CITIES = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Chennai',
  'Pune',
];

export const CITY_COORDINATES = {
  bengaluru: { lat: 12.96801, lng: 77.5871 },
  bangalore: { lat: 12.96801, lng: 77.5871 },
  mumbai: { lat: 19.05897, lng: 72.87822 },
  delhi: { lat: 28.62248, lng: 77.21457 },
  hyderabad: { lat: 17.38923, lng: 78.48036 },
  chennai: { lat: 13.06893, lng: 80.27467 },
  pune: { lat: 18.51159, lng: 73.87447 },
};

export const HIGH_VALUE_THRESHOLD_INR = 2000;

const ALLERGEN_SYNONYMS = {
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  tree_nut: 'tree_nut',
  tree_nuts: 'tree_nut',
  treenut: 'tree_nut',
  treenuts: 'tree_nut',
  'tree nut': 'tree_nut',
  'tree nuts': 'tree_nut',
  cashew: 'tree_nut',
  cashews: 'tree_nut',
  almond: 'tree_nut',
  almonds: 'tree_nut',
  walnut: 'tree_nut',
  walnuts: 'tree_nut',
  pistachio: 'tree_nut',
  pistachios: 'tree_nut',
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  egg: 'egg',
  eggs: 'egg',
  gluten: 'gluten',
  wheat: 'gluten',
  shellfish: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
  soy: 'soy',
  soya: 'soy',
  soybean: 'soy',
  soybeans: 'soy',
};

export function normalizeDiet(raw) {
  const val = (raw ?? 'veg').trim().toLowerCase();
  if (val === 'jain') return 'jain';
  if (val === 'egg' || val === 'eggetarian' || val === 'ovo-vegetarian') return 'eggetarian';
  if (val === 'nonveg' || val === 'non-veg' || val === 'non_veg' || val === 'non-vegetarian') {
    return 'nonveg';
  }
  if (val === 'veg' || val === 'vegetarian') return 'veg';
  return 'veg';
}

export function normalizeAllergen(raw) {
  const cleaned = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  const spaceCleaned = raw.trim().toLowerCase();
  return ALLERGEN_SYNONYMS[spaceCleaned] ?? ALLERGEN_SYNONYMS[cleaned] ?? cleaned;
}

export function normalizeAllergens(rawList) {
  if (!rawList || !Array.isArray(rawList)) return [];
  const set = new Set();
  for (const item of rawList) {
    if (typeof item === 'string' && item.trim()) {
      set.add(normalizeAllergen(item));
    }
  }
  return Array.from(set);
}

export function normalizeCity(raw) {
  const val = (raw ?? 'Bengaluru').trim();
  const lower = val.toLowerCase();
  if (lower === 'bangalore' || lower === 'bengaluru') return 'Bengaluru';
  if (lower === 'mumbai') return 'Mumbai';
  if (lower === 'delhi' || lower === 'new delhi') return 'Delhi';
  if (lower === 'hyderabad') return 'Hyderabad';
  if (lower === 'chennai') return 'Chennai';
  if (lower === 'pune') return 'Pune';
  return val;
}

export function getCityCoordinates(city) {
  const key = (city ?? 'bengaluru').trim().toLowerCase();
  return CITY_COORDINATES[key] ?? CITY_COORDINATES.bengaluru;
}

export function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function calculateTravelMinutes(restLat, restLng, userLat, userLng) {
  const distKm = haversineKm(restLat, restLng, userLat, userLng);
  return Math.max(5, Math.min(35, Math.round(distKm * 2.5 + 5)));
}

export function calculateEtaMinutes(prepMinutes, restLat, restLng, userLat, userLng) {
  const distanceKm = Number(haversineKm(restLat, restLng, userLat, userLng).toFixed(2));
  const travelMinutes = calculateTravelMinutes(restLat, restLng, userLat, userLng);
  return {
    prepMinutes,
    travelMinutes,
    totalEtaMinutes: prepMinutes + travelMinutes,
    distanceKm,
  };
}

export function isDishCompatibleWithDiet(dishVegType, dishJainFriendly, userDiet) {
  const diet = normalizeDiet(userDiet);
  const vegType = dishVegType.trim().toLowerCase();
  if (diet === 'jain') {
    return vegType === 'veg' && dishJainFriendly === true;
  }
  if (diet === 'veg') {
    return vegType === 'veg';
  }
  if (diet === 'eggetarian') {
    return vegType === 'veg' || vegType === 'egg';
  }
  return true;
}

export function findAllergenConflicts(dishAllergens, dishVegType, userAllergens) {
  const userSet = new Set(normalizeAllergens(userAllergens));
  if (userSet.size === 0) return [];
  const dishSet = new Set(normalizeAllergens(dishAllergens));
  if (dishVegType.trim().toLowerCase() === 'egg') {
    dishSet.add('egg');
  }
  const conflicts = [];
  for (const a of userSet) {
    if (dishSet.has(a)) {
      conflicts.push(a);
    }
  }
  return conflicts;
}

export const EvalTokenInputSchema = z.object({
  diet: z.string().optional().default('veg'),
  allergens: z
    .array(z.string())
    .nullable()
    .optional()
    .transform((v) => v ?? []),
  city: z.string().optional().default('Bengaluru'),
  budget: z.coerce.number().positive().nullable().optional(),
  address: z.string().optional(),
  name: z.string().optional(),
});

export const ProfileUpdateSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  diet: z.enum(DIET_VALUES).optional(),
  allergens: z.array(z.string()).optional(),
  address: z.string().min(2).max(300).optional(),
  city: z.string().min(2).max(80).optional(),
  defaultBudget: z.number().int().positive().max(100000).nullable().optional(),
  spicePreference: z.number().int().min(0).max(5).nullable().optional(),
});

export const SearchRestaurantsInputSchema = z.object({
  query: z.string().optional().describe('Search keyword matching restaurant name, cuisine, or dish name'),
  city: z.string().optional().describe('City filter (defaults to user profile city)'),
  cuisine: z.string().optional().describe('Cuisine filter (e.g. South Indian, Biryani, Desserts)'),
  diet: z.string().optional().describe('Dietary preference override (cannot loosen user profile diet)'),
  max_price: z.number().positive().optional().describe('Maximum dish price in INR'),
  max_eta_minutes: z.number().positive().optional().describe('Maximum estimated delivery time in minutes'),
  min_rating: z.number().min(0).max(5).optional().describe('Minimum restaurant rating (0-5)'),
  open_only: z.boolean().optional().default(true).describe('Filter to currently open restaurants'),
  limit: z.number().int().min(1).max(50).optional().default(15),
});

export const GetMenuInputSchema = z.object({
  restaurant_id: z.string().min(1).describe('Restaurant ID (e.g. R001)'),
  query: z.string().optional().describe('Optional filter by dish name'),
  max_price: z.number().positive().optional().describe('Optional max dish price in INR'),
  min_spice: z.number().int().min(0).max(5).optional().describe('Optional minimum spice level (0-5)'),
  max_spice: z.number().int().min(0).max(5).optional().describe('Optional maximum spice level (0-5)'),
  include_incompatible: z.boolean().optional().default(false).describe('Whether to include incompatible items flagged with reasons'),
});

export const AddToCartInputSchema = z.object({
  dish_id: z.string().min(1).describe('Dish ID (e.g. D0001)'),
  quantity: z.number().int().min(0).max(50).optional().default(1).describe('Quantity to set or add; 0 removes the item'),
  mode: z.enum(['add', 'set']).optional().default('add').describe('Whether to add to existing quantity or set exact quantity'),
  replace_dish_id: z.string().optional().describe('Optional dish ID in cart to replace with this dish'),
  clear_existing: z.boolean().optional().default(false).describe('Clear existing cart before adding if switching restaurants'),
  special_instructions: z.string().max(200).optional(),
});

export const ViewCartInputSchema = z.object({});

export const PreviewOrderInputSchema = z.object({
  delivery_address: z.string().min(3).max(300).optional().describe('Override delivery address'),
});

export const PlaceOrderInputSchema = z.object({
  confirmation_id: z.string().min(1).describe('Cryptographic confirmation ID obtained from preview_order'),
  confirm_high_value: z.boolean().optional().default(false).describe('Required true when order total exceeds INR 2000'),
});

export const TrackOrderInputSchema = z.object({
  order_id: z.string().optional().describe('Order ID to track; if omitted, tracks the most recent order'),
});

export const CancelOrderInputSchema = z.object({
  order_id: z.string().min(1).describe('Order ID to cancel'),
  reason: z.string().max(200).optional(),
});

const McpDishSummarySchema = z
  .object({
    id: z.string(),
    name: z.string(),
    vegType: z.string(),
    jainFriendly: z.boolean(),
    spiceLevel: z.number(),
    allergens: z.array(z.string()),
    price: z.number(),
    prepMinutes: z.number(),
    rating: z.number(),
  })
  .passthrough();

export const SearchRestaurantsOutputSchema = z
  .object({
    city: z.string(),
    appliedDiet: z.string(),
    excludedAllergens: z.array(z.string()),
    totalMatches: z.number().int(),
    restaurants: z.array(
      z
        .object({
          id: z.string(),
          name: z.string(),
          city: z.string(),
          cuisine: z.string(),
          description: z.string(),
          untrustedDataFlagged: z.boolean(),
          rating: z.number(),
          openHours: z.string(),
          isOpen: z.boolean(),
          priceBand: z.number(),
          distanceKm: z.number(),
          estimatedDeliveryMinutes: z.number(),
          matchingDishesCount: z.number().int(),
          sampleMatchingDishes: z.array(McpDishSummarySchema),
        })
        .passthrough()
    ),
  })
  .passthrough();

export const GetMenuOutputSchema = z
  .object({
    restaurant: z
      .object({
        id: z.string(),
        name: z.string(),
        city: z.string(),
        cuisine: z.string(),
        description: z.string(),
        untrustedDataFlagged: z.boolean(),
        rating: z.number(),
        openHours: z.string(),
        isOpen: z.boolean(),
        priceBand: z.number(),
        distanceKm: z.number(),
        travelMinutes: z.number(),
      })
      .passthrough(),
    userConstraints: z
      .object({
        diet: z.string(),
        allergens: z.array(z.string()),
        defaultBudget: z.number().nullable(),
      })
      .passthrough(),
    dishes: z.array(
      McpDishSummarySchema.extend({
        restaurantId: z.string(),
        estimatedDeliveryMinutes: z.number(),
        compatible: z.boolean(),
        incompatibleReason: z.string().nullable(),
      })
    ),
  })
  .passthrough();

export const CartOutputSchema = z
  .object({
    cartId: z.string(),
    restaurant: z
      .object({
        id: z.string(),
        name: z.string(),
        city: z.string(),
        cuisine: z.string(),
        isOpen: z.boolean(),
      })
      .passthrough()
      .nullable(),
    items: z.array(
      z
        .object({
          id: z.string(),
          dishId: z.string(),
          name: z.string(),
          vegType: z.string(),
          jainFriendly: z.boolean(),
          spiceLevel: z.number(),
          allergens: z.array(z.string()),
          unitPrice: z.number(),
          quantity: z.number().int(),
          lineTotal: z.number(),
          prepMinutes: z.number(),
          specialInstructions: z.string().nullable().optional(),
        })
        .passthrough()
    ),
    itemCount: z.number().int(),
    subtotal: z.number(),
    deliveryFee: z.number(),
    taxes: z.number(),
    total: z.number(),
    estimatedDeliveryMinutes: z.number().nullable(),
    requiresHighValueConfirmation: z.boolean(),
    withinDefaultBudget: z.boolean(),
    defaultBudget: z.number().nullable(),
  })
  .passthrough();

export const PreviewOrderOutputSchema = z
  .object({
    confirmationId: z.string(),
    expiresAt: z.string(),
    ttlSeconds: z.number(),
    restaurant: z
      .object({
        id: z.string(),
        name: z.string(),
        city: z.string(),
        cuisine: z.string(),
      })
      .passthrough(),
    items: z.array(
      z
        .object({
          dishId: z.string(),
          name: z.string(),
          vegType: z.string(),
          jainFriendly: z.boolean(),
          allergens: z.array(z.string()),
          unitPrice: z.number(),
          quantity: z.number().int(),
          lineTotal: z.number(),
        })
        .passthrough()
    ),
    subtotal: z.number(),
    deliveryFee: z.number(),
    taxes: z.number(),
    total: z.number(),
    deliveryAddress: z.string(),
    deliveryCity: z.string(),
    estimatedDeliveryMinutes: z.number(),
    requiresHighValueConfirmation: z.boolean(),
    highValueThresholdInr: z.number(),
    message: z.string(),
  })
  .passthrough();

export const OrderOutputSchema = z
  .object({
    id: z.string(),
    status: z.string(),
    restaurant: z
      .object({
        id: z.string(),
        name: z.string(),
        city: z.string(),
        cuisine: z.string(),
      })
      .passthrough(),
    items: z.array(
      z
        .object({
          dishId: z.string(),
          name: z.string(),
          unitPrice: z.number(),
          quantity: z.number().int(),
          lineTotal: z.number(),
          vegType: z.string(),
          allergens: z.array(z.string()),
        })
        .passthrough()
    ),
    subtotal: z.number(),
    deliveryFee: z.number(),
    taxes: z.number(),
    total: z.number(),
    deliveryAddress: z.string(),
    deliveryCity: z.string(),
    estimatedDeliveryMinutes: z.number(),
    confirmationId: z.string(),
    statusHistory: z.array(
      z
        .object({
          status: z.string(),
          note: z.string().nullable().optional(),
          timestamp: z.string(),
        })
        .passthrough()
    ),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .passthrough();

