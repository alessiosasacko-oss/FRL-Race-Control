-- Finanz-Regelwerk: schnellste Runde bis Platz X und Katalog fuer Bussgelder bei Regelverstoessen
ALTER TABLE "FinanceRuleSet" ADD COLUMN "fastestLapMaxPosition" INTEGER NOT NULL DEFAULT 12;
ALTER TABLE "FinanceRuleSet" ADD COLUMN "ruleViolationFines" JSONB NOT NULL DEFAULT '[]';
