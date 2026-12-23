import type { NextFunction, Request, Response } from 'express';
import { verifyBearerToken } from '../lib/auth.ts';
import type { AuthUser } from '../shared/types.ts';

export interface AuthRequest extends Request {
  authUser?: AuthUser;
}

function extractBearer(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

export async function optionalAuth(
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const token = extractBearer(req);
  if (token) {
    try {
      const user = await verifyBearerToken(token);
      if (user) req.authUser = user;
    } catch (error) {
      console.error('Optional auth lookup error:', error);
    }
  }
  next();
}

export async function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const token = extractBearer(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  try {
    const user = await verifyBearerToken(token);
    if (!user) {
      res.status(401).json({ error: 'Invalid or expired session token.' });
      return;
    }
    req.authUser = user;
    next();
  } catch (error) {
    console.error('Auth verification failed:', error);
    res.status(401).json({ error: 'Unable to verify authentication token.' });
  }
}

export function requireAdmin(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.authUser.role !== 'admin') {
    res.status(403).json({ error: 'Administrator access required.' });
    return;
  }
  next();
}
