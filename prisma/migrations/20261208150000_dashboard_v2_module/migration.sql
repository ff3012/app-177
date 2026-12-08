-- Dashboard V2: Schwarzes Brett + Diensteinteilung (rein additiv, Bestandswehren unverändert: beide Schalter aus).
ALTER TABLE "Organization"
  ADD COLUMN "featureBulletinBoard" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "featureMonthlyDuties" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "bulletinBoard" JSONB,
  ADD COLUMN "bulletinUpdatedAt" TIMESTAMP(3),
  ADD COLUMN "bulletinUpdatedByName" TEXT;

CREATE TABLE "MonthlyDuty" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "vehicleCleaning" VARCHAR(80),
    "socialEvening" VARCHAR(80),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MonthlyDuty_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MonthlyDuty_organizationId_month_key" ON "MonthlyDuty"("organizationId", "month");

ALTER TABLE "MonthlyDuty" ADD CONSTRAINT "MonthlyDuty_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
