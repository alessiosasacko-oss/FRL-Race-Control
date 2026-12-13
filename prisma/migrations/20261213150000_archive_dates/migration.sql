-- Archiv: Zeitraum je Saison und Datum je Rennen.
ALTER TABLE "ArchiveSeason" ADD COLUMN IF NOT EXISTS "startsOn" DATE;
ALTER TABLE "ArchiveSeason" ADD COLUMN IF NOT EXISTS "endsOn" DATE;
ALTER TABLE "ArchiveRace" ADD COLUMN IF NOT EXISTS "raceDate" DATE;
