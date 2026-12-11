-- Store-credit refunds may target any original tender: the refund row keeps the
-- original payment for balance tracking while its method records the credit
-- issuance. Cash, UPI, and card refunds still have to match the original tender.
CREATE OR REPLACE FUNCTION "validate_refund_payment"() RETURNS trigger AS $$
DECLARE
    payment_sale_id UUID;
    payment_method "PaymentMethod";
    payment_amount NUMERIC(14,4);
    return_sale_id UUID;
    return_status "SaleReturnStatus";
    void_sale_id UUID;
    void_sale_status "SaleStatus";
BEGIN
    SELECT "sale_id", "method", "amount"
      INTO payment_sale_id, payment_method, payment_amount
      FROM "payments"
     WHERE "organization_id" = NEW."organization_id"
       AND "id" = NEW."original_payment_id";

    IF payment_sale_id IS NULL THEN
        RAISE EXCEPTION 'refund references an unknown payment'
            USING ERRCODE = '23514';
    END IF;

    IF NEW."sale_return_id" IS NOT NULL AND NEW."sale_void_id" IS NOT NULL THEN
        RAISE EXCEPTION 'a refund must belong to exactly one return or void'
            USING ERRCODE = '23514';
    ELSIF NEW."sale_return_id" IS NOT NULL THEN
        SELECT "sale_id", "status"
          INTO return_sale_id, return_status
          FROM "sale_returns"
         WHERE "organization_id" = NEW."organization_id"
           AND "id" = NEW."sale_return_id";

        IF return_sale_id IS NULL THEN
            RAISE EXCEPTION 'refund references an unknown return'
                USING ERRCODE = '23514';
        END IF;

        IF return_status <> 'PENDING_APPROVAL' THEN
            RAISE EXCEPTION 'refunds can only be recorded while a return is pending'
                USING ERRCODE = '23514';
        END IF;

        IF return_sale_id <> NEW."sale_id" THEN
            RAISE EXCEPTION 'refund does not belong to the same sale as the return'
                USING ERRCODE = '23514';
        END IF;
    ELSIF NEW."sale_void_id" IS NOT NULL THEN
        SELECT "sale_id"
          INTO void_sale_id
          FROM "sale_voids"
         WHERE "organization_id" = NEW."organization_id"
           AND "id" = NEW."sale_void_id";

        IF void_sale_id IS NULL OR void_sale_id <> NEW."sale_id" THEN
            RAISE EXCEPTION 'refund does not belong to the same sale as the void'
                USING ERRCODE = '23514';
        END IF;

        SELECT "status"
          INTO void_sale_status
          FROM "sales"
         WHERE "organization_id" = NEW."organization_id"
           AND "id" = NEW."sale_id";

        IF void_sale_status IS DISTINCT FROM 'COMPLETED' THEN
            RAISE EXCEPTION 'void refunds must be recorded before the sale is voided'
                USING ERRCODE = '23514';
        END IF;
    ELSE
        RAISE EXCEPTION 'a refund must belong to a return or a void'
            USING ERRCODE = '23514';
    END IF;

    IF payment_sale_id <> NEW."sale_id" THEN
        RAISE EXCEPTION 'refund does not belong to the payment sale'
            USING ERRCODE = '23514';
    END IF;

    IF NEW."method" <> payment_method AND NEW."method" <> 'STORE_CREDIT' THEN
        RAISE EXCEPTION 'refunds must use the original tender method or store credit'
            USING ERRCODE = '23514';
    END IF;

    IF NEW."amount" > payment_amount THEN
        RAISE EXCEPTION 'refund exceeds the original payment amount'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
