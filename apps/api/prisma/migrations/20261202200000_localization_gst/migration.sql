-- Indian localization defaults and configurable GST presentation.

-- AlterTable
ALTER TABLE "organizations" ALTER COLUMN "timezone" SET DEFAULT 'Asia/Kolkata';
ALTER TABLE "organizations" ALTER COLUMN "currency" SET DEFAULT 'INR';

-- CreateEnum
CREATE TYPE "GstScheme" AS ENUM ('INTRA_STATE', 'INTER_STATE');

-- AlterTable
ALTER TABLE "tax_settings"
ADD COLUMN "gst_scheme" "GstScheme" NOT NULL DEFAULT 'INTRA_STATE';
