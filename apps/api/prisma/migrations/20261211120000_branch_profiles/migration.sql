-- Branch contact details and operating hours.
ALTER TABLE "branches"
    ADD COLUMN "address" VARCHAR(500),
    ADD COLUMN "phone" VARCHAR(32),
    ADD COLUMN "email" VARCHAR(254),
    ADD COLUMN "opens_at" VARCHAR(5),
    ADD COLUMN "closes_at" VARCHAR(5);

-- Hours are either both present or both absent, use 24-hour HH:MM, and never span zero minutes.
ALTER TABLE "branches"
    ADD CONSTRAINT "branches_operating_hours_check" CHECK (
        ("opens_at" IS NULL AND "closes_at" IS NULL)
        OR (
            "opens_at" IS NOT NULL
            AND "closes_at" IS NOT NULL
            AND "opens_at" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
            AND "closes_at" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
            AND "opens_at" <> "closes_at"
        )
    );
