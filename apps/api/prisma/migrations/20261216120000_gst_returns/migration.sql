-- AlterTable
ALTER TABLE "products" ADD COLUMN     "hsn_code" VARCHAR(8);

-- AlterTable
ALTER TABLE "sale_items" ADD COLUMN     "hsn_code" VARCHAR(8);

-- AlterTable
ALTER TABLE "tax_settings" ADD COLUMN     "last_gst_return_number" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "gst_returns" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID,
    "return_number" VARCHAR(32) NOT NULL,
    "sequence" INTEGER NOT NULL,
    "period_start" DATE NOT NULL,
    "period_end" DATE NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "timezone" VARCHAR(64) NOT NULL,
    "invoice_count" INTEGER NOT NULL,
    "credit_note_count" INTEGER NOT NULL,
    "taxable_total" DECIMAL(14,4) NOT NULL,
    "cgst_total" DECIMAL(14,4) NOT NULL,
    "sgst_total" DECIMAL(14,4) NOT NULL,
    "igst_total" DECIMAL(14,4) NOT NULL,
    "tax_total" DECIMAL(14,4) NOT NULL,
    "invoice_value" DECIMAL(14,4) NOT NULL,
    "snapshot" JSONB NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "filed_by_user_id" UUID NOT NULL,
    "filed_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gst_returns_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "gst_returns_organization_id_period_start_idx" ON "gst_returns"("organization_id", "period_start");

-- CreateIndex
CREATE UNIQUE INDEX "gst_returns_organization_id_id_key" ON "gst_returns"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "gst_returns_organization_id_return_number_key" ON "gst_returns"("organization_id", "return_number");

-- CreateIndex
CREATE UNIQUE INDEX "gst_returns_organization_id_idempotency_key_key" ON "gst_returns"("organization_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "gst_returns_organization_id_branch_id_period_start_key" ON "gst_returns"("organization_id", "branch_id", "period_start");

-- CreateIndex
CREATE UNIQUE INDEX "gst_returns_organization_id_all_branches_period_key" ON "gst_returns"("organization_id", "period_start") WHERE "branch_id" IS NULL;

-- AddForeignKey
ALTER TABLE "gst_returns" ADD CONSTRAINT "gst_returns_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gst_returns" ADD CONSTRAINT "gst_returns_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gst_returns" ADD CONSTRAINT "gst_returns_filed_by_user_id_fkey" FOREIGN KEY ("filed_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- HSN validation and GST return invariants
ALTER TABLE "products"
    ADD CONSTRAINT "products_hsn_code_check"
    CHECK ("hsn_code" IS NULL OR "hsn_code" ~ '^([0-9]{4}|[0-9]{6}|[0-9]{8})$');

ALTER TABLE "sale_items"
    ADD CONSTRAINT "sale_items_hsn_code_check"
    CHECK ("hsn_code" IS NULL OR "hsn_code" ~ '^([0-9]{4}|[0-9]{6}|[0-9]{8})$');

ALTER TABLE "gst_returns"
    ADD CONSTRAINT "gst_returns_sequence_check" CHECK ("sequence" > 0),
    ADD CONSTRAINT "gst_returns_period_check" CHECK ("period_end" >= "period_start"),
    ADD CONSTRAINT "gst_returns_invoice_count_check" CHECK ("invoice_count" >= 0),
    ADD CONSTRAINT "gst_returns_credit_note_count_check" CHECK ("credit_note_count" >= 0),
    ADD CONSTRAINT "gst_returns_tax_total_check" CHECK ("tax_total" = "cgst_total" + "sgst_total" + "igst_total"),
    ADD CONSTRAINT "gst_returns_invoice_value_check" CHECK ("invoice_value" = "taxable_total" + "tax_total");

CREATE FUNCTION "prevent_gst_return_mutation"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'filed GST returns are append-only'
        USING ERRCODE = '23514';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "gst_returns_append_only"
    BEFORE UPDATE OR DELETE ON "gst_returns"
    FOR EACH ROW
    EXECUTE FUNCTION "prevent_gst_return_mutation"();

-- Grant GST permissions to existing organizations. New organizations receive
-- the same grants from the system role setup.
INSERT INTO "permissions" ("id", "key", "description")
VALUES
  (gen_random_uuid(), 'gst:read', 'View GST return summaries and filing history'),
  (gen_random_uuid(), 'gst:file', 'File monthly GST returns')
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT role."id", permission."id"
FROM "roles" AS role
JOIN "permissions" AS permission
  ON permission."key" IN ('gst:read', 'gst:file')
WHERE role."key" IN ('owner', 'admin', 'manager')
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
