import { prisma } from '@/lib/db/prisma';
import { assertPermission, canManageHeimatfeuerwehrFor } from '@/lib/auth/permissions';
import type { SessionUser } from '@/types/next-auth';

export interface OrganizationFeatures {
  atemschutz: boolean;
  facebook: boolean;
  bulletinBoard: boolean;
  monthlyDuties: boolean;
}

export type OrganizationFeatureKey = 'ATEMSCHUTZ' | 'FACEBOOK' | 'BULLETIN_BOARD' | 'MONTHLY_DUTIES';

const FEATURE_COLUMN = {
  ATEMSCHUTZ: 'featureAtemschutz',
  FACEBOOK: 'featureFacebook',
  BULLETIN_BOARD: 'featureBulletinBoard',
  MONTHLY_DUTIES: 'featureMonthlyDuties',
} as const;

/**
 * Einzige Lesequelle für die Funktions-Flags (Funktionsschalter-Brief.md) - für Server
 * Actions/Routen, die die Organisation noch nicht ohnehin per `select` geladen haben. Seiten, die die
 * Organisation bereits laden (admin/heimatfeuerwehr, meine-feuerwehr, dashboard/[token]), ergänzen
 * stattdessen ihr bestehendes `select` um die feature*-Spalten und lesen direkt - ein
 * zusätzlicher Query-Roundtrip wäre dort unnötig.
 */
export async function getOrganizationFeatures(organizationId: string): Promise<OrganizationFeatures> {
  const org = await prisma.organization.findUniqueOrThrow({
    where: { id: organizationId },
    select: { featureAtemschutz: true, featureFacebook: true, featureBulletinBoard: true, featureMonthlyDuties: true },
  });
  return {
    atemschutz: org.featureAtemschutz,
    facebook: org.featureFacebook,
    bulletinBoard: org.featureBulletinBoard,
    monthlyDuties: org.featureMonthlyDuties,
  };
}

/**
 * Schaltet ein Modul einer Feuerwehr ein oder aus (nur das Flag - Daten bleiben unangetastet) und vermerkt,
 * wer es wann geändert hat. Fachliche Fehler kommen als `{ error }` zurück, fehlendes Recht als ForbiddenError.
 */
export async function setOrganizationFeatureAs(
  user: SessionUser,
  organizationId: string,
  feature: OrganizationFeatureKey,
  enabled: boolean,
): Promise<{ error?: string }> {
  assertPermission(canManageHeimatfeuerwehrFor(user, organizationId));

  if (feature === 'FACEBOOK' && enabled) {
    const org = await prisma.organization.findUnique({
      where: { id: organizationId },
      select: { facebookPageId: true, facebookPageAccessToken: true },
    });
    if (!org?.facebookPageId || !org.facebookPageAccessToken) {
      return { error: 'Ohne hinterlegtes Zugangstoken kann Facebook nicht aktiviert werden.' };
    }
  }

  await prisma.organization.update({
    where: { id: organizationId },
    data: {
      [FEATURE_COLUMN[feature]]: enabled,
      featuresUpdatedAt: new Date(),
      featuresUpdatedByName: user.name,
    },
  });
  return {};
}
