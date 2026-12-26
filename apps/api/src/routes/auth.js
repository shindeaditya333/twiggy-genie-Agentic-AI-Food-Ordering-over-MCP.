import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import {
  EvalTokenInputSchema,
  ProfileUpdateSchema,
  getCityCoordinates,
  normalizeAllergens,
  normalizeCity,
  normalizeDiet,
} from '@twiggy/shared';
import { prisma } from '../db/prisma.js';
import { requireAuth, signAuthToken } from '../middleware/auth.js';
import {
  createEvalUserWithToken,
  formatCartResponse,
  getUserWithProfile,
} from '../services/commerce.js';

export const authRouter = Router();

const SignupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6).max(128),
  name: z.string().min(1).max(100),
  diet: z.string().optional().default('veg'),
  allergens: z.array(z.string()).optional().default([]),
  address: z.string().min(2).max(300).optional(),
  city: z.string().optional().default('Bengaluru'),
  defaultBudget: z.number().int().positive().nullable().optional(),
  spicePreference: z.number().int().min(0).max(5).nullable().optional(),
});

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

function formatUserResponse(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    isEvalUser: user.isEvalUser,
    profile: user.profile,
  };
}

authRouter.post('/auth/signup', async (req, res, next) => {
  try {
    const parsed = SignupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      res.status(409).json({ error: 'EMAIL_EXISTS', message: 'An account with this email already exists.' });
      return;
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const city = normalizeCity(parsed.data.city);
    const coords = getCityCoordinates(city);

    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        name: parsed.data.name.trim(),
        profile: {
          create: {
            diet: normalizeDiet(parsed.data.diet),
            allergens: normalizeAllergens(parsed.data.allergens),
            address: parsed.data.address?.trim() || `Central ${city}`,
            city,
            lat: coords.lat,
            lng: coords.lng,
            defaultBudget: parsed.data.defaultBudget ?? null,
            spicePreference: parsed.data.spicePreference ?? null,
          },
        },
        cart: { create: {} },
      },
      include: {
        profile: true,
        cart: {
          include: {
            restaurant: true,
            items: { include: { dish: true }, orderBy: { dishId: 'asc' } },
          },
        },
      },
    });

    const token = signAuthToken({ sub: user.id, email: user.email, isEvalUser: false });
    const cart = user.cart && user.profile ? formatCartResponse(user.cart, user.profile) : null;
    res.status(201).json({ token, user: formatUserResponse(user), cart });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/auth/login', async (req, res, next) => {
  try {
    const parsed = LoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        profile: true,
        cart: {
          include: {
            restaurant: true,
            items: { include: { dish: true }, orderBy: { dishId: 'asc' } },
          },
        },
      },
    });

    if (!user || user.isEvalUser) {
      res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' });
      return;
    }

    const valid = await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' });
      return;
    }

    const token = signAuthToken({ sub: user.id, email: user.email, isEvalUser: false });
    const cart = user.cart && user.profile ? formatCartResponse(user.cart, user.profile) : null;
    res.json({ token, user: formatUserResponse(user), cart });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/profile', requireAuth, async (req, res, next) => {
  try {
    const { user } = await getUserWithProfile(req.userId);
    res.json(formatUserResponse(user));
  } catch (err) {
    next(err);
  }
});

authRouter.put('/profile', requireAuth, async (req, res, next) => {
  try {
    const parsed = ProfileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }

    const { name, diet, allergens, address, city, defaultBudget, spicePreference } = parsed.data;
    const { profile: existingProfile } = await getUserWithProfile(req.userId);

    const nextCity = city ? normalizeCity(city) : existingProfile.city;
    const coords = city ? getCityCoordinates(nextCity) : { lat: existingProfile.lat, lng: existingProfile.lng };

    const updated = await prisma.user.update({
      where: { id: req.userId },
      data: {
        ...(name !== undefined ? { name: name.trim() } : {}),
        profile: {
          update: {
            ...(diet !== undefined ? { diet: normalizeDiet(diet) } : {}),
            ...(allergens !== undefined ? { allergens: normalizeAllergens(allergens) } : {}),
            ...(address !== undefined ? { address: address.trim() } : {}),
            ...(city !== undefined ? { city: nextCity, lat: coords.lat, lng: coords.lng } : {}),
            ...(defaultBudget !== undefined ? { defaultBudget } : {}),
            ...(spicePreference !== undefined ? { spicePreference } : {}),
          },
        },
      },
      include: { profile: true },
    });

    res.json(formatUserResponse(updated));
  } catch (err) {
    next(err);
  }
});

authRouter.post('/eval/token', async (req, res, next) => {
  try {
    const parsed = EvalTokenInputSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
      return;
    }

    const user = await createEvalUserWithToken(parsed.data);
    const token = signAuthToken({
      sub: user.id,
      email: user.email,
      isEvalUser: true,
    });

    res.status(200).json({ token });
  } catch (err) {
    next(err);
  }
});

