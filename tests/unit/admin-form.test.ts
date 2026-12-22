import { describe, expect, it } from "vitest";
import { buildListingSlug, copySlugFor, numberedSlug, slugify } from "@/lib/admin/slug";
import {
  EMPTY_LISTING_FORM,
  getFormPublishChecklist,
  toFormValues,
  toListingPayload,
  validateListingStep,
  type ListingFormSource,
} from "@/lib/admin/listing-form";

describe("slug helpers", () => {
  it("slugifies titles into url-safe lowercase ascii", () => {
    expect(slugify("  Sunlit 2BHK, Candolim!! ")).toBe("sunlit-2bhk-candolim");
    expect(slugify("Café Crème -- Goan Villa")).toBe("cafe-creme-goan-villa");
    expect(slugify("!!!")).toBe("");
  });

  it("builds listing slugs prefixed with the city", () => {
    expect(buildListingSlug("Sunlit 2BHK with Balcony", "Goa")).toBe(
      "goa-sunlit-2bhk-with-balcony",
    );
    expect(buildListingSlug("Sunlit 2BHK", "")).toBe("sunlit-2bhk");
    expect(buildListingSlug("", "")).toBe("stay");
    expect(buildListingSlug("x".repeat(200), "Goa").length).toBeLessThanOrEqual(90);
  });

  it("numbers duplicate and colliding slugs", () => {
    expect(copySlugFor("goa-villa", 0)).toBe("goa-villa-copy");
    expect(copySlugFor("goa-villa", 1)).toBe("goa-villa-copy-2");
    expect(copySlugFor("goa-villa", 2)).toBe("goa-villa-copy-3");
    expect(numberedSlug("goa-villa", 0)).toBe("goa-villa");
    expect(numberedSlug("goa-villa", 1)).toBe("goa-villa-2");
  });
});

describe("toListingPayload", () => {
  it("converts empty form defaults to the API payload shape", () => {
    const payload = toListingPayload(EMPTY_LISTING_FORM);
    expect(payload).toMatchObject({
      title: "",
      description: "",
      propertyType: "APARTMENT",
      isFeatured: false,
      addressLine: null,
      city: "",
      region: null,
      country: "IN",
      postalCode: null,
      neighborhood: null,
      latitude: null,
      longitude: null,
      maxGuests: 2,
      bedrooms: 1,
      beds: 1,
      bathrooms: 1,
      includedGuests: 2,
      basePricePaise: 250000,
      cleaningFeePaise: 0,
      extraGuestFeePaise: 0,
      minNights: 1,
      maxNights: 30,
      advanceNoticeDays: 1,
      checkInTime: "13:00",
      checkOutTime: "11:00",
      instantBook: false,
      cancellationPolicy: "MODERATE",
      amenities: [],
    });
  });

  it("converts rupees to integer paise and trims optional text", () => {
    const payload = toListingPayload({
      ...EMPTY_LISTING_FORM,
      title: "  Sea-view loft  ",
      description: "  Bright and airy  ",
      city: "  Goa ",
      region: "  Goa ",
      neighborhood: " Candolim ",
      addressLine: "   ",
      postalCode: " 403515 ",
      country: "in",
      basePriceRupees: 2499.5,
      cleaningFeeRupees: 750,
      extraGuestFeeRupees: 450.25,
      bathrooms: 1.5,
    });
    expect(payload.title).toBe("Sea-view loft");
    expect(payload.description).toBe("Bright and airy");
    expect(payload.city).toBe("Goa");
    expect(payload.region).toBe("Goa");
    expect(payload.neighborhood).toBe("Candolim");
    expect(payload.addressLine).toBeNull();
    expect(payload.postalCode).toBe("403515");
    expect(payload.country).toBe("IN");
    expect(payload.basePricePaise).toBe(249950);
    expect(payload.cleaningFeePaise).toBe(75000);
    expect(payload.extraGuestFeePaise).toBe(45025);
    expect(payload.bathrooms).toBe(1.5);
  });

  it("parses finite coordinates and ignores invalid ones", () => {
    const parsed = toListingPayload({
      ...EMPTY_LISTING_FORM,
      latitude: " 15.5188 ",
      longitude: "73.7625",
    });
    expect(parsed.latitude).toBe(15.5188);
    expect(parsed.longitude).toBe(73.7625);

    const invalid = toListingPayload({
      ...EMPTY_LISTING_FORM,
      latitude: "not-a-number",
      longitude: "Infinity",
    });
    expect(invalid.latitude).toBeNull();
    expect(invalid.longitude).toBeNull();
  });

  it("filters unknown amenities and removes duplicates", () => {
    const payload = toListingPayload({
      ...EMPTY_LISTING_FORM,
      amenities: ["wifi", "pool", "wifi", "helipad", "ac"],
    });
    expect(payload.amenities).toEqual(["wifi", "pool", "ac"]);
  });

  it("coerces non-finite numbers to zero", () => {
    const payload = toListingPayload({
      ...EMPTY_LISTING_FORM,
      maxGuests: Number.NaN,
      basePriceRupees: Number.POSITIVE_INFINITY,
    });
    expect(payload.maxGuests).toBe(0);
    expect(payload.basePricePaise).toBe(0);
  });
});

describe("toFormValues", () => {
  const source: ListingFormSource = {
    title: "Casa Anjuna",
    description: "A quiet villa with a private pool.",
    propertyType: "VILLA",
    isFeatured: true,
    addressLine: "House 12, Anjuna Road",
    city: "Goa",
    region: "Goa",
    country: "IN",
    postalCode: "403509",
    neighborhood: "Anjuna",
    latitude: 15.5736,
    longitude: 73.7404,
    maxGuests: 6,
    bedrooms: 3,
    beds: 4,
    bathrooms: 2.5,
    includedGuests: 4,
    basePricePaise: 1250000,
    cleaningFeePaise: 150000,
    extraGuestFeePaise: 100000,
    weeklyDiscountPct: 10,
    monthlyDiscountPct: 20,
    minNights: 2,
    maxNights: 20,
    advanceNoticeDays: 2,
    checkInTime: "14:00",
    checkOutTime: "10:00",
    instantBook: true,
    cancellationPolicy: "STRICT",
    amenities: ["wifi", "pool", "ac"],
  };

  it("converts paise to rupees and nulls to empty strings", () => {
    const values = toFormValues(source);
    expect(values.basePriceRupees).toBe(12500);
    expect(values.cleaningFeeRupees).toBe(1500);
    expect(values.extraGuestFeeRupees).toBe(1000);
    expect(values.latitude).toBe("15.5736");
    expect(values.longitude).toBe("73.7404");
    expect(values.amenities).toEqual(["wifi", "pool", "ac"]);

    const empty = toFormValues({
      ...source,
      region: null,
      addressLine: null,
      postalCode: null,
      neighborhood: null,
      latitude: null,
      longitude: null,
    });
    expect(empty.region).toBe("");
    expect(empty.addressLine).toBe("");
    expect(empty.postalCode).toBe("");
    expect(empty.neighborhood).toBe("");
    expect(empty.latitude).toBe("");
    expect(empty.longitude).toBe("");
  });

  it("round-trips through toListingPayload", () => {
    expect(toListingPayload(toFormValues(source))).toEqual({
      title: source.title,
      description: source.description,
      propertyType: source.propertyType,
      isFeatured: source.isFeatured,
      addressLine: source.addressLine,
      city: source.city,
      region: source.region,
      country: source.country,
      postalCode: source.postalCode,
      neighborhood: source.neighborhood,
      latitude: source.latitude,
      longitude: source.longitude,
      maxGuests: source.maxGuests,
      bedrooms: source.bedrooms,
      beds: source.beds,
      bathrooms: source.bathrooms,
      includedGuests: source.includedGuests,
      basePricePaise: source.basePricePaise,
      cleaningFeePaise: source.cleaningFeePaise,
      extraGuestFeePaise: source.extraGuestFeePaise,
      weeklyDiscountPct: source.weeklyDiscountPct,
      monthlyDiscountPct: source.monthlyDiscountPct,
      minNights: source.minNights,
      maxNights: source.maxNights,
      advanceNoticeDays: source.advanceNoticeDays,
      checkInTime: source.checkInTime,
      checkOutTime: source.checkOutTime,
      instantBook: source.instantBook,
      cancellationPolicy: source.cancellationPolicy,
      amenities: source.amenities,
    });
  });
});

describe("validateListingStep", () => {
  it("validates each step against the API schema", () => {
    const basics = validateListingStep("basics", EMPTY_LISTING_FORM);
    expect(basics.ok).toBe(false);
    expect(basics.errors.title).toBeTruthy();

    const basicsOk = validateListingStep("basics", {
      ...EMPTY_LISTING_FORM,
      title: "Goa beach villa",
    });
    expect(basicsOk.ok).toBe(true);

    const location = validateListingStep("location", EMPTY_LISTING_FORM);
    expect(location.ok).toBe(false);
    expect(location.errors.city).toBeTruthy();

    const capacity = validateListingStep("capacity", {
      ...EMPTY_LISTING_FORM,
      bathrooms: 0.25,
    });
    expect(capacity.ok).toBe(false);
    expect(capacity.errors.bathrooms).toBe("At least 0.5 bathrooms.");

    const pricing = validateListingStep("pricing", {
      ...EMPTY_LISTING_FORM,
      basePriceRupees: 0,
    });
    expect(pricing.ok).toBe(false);
    expect(pricing.errors.basePricePaise).toBeTruthy();

    const rules = validateListingStep("rules", {
      ...EMPTY_LISTING_FORM,
      minNights: 5,
      maxNights: 3,
    });
    expect(rules.ok).toBe(false);
    expect(rules.errors.maxNights).toBe("Max nights must be at least min nights.");

    expect(validateListingStep("photos", EMPTY_LISTING_FORM).ok).toBe(true);
    expect(validateListingStep("amenities", EMPTY_LISTING_FORM).ok).toBe(true);
  });
});

describe("getFormPublishChecklist", () => {
  it("marks the checklist from current form values and photo count", () => {
    const items = getFormPublishChecklist(EMPTY_LISTING_FORM, 0);
    const byKey = Object.fromEntries(items.map((item) => [item.key, item.ok]));
    expect(byKey).toEqual({
      title: false,
      description: false,
      location: false,
      capacity: true,
      pricing: true,
      rules: true,
      photos: false,
      amenities: false,
    });

    const complete = getFormPublishChecklist(
      {
        ...EMPTY_LISTING_FORM,
        title: "Sunlit 2BHK near Candolim beach",
        description:
          "A bright apartment with a sunny balcony, five minutes from Candolim beach.",
        city: "Goa",
        region: "Goa",
        neighborhood: "Candolim",
        amenities: ["wifi", "ac", "pool"],
      },
      3,
    );
    expect(complete.every((item) => item.ok)).toBe(true);
  });
});
