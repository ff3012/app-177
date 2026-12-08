'use server';

import { prisma } from '@/lib/db/prisma';
import { requireUser } from '@/lib/auth/session';
import { signOut } from '@/lib/auth/auth.config';
import { verifyPassword } from '@/lib/password';
import { deleteAccount } from '@/lib/account/delete-account';

export interface DeleteAccountState {
  error?: string;
}

/**
 * Löscht (anonymisiert) das EIGENE Konto des angemeldeten Benutzers - nie das eines anderen, die Benutzer-ID
 * kommt ausschließlich aus der Sitzung. Passwort und Bestätigungshaken verhindern ein versehentliches Auslösen
 * (z. B. auf einem unbeaufsichtigten, noch angemeldeten Gerät).
 */
export async function deleteOwnAccount(_prevState: DeleteAccountState, formData: FormData): Promise<DeleteAccountState> {
  const user = await requireUser();

  const password = formData.get('password');
  if (typeof password !== 'string' || password.length === 0) {
    return { error: 'Bitte gib dein Passwort ein.' };
  }
  if (formData.get('confirm') !== 'on') {
    return { error: 'Bitte bestätige, dass dein Konto unwiderruflich gelöscht werden soll.' };
  }

  const dbUser = await prisma.user.findUnique({ where: { id: user.id }, select: { passwordHash: true } });
  if (!dbUser || !(await verifyPassword(password, dbUser.passwordHash))) {
    return { error: 'Das Passwort ist falsch.' };
  }

  const result = await deleteAccount(user.id);
  if (!result.ok) {
    return { error: result.error };
  }

  // Wirft intern NEXT_REDIRECT (wie logout-action.ts) - der Code danach läuft nie.
  await signOut({ redirectTo: '/login' });
  return {};
}
