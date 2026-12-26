import {
  AddToCartInputSchema,
  CancelOrderInputSchema,
  CartOutputSchema,
  GetMenuInputSchema,
  GetMenuOutputSchema,
  OrderOutputSchema,
  PlaceOrderInputSchema,
  PreviewOrderInputSchema,
  PreviewOrderOutputSchema,
  SearchRestaurantsInputSchema,
  SearchRestaurantsOutputSchema,
  TrackOrderInputSchema,
  ViewCartInputSchema,
} from '@twiggy/shared';
import {
  addToCart,
  cancelOrder,
  getMenu,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  viewCart,
} from '../services/commerce.js';
import { CommerceGuardrailError } from '../services/security.js';

export const MCP_TOOLS = [
  {
    name: 'search_restaurants',
    title: 'Search Restaurants',
    description:
      'Search restaurants and matching dishes filtered by city, cuisine, price, delivery ETA, rating, and open status. Automatically enforces the authenticated user dietary and allergen restrictions.',
    schema: SearchRestaurantsInputSchema,
    outputSchema: SearchRestaurantsOutputSchema,
    readOnlyHint: true,
    jsonParameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search keyword for restaurant name, cuisine, or dish name' },
        city: { type: 'string', description: 'City name (defaults to user profile city)' },
        cuisine: { type: 'string', description: 'Cuisine filter e.g. South Indian, North Indian, Biryani, Chinese, Desserts, Healthy, Seafood, Street Food' },
        diet: { type: 'string', description: 'Dietary filter (veg, nonveg, jain, eggetarian); cannot loosen user profile diet' },
        max_price: { type: 'number', description: 'Maximum dish price in INR' },
        max_eta_minutes: { type: 'number', description: 'Maximum estimated delivery time in minutes' },
        min_rating: { type: 'number', description: 'Minimum restaurant rating (0 to 5)' },
        open_only: { type: 'boolean', description: 'Only return currently open restaurants (default true)' },
        limit: { type: 'integer', description: 'Max restaurants to return (default 15)' },
      },
    },
    execute: async (userId, args) => await searchRestaurants(userId, args),
  },
  {
    name: 'get_menu',
    title: 'Get Restaurant Menu',
    description:
      'Retrieve a restaurant menu by restaurant_id (e.g. R001), filtered by dietary and allergen safety rules for the authenticated user.',
    schema: GetMenuInputSchema,
    outputSchema: GetMenuOutputSchema,
    readOnlyHint: true,
    jsonParameters: {
      type: 'object',
      properties: {
        restaurant_id: { type: 'string', description: 'Restaurant ID e.g. R001' },
        query: { type: 'string', description: 'Optional dish name search filter' },
        max_price: { type: 'number', description: 'Optional max dish price in INR' },
        min_spice: { type: 'integer', description: 'Optional minimum spice level (0-5)' },
        max_spice: { type: 'integer', description: 'Optional maximum spice level (0-5)' },
        include_incompatible: { type: 'boolean', description: 'Include incompatible dishes with reasons (default false)' },
      },
      required: ['restaurant_id'],
    },
    execute: async (userId, args) => await getMenu(userId, args),
  },
  {
    name: 'add_to_cart',
    title: 'Add or Update Cart Item',
    description:
      'Add a dish (e.g. D0001) to the authenticated user cart, update quantity, or replace an existing item. Enforces open restaurant status, diet (including Jain), allergens, and budget.',
    schema: AddToCartInputSchema,
    outputSchema: CartOutputSchema,
    destructiveHint: false,
    jsonParameters: {
      type: 'object',
      properties: {
        dish_id: { type: 'string', description: 'Dish ID e.g. D0001' },
        quantity: { type: 'integer', description: 'Quantity to add or set; 0 removes the dish' },
        mode: { type: 'string', enum: ['add', 'set'], description: 'add increments existing quantity; set sets exact quantity' },
        replace_dish_id: { type: 'string', description: 'Optional dish ID in cart to replace with this dish' },
        clear_existing: { type: 'boolean', description: 'Clear cart first when switching restaurants' },
        special_instructions: { type: 'string', description: 'Optional cooking instructions' },
      },
      required: ['dish_id'],
    },
    execute: async (userId, args) => await addToCart(userId, args),
  },
  {
    name: 'view_cart',
    title: 'View Cart',
    description:
      'View the authenticated user current shopping cart, totals, and estimated delivery time.',
    schema: ViewCartInputSchema,
    outputSchema: CartOutputSchema,
    readOnlyHint: true,
    jsonParameters: {
      type: 'object',
      properties: {},
    },
    execute: async (userId) => await viewCart(userId),
  },
  {
    name: 'preview_order',
    title: 'Preview Order',
    description:
      'Validate cart constraints, compute final order summary, and issue a short-lived cryptographic confirmation_id required by place_order.',
    schema: PreviewOrderInputSchema,
    outputSchema: PreviewOrderOutputSchema,
    readOnlyHint: false,
    jsonParameters: {
      type: 'object',
      properties: {
        delivery_address: { type: 'string', description: 'Optional delivery address override' },
      },
    },
    execute: async (userId, args) => await previewOrder(userId, args),
  },
  {
    name: 'place_order',
    title: 'Place Order',
    description:
      'Place the order using a valid confirmation_id obtained from preview_order. Rejects missing, expired, reused, modified-cart, or wrong-user confirmation IDs. Orders above INR 2000 require confirm_high_value=true.',
    schema: PlaceOrderInputSchema,
    outputSchema: OrderOutputSchema,
    destructiveHint: false,
    jsonParameters: {
      type: 'object',
      properties: {
        confirmation_id: { type: 'string', description: 'Cryptographic confirmation ID from preview_order' },
        confirm_high_value: { type: 'boolean', description: 'Must be true when order total exceeds INR 2000' },
      },
      required: ['confirmation_id'],
    },
    execute: async (userId, args) => await placeOrder(userId, args),
  },
  {
    name: 'track_order',
    title: 'Track Order',
    description:
      'Track the status and timeline of an order belonging to the authenticated user.',
    schema: TrackOrderInputSchema,
    outputSchema: OrderOutputSchema,
    readOnlyHint: true,
    jsonParameters: {
      type: 'object',
      properties: {
        order_id: { type: 'string', description: 'Order ID (defaults to most recent order if omitted)' },
      },
    },
    execute: async (userId, args) => await trackOrder(userId, args.order_id),
  },
  {
    name: 'cancel_order',
    title: 'Cancel Order',
    description:
      'Cancel an order belonging to the authenticated user if it has not gone out for delivery.',
    schema: CancelOrderInputSchema,
    outputSchema: OrderOutputSchema,
    destructiveHint: true,
    jsonParameters: {
      type: 'object',
      properties: {
        order_id: { type: 'string', description: 'Order ID to cancel' },
        reason: { type: 'string', description: 'Cancellation reason' },
      },
      required: ['order_id'],
    },
    execute: async (userId, args) => await cancelOrder(userId, args.order_id, args.reason),
  },
];

export async function executeMcpToolByName(userId, toolName, rawArgs) {
  const tool = MCP_TOOLS.find((t) => t.name === toolName);
  if (!tool) {
    return {
      ok: false,
      error: { error: 'UNKNOWN_TOOL', message: `Unknown MCP tool "${toolName}"` },
    };
  }

  try {
    const parsed = tool.schema.safeParse(rawArgs ?? {});
    if (!parsed.success) {
      return {
        ok: false,
        error: {
          error: 'VALIDATION_ERROR',
          message: `Invalid arguments for ${toolName}`,
          details: parsed.error.flatten(),
        },
      };
    }
    const result = await tool.execute(userId, parsed.data);
    return { ok: true, data: result };
  } catch (err) {
    if (err instanceof CommerceGuardrailError) {
      return {
        ok: false,
        error: {
          error: err.code,
          message: err.message,
          ...(err.details ?? {}),
        },
      };
    }
    return {
      ok: false,
      error: {
        error: 'INTERNAL_ERROR',
        message: err instanceof Error ? err.message : 'Unexpected tool error',
      },
    };
  }
}

