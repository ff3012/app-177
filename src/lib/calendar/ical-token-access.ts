import { prisma } from '@/lib/db/prisma';
import { assertPermission, canManageUserRecord } from '@/lib/auth/permissions';
import type { SessionUser } from '@/types/next-auth';
import { buildIcalUrls } from './ical-token';
import { getIcalToken, regenerateIcalToken } from './ical-token-store';

export type AdminIcalInfo = { https: string; webcal: string; createdAt: string | null } | null;

async function loadManagedTarget(currentUser: SessionUser, targetUserId: string) {
  const target = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: { id: true, homeOrganizationId: true, isBezirksAdmin: true, isBezirksDrohnenAdmin: true },
  });
  if (!target) throw new Error('Benutzer nicht gefunden.');
  assertPermission(canManageUserRecord(currentUser, target));
  return target;
}

/** Liest den iCAL-Link eines Benutzers (nur im eigenen Verwaltungsbereich, siehe canManageUserRecord). */
export async function readIcalTokenAs(currentUser: SessionUser, targetUserId: string): Promise<AdminIcalInfo> {
  const target = await loadManagedTarget(currentUser, targetUserId);
  const info = await getIcalToken(target.id);
  if (!info) return null;
  return { ...buildIcalUrls(info.token), createdAt: info.createdAt.toISOString() };
}

/** Erzeugt/erneuert den Link. Der bisherige Link liefert danach 404 (Fehlerfall oder Weitergabe). */
export async function regenerateIcalTokenAs(
  currentUser: SessionUser,
  targetUserId: string,
): Promise<NonNullable<AdminIcalInfo>> {
  const target = await loadManagedTarget(currentUser, targetUserId);
  const info = await regenerateIcalToken(target.id);
  return { ...buildIcalUrls(info.token), createdAt: info.createdAt.toISOString() };
}
