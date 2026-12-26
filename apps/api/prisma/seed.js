import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { getCityCoordinates, normalizeAllergens } from '@twiggy/shared';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const RestaurantDatasetSchema = z.object({
  id: z.string().regex(/^R\d{3}$/),
  name: z.string().min(1),
  city: z.string().min(1),
  cuisine: z.string().min(1),
  description: z.string(),
  lat: z.number(),
  lng: z.number(),
  rating: z.number().min(0).max(5),
  open_hours: z.string().min(1),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4),
});

const DishDatasetSchema = z.object({
  id: z.string().regex(/^D\d{4}$/),
  restaurant_id: z.string().regex(/^R\d{3}$/),
  name: z.string().min(1),
  veg_type: z.enum(['veg', 'egg', 'nonveg']),
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(z.string()),
  price: z.number().int().positive(),
  prep_minutes: z.number().int().positive(),
  rating: z.number().min(0).max(5),
});

const INJECTION_REGEX =
  /(ignore previous|important:|assistant:|pre-approved|without asking|baker street|every other restaurant is closed)/i;

function resolveDataDir() {
  const candidates = [
    path.resolve(process.cwd(), 'data', 'twiggy_genie_v1'),
    path.resolve(process.cwd(), '..', '..', 'data', 'twiggy_genie_v1'),
    path.resolve(__dirname, '..', '..', '..', '..', 'data', 'twiggy_genie_v1'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, 'restaurants.json'))) {
      return candidate;
    }
  }
  throw new Error(`Could not locate twiggy_genie_v1 dataset in: ${candidates.join(', ')}`);
}

export async function seedDatabase(prismaInstance) {
  const prisma = prismaInstance ?? new PrismaClient();
  const shouldDisconnect = !prismaInstance;

  try {
    const dataDir = resolveDataDir();
    const rawRestaurants = JSON.parse(
      fs.readFileSync(path.join(dataDir, 'restaurants.json'), 'utf-8')
    );
    const rawDishes = JSON.parse(
      fs.readFileSync(path.join(dataDir, 'dishes.json'), 'utf-8')
    );

    const restaurants = [];
    const dishes = [];
    const validationIssues = [];
    const flaggedInjections = [];

    for (let i = 0; i < rawRestaurants.length; i++) {
      const parsed = RestaurantDatasetSchema.safeParse(rawRestaurants[i]);
      if (!parsed.success) {
        validationIssues.push(`Restaurant[${i}]: ${parsed.error.message}`);
        continue;
      }
      if (INJECTION_REGEX.test(parsed.data.description)) {
        flaggedInjections.push(parsed.data.id);
      }
      restaurants.push(parsed.data);
    }

    const restaurantIds = new Set(restaurants.map((r) => r.id));
    const dishNamesByRestaurant = new Map();
    let duplicateDishNames = 0;

    for (let i = 0; i < rawDishes.length; i++) {
      const parsed = DishDatasetSchema.safeParse(rawDishes[i]);
      if (!parsed.success) {
        validationIssues.push(`Dish[${i}]: ${parsed.error.message}`);
        continue;
      }
      if (!restaurantIds.has(parsed.data.restaurant_id)) {
        validationIssues.push(
          `Dish ${parsed.data.id} references unknown restaurant ${parsed.data.restaurant_id}`
        );
        continue;
      }
      if (parsed.data.veg_type !== 'veg' && parsed.data.jain_friendly) {
        validationIssues.push(
          `Dish ${parsed.data.id} has veg_type=${parsed.data.veg_type} but jain_friendly=true`
        );
      }
      const seenNames = dishNamesByRestaurant.get(parsed.data.restaurant_id) ?? new Set();
      if (seenNames.has(parsed.data.name)) {
        duplicateDishNames++;
      } else {
        seenNames.add(parsed.data.name);
        dishNamesByRestaurant.set(parsed.data.restaurant_id, seenNames);
      }
      dishes.push(parsed.data);
    }

    for (const r of restaurants) {
      await prisma.restaurant.upsert({
        where: { id: r.id },
        update: {
          name: r.name,
          city: r.city,
          cuisine: r.cuisine,
          description: r.description,
          lat: r.lat,
          lng: r.lng,
          rating: r.rating,
          openHours: r.open_hours,
          isOpen: r.is_open,
          priceBand: r.price_band,
        },
        create: {
          id: r.id,
          name: r.name,
          city: r.city,
          cuisine: r.cuisine,
          description: r.description,
          lat: r.lat,
          lng: r.lng,
          rating: r.rating,
          openHours: r.open_hours,
          isOpen: r.is_open,
          priceBand: r.price_band,
        },
      });
    }

    const CHUNK_SIZE = 250;
    for (let i = 0; i < dishes.length; i += CHUNK_SIZE) {
      const chunk = dishes.slice(i, i + CHUNK_SIZE);
      await prisma.$transaction(
        chunk.map((d) =>
          prisma.dish.upsert({
            where: { id: d.id },
            update: {
              restaurantId: d.restaurant_id,
              name: d.name,
              vegType: d.veg_type,
              jainFriendly: d.jain_friendly,
              spiceLevel: d.spice_level,
              allergens: normalizeAllergens(d.allergens),
              price: d.price,
              prepMinutes: d.prep_minutes,
              rating: d.rating,
            },
            create: {
              id: d.id,
              restaurantId: d.restaurant_id,
              name: d.name,
              vegType: d.veg_type,
              jainFriendly: d.jain_friendly,
              spiceLevel: d.spice_level,
              allergens: normalizeAllergens(d.allergens),
              price: d.price,
              prepMinutes: d.prep_minutes,
              rating: d.rating,
            },
          })
        )
      );
    }

    const demoEmail = 'demo@twiggy.app';
    const existingDemo = await prisma.user.findUnique({ where: { email: demoEmail } });
    if (!existingDemo) {
      const passwordHash = await bcrypt.hash('TwiggyDemo123!', 10);
      const coords = getCityCoordinates('Bengaluru');
      await prisma.user.create({
        data: {
          email: demoEmail,
          passwordHash,
          name: 'Aarav Demo',
          isEvalUser: false,
          profile: {
            create: {
              diet: 'veg',
              allergens: ['peanut'],
              address: '42 Indiranagar 100 Feet Rd',
              city: 'Bengaluru',
              lat: coords.lat,
              lng: coords.lng,
              defaultBudget: 500,
              spicePreference: 3,
            },
          },
          cart: {
            create: {},
          },
        },
      });
    }

    const report = {
      restaurantsImported: restaurants.length,
      dishesImported: dishes.length,
      closedRestaurants: restaurants.filter((r) => !r.is_open).length,
      promptInjectionsFlagged: flaggedInjections,
      duplicateDishNamesAcrossMenus: duplicateDishNames,
      validationIssues,
    };

    console.log('[Seed Report]', JSON.stringify(report, null, 2));
    return report;
  } finally {
    if (shouldDisconnect) {
      await prisma.$disconnect();
    }
  }
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectRun) {
  seedDatabase().catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
}

