-- RoHouse — Phase 4: idempotency record for Razorpay webhook events.
-- One row per handled event id; unique event_id makes replays a no-op.

CREATE TABLE "payment_webhook_events" (
    "id" UUID NOT NULL,
    "event_id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "booking_reference" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PROCESSED',
    "detail" TEXT,
    "payload" JSONB,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_webhook_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "payment_webhook_events_event_id_key"
  ON "payment_webhook_events"("event_id");

CREATE INDEX "payment_webhook_events_booking_reference_idx"
  ON "payment_webhook_events"("booking_reference");

CREATE INDEX "payment_webhook_events_received_at_idx"
  ON "payment_webhook_events"("received_at" DESC);
