-- CreateEnum
CREATE TYPE "ReturnRefundDestination" AS ENUM ('ORIGINAL', 'STORE_CREDIT');

-- CreateEnum
CREATE TYPE "CustomerCreditEntryType" AS ENUM ('ISSUE', 'REDEEM', 'RESTORE');

-- AlterEnum
ALTER TYPE "PaymentMethod" ADD VALUE 'STORE_CREDIT';

-- AlterTable
ALTER TABLE "sale_returns" ADD COLUMN "refund_destination" "ReturnRefundDestination" NOT NULL DEFAULT 'ORIGINAL';

-- CreateTable
CREATE TABLE "customer_credit_entries" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "type" "CustomerCreditEntryType" NOT NULL,
    "amount" DECIMAL(14,4) NOT NULL,
    "balance_after" DECIMAL(14,4) NOT NULL,
    "sale_id" UUID,
    "payment_id" UUID,
    "sale_return_id" UUID,
    "refund_id" UUID,
    "note" VARCHAR(500),
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_credit_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "customer_credit_entries_organization_id_id_key" ON "customer_credit_entries"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_credit_entries_organization_id_refund_id_key" ON "customer_credit_entries"("organization_id", "refund_id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_credit_entries_organization_id_payment_id_type_key" ON "customer_credit_entries"("organization_id", "payment_id", "type");

-- CreateIndex
CREATE INDEX "customer_credit_entries_organization_id_customer_id_created_at_idx" ON "customer_credit_entries"("organization_id", "customer_id", "created_at");

-- CreateIndex
CREATE INDEX "customer_credit_entries_organization_id_branch_id_created_at_idx" ON "customer_credit_entries"("organization_id", "branch_id", "created_at");

-- AddForeignKey
ALTER TABLE "customer_credit_entries" ADD CONSTRAINT "customer_credit_entries_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_credit_entries" ADD CONSTRAINT "customer_credit_entries_organization_id_customer_id_fkey" FOREIGN KEY ("organization_id", "customer_id") REFERENCES "customers"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_credit_entries" ADD CONSTRAINT "customer_credit_entries_organization_id_branch_id_fkey" FOREIGN KEY ("organization_id", "branch_id") REFERENCES "branches"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_credit_entries" ADD CONSTRAINT "customer_credit_entries_organization_id_sale_id_fkey" FOREIGN KEY ("organization_id", "sale_id") REFERENCES "sales"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_credit_entries" ADD CONSTRAINT "customer_credit_entries_organization_id_sale_return_id_fkey" FOREIGN KEY ("organization_id", "sale_return_id") REFERENCES "sale_returns"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_credit_entries" ADD CONSTRAINT "customer_credit_entries_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_credit_entries" ADD CONSTRAINT "customer_credit_entries_refund_id_fkey" FOREIGN KEY ("refund_id") REFERENCES "refunds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_credit_entries" ADD CONSTRAINT "customer_credit_entries_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
