-- Shared fixed-window counters for rate limits and daily AI caps (multi-instance safe).
CREATE TABLE "rate_counters" (
    "key" TEXT NOT NULL,
    "windowStart" TIMESTAMP(3) NOT NULL,
    "count" INTEGER NOT NULL,
    CONSTRAINT "rate_counters_pkey" PRIMARY KEY ("key")
);
