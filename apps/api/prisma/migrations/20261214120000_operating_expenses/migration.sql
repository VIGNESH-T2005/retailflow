-- Operating expenses are append-only financial history. Categories are
-- organization-scoped and can be deactivated without rewriting past expenses,
-- because each expense snapshots the category name it was recorded under.
CREATE TYPE "ExpensePaymentMethod" AS ENUM ('CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE');

CREATE TABLE "expense_categories" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "name_key" VARCHAR(80) NOT NULL,
    "description" VARCHAR(200),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "expense_categories_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "expense_sequences" (
    "organization_id" UUID NOT NULL,
    "last_expense_number" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "expense_sequences_pkey" PRIMARY KEY ("organization_id")
);

CREATE TABLE "expenses" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "expense_number" VARCHAR(32) NOT NULL,
    "sequence" INTEGER NOT NULL,
    "business_date" DATE NOT NULL,
    "category_name" VARCHAR(80) NOT NULL,
    "description" VARCHAR(200) NOT NULL,
    "amount" DECIMAL(14,4) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "method" "ExpensePaymentMethod" NOT NULL,
    "reference" VARCHAR(120),
    "notes" VARCHAR(500),
    "idempotency_key" VARCHAR(128) NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "expenses_amount_positive" CHECK ("amount" > 0)
);

CREATE TABLE "expense_voids" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "expense_id" UUID NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "voided_by_user_id" UUID NOT NULL,
    "voided_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "expense_voids_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "expense_categories_organization_id_name_key_key" ON "expense_categories"("organization_id", "name_key");
CREATE UNIQUE INDEX "expense_categories_organization_id_id_key" ON "expense_categories"("organization_id", "id");
CREATE INDEX "expense_categories_organization_id_is_active_idx" ON "expense_categories"("organization_id", "is_active");

CREATE UNIQUE INDEX "expenses_organization_id_expense_number_key" ON "expenses"("organization_id", "expense_number");
CREATE UNIQUE INDEX "expenses_organization_id_idempotency_key_key" ON "expenses"("organization_id", "idempotency_key");
CREATE UNIQUE INDEX "expenses_organization_id_id_key" ON "expenses"("organization_id", "id");
CREATE UNIQUE INDEX "expenses_organization_id_id_branch_id_key" ON "expenses"("organization_id", "id", "branch_id");
CREATE INDEX "expenses_organization_id_business_date_idx" ON "expenses"("organization_id", "business_date");
CREATE INDEX "expenses_organization_id_category_id_idx" ON "expenses"("organization_id", "category_id");
CREATE INDEX "expenses_organization_id_branch_id_idx" ON "expenses"("organization_id", "branch_id");

CREATE UNIQUE INDEX "expense_voids_organization_id_expense_id_key" ON "expense_voids"("organization_id", "expense_id");
CREATE UNIQUE INDEX "expense_voids_organization_id_idempotency_key_key" ON "expense_voids"("organization_id", "idempotency_key");
CREATE UNIQUE INDEX "expense_voids_organization_id_id_key" ON "expense_voids"("organization_id", "id");
CREATE INDEX "expense_voids_organization_id_voided_at_idx" ON "expense_voids"("organization_id", "voided_at");

ALTER TABLE "expense_categories" ADD CONSTRAINT "expense_categories_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "expense_sequences" ADD CONSTRAINT "expense_sequences_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "expenses" ADD CONSTRAINT "expenses_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_organization_id_branch_id_fkey" FOREIGN KEY ("organization_id", "branch_id") REFERENCES "branches"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_organization_id_category_id_fkey" FOREIGN KEY ("organization_id", "category_id") REFERENCES "expense_categories"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "expense_voids" ADD CONSTRAINT "expense_voids_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "expense_voids" ADD CONSTRAINT "expense_voids_organization_id_expense_id_fkey" FOREIGN KEY ("organization_id", "expense_id") REFERENCES "expenses"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "expense_voids" ADD CONSTRAINT "expense_voids_voided_by_user_id_fkey" FOREIGN KEY ("voided_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE FUNCTION "prevent_expense_mutation"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'operating expenses are append-only'
        USING ERRCODE = '23514';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "expenses_append_only"
    BEFORE UPDATE OR DELETE ON "expenses"
    FOR EACH ROW
    EXECUTE FUNCTION "prevent_expense_mutation"();

CREATE TRIGGER "expense_voids_append_only"
    BEFORE UPDATE OR DELETE ON "expense_voids"
    FOR EACH ROW
    EXECUTE FUNCTION "prevent_expense_mutation"();
