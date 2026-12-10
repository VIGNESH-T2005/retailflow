-- AlterTable
ALTER TABLE "tax_settings" ADD COLUMN     "last_day_close_number" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "day_closes" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "close_number" VARCHAR(32) NOT NULL,
    "sequence" INTEGER NOT NULL,
    "business_date" DATE NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "timezone" VARCHAR(64) NOT NULL,
    "bill_count" INTEGER NOT NULL,
    "sales_total" DECIMAL(14,4) NOT NULL,
    "returns_total" DECIMAL(14,4) NOT NULL,
    "voids_total" DECIMAL(14,4) NOT NULL,
    "net_sales" DECIMAL(14,4) NOT NULL,
    "expected_cash" DECIMAL(14,4) NOT NULL,
    "counted_cash" DECIMAL(14,4) NOT NULL,
    "cash_variance" DECIMAL(14,4) NOT NULL,
    "notes" VARCHAR(500),
    "snapshot" JSONB NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "closed_by_user_id" UUID NOT NULL,
    "closed_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "day_closes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "day_closes_organization_id_business_date_idx" ON "day_closes"("organization_id", "business_date");

-- CreateIndex
CREATE UNIQUE INDEX "day_closes_organization_id_id_key" ON "day_closes"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "day_closes_organization_id_close_number_key" ON "day_closes"("organization_id", "close_number");

-- CreateIndex
CREATE UNIQUE INDEX "day_closes_organization_id_idempotency_key_key" ON "day_closes"("organization_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "day_closes_organization_id_branch_id_business_date_key" ON "day_closes"("organization_id", "branch_id", "business_date");

-- AddForeignKey
ALTER TABLE "day_closes" ADD CONSTRAINT "day_closes_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "day_closes" ADD CONSTRAINT "day_closes_organization_id_branch_id_fkey" FOREIGN KEY ("organization_id", "branch_id") REFERENCES "branches"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "day_closes" ADD CONSTRAINT "day_closes_closed_by_user_id_fkey" FOREIGN KEY ("closed_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Day close invariants
ALTER TABLE "day_closes"
    ADD CONSTRAINT "day_closes_bill_count_check" CHECK ("bill_count" >= 0),
    ADD CONSTRAINT "day_closes_sequence_check" CHECK ("sequence" > 0),
    ADD CONSTRAINT "day_closes_negative_cash_check" CHECK ("counted_cash" >= 0),
    ADD CONSTRAINT "day_closes_net_sales_check" CHECK ("net_sales" = "sales_total" - "returns_total" - "voids_total"),
    ADD CONSTRAINT "day_closes_cash_variance_check" CHECK ("cash_variance" = "counted_cash" - "expected_cash");

CREATE FUNCTION "prevent_day_close_mutation"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'day closes are append-only'
        USING ERRCODE = '23514';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "day_closes_append_only"
    BEFORE UPDATE OR DELETE ON "day_closes"
    FOR EACH ROW
    EXECUTE FUNCTION "prevent_day_close_mutation"();
