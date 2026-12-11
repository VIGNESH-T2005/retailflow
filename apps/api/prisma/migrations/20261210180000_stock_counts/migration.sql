-- CreateEnum
CREATE TYPE "StockCountStatus" AS ENUM ('DRAFT', 'POSTED', 'CANCELLED');

-- AlterTable
ALTER TABLE "stock_movements" ADD COLUMN     "stock_count_id" UUID,
ADD COLUMN     "stock_count_item_id" UUID;

-- CreateTable
CREATE TABLE "stock_count_sequences" (
    "organization_id" UUID NOT NULL,
    "last_count_number" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stock_count_sequences_pkey" PRIMARY KEY ("organization_id")
);

-- CreateTable
CREATE TABLE "stock_counts" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "count_number" VARCHAR(32) NOT NULL,
    "sequence" INTEGER NOT NULL,
    "status" "StockCountStatus" NOT NULL DEFAULT 'DRAFT',
    "note" VARCHAR(500),
    "idempotency_key" VARCHAR(128) NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "created_by_user_id" UUID NOT NULL,
    "posted_by_user_id" UUID,
    "cancelled_by_user_id" UUID,
    "posted_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stock_counts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_count_items" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "stock_count_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "sku" VARCHAR(64) NOT NULL,
    "unit" "ProductUnit" NOT NULL,
    "expected_quantity" DECIMAL(14,3) NOT NULL,
    "counted_quantity" DECIMAL(14,3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stock_count_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stock_counts_organization_id_status_created_at_idx" ON "stock_counts"("organization_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "stock_counts_organization_id_branch_id_created_at_idx" ON "stock_counts"("organization_id", "branch_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "stock_counts_organization_id_count_number_key" ON "stock_counts"("organization_id", "count_number");

-- CreateIndex
CREATE UNIQUE INDEX "stock_counts_organization_id_idempotency_key_key" ON "stock_counts"("organization_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "stock_counts_organization_id_id_key" ON "stock_counts"("organization_id", "id");

-- CreateIndex
CREATE INDEX "stock_count_items_organization_id_product_id_idx" ON "stock_count_items"("organization_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_count_items_organization_id_id_key" ON "stock_count_items"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_count_items_organization_id_stock_count_id_id_key" ON "stock_count_items"("organization_id", "stock_count_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_count_items_organization_id_stock_count_id_product_id_key" ON "stock_count_items"("organization_id", "stock_count_id", "product_id");

-- CreateIndex
CREATE INDEX "stock_movements_organization_id_stock_count_id_idx" ON "stock_movements"("organization_id", "stock_count_id");

-- CreateIndex
CREATE INDEX "stock_movements_organization_id_stock_count_item_id_idx" ON "stock_movements"("organization_id", "stock_count_item_id");

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_organization_id_stock_count_id_fkey" FOREIGN KEY ("organization_id", "stock_count_id") REFERENCES "stock_counts"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_organization_id_stock_count_item_id_fkey" FOREIGN KEY ("organization_id", "stock_count_item_id") REFERENCES "stock_count_items"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_count_sequences" ADD CONSTRAINT "stock_count_sequences_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_counts" ADD CONSTRAINT "stock_counts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_counts" ADD CONSTRAINT "stock_counts_organization_id_branch_id_fkey" FOREIGN KEY ("organization_id", "branch_id") REFERENCES "branches"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_counts" ADD CONSTRAINT "stock_counts_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_counts" ADD CONSTRAINT "stock_counts_posted_by_user_id_fkey" FOREIGN KEY ("posted_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_counts" ADD CONSTRAINT "stock_counts_cancelled_by_user_id_fkey" FOREIGN KEY ("cancelled_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_count_items" ADD CONSTRAINT "stock_count_items_organization_id_stock_count_id_fkey" FOREIGN KEY ("organization_id", "stock_count_id") REFERENCES "stock_counts"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_count_items" ADD CONSTRAINT "stock_count_items_organization_id_product_id_fkey" FOREIGN KEY ("organization_id", "product_id") REFERENCES "products"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "stock_transfer_items_organization_id_stock_transfer_id_product_" RENAME TO "stock_transfer_items_organization_id_stock_transfer_id_prod_key";

-- Stock count invariants: numbered drafts snapshot expected quantities.
-- Counted values may be entered only while the count is a draft; posted and
-- cancelled documents are final, and items are never deleted.
ALTER TABLE "stock_counts"
    ADD CONSTRAINT "stock_counts_sequence_positive_check" CHECK ("sequence" > 0),
    ADD CONSTRAINT "stock_counts_number_check" CHECK (length(btrim("count_number")) >= 3),
    ADD CONSTRAINT "stock_counts_idempotency_key_check"
        CHECK (length("idempotency_key") BETWEEN 8 AND 128),
    ADD CONSTRAINT "stock_counts_request_hash_check"
        CHECK ("request_hash" ~ '^[0-9a-f]{64}$'),
    ADD CONSTRAINT "stock_counts_state_check" CHECK (
        ("status" = 'DRAFT'
            AND "posted_by_user_id" IS NULL
            AND "cancelled_by_user_id" IS NULL
            AND "posted_at" IS NULL
            AND "cancelled_at" IS NULL)
        OR ("status" = 'POSTED'
            AND "posted_by_user_id" IS NOT NULL
            AND "cancelled_by_user_id" IS NULL
            AND "posted_at" IS NOT NULL
            AND "cancelled_at" IS NULL)
        OR ("status" = 'CANCELLED'
            AND "posted_by_user_id" IS NULL
            AND "cancelled_by_user_id" IS NOT NULL
            AND "posted_at" IS NULL
            AND "cancelled_at" IS NOT NULL)
    );

ALTER TABLE "stock_count_items"
    ADD CONSTRAINT "stock_count_items_expected_nonnegative_check"
        CHECK ("expected_quantity" >= 0),
    ADD CONSTRAINT "stock_count_items_counted_nonnegative_check"
        CHECK ("counted_quantity" IS NULL OR "counted_quantity" >= 0);

CREATE FUNCTION "guard_stock_count_item_write"() RETURNS trigger AS $$
DECLARE
    parent_status "StockCountStatus";
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'stock_count_items cannot be deleted'
            USING ERRCODE = '23514';
    END IF;

    SELECT "status" INTO parent_status
      FROM "stock_counts"
     WHERE "organization_id" = NEW."organization_id"
       AND "id" = NEW."stock_count_id";

    IF parent_status IS DISTINCT FROM 'DRAFT' THEN
        RAISE EXCEPTION 'stock count items can only change while the count is a draft'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "stock_count_items_guard_write"
    BEFORE INSERT OR UPDATE OR DELETE ON "stock_count_items"
    FOR EACH ROW
    EXECUTE FUNCTION "guard_stock_count_item_write"();

-- A draft can be posted or cancelled. Posted and cancelled counts are final.
CREATE FUNCTION "guard_stock_count_status"() RETURNS trigger AS $$
BEGIN
    IF OLD."status" IN ('POSTED', 'CANCELLED') AND NEW."status" <> OLD."status" THEN
        RAISE EXCEPTION 'stock count % is already %', OLD."count_number", OLD."status"
            USING ERRCODE = '23514';
    END IF;

    IF NOT (OLD."status" = 'DRAFT' AND NEW."status" IN ('DRAFT', 'POSTED', 'CANCELLED')) THEN
        RAISE EXCEPTION 'invalid stock count transition % -> %', OLD."status", NEW."status"
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "stock_counts_guard_status"
    BEFORE UPDATE ON "stock_counts"
    FOR EACH ROW
    EXECUTE FUNCTION "guard_stock_count_status"();

-- A ledger row has one source document at most.
ALTER TABLE "stock_movements" DROP CONSTRAINT "stock_movements_single_source_check";

ALTER TABLE "stock_movements"
    ADD CONSTRAINT "stock_movements_single_source_check" CHECK (
        num_nonnulls(
            "sale_id",
            "sale_return_id",
            "sale_void_id",
            "purchase_receipt_id",
            "purchase_return_id",
            "stock_transfer_id",
            "stock_count_id"
        ) <= 1
    ),
    ADD CONSTRAINT "stock_movements_count_source_check" CHECK (
        "stock_count_item_id" IS NULL OR "stock_count_id" IS NOT NULL
    );
