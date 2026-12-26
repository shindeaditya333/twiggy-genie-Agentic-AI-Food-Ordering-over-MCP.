import { AsyncLocalStorage } from 'node:async_hooks';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';

const authUserStore = new AsyncLocalStorage();

export function getRequestAuthContext() {
  return authUserStore.getStore() ?? null;
}

export function runWithAuthContext(auth, fn) {
  return authUserStore.run(
    { userId: auth.userId, userRecord: auth.userRecord ?? null },
    fn
  );
}

export function clearRequestAuthProfileCache() {
  const store = authUserStore.getStore();
  if (store) {
    store.userRecord = null;
  }
}

export function signAuthToken(payload) {
  return jwt.sign(payload, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
  });
}

export function verifyAuthToken(token) {
  const decoded = jwt.verify(token, env.jwtSecret);
  if (typeof decoded === 'string' || !decoded.sub) {
    throw new Error('Invalid token payload');
  }
  return {
    sub: String(decoded.sub),
    email: String(decoded.email ?? ''),
    isEvalUser: Boolean(decoded.isEvalUser),
  };
}

export function extractBearerToken(authHeader) {
  if (!authHeader) return null;
  const parts = authHeader.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer' || !parts[1]) {
    return null;
  }
  return parts[1];
}

export async function authenticateBearer(authHeader) {
  const token = extractBearerToken(authHeader);
  if (!token) {
    throw new Error('Missing or malformed Authorization Bearer token');
  }
  const payload = verifyAuthToken(token);
  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    include: { profile: true },
  });
  if (!user) {
    throw new Error('Authenticated user does not exist');
  }
  return {
    userId: user.id,
    email: user.email,
    isEvalUser: user.isEvalUser,
    userRecord: user,
  };
}

export async function requireAuth(req, res, next) {
  try {
    const queryToken = typeof req.query.token === 'string' ? req.query.token : undefined;
    const header = req.headers.authorization ?? (queryToken ? `Bearer ${queryToken}` : undefined);
    const auth = await authenticateBearer(header);
    req.userId = auth.userId;
    req.userEmail = auth.email;
    req.isEvalUser = auth.isEvalUser;
    authUserStore.run({ userId: auth.userId, userRecord: auth.userRecord }, () => {
      next();
    });
  } catch (err) {
    res.status(401).json({
      error: 'UNAUTHORIZED',
      message: err instanceof Error ? err.message : 'Authentication required',
    });
  }
}

