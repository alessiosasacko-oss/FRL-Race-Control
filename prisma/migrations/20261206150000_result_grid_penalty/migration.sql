-- Grid penalty from qualifying (places back on the race grid).
ALTER TABLE "RaceResult" ADD COLUMN IF NOT EXISTS "gridPenalty" INTEGER NOT NULL DEFAULT 0;
