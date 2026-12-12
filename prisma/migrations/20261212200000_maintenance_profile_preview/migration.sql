-- Wartungsmodus: Profil-Vorschau – registrierte Fahrer sehen während der Wartung nur ihr eigenes Profil und die Einstellungen.
ALTER TABLE "MaintenanceMode" ADD COLUMN IF NOT EXISTS "profilePreview" BOOLEAN NOT NULL DEFAULT false;
