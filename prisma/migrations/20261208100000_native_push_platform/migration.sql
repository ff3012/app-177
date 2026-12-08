-- iOS-Push (APNs): die Tabelle FcmToken speichert jetzt Geraete-Tokens beider Plattformen.
-- Bestehende Zeilen sind alle Android/FCM, daher der Standardwert ANDROID.
CREATE TYPE "NativePushPlatform" AS ENUM ('ANDROID', 'IOS');

ALTER TABLE "FcmToken" ADD COLUMN "platform" "NativePushPlatform" NOT NULL DEFAULT 'ANDROID';
