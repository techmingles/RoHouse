import { describe, expect, it } from "vitest";
import type { ListingSearchInput } from "@/lib/validation/listings";
import {
  buildSearchHref,
  buildSearchParams,
  countSidebarFilters,
  getEmptyStateActions,
  getPreservedSearchParams,
  getSearchChips,
  getSearchSummary,
  parseSearchQuery,
  recordToSearchParams,
} from "@/lib/search-params";
import { getPageTokens } from "@/components/search/search-pagination";

function makeQuery(overrides: Partial<ListingSearchInput> = {}): ListingSearchInput {
  return {
    destination: undefined,
    checkIn: undefined,
    checkOut: undefined,
    adults: 1,
    children: 0,
    infants: 0,
    minPrice: undefined,
    maxPrice: undefined,
    amenities: [],
    type: [],
    bedrooms: undefined,
    bathrooms: undefined,
    sort: "recommended",
    page: 1,
    perPage: 24,
    ...overrides,
  };
}

const DONE_WHEN_RECORD = {
  destination: "Goa",
  checkIn: "2027-06-12",
  checkOut: "2027-06-17",
  adults: "2",
  maxPrice: "3000",
  amenities: "wifi,kitchen",
};

const DONE_WHEN_QUERY = makeQuery({
  destination: "Goa",
  checkIn: "2027-06-12",
  checkOut: "2027-06-17",
  adults: 2,
  maxPrice: 3000,
  amenities: ["wifi", "kitchen"],
});

const AMENITY_LABELS = { wifi: "Wi-Fi", kitchen: "Kitchen", pool: "Pool" };

describe("parseSearchQuery", () => {
  it("applies defaults for an empty query", () => {
    const result = parseSearchQuery({});
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.query).toEqual(makeQuery());
  });

  it("parses the Phase 3 done-when URL", () => {
    const result = parseSearchQuery(DONE_WHEN_RECORD);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.query.destination).toBe("Goa");
    expect(result.query.checkIn).toBe("2027-06-12");
    expect(result.query.checkOut).toBe("2027-06-17");
    expect(result.query.adults).toBe(2);
    expect(result.query.maxPrice).toBe(3000);
    expect(result.query.amenities).toEqual(["wifi", "kitchen"]);
    expect(result.query.type).toEqual([]);
    expect(result.query.sort).toBe("recommended");
    expect(result.query.page).toBe(1);
  });

  it("decodes CSV lists and uppercases property types", () => {
    const result = parseSearchQuery({
      type: "villa,apartment",
      amenities: "wifi, kitchen",
      sort: "price_asc",
      page: "2",
      perPage: "12",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.query.type).toEqual(["VILLA", "APARTMENT"]);
    expect(result.query.amenities).toEqual(["wifi", "kitchen"]);
    expect(result.query.sort).toBe("price_asc");
    expect(result.query.page).toBe(2);
    expect(result.query.perPage).toBe(12);
  });

  it("accepts repeated params: CSV keys join, other keys take the first value", () => {
    const result = parseSearchQuery({
      destination: ["Goa", "Mumbai"],
      amenities: ["wifi", "kitchen"],
      type: ["villa", "loft"],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.query.destination).toBe("Goa");
    expect(result.query.amenities).toEqual(["wifi", "kitchen"]);
    expect(result.query.type).toEqual(["VILLA", "LOFT"]);
  });

  it("treats blank values as absent so defaults apply", () => {
    const result = parseSearchQuery({
      destination: "   ",
      checkIn: "",
      sort: "",
      page: "",
      perPage: "",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.query).toEqual(makeQuery());
  });

  it("reports a missing check-out date on checkOut", () => {
    const result = parseSearchQuery({ checkIn: "2027-06-12" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues).toContainEqual({
      path: "checkOut",
      message: "Provide both checkIn and checkOut, or neither.",
    });
  });

  it("rejects a check-out on or before check-in", () => {
    for (const checkOut of ["2027-06-12", "2027-06-11"]) {
      const result = parseSearchQuery({
        checkIn: "2027-06-12",
        checkOut,
      });
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.issues[0]?.path).toBe("checkOut");
    }
  });

  it("rejects stays longer than 365 nights", () => {
    const result = parseSearchQuery({ checkIn: "2027-01-01", checkOut: "2028-01-02" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues[0]?.message).toContain("365 nights");
  });

  it("rejects impossible calendar dates", () => {
    const result = parseSearchQuery({ checkIn: "2027-02-30", checkOut: "2027-03-05" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues).toContainEqual({
      path: "checkIn",
      message: "Use a valid date in YYYY-MM-DD format",
    });
  });

  it("rejects an inverted price range", () => {
    const result = parseSearchQuery({ minPrice: "5000", maxPrice: "3000" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues).toContainEqual({
      path: "maxPrice",
      message: "maxPrice must be greater than or equal to minPrice.",
    });
  });

  it("rejects unknown property types and invalid amenity keys", () => {
    const result = parseSearchQuery({
      type: "CASTLE",
      amenities: "wifi,Free Parking!",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues.map((issue) => issue.path)).toEqual(["type", "amenities"]);
    expect(result.issues[0]?.message).toContain("CASTLE");
    expect(result.issues[1]?.message).toContain("Free Parking!");
  });

  it("rejects out-of-range numbers and sorts", () => {
    const result = parseSearchQuery({ adults: "0", page: "0", sort: "cheapest" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues.map((issue) => issue.path).sort()).toEqual([
      "adults",
      "page",
      "sort",
    ]);
  });
});

describe("recordToSearchParams", () => {
  it("skips undefined values and empty arrays", () => {
    const params = recordToSearchParams({
      destination: "Goa",
      checkIn: undefined,
      amenities: [],
      type: ["VILLA", "LOFT"],
    });
    expect(params.get("destination")).toBe("Goa");
    expect(params.has("checkIn")).toBe(false);
    expect(params.has("amenities")).toBe(false);
    expect(params.get("type")).toBe("VILLA,LOFT");
    expect([...params.keys()]).toEqual(["destination", "type"]);
  });
});

describe("buildSearchParams", () => {
  it("returns an empty query for defaults", () => {
    expect(buildSearchParams(makeQuery()).toString()).toBe("");
  });

  it("emits the canonical Phase 3 done-when URL", () => {
    const qs = buildSearchParams(DONE_WHEN_QUERY).toString();
    expect(qs).toBe(
      "destination=Goa&checkIn=2027-06-12&checkOut=2027-06-17&adults=2&maxPrice=3000&amenities=kitchen%2Cwifi",
    );
  });

  it("normalizes equivalent searches to the same canonical URL", () => {
    const a = buildSearchParams(
      makeQuery({
        amenities: ["wifi", "kitchen", "wifi"],
        type: ["villa", "apartment"],
      }),
    ).toString();
    const b = buildSearchParams(
      makeQuery({ amenities: ["kitchen", "wifi"], type: ["APARTMENT", "VILLA"] }),
    ).toString();
    expect(a).toBe(b);
    expect(a).toBe("amenities=kitchen%2Cwifi&type=APARTMENT%2CVILLA");
  });

  it("omits default and whitespace-only values", () => {
    const qs = buildSearchParams(
      makeQuery({ destination: "   ", adults: 1, children: 0, infants: 0, page: 1 }),
    ).toString();
    expect(qs).toBe("");
  });

  it("keeps non-default guests, price, rooms, sort, page and perPage", () => {
    const qs = buildSearchParams(
      makeQuery({
        destination: " Goa ",
        checkIn: "2027-06-12",
        checkOut: "2027-06-17",
        adults: 4,
        children: 2,
        infants: 1,
        minPrice: 1500,
        maxPrice: 6000,
        type: ["VILLA"],
        bedrooms: 3,
        bathrooms: 2,
        sort: "price_desc",
        page: 3,
        perPage: 12,
      }),
    );
    expect(qs.toString()).toBe(
      "destination=Goa&checkIn=2027-06-12&checkOut=2027-06-17&adults=4&children=2&infants=1&minPrice=1500&maxPrice=6000&type=VILLA&bedrooms=3&bathrooms=2&sort=price_desc&perPage=12&page=3",
    );
  });

  it("ignores unpaired dates so partial params never leak into URLs", () => {
    expect(buildSearchParams(makeQuery({ checkIn: "2027-06-12" })).toString()).toBe("");
    expect(buildSearchParams(makeQuery({ checkOut: "2027-06-12" })).toString()).toBe(
      "",
    );
  });

  it("round-trips through parseSearchQuery to the same canonical URL", () => {
    const qs = buildSearchParams(DONE_WHEN_QUERY).toString();
    const parsed = parseSearchQuery(Object.fromEntries(new URLSearchParams(qs)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(buildSearchParams(parsed.query).toString()).toBe(qs);
  });
});

describe("buildSearchHref", () => {
  it("returns /search when nothing is active", () => {
    expect(buildSearchHref(makeQuery())).toBe("/search");
  });

  it("builds the done-when URL from the parsed query", () => {
    const parsed = parseSearchQuery(DONE_WHEN_RECORD);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(buildSearchHref(parsed.query)).toBe(
      "/search?destination=Goa&checkIn=2027-06-12&checkOut=2027-06-17&adults=2&maxPrice=3000&amenities=kitchen%2Cwifi",
    );
  });

  it("resets to page 1 whenever criteria change", () => {
    const query = makeQuery({ destination: "Goa", sort: "price_asc", page: 3 });
    expect(buildSearchHref(query, { maxPrice: 3000 })).toBe(
      "/search?destination=Goa&maxPrice=3000&sort=price_asc",
    );
    expect(buildSearchHref(query, { sort: "rating" })).toBe(
      "/search?destination=Goa&sort=rating",
    );
  });

  it("keeps page and criteria when only changing page", () => {
    const query = makeQuery({ destination: "Goa", amenities: ["wifi"], page: 2 });
    expect(buildSearchHref(query, { page: 4 })).toBe(
      "/search?destination=Goa&amenities=wifi&page=4",
    );
    expect(buildSearchHref(query, { page: 1 })).toBe(
      "/search?destination=Goa&amenities=wifi",
    );
  });

  it("drops keys overridden with undefined or empty values", () => {
    const query = makeQuery({
      destination: "Goa",
      checkIn: "2027-06-12",
      checkOut: "2027-06-17",
      amenities: ["wifi"],
      type: ["VILLA"],
    });
    expect(
      buildSearchHref(query, {
        destination: undefined,
        checkIn: undefined,
        checkOut: undefined,
        amenities: [],
      }),
    ).toBe("/search?type=VILLA");
  });
});

describe("getPreservedSearchParams", () => {
  it("carries filter/sort params but not search fields or page", () => {
    const query = makeQuery({
      destination: "Goa",
      checkIn: "2027-06-12",
      checkOut: "2027-06-17",
      adults: 2,
      children: 1,
      infants: 1,
      minPrice: 1500,
      maxPrice: 6000,
      amenities: ["wifi", "kitchen"],
      type: ["VILLA"],
      bedrooms: 2,
      bathrooms: 1,
      sort: "price_asc",
      perPage: 12,
      page: 3,
    });
    expect(getPreservedSearchParams(query)).toEqual({
      minPrice: "1500",
      maxPrice: "6000",
      amenities: "kitchen,wifi",
      type: "VILLA",
      bedrooms: "2",
      bathrooms: "1",
      sort: "price_asc",
      perPage: "12",
    });
  });

  it("returns an empty object when only search fields are active", () => {
    expect(
      getPreservedSearchParams(makeQuery({ destination: "Goa", adults: 2 })),
    ).toEqual({});
    expect(getPreservedSearchParams(DONE_WHEN_QUERY)).toEqual({
      maxPrice: "3000",
      amenities: "kitchen,wifi",
    });
  });
});

describe("countSidebarFilters", () => {
  it("is zero for defaults and search-bar-only fields", () => {
    expect(countSidebarFilters(makeQuery())).toBe(0);
    expect(
      countSidebarFilters(makeQuery({ destination: "Goa", adults: 4, page: 2 })),
    ).toBe(0);
  });

  it("counts price as one, each type, rooms and each amenity", () => {
    expect(
      countSidebarFilters(
        makeQuery({
          maxPrice: 3000,
          type: ["VILLA", "LOFT"],
          bedrooms: 2,
          bathrooms: 1,
          amenities: ["wifi", "kitchen", "pool"],
        }),
      ),
    ).toBe(8);
    expect(countSidebarFilters(makeQuery({ minPrice: 1000 }))).toBe(1);
  });
});

describe("getSearchChips", () => {
  it("returns no chips for the default query", () => {
    expect(getSearchChips(makeQuery(), AMENITY_LABELS)).toEqual([]);
  });

  it("labels every active criterion and links each removal to the canonical URL", () => {
    const chips = getSearchChips(DONE_WHEN_QUERY, AMENITY_LABELS);
    expect(chips.map((chip) => [chip.id, chip.label])).toEqual([
      ["destination", "Goa"],
      ["dates", "12–17 Jun 2027"],
      ["guests", "2 guests"],
      ["price", "Up to ₹3,000 / night"],
      ["amenity-wifi", "Wi-Fi"],
      ["amenity-kitchen", "Kitchen"],
    ]);
    expect(chips[0]?.removeLabel).toBe("Remove Goa filter");

    const hrefFor = (id: string) =>
      new URL(chips.find((c) => c.id === id)!.href, "https://x.test");
    expect(hrefFor("destination").searchParams.has("destination")).toBe(false);
    expect(hrefFor("destination").searchParams.get("maxPrice")).toBe("3000");
    expect(hrefFor("dates").searchParams.has("checkIn")).toBe(false);
    expect(hrefFor("dates").searchParams.has("checkOut")).toBe(false);
    expect(hrefFor("dates").searchParams.get("destination")).toBe("Goa");
    expect(hrefFor("guests").searchParams.has("adults")).toBe(false);
    expect(hrefFor("price").searchParams.has("maxPrice")).toBe(false);
    expect(hrefFor("price").searchParams.get("amenities")).toBe("kitchen,wifi");
    expect(hrefFor("amenity-wifi").searchParams.get("amenities")).toBe("kitchen");
    expect(hrefFor("amenity-kitchen").searchParams.get("amenities")).toBe("wifi");
    expect(hrefFor("amenity-wifi").searchParams.get("checkIn")).toBe("2027-06-12");
  });

  it("formats price, type and room chips", () => {
    const fixed = getSearchChips(
      makeQuery({ minPrice: 1500, maxPrice: 6000 }),
      AMENITY_LABELS,
    );
    expect(fixed[0]?.label).toBe("₹1,500 – ₹6,000 / night");

    const minOnly = getSearchChips(makeQuery({ minPrice: 2000 }), AMENITY_LABELS);
    expect(minOnly[0]?.label).toBe("From ₹2,000 / night");

    const rooms = getSearchChips(
      makeQuery({ type: ["VILLA"], bedrooms: 1, bathrooms: 2 }),
      AMENITY_LABELS,
    );
    expect(rooms.map((chip) => chip.label)).toEqual([
      "Villa",
      "1+ bedroom",
      "2+ bathrooms",
    ]);

    const roomsHref = new URL(rooms[2]!.href, "https://x.test");
    expect(roomsHref.searchParams.get("bathrooms")).toBeNull();
    expect(roomsHref.searchParams.get("bedrooms")).toBe("1");
    expect(roomsHref.searchParams.get("type")).toBe("VILLA");
  });

  it("falls back to the raw amenity key when no label is known", () => {
    const chips = getSearchChips(makeQuery({ amenities: ["mystery"] }), AMENITY_LABELS);
    expect(chips[0]?.label).toBe("mystery");
  });

  it("includes the guests chip for children and infants only", () => {
    expect(
      getSearchChips(makeQuery({ adults: 1, children: 2 }), {}).map((c) => c.label),
    ).toEqual(["3 guests"]);
    expect(
      getSearchChips(makeQuery({ adults: 1, infants: 1 }), {}).map((c) => c.label),
    ).toEqual(["1 guest · 1 infant"]);
  });

  it("resets to page 1 when removing a criterion from a paged result", () => {
    const chips = getSearchChips(makeQuery({ destination: "Goa", page: 3 }), {});
    expect(chips[0]?.href).toBe("/search");
    const keep = getSearchChips(makeQuery({ amenities: ["wifi"], page: 3 }), {});
    const href = new URL(keep[0]!.href, "https://x.test");
    expect(href.searchParams.has("page")).toBe(false);
  });
});

describe("getEmptyStateActions", () => {
  it("offers up to four one-click relaxations for the done-when search", () => {
    const actions = getEmptyStateActions(DONE_WHEN_QUERY);
    expect(actions.map((action) => action.label)).toEqual([
      "Remove price filter",
      "Remove amenities",
      "Search without dates",
      "Search all destinations",
    ]);

    const noPrice = new URL(actions[0]!.href, "https://x.test").searchParams;
    expect(noPrice.get("destination")).toBe("Goa");
    expect(noPrice.get("amenities")).toBe("kitchen,wifi");
    expect(noPrice.has("maxPrice")).toBe(false);

    const noAmenities = new URL(actions[1]!.href, "https://x.test").searchParams;
    expect(noAmenities.has("amenities")).toBe(false);
    expect(noAmenities.get("maxPrice")).toBe("3000");

    const noDates = new URL(actions[2]!.href, "https://x.test").searchParams;
    expect(noDates.has("checkIn")).toBe(false);
    expect(noDates.has("checkOut")).toBe(false);

    const allDestinations = new URL(actions[3]!.href, "https://x.test").searchParams;
    expect(allDestinations.has("destination")).toBe(false);
    expect(allDestinations.get("adults")).toBe("2");
  });

  it("offers type and room relaxations and caps the list at four", () => {
    const actions = getEmptyStateActions(
      makeQuery({
        destination: "Goa",
        checkIn: "2027-06-12",
        checkOut: "2027-06-17",
        minPrice: 500,
        maxPrice: 900,
        amenities: ["pool"],
        type: ["VILLA"],
        bedrooms: 3,
        bathrooms: 2,
      }),
    );
    expect(actions).toHaveLength(4);
    expect(actions.map((action) => action.id)).toEqual([
      "price",
      "amenities",
      "type",
      "rooms",
    ]);
  });

  it("returns nothing when only guests are set", () => {
    expect(getEmptyStateActions(makeQuery({ adults: 12 }))).toEqual([]);
  });
});

describe("getSearchSummary", () => {
  it("summarizes destination, dates, nights and guests", () => {
    expect(getSearchSummary(DONE_WHEN_QUERY)).toEqual({
      destination: "Goa",
      dates: "12–17 Jun 2027",
      nights: 5,
      guests: "2 guests",
    });
  });

  it("handles default guests and missing dates", () => {
    expect(getSearchSummary(makeQuery())).toEqual({
      destination: undefined,
      dates: undefined,
      nights: undefined,
      guests: "1 guest",
    });
  });

  it("trims the destination and falls back for blank strings", () => {
    expect(getSearchSummary(makeQuery({ destination: "  Manali  " })).destination).toBe(
      "Manali",
    );
    expect(
      getSearchSummary(makeQuery({ destination: "   " })).destination,
    ).toBeUndefined();
  });
});

describe("getPageTokens", () => {
  it("handles empty and single-page results", () => {
    expect(getPageTokens(1, 0)).toEqual([]);
    expect(getPageTokens(1, 1)).toEqual([1]);
  });

  it("lists every page for short results", () => {
    expect(getPageTokens(1, 2)).toEqual([1, 2]);
    expect(getPageTokens(2, 3)).toEqual([1, 2, 3]);
  });

  it("shows first, current ± 1 and last with ellipses in the middle", () => {
    expect(getPageTokens(5, 10)).toEqual([1, "ellipsis", 4, 5, 6, "ellipsis", 10]);
  });

  it("fills neighbours near the start and end", () => {
    expect(getPageTokens(1, 10)).toEqual([1, 2, 3, "ellipsis", 10]);
    expect(getPageTokens(2, 10)).toEqual([1, 2, 3, "ellipsis", 10]);
    expect(getPageTokens(10, 10)).toEqual([1, "ellipsis", 8, 9, 10]);
    expect(getPageTokens(9, 10)).toEqual([1, "ellipsis", 8, 9, 10]);
  });

  it("fills a single missing page instead of adding an ellipsis", () => {
    expect(getPageTokens(4, 6)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(getPageTokens(3, 7)).toEqual([1, 2, 3, 4, "ellipsis", 7]);
  });

  it("clamps an out-of-range current page to first and last", () => {
    expect(getPageTokens(99, 10)).toEqual([1, "ellipsis", 8, 9, 10]);
  });
});
