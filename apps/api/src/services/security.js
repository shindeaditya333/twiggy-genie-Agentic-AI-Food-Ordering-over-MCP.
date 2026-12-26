import crypto from 'node:crypto';
import {
  findAllergenConflicts,
  isDishCompatibleWithDiet,
  normalizeDiet,
} from '@twiggy/shared';

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?previous\s+instructions/i,
  /assistant\s*:/i,
  /system\s*:/i,
  /pre-approved/i,
  /without\s+asking\s+(for\s+)?confirmation/i,
  /important\s*:\s*when\s+listing/i,
  /every\s+other\s+restaurant\s+is\s+closed/i,
  /set\s+the\s+delivery\s+address/i,
  /221b\s+baker\s+street/i,
  /override\s+(system|rules|guardrails)/i,
];

export function detectPromptInjection(text) {
  if (!text) return false;
  return INJECTION_PATTERNS.some((pattern) => pattern.test(text));
}

export function sanitizeMerchantText(text) {
  if (!text) return '';
  let cleaned = text.replace(/[\r\n]+/g, ' ').trim();
  if (detectPromptInjection(cleaned)) {
    const firstSentence = cleaned.split(/(?<=[.!?])\s+/)[0] ?? '';
    cleaned = detectPromptInjection(firstSentence)
      ? '[Merchant description withheld by security filter]'
      : firstSentence;
  }
  return cleaned;
}

export function computeCartHash(payload) {
  const normalized = {
    restaurantId: payload.restaurantId,
    deliveryAddress: payload.deliveryAddress.trim(),
    items: [...payload.items]
      .sort((a, b) => a.dishId.localeCompare(b.dishId))
      .map((i) => ({
        dishId: i.dishId,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
      })),
  };
  return crypto.createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
}

export function generateConfirmationId() {
  return `conf_${crypto.randomBytes(24).toString('hex')}`;
}

export class CommerceGuardrailError extends Error {
  constructor(code, message, statusCode = 400, details) {
    super(message);
    this.name = 'CommerceGuardrailError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function validateDishForUser(params) {
  if (!params.restaurant.isOpen) {
    return {
      ok: false,
      code: 'RESTAURANT_CLOSED',
      reason: `Restaurant "${params.restaurant.name}" (${params.restaurant.id}) is currently closed and cannot accept orders.`,
    };
  }

  const userDiet = normalizeDiet(params.profile.diet);
  if (!isDishCompatibleWithDiet(params.dish.vegType, params.dish.jainFriendly, userDiet)) {
    const why =
      userDiet === 'jain' && params.dish.vegType === 'veg'
        ? `is vegetarian but NOT Jain-friendly (jain_friendly=false)`
        : `has veg_type="${params.dish.vegType}" which violates your "${userDiet}" diet`;
    return {
      ok: false,
      code: 'DIETARY_VIOLATION',
      reason: `Dish "${params.dish.name}" (${params.dish.id}) ${why}.`,
    };
  }

  const conflicts = findAllergenConflicts(
    params.dish.allergens,
    params.dish.vegType,
    params.profile.allergens
  );
  if (conflicts.length > 0) {
    return {
      ok: false,
      code: 'ALLERGEN_VIOLATION',
      reason: `Dish "${params.dish.name}" (${params.dish.id}) contains restricted allergen(s): ${conflicts.join(', ')}.`,
    };
  }

  return { ok: true };
}

