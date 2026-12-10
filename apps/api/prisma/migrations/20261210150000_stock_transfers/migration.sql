-- CreateEnum
CREATE TYPE "StockTransferStatus" AS ENUM ('DRAFT', 'DISPATCHED', 'RECEIVED', 'CANCELLED');

-- AlterTable
ALTER TABLE "stock_movements" ADD COLUMN     "stock_transfer_id" UUID,
ADD COLUMN     "stock_transfer_item_id" UUID;

-- CreateTable
CREATE TABLE "stock_transfer_sequences" (
    "organization_id" UUID NOT NULL,
    "last_transfer_number" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stock_transfer_sequences_pkey" PRIMARY KEY ("organization_id")
);

-- CreateTable
CREATE TABLE "stock_transfers" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "from_branch_id" UUID NOT NULL,
    "to_branch_id" UUID NOT NULL,
    "transfer_number" VARCHAR(32) NOT NULL,
    "sequence" INTEGER NOT NULL,
    "status" "StockTransferStatus" NOT NULL DEFAULT 'DRAFT',
    "note" VARCHAR(500),
    "idempotency_key" VARCHAR(128) NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "created_by_user_id" UUID NOT NULL,
    "dispatched_by_user_id" UUID,
    "received_by_user_id" UUID,
    "cancelled_by_user_id" UUID,
    "dispatched_at" TIMESTAMPTZ(3),
    "received_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stock_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_transfer_items" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "stock_transfer_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "sku" VARCHAR(64) NOT NULL,
    "unit" "ProductUnit" NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_transfer_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stock_transfers_organization_id_status_created_at_idx" ON "stock_transfers"("organization_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "stock_transfers_organization_id_from_branch_id_created_at_idx" ON "stock_transfers"("organization_id", "from_branch_id", "created_at");

-- CreateIndex
CREATE INDEX "stock_transfers_organization_id_to_branch_id_created_at_idx" ON "stock_transfers"("organization_id", "to_branch_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfers_organization_id_transfer_number_key" ON "stock_transfers"("organization_id", "transfer_number");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfers_organization_id_idempotency_key_key" ON "stock_transfers"("organization_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfers_organization_id_id_key" ON "stock_transfers"("organization_id", "id");

-- CreateIndex
CREATE INDEX "stock_transfer_items_organization_id_product_id_idx" ON "stock_transfer_items"("organization_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfer_items_organization_id_id_key" ON "stock_transfer_items"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfer_items_organization_id_stock_transfer_id_id_key" ON "stock_transfer_items"("organization_id", "stock_transfer_id", "id");

-- CreateIndex
CREATE INDEX "stock_movements_organization_id_stock_transfer_id_idx" ON "stock_movements"("organization_id", "stock_transfer_id");

-- CreateIndex
CREATE INDEX "stock_movements_organization_id_stock_transfer_item_id_idx" ON "stock_movements"("organization_id", "stock_transfer_item_id");

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_organization_id_stock_transfer_id_fkey" FOREIGN KEY ("organization_id", "stock_transfer_id") REFERENCES "stock_transfers"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_organization_id_stock_transfer_item_id_fkey" FOREIGN KEY ("organization_id", "stock_transfer_item_id") REFERENCES "stock_transfer_items"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfer_sequences" ADD CONSTRAINT "stock_transfer_sequences_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_organization_id_from_branch_id_fkey" FOREIGN KEY ("organization_id", "from_branch_id") REFERENCES "branches"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_organization_id_to_branch_id_fkey" FOREIGN KEY ("organization_id", "to_branch_id") REFERENCES "branches"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_dispatched_by_user_id_fkey" FOREIGN KEY ("dispatched_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_received_by_user_id_fkey" FOREIGN KEY ("received_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_cancelled_by_user_id_fkey" FOREIGN KEY ("cancelled_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_organization_id_stock_transfer_id_fkey" FOREIGN KEY ("organization_id", "stock_transfer_id") REFERENCES "stock_transfers"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_organization_id_product_id_fkey" FOREIGN KEY ("organization_id", "product_id") REFERENCES "products"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Transfer invariants: distinct branches, well-formed documents, and a
-- timestamped state machine. Items are written once and never mutated; stock
-- only moves on dispatch and receipt.
ALTER TABLE "stock_transfers"
    ADD CONSTRAINT "stock_transfers_branches_differ_check"
        CHECK ("from_branch_id" <> "to_branch_id"),
    ADD CONSTRAINT "stock_transfers_sequence_positive_check" CHECK ("sequence" > 0),
    ADD CONSTRAINT "stock_transfers_number_check" CHECK (length(btrim("transfer_number")) >= 3),
    ADD CONSTRAINT "stock_transfers_idempotency_key_check"
        CHECK (length("idempotency_key") BETWEEN 8 AND 128),
    ADD CONSTRAINT "stock_transfers_request_hash_check"
        CHECK ("request_hash" ~ '^[0-9a-f]{64}$'),
    ADD CONSTRAINT "stock_transfers_state_check" CHECK (
        ("status" = 'DRAFT'
            AND "dispatched_by_user_id" IS NULL
            AND "received_by_user_id" IS NULL
            AND "cancelled_by_user_id" IS NULL
            AND "dispatched_at" IS NULL
            AND "received_at" IS NULL
            AND "cancelled_at" IS NULL)
        OR ("status" = 'DISPATCHED'
            AND "dispatched_by_user_id" IS NOT NULL
            AND "received_by_user_id" IS NULL
            AND "cancelled_by_user_id" IS NULL
            AND "dispatched_at" IS NOT NULL
            AND "received_at" IS NULL
            AND "cancelled_at" IS NULL)
        OR ("status" = 'RECEIVED'
            AND "dispatched_by_user_id" IS NOT NULL
            AND "received_by_user_id" IS NOT NULL
            AND "cancelled_by_user_id" IS NULL
            AND "dispatched_at" IS NOT NULL
            AND "received_at" IS NOT NULL
            AND "cancelled_at" IS NULL)
        OR ("status" = 'CANCELLED'
            AND "dispatched_by_user_id" IS NULL
            AND "received_by_user_id" IS NULL
            AND "cancelled_by_user_id" IS NOT NULL
            AND "dispatched_at" IS NULL
            AND "received_at" IS NULL
            AND "cancelled_at" IS NOT NULL)
    );

ALTER TABLE "stock_transfer_items"
    ADD CONSTRAINT "stock_transfer_items_quantity_positive_check" CHECK ("quantity" > 0);

CREATE UNIQUE INDEX "stock_transfer_items_organization_id_stock_transfer_id_product_id_key"
    ON "stock_transfer_items"("organization_id", "stock_transfer_id", "product_id");

CREATE FUNCTION "prevent_stock_transfer_item_mutation"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'stock_transfer_items are append-only'
        USING ERRCODE = '23514';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "stock_transfer_items_append_only"
    BEFORE UPDATE OR DELETE ON "stock_transfer_items"
    FOR EACH ROW
    EXECUTE FUNCTION "prevent_stock_transfer_item_mutation"();

-- A draft can be dispatched or cancelled; a dispatched transfer can only be
-- received. Received and cancelled documents are final.
CREATE FUNCTION "guard_stock_transfer_status"() RETURNS trigger AS $$
BEGIN
    IF OLD."status" IN ('RECEIVED', 'CANCELLED') AND NEW."status" <> OLD."status" THEN
        RAISE EXCEPTION 'stock transfer % is already %', OLD."transfer_number", OLD."status"
            USING ERRCODE = '23514';
    END IF;

    IF NOT (
        (OLD."status" = 'DRAFT' AND NEW."status" IN ('DRAFT', 'DISPATCHED', 'CANCELLED'))
        OR (OLD."status" = 'DISPATCHED' AND NEW."status" IN ('DISPATCHED', 'RECEIVED'))
    ) THEN
        RAISE EXCEPTION 'invalid stock transfer transition % -> %', OLD."status", NEW."status"
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "stock_transfers_guard_status"
    BEFORE UPDATE ON "stock_transfers"
    FOR EACH ROW
    EXECUTE FUNCTION "guard_stock_transfer_status"();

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
            "stock_transfer_id"
        ) <= 1
    );
