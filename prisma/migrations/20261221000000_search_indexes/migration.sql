-- Search & filters indexes for /search and GET /api/listings (Phase 3).
-- Every predicate is scoped to status = 'PUBLISHED', so each filter starts with
-- status; listing_amenities is looked up by amenity first (EXISTS subquery).

-- CreateIndex
CREATE INDEX "listings_status_base_price_paise_idx" ON "listings"("status", "base_price_paise");

-- CreateIndex
CREATE INDEX "listings_status_property_type_idx" ON "listings"("status", "property_type");

-- CreateIndex
CREATE INDEX "listings_status_bedrooms_idx" ON "listings"("status", "bedrooms");

-- CreateIndex
CREATE INDEX "listings_status_bathrooms_idx" ON "listings"("status", "bathrooms");

-- CreateIndex
CREATE INDEX "listings_status_max_guests_idx" ON "listings"("status", "max_guests");

-- CreateIndex
CREATE INDEX "listings_status_created_at_idx" ON "listings"("status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "listing_amenities_amenity_id_listing_id_idx" ON "listing_amenities"("amenity_id", "listing_id");
