'use server';

import { ForbiddenError } from '@/lib/auth/permissions';
import { requireUser } from '@/lib/auth/session';
import { readIcalTokenAs, regenerateIcalTokenAs, type AdminIcalInfo } from '@/lib/calendar/ical-token-access';

function messageOf(error: unknown, fallback: string): string {
  // Nur ForbiddenError (außerhalb des eigenen Verwaltungsbereichs) und "Benutzer nicht gefunden." sind für Admins lesbar;
  // alles andere (z. B. rohe Prisma-/DB-Texte) wird nie weitergereicht.
  if (error instanceof ForbiddenError) return error.message;
  if (error instanceof Error && error.message === 'Benutzer nicht gefunden.') return error.message;
  return fallback;
}

export async function getIcalLinkForUser(userId: string): Promise<{ error?: string; info?: AdminIcalInfo }> {
  const currentUser = await requireUser();
  try {
    return { info: await readIcalTokenAs(currentUser, userId) };
  } catch (error) {
    return { error: messageOf(error, 'Der iCAL-Link konnte nicht geladen werden.') };
  }
}

export async function regenerateIcalLinkForUser(
  userId: string,
): Promise<{ error?: string; info?: NonNullable<AdminIcalInfo> }> {
  const currentUser = await requireUser();
  try {
    return { info: await regenerateIcalTokenAs(currentUser, userId) };
  } catch (error) {
    return { error: messageOf(error, 'Der iCAL-Link konnte nicht erneuert werden.') };
  }
}
