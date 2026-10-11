-- Lagos Life community health centre: delivered purchases (pseudonymous player id) and anonymous per-case counts.
CREATE TABLE "chc_entitlements" (
    "purchaseId" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "deliveredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "chc_entitlements_pkey" PRIMARY KEY ("purchaseId")
);
CREATE INDEX "chc_entitlements_playerId_idx" ON "chc_entitlements"("playerId");

CREATE TABLE "chc_case_stats" (
    "caseId" TEXT NOT NULL,
    "lang" TEXT NOT NULL,
    "desk" TEXT NOT NULL,
    "plays" INTEGER NOT NULL DEFAULT 0,
    "correct" INTEGER NOT NULL DEFAULT 0,
    "soundsOk" INTEGER NOT NULL DEFAULT 0,
    "soundsOff" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "chc_case_stats_pkey" PRIMARY KEY ("caseId","lang","desk")
);
