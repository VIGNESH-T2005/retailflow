-- Preserve the order in which tenders were captured so refunds are always
-- allocated back to the original payment sequence, never to a random UUID.
ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "sequence" INTEGER;

-- The backfill touches historical rows, so pause the append-only guard inside
-- this migration's transaction. The table rewrite lock is held until commit.
ALTER TABLE "payments" DISABLE TRIGGER "payments_append_only";

WITH "numbered" AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "sale_id"
      ORDER BY "created_at" ASC, "id" ASC
    ) AS "sequence"
  FROM "payments"
)
UPDATE "payments" AS "payment"
SET "sequence" = "numbered"."sequence"
FROM "numbered"
WHERE "payment"."id" = "numbered"."id";

ALTER TABLE "payments" ENABLE TRIGGER "payments_append_only";

ALTER TABLE "payments" ALTER COLUMN "sequence" SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'payments_sequence_positive'
      AND conrelid = 'payments'::regclass
  ) THEN
    ALTER TABLE "payments"
      ADD CONSTRAINT "payments_sequence_positive" CHECK ("sequence" > 0);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "payments_sale_id_sequence_key"
  ON "payments" ("sale_id", "sequence");
