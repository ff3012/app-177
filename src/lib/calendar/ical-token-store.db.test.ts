import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/db/prisma';
import { createIcalTokenIfMissing, getIcalToken, regenerateIcalToken } from './ical-token-store';

// Nur gegen die LOKALE Entwicklungsdatenbank ausführen (siehe vitest.db.config.ts).
const RUN = `ical-store-${Date.now()}`;
let orgId = '';
let userId = '';

beforeAll(async () => {
  orgId = (await prisma.organization.create({ data: { name: `${RUN}-org`, nummer: `${RUN}-org`, type: 'ABSCHNITTSKOMMANDO' } })).id;
  userId = (
    await prisma.user.create({
      data: { email: `${RUN}@example.local`, passwordHash: 'x', firstName: 'A', lastName: 'B', homeOrganizationId: orgId },
    })
  ).id;
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: userId } });
  await prisma.organization.deleteMany({ where: { id: orgId } });
});

describe('ical-token-store', () => {
  it('hat zunächst keinen Token', async () => {
    expect(await getIcalToken(userId)).toBeNull();
  });

  it('createIcalTokenIfMissing legt einen Token an und liefert beim zweiten Aufruf denselben', async () => {
    const first = await createIcalTokenIfMissing(userId);
    expect(first.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const second = await createIcalTokenIfMissing(userId);
    expect(second.token).toBe(first.token);
    expect(second.createdAt.getTime()).toBe(first.createdAt.getTime());
    expect((await getIcalToken(userId))?.token).toBe(first.token);
  });

  it('regenerateIcalToken ersetzt den Token; der alte ist danach nirgends mehr gespeichert', async () => {
    const before = await createIcalTokenIfMissing(userId);
    const after = await regenerateIcalToken(userId);
    expect(after.token).not.toBe(before.token);
    expect(await prisma.user.count({ where: { icalToken: before.token } })).toBe(0);
    expect((await getIcalToken(userId))?.token).toBe(after.token);
  });
});
