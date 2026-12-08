import { prisma } from '@/lib/db/prisma';
import { generateIcalToken } from './ical-token';

export interface IcalTokenInfo {
  token: string;
  createdAt: Date;
}

export async function getIcalToken(userId: string): Promise<IcalTokenInfo | null> {
  const row = await prisma.user.findUnique({ where: { id: userId }, select: { icalToken: true, icalTokenCreatedAt: true } });
  if (!row?.icalToken || !row.icalTokenCreatedAt) return null;
  return { token: row.icalToken, createdAt: row.icalTokenCreatedAt };
}

/** Erzeugt den Token nur, wenn noch keiner existiert (atomar über das `icalToken: null`-Kriterium, damit zwei
 * gleichzeitige Klicks nicht zwei verschiedene Links erzeugen). */
export async function createIcalTokenIfMissing(userId: string): Promise<IcalTokenInfo> {
  await prisma.user.updateMany({
    where: { id: userId, icalToken: null },
    data: { icalToken: generateIcalToken(), icalTokenCreatedAt: new Date() },
  });
  const info = await getIcalToken(userId);
  if (!info) throw new Error('iCAL-Token konnte nicht angelegt werden (Benutzer nicht gefunden?).');
  return info;
}

/** Ersetzt den Token immer; der alte Link liefert danach 404. */
export async function regenerateIcalToken(userId: string): Promise<IcalTokenInfo> {
  const token = generateIcalToken();
  const createdAt = new Date();
  await prisma.user.update({ where: { id: userId }, data: { icalToken: token, icalTokenCreatedAt: createdAt } });
  return { token, createdAt };
}
