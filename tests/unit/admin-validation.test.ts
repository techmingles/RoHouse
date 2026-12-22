import { describe, expect, it } from "vitest";
import {
  adminListingCreateSchema,
  adminListingQuerySchema,
  adminListingUpdateSchema,
  failedPublishFields,
  getPublishChecklist,
  imageAltSchema,
  isUuid,
  parseAdminListingQuery,
  parseWizardStep,
  priceOverrideSchema,
  reorderImagesSchema,
  wizardStepSchemas,
  zodFieldErrors,
  AMENITY_KEYS,
  WIZARD_STEPS,
} from "@/lib/validation/admin";
import { adminQueryParamsToObject } from "@/lib/validation/admin";

const UUID = "3f1c9a2e-4b5d-4c6e-8f70-9a1b2c3d4e5f";

function firstError(result: { success: boolean; error?: unknown }): string {
  if (result.success) return "";
  const issues = (result.error as { issues: Array<{ message: string }> }).issues;
  return issues[0]?.message ?? "";
}

describe("adminListingUpdateSchema", () => {
  it("accepts an empty PATCH body", () => {
    expect(adminListingUpdateSchema.safeParse({}).success).toBe(true);
  });

  it("accepts the `state` alias for region", () => {
    const parsed = adminListingUpdateSchema.safeParse({ state: "Karnataka" });
    expect(parsed.success).toBe(true);
  });

  it("uppercases the country code and rejects non 2-letter codes", () => {
    const parsed = adminListingUpdateSchema.safeParse({ country: "in" });
    expect(parsed.success && parsed.data.country).toBe("IN");
    expect(adminListingUpdateSchema.safeParse({ country: "IND" }).success).toBe(false);
    expect(adminListingUpdateSchema.safeParse({ country: "I1" }).success).toBe(false);
  });

  it("validates Indian PIN codes when provided", () => {
    expect(adminListingUpdateSchema.safeParse({ postalCode: "403515" }).success).toBe(
      true,
    );
    expect(adminListingUpdateSchema.safeParse({ postalCode: "" }).success).toBe(true);
    expect(adminListingUpdateSchema.safeParse({ postalCode: null }).success).toBe(true);
    expect(adminListingUpdateSchema.safeParse({ postalCode: "012345" }).success).toBe(
      false,
    );
    expect(adminListingUpdateSchema.safeParse({ postalCode: "40351" }).success).toBe(
      false,
    );
  });

  it("enforces bedroom / bed / bathroom rules", () => {
    expect(adminListingUpdateSchema.safeParse({ bedrooms: 0, beds: 0 }).success).toBe(
      true,
    );
    expect(adminListingUpdateSchema.safeParse({ bedrooms: -1 }).success).toBe(false);
    expect(adminListingUpdateSchema.safeParse({ bathrooms: 0.5 }).success).toBe(true);
    expect(adminListingUpdateSchema.safeParse({ bathrooms: 0 }).success).toBe(false);
  });

  it("requires a minimum nightly price of 100 paise", () => {
    expect(adminListingUpdateSchema.safeParse({ basePricePaise: 100 }).success).toBe(
      true,
    );
    expect(adminListingUpdateSchema.safeParse({ basePricePaise: 99 }).success).toBe(
      false,
    );
    expect(adminListingUpdateSchema.safeParse({ basePricePaise: 2500.5 }).success).toBe(
      false,
    );
  });

  it("keeps discounts between 0 and 50 percent", () => {
    expect(adminListingUpdateSchema.safeParse({ weeklyDiscountPct: 50 }).success).toBe(
      true,
    );
    expect(adminListingUpdateSchema.safeParse({ weeklyDiscountPct: 51 }).success).toBe(
      false,
    );
    expect(adminListingUpdateSchema.safeParse({ monthlyDiscountPct: -1 }).success).toBe(
      false,
    );
  });

  it("requires maxNights >= minNights", () => {
    const result = adminListingUpdateSchema.safeParse({ minNights: 5, maxNights: 3 });
    expect(result.success).toBe(false);
    expect(zodFieldErrors(result.error!)).toEqual({
      maxNights: "Max nights must be at least min nights.",
    });
    expect(
      adminListingUpdateSchema.safeParse({ minNights: 3, maxNights: 3 }).success,
    ).toBe(true);
  });

  it("validates check-in / check-out times as 24-hour HH:MM", () => {
    expect(adminListingUpdateSchema.safeParse({ checkInTime: "13:00" }).success).toBe(
      true,
    );
    expect(adminListingUpdateSchema.safeParse({ checkInTime: "23:59" }).success).toBe(
      true,
    );
    expect(adminListingUpdateSchema.safeParse({ checkInTime: "24:00" }).success).toBe(
      false,
    );
    expect(adminListingUpdateSchema.safeParse({ checkOutTime: "9:00" }).success).toBe(
      false,
    );
  });

  it("only accepts known amenity keys and rejects duplicates", () => {
    expect(AMENITY_KEYS.length).toBe(16);
    expect(
      adminListingUpdateSchema.safeParse({ amenities: ["wifi", "pool"] }).success,
    ).toBe(true);
    expect(
      adminListingUpdateSchema.safeParse({ amenities: ["wifi", "wifi"] }).success,
    ).toBe(false);
    expect(adminListingUpdateSchema.safeParse({ amenities: ["helipad"] }).success).toBe(
      false,
    );
  });

  it("accepts null coordinates and validates their ranges", () => {
    expect(
      adminListingUpdateSchema.safeParse({ latitude: null, longitude: null }).success,
    ).toBe(true);
    expect(
      adminListingUpdateSchema.safeParse({ latitude: 15.5, longitude: 73.7 }).success,
    ).toBe(true);
    expect(adminListingUpdateSchema.safeParse({ latitude: 91 }).success).toBe(false);
    expect(adminListingUpdateSchema.safeParse({ longitude: -181 }).success).toBe(false);
  });
});

describe("adminListingCreateSchema", () => {
  it("requires title, property type and city", () => {
    expect(adminListingCreateSchema.safeParse({}).success).toBe(false);
    expect(
      adminListingCreateSchema.safeParse({ title: "Beach villa", city: "Goa" }).success,
    ).toBe(false);
    const ok = adminListingCreateSchema.safeParse({
      title: "Beach villa",
      propertyType: "VILLA",
      city: "Goa",
    });
    expect(ok.success).toBe(true);
  });

  it("applies the field rules to provided values", () => {
    expect(
      adminListingCreateSchema.safeParse({
        title: "Beach villa",
        propertyType: "VILLA",
        city: "Goa",
        description: "",
        maxGuests: 4,
        amenities: ["wifi", "ac", "pool"],
      }).success,
    ).toBe(true);
    expect(
      adminListingCreateSchema.safeParse({
        title: "ab",
        propertyType: "VILLA",
        city: "Goa",
      }).success,
    ).toBe(false);
    expect(
      adminListingCreateSchema.safeParse({
        title: "Beach villa",
        propertyType: "CASTLE",
        city: "Goa",
      }).success,
    ).toBe(false);
  });
});

describe("wizard step schemas", () => {
  it("exposes the 8 wizard steps in order", () => {
    expect(WIZARD_STEPS.map((step) => step.id)).toEqual([
      "basics",
      "location",
      "capacity",
      "pricing",
      "photos",
      "amenities",
      "rules",
      "review",
    ]);
  });

  it("validates only the fields belonging to the step", () => {
    expect(wizardStepSchemas.basics.safeParse({ title: "" }).success).toBe(false);
    expect(
      wizardStepSchemas.basics.safeParse({
        title: "Sunlit apartment",
        propertyType: "APARTMENT",
        description: "Nice",
      }).success,
    ).toBe(true);
    const location = {
      city: "Goa",
      region: null,
      neighborhood: null,
      addressLine: null,
      postalCode: null,
      country: "IN",
      latitude: null,
      longitude: null,
    };
    expect(wizardStepSchemas.location.safeParse(location).success).toBe(true);
    expect(
      wizardStepSchemas.location.safeParse({ ...location, city: "" }).success,
    ).toBe(false);
    expect(
      wizardStepSchemas.location.safeParse({ ...location, latitude: 120 }).success,
    ).toBe(false);
    expect(wizardStepSchemas.photos.safeParse({}).success).toBe(true);
    expect(wizardStepSchemas.review.safeParse({}).success).toBe(true);
  });

  it("checks stay rule consistency on the rules step", () => {
    const rules = {
      minNights: 2,
      maxNights: 10,
      advanceNoticeDays: 1,
      checkInTime: "13:00",
      checkOutTime: "11:00",
      instantBook: false,
      cancellationPolicy: "MODERATE",
    };
    expect(
      wizardStepSchemas.rules.safeParse({ ...rules, minNights: 5, maxNights: 3 })
        .success,
    ).toBe(false);
    expect(wizardStepSchemas.rules.safeParse(rules).success).toBe(true);
    expect(
      wizardStepSchemas.rules.safeParse({ ...rules, checkInTime: "1pm" }).success,
    ).toBe(false);
  });
});

describe("priceOverrideSchema", () => {
  it("accepts a valid date range", () => {
    const parsed = priceOverrideSchema.safeParse({
      startDate: "2026-12-24",
      endDate: "2026-12-27",
      nightlyPricePaise: 450000,
      minNights: 2,
    });
    expect(parsed.success).toBe(true);
  });

  it("requires endDate to be after startDate", () => {
    const same = priceOverrideSchema.safeParse({
      startDate: "2026-12-24",
      endDate: "2026-12-24",
      nightlyPricePaise: 450000,
    });
    expect(same.success).toBe(false);
    expect(zodFieldErrors(same.error!).endDate).toBe(
      "End date must be after start date.",
    );

    expect(
      priceOverrideSchema.safeParse({
        startDate: "2026-12-27",
        endDate: "2026-12-24",
        nightlyPricePaise: 450000,
      }).success,
    ).toBe(false);
  });

  it("validates the nightly price and the date format", () => {
    expect(
      priceOverrideSchema.safeParse({
        startDate: "2026-12-24",
        endDate: "2026-12-27",
        nightlyPricePaise: 99,
      }).success,
    ).toBe(false);
    expect(
      priceOverrideSchema.safeParse({
        startDate: "2026-02-30",
        endDate: "2026-03-02",
        nightlyPricePaise: 450000,
      }).success,
    ).toBe(false);
  });
});

describe("image schemas", () => {
  it("validates reorder payloads as uuid lists", () => {
    expect(reorderImagesSchema.safeParse({ order: [UUID] }).success).toBe(true);
    expect(reorderImagesSchema.safeParse({ order: [] }).success).toBe(false);
    expect(reorderImagesSchema.safeParse({ order: ["not-a-uuid"] }).success).toBe(
      false,
    );
  });

  it("trims alt text and caps it at 200 characters", () => {
    const parsed = imageAltSchema.safeParse({ alt: "  Sea view balcony  " });
    expect(parsed.success && parsed.data.alt).toBe("Sea view balcony");
    expect(imageAltSchema.safeParse({ alt: "a".repeat(200) }).success).toBe(true);
    expect(imageAltSchema.safeParse({ alt: "a".repeat(201) }).success).toBe(false);
  });
});

describe("getPublishChecklist", () => {
  const valid = {
    title: "Sunlit 2BHK near Candolim beach",
    description: "A bright apartment with a balcony, five minutes from the beach.",
    city: "Goa",
    region: "Goa",
    neighborhood: "Candolim",
    maxGuests: 2,
    bedrooms: 1,
    beds: 1,
    bathrooms: 1,
    basePricePaise: 250000,
    minNights: 1,
    maxNights: 30,
    advanceNoticeDays: 1,
    imagesCount: 3,
    amenitiesCount: 3,
  };

  it("passes every item for a complete listing", () => {
    const items = getPublishChecklist(valid);
    expect(items).toHaveLength(8);
    expect(items.every((item) => item.ok)).toBe(true);
    expect(failedPublishFields(valid)).toEqual([]);
  });

  it("flags missing content, photos and amenities", () => {
    const items = getPublishChecklist({
      title: "Short",
      description: "Too short",
      city: "Goa",
      region: null,
      neighborhood: null,
      maxGuests: 1,
      bedrooms: 0,
      beds: 0,
      bathrooms: 0.5,
      basePricePaise: 0,
      minNights: 3,
      maxNights: 2,
      advanceNoticeDays: 0,
      imagesCount: 2,
      amenitiesCount: 1,
    });
    const byKey = Object.fromEntries(items.map((item) => [item.key, item.ok]));
    expect(byKey).toEqual({
      title: false,
      description: false,
      location: false,
      capacity: false,
      pricing: false,
      rules: false,
      photos: false,
      amenities: false,
    });
    const failed = failedPublishFields({
      title: "Short",
      description: "Too short",
      city: "Goa",
      imagesCount: 0,
      amenitiesCount: 0,
      maxGuests: 2,
      bedrooms: 1,
      beds: 1,
      bathrooms: 1,
      basePricePaise: 250000,
      minNights: 1,
      maxNights: 30,
      advanceNoticeDays: 1,
    });
    expect(failed.map((field) => field.path)).toEqual([
      "title",
      "description",
      "city",
      "images",
      "amenities",
    ]);
    expect(failed[0]?.message).toContain("10 characters");
  });
});

describe("listing list query parsing", () => {
  it("applies defaults and trims values", () => {
    expect(parseAdminListingQuery({})).toEqual({
      status: "ALL",
      q: "",
      city: "",
      page: 1,
    });
    expect(
      parseAdminListingQuery({
        status: "published",
        q: "  beach  ",
        city: " Goa ",
        page: "3",
      }),
    ).toEqual({ status: "PUBLISHED", q: "beach", city: "Goa", page: 3 });
  });

  it("falls back to defaults for bad status / page values", () => {
    expect(parseAdminListingQuery({ status: "weird", page: "0" })).toEqual({
      status: "ALL",
      q: "",
      city: "",
      page: 1,
    });
    expect(parseAdminListingQuery({ page: "abc" }).page).toBe(1);
    expect(parseAdminListingQuery({ page: "99999" }).page).toBe(10_000);
  });

  it("reads from URLSearchParams and provides a schema", () => {
    const search = new URLSearchParams("status=DRAFT&q=villa&city=Goa&page=2");
    expect(parseAdminListingQuery(search)).toEqual({
      status: "DRAFT",
      q: "villa",
      city: "Goa",
      page: 2,
    });
    const object = adminQueryParamsToObject(search);
    expect(object).toEqual({ status: "DRAFT", q: "villa", city: "Goa", page: "2" });
    expect(adminListingQuerySchema.parse(object).page).toBe(2);
  });
});

describe("small helpers", () => {
  it("recognises uuids", () => {
    expect(isUuid(UUID)).toBe(true);
    expect(isUuid(UUID.toUpperCase())).toBe(true);
    expect(isUuid("123")).toBe(false);
    expect(isUuid(null)).toBe(false);
  });

  it("parses wizard step params safely", () => {
    expect(parseWizardStep("photos")).toBe("photos");
    expect(parseWizardStep("review")).toBe("review");
    expect(parseWizardStep("unknown")).toBeUndefined();
    expect(parseWizardStep(undefined)).toBeUndefined();
    expect(parseWizardStep(["basics", "location"])).toBeUndefined();
  });

  it("keeps the first message per field in zodFieldErrors", () => {
    const result = adminListingUpdateSchema.safeParse({ title: "a", maxNights: 0 });
    expect(result.success).toBe(false);
    const errors = zodFieldErrors(result.error!);
    expect(errors.title).toBe(
      firstError(adminListingUpdateSchema.safeParse({ title: "a" })),
    );
    expect(errors.maxNights).toBeTruthy();
  });
});
