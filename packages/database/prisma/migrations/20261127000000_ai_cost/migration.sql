-- Cost per AI turn (NFR-14): tokens and micro-dollars from the engine's usage report. Nullable: older turns and rule-only answers have none.
ALTER TABLE "chats" ADD COLUMN "aiInputTokens" INTEGER,
ADD COLUMN "aiOutputTokens" INTEGER,
ADD COLUMN "aiCostMicroUsd" INTEGER;
