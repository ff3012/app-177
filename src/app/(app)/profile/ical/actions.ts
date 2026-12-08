'use server';

import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth/session';
import { createIcalTokenIfMissing, regenerateIcalToken } from '@/lib/calendar/ical-token-store';

// Jedes Mitglied verwaltet ausschließlich den EIGENEN Link: die Benutzer-ID kommt aus der Sitzung, nie aus dem Formular.

export async function createOwnIcalToken(): Promise<void> {
  const user = await requireUser();
  await createIcalTokenIfMissing(user.id);
  revalidatePath('/profile/ical');
}

export async function regenerateOwnIcalToken(): Promise<void> {
  const user = await requireUser();
  await regenerateIcalToken(user.id);
  revalidatePath('/profile/ical');
}
