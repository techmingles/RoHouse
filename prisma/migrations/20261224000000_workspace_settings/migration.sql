-- RoHouse — Phase 6: workspace settings singleton (fees, GST %, GSTIN, policies).
-- Row id is fixed to 'default'; the app falls back to the same defaults when
-- no row exists yet.

CREATE TABLE "workspace_settings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "service_fee_pct" INTEGER NOT NULL DEFAULT 12,
    "tax_pct" INTEGER NOT NULL DEFAULT 0,
    "gstin" TEXT,
    "default_cancellation_policy" "cancellation_policy" NOT NULL DEFAULT 'MODERATE',
    "notification_email" TEXT,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "updated_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "workspace_settings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "workspace_settings_service_fee_pct_range" CHECK ("service_fee_pct" BETWEEN 0 AND 50),
    CONSTRAINT "workspace_settings_tax_pct_range" CHECK ("tax_pct" BETWEEN 0 AND 100),
    CONSTRAINT "workspace_settings_currency_inr" CHECK ("currency" = 'INR'),
    CONSTRAINT "workspace_settings_gstin_format" CHECK (
        "gstin" IS NULL OR "gstin" ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'
    )
);
