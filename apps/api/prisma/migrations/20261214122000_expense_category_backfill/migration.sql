-- Backfill the default operating-expense categories for organizations that
-- existed before expense management was introduced. New organizations are
-- provisioned by the application, and this insert is safe to re-run.
INSERT INTO "expense_categories" (
    "id",
    "organization_id",
    "name",
    "name_key",
    "description",
    "updated_at"
)
SELECT
    gen_random_uuid(),
    organization."id",
    category."name",
    category."name_key",
    category."description",
    CURRENT_TIMESTAMP
FROM "organizations" AS organization
CROSS JOIN (
    VALUES
        ('Rent', 'rent', 'Shop rent and lease payments.'),
        ('Salaries', 'salaries', 'Staff salaries, wages, and bonuses.'),
        ('Utilities', 'utilities', 'Electricity, water, internet, and phone bills.'),
        ('Transport', 'transport', 'Delivery, fuel, and local transport.'),
        ('Packaging', 'packaging', 'Bags, boxes, and labelling supplies.'),
        ('Store Maintenance', 'store maintenance', 'Repairs, cleaning, and upkeep.'),
        ('Marketing', 'marketing', 'Advertising and promotional spend.'),
        ('Miscellaneous', 'miscellaneous', 'Other operating costs.')
) AS category("name", "name_key", "description")
ON CONFLICT ("organization_id", "name_key") DO NOTHING;
