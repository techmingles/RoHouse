-- RoHouse - hand-written constraints that Prisma's schema language cannot express.
-- Applies on top of the generated init migration.

-- btree_gist lets GiST exclusion constraints mix UUID equality (=) with daterange overlap (&&).
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- -----------------------------------------------------------------------------
-- listing_images: at most one cover photo per listing
-- -----------------------------------------------------------------------------
CREATE UNIQUE INDEX "one_cover_per_listing"
  ON "listing_images" ("listing_id")
  WHERE "is_cover";

-- -----------------------------------------------------------------------------
-- listings: sane positive money/guest values, INR only, discounts 0?50%
-- -----------------------------------------------------------------------------
ALTER TABLE "listings"
  ADD CONSTRAINT "listings_max_guests_positive" CHECK ("max_guests" > 0),
  ADD CONSTRAINT "listings_bedrooms_non_negative" CHECK ("bedrooms" >= 0 AND "beds" >= 0 AND "bathrooms" >= 0),
  ADD CONSTRAINT "listings_base_price_positive" CHECK ("base_price_paise" > 0),
  ADD CONSTRAINT "listings_fees_non_negative" CHECK ("cleaning_fee_paise" >= 0 AND "extra_guest_fee_paise" >= 0 AND "included_guests" >= 0),
  ADD CONSTRAINT "listings_discount_pct_range" CHECK ("weekly_discount_pct" BETWEEN 0 AND 50 AND "monthly_discount_pct" BETWEEN 0 AND 50),
  ADD CONSTRAINT "listings_nights_range" CHECK ("min_nights" >= 1 AND "max_nights" >= "min_nights"),
  ADD CONSTRAINT "listings_advance_notice_non_negative" CHECK ("advance_notice_days" >= 0),
  ADD CONSTRAINT "listings_currency_inr" CHECK ("currency" = 'INR'),
  ADD CONSTRAINT "listings_rating_range" CHECK ("rating_avg" IS NULL OR ("rating_avg" >= 1 AND "rating_avg" <= 5)),
  ADD CONSTRAINT "listings_review_count_non_negative" CHECK ("review_count" >= 0);

-- -----------------------------------------------------------------------------
-- price_overrides & listing_blocks: half-open [start_date, end_date) ranges
-- -----------------------------------------------------------------------------
ALTER TABLE "price_overrides"
  ADD CONSTRAINT "price_overrides_date_range" CHECK ("end_date" > "start_date"),
  ADD CONSTRAINT "price_overrides_price_positive" CHECK ("nightly_price_paise" > 0);

ALTER TABLE "listing_blocks"
  ADD CONSTRAINT "listing_blocks_date_range" CHECK ("end_date" > "start_date");

-- Two blocks on the same listing may never overlap.
ALTER TABLE "listing_blocks"
  ADD CONSTRAINT "blocks_no_overlap" EXCLUDE USING gist (
    "listing_id" WITH =,
    daterange("start_date", "end_date", '[)') WITH &&
  );

-- -----------------------------------------------------------------------------
-- bookings: snapshot integrity + no double booking
-- -----------------------------------------------------------------------------
ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_date_range" CHECK ("check_out" > "check_in"),
  ADD CONSTRAINT "bookings_nights_match" CHECK ("nights" = ("check_out" - "check_in")),
  ADD CONSTRAINT "bookings_guests_valid" CHECK ("adults" >= 0 AND "children" >= 0 AND "infants" >= 0 AND ("adults" + "children") > 0),
  ADD CONSTRAINT "bookings_money_non_negative" CHECK (
    "nightly_total_paise" >= 0 AND
    "cleaning_fee_paise" >= 0 AND
    "extra_guest_fee_paise" >= 0 AND
    "service_fee_paise" >= 0 AND
    "tax_paise" >= 0
  ),
  ADD CONSTRAINT "bookings_total_matches" CHECK (
    "total_paise" = "nightly_total_paise" + "cleaning_fee_paise" + "extra_guest_fee_paise" + "service_fee_paise" + "tax_paise"
  ),
  ADD CONSTRAINT "bookings_currency_inr" CHECK ("currency" = 'INR');

-- DB backstop against double bookings: active holds and confirmed stays for the
-- same listing may never overlap. Expired PENDING holds must be marked CANCELLED
-- (lazy cleanup or cron) before the nights can be re-booked.
-- Note: CANCELLED and COMPLETED rows fall outside the predicate and hold nothing.
ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_no_overlap" EXCLUDE USING gist (
    "listing_id" WITH =,
    daterange("check_in", "check_out", '[)') WITH &&
  ) WHERE ("status" IN ('PENDING', 'CONFIRMED'));

-- -----------------------------------------------------------------------------
-- reviews (v1.1 table, created now)
-- -----------------------------------------------------------------------------
ALTER TABLE "reviews"
  ADD CONSTRAINT "reviews_rating_range" CHECK ("rating" BETWEEN 1 AND 5);
