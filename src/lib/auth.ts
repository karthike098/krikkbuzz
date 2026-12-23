import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { adminAuth } from './firebase-admin.ts';
import type { AuthUser, UserRole } from '../shared/types.ts';

// Ephemeral fallback avoids committing or hardcoding a JWT secret when env var is unset.
const JWT_SECRET = process.env['JWT_SECRET'] || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL = '7d';

const DEFAULT_ADMIN_EMAIL = (process.env['ADMIN_EMAIL'] || 'kadiyalakarthikeya@gmail.com')
  .trim()
  .toLowerCase();

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function signJwt(user: { id: number; uid: string; email: string; role: UserRole }): string {
  return jwt.sign(
    {
      sub: String(user.id),
      uid: user.uid,
      email: user.email,
      role: user.role,
    },
    JWT_SECRET,
    { algorithm: 'HS256', expiresIn: TOKEN_TTL },
  );
}

export function isConfiguredAdminEmail(email: string): boolean {
  return Boolean(email) && email.trim().toLowerCase() === DEFAULT_ADMIN_EMAIL;
}

export function toAuthUser(row: typeof users.$inferSelect): AuthUser {
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    displayName: row.displayName,
    role: row.role === 'admin' ? 'admin' : 'fan',
    points: row.points,
  };
}

export async function upsertFirebaseUser(
  uid: string,
  email: string,
  displayName?: string | null,
): Promise<AuthUser> {
  const normalizedEmail = email.trim().toLowerCase();
  const safeName =
    (displayName && displayName.trim()) ||
    normalizedEmail.split('@')[0] ||
    'Cricket Fan';
  const role: UserRole = isConfiguredAdminEmail(normalizedEmail) ? 'admin' : 'fan';

  try {
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (existing[0]) {
      const targetRole: UserRole =
        existing[0].role === 'admin' || role === 'admin' ? 'admin' : 'fan';
      const [updated] = await db
        .update(users)
        .set({
          uid,
          displayName: existing[0].displayName || safeName,
          role: targetRole,
        })
        .where(eq(users.id, existing[0].id))
        .returning();
      return toAuthUser(updated);
    }

    const [inserted] = await db
      .insert(users)
      .values({
        uid,
        email: normalizedEmail,
        displayName: safeName,
        role,
        points: 0,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email: normalizedEmail },
      })
      .returning();

    return toAuthUser(inserted);
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Authentication sync failed. Please try again.', { cause: error });
  }
}

export async function verifyBearerToken(token: string): Promise<AuthUser | null> {
  if (!token) return null;

  // Try HS256 application JWT first.
  try {
    const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] }) as {
      sub?: string;
      uid?: string;
      email?: string;
      role?: string;
    };
    const userId = Number(decoded.sub);
    if (Number.isInteger(userId) && userId > 0) {
      const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      if (row) return toAuthUser(row);
    }
    return null;
  } catch {
    // Not a local HS256 JWT; attempt Firebase ID token verification below.
  }

  try {
    const firebaseToken = await adminAuth.verifyIdToken(token);
    if (!firebaseToken.email) return null;
    return await upsertFirebaseUser(
      firebaseToken.uid,
      firebaseToken.email,
      firebaseToken.name,
    );
  } catch {
    return null;
  }
}

export async function isAdminClaimAvailable(): Promise<boolean> {
  if (process.env['ADMIN_PASSWORD'] && process.env['ADMIN_PASSWORD'].trim().length > 0) {
    return false;
  }
  const admins = await db
    .select({ id: users.id, passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.role, 'admin'));
  return !admins.some((a) => Boolean(a.passwordHash));
}
