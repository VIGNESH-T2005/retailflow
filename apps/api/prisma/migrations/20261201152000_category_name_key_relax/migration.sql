-- Category name keys are derived by the application with JavaScript's Unicode
-- case folding. PostgreSQL's lower() depends on the database locale, so it is
-- not a reliable cross-environment check for the stored key. Uniqueness of the
-- application-provided key is still enforced by the unique index.
ALTER TABLE "categories"
    DROP CONSTRAINT IF EXISTS "categories_name_key_check";
