-- Format checks defend the same invariants the API enforces, including that a
-- session row can only ever contain a SHA-256 token hash and never a raw token.
ALTER TABLE "sessions"
    ADD CONSTRAINT "sessions_token_hash_format_check"
    CHECK ("token_hash" ~ '^[0-9a-f]{64}$');

ALTER TABLE "branches"
    ADD CONSTRAINT "branches_code_format_check"
    CHECK ("code" ~ '^[A-Z0-9]{2,16}$');

ALTER TABLE "roles"
    ADD CONSTRAINT "roles_key_format_check"
    CHECK ("key" ~ '^[a-z][a-z0-9_-]{1,31}$');

ALTER TABLE "permissions"
    ADD CONSTRAINT "permissions_key_format_check"
    CHECK ("key" ~ '^[a-z][a-z0-9:_-]{1,63}$');

ALTER TABLE "users"
    ADD CONSTRAINT "users_display_name_check"
    CHECK (length(btrim("display_name")) >= 2);
