import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { assertPermission, canManageHeimatfeuerwehrFor } from '@/lib/auth/permissions';
import type { SessionUser } from '@/types/next-auth';
import { BULLETIN_MAX_CHARS, countBulletinChars, isBulletinEmpty, parseBulletinDoc } from './bulletin-doc';
import { allowedDutyMonths, currentMonthVienna, DUTY_MONTH_PATTERN, isAllowedDutyMonth, monthLabel } from './duty-months';

export interface SaveResult {
  error?: string;
}

export interface MonthlyDutyValues {
  vehicleCleaning: string;
  socialEvening: string;
}

const DUTY_FIELD_MAX = 80;

/**
 * Speichert das Schwarze Brett (input = null leert es). Fehlendes Recht: ForbiddenError; fachliche Fehler als
 * `{ error }`. Ein Dokument ohne Text wird wie "leer" als null gespeichert. Der Schalter selbst bleibt unberührt.
 */
export async function saveBulletinBoardAs(user: SessionUser, organizationId: string, input: unknown): Promise<SaveResult> {
  assertPermission(canManageHeimatfeuerwehrFor(user, organizationId));

  let board: Prisma.InputJsonValue | typeof Prisma.DbNull = Prisma.DbNull;
  if (input !== null) {
    const parsed = parseBulletinDoc(input);
    if (!parsed.ok) return { error: parsed.error };
    if (countBulletinChars(parsed.doc) > BULLETIN_MAX_CHARS) {
      return { error: `Das Schwarze Brett darf höchstens ${BULLETIN_MAX_CHARS} Zeichen enthalten.` };
    }
    if (!isBulletinEmpty(parsed.doc)) board = parsed.doc as Prisma.InputJsonValue;
  }

  await prisma.organization.update({
    where: { id: organizationId },
    data: { bulletinBoard: board, bulletinUpdatedAt: new Date(), bulletinUpdatedByName: user.name },
  });
  return {};
}

function normalizeDutyField(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/** Speichert die Diensteinteilung eines Monats (Upsert); nur aktueller Monat und die zwei folgenden. */
export async function saveMonthlyDutyAs(
  user: SessionUser,
  input: { organizationId: string; month: string; vehicleCleaning: string; socialEvening: string },
  now: Date = new Date(),
): Promise<SaveResult> {
  assertPermission(canManageHeimatfeuerwehrFor(user, input.organizationId));

  if (!DUTY_MONTH_PATTERN.test(input.month) || !isAllowedDutyMonth(input.month, now)) {
    return { error: 'Dieser Monat kann nicht bearbeitet werden.' };
  }
  const vehicleCleaning = normalizeDutyField(input.vehicleCleaning);
  const socialEvening = normalizeDutyField(input.socialEvening);
  if ((vehicleCleaning?.length ?? 0) > DUTY_FIELD_MAX || (socialEvening?.length ?? 0) > DUTY_FIELD_MAX) {
    return { error: `Höchstens ${DUTY_FIELD_MAX} Zeichen pro Feld.` };
  }

  await prisma.monthlyDuty.upsert({
    where: { organizationId_month: { organizationId: input.organizationId, month: input.month } },
    create: { organizationId: input.organizationId, month: input.month, vehicleCleaning, socialEvening },
    update: { vehicleCleaning, socialEvening },
  });
  return {};
}

/** Die drei bearbeitbaren Monate mit Beschriftung und Werten (leer = ''), für die Verwaltung. */
export async function getMonthlyDutiesForAdmin(
  organizationId: string,
  now: Date = new Date(),
): Promise<{ month: string; label: string; values: MonthlyDutyValues }[]> {
  const months = allowedDutyMonths(now);
  const rows = await prisma.monthlyDuty.findMany({ where: { organizationId, month: { in: months } } });
  return months.map((month) => {
    const row = rows.find((candidate) => candidate.month === month);
    return {
      month,
      label: monthLabel(month),
      values: { vehicleCleaning: row?.vehicleCleaning ?? '', socialEvening: row?.socialEvening ?? '' },
    };
  });
}

/** Eintrag des aktuellen Wiener Kalendermonats für das Dashboard (null = keiner angelegt). */
export async function getCurrentMonthlyDuty(
  organizationId: string,
  now: Date = new Date(),
): Promise<{ vehicleCleaning: string | null; socialEvening: string | null } | null> {
  const row = await prisma.monthlyDuty.findUnique({
    where: { organizationId_month: { organizationId, month: currentMonthVienna(now) } },
    select: { vehicleCleaning: true, socialEvening: true },
  });
  return row;
}
