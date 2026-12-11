-- Store credit is a financial ledger: entries are appended and never edited or
-- deleted, matching the safeguards on payments, refunds, and credit notes.
CREATE FUNCTION "prevent_customer_credit_entry_mutation"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'customer credit entries are append-only'
        USING ERRCODE = '23514';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "customer_credit_entries_append_only"
    BEFORE UPDATE OR DELETE ON "customer_credit_entries"
    FOR EACH ROW
    EXECUTE FUNCTION "prevent_customer_credit_entry_mutation"();
