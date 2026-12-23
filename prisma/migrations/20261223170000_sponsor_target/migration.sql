-- Season target of a sponsor (goal, budget, loss when missed)
ALTER TABLE "Sponsor" ADD COLUMN IF NOT EXISTS "target" JSONB;
