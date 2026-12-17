import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import {
  ensureGlobalSeedData,
  provisionPersonalHouseholdForUser,
} from './seedData.ts';

export async function resolveCallerContext(decoded: DecodedIdToken) {
  await ensureGlobalSeedData();

  const uid = decoded.uid;
  const email = decoded.email ?? `${uid}@eainshinma.local`;
  const displayName =
    (typeof decoded.name === 'string' && decoded.name.trim()) ||
    email.split('@')[0] ||
    'Mom';

  const existing = await db
    .select()
    .from(users)
    .where(eq(users.uid, uid))
    .limit(1);

  let user = existing[0];
  if (!user) {
    const inserted = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName,
        township: 'Yankin',
        verifiedRole: null,
        isVerified: false,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email },
      })
      .returning();
    user = inserted[0];
  }

  const { household, member } = await provisionPersonalHouseholdForUser({
    id: user.id,
    displayName: user.displayName,
  });

  return { user, household, member };
}
