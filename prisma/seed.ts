/**
 * RoHouse seed — idempotent demo data (run with `npm run db:seed`).
 *
 * India-first: INR paise, Goa / Mumbai / Jaipur / Manali listings, ₹ prices
 * between ₹1,200 and ₹18,000 per night, +91 phone numbers, IST dates relative
 * to the day the seed runs so upcoming stays stay upcoming.
 *
 * Every row has a deterministic UUID (or natural key), so re-running the seed
 * updates the same records instead of duplicating them.
 */

import { config } from "dotenv";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client";
import type {
  BlockReason,
  BookingStatus,
  CancellationPolicy,
  ListingStatus,
  PaymentProvider,
  PaymentStatus,
  PropertyType,
  UserRole,
} from "../lib/generated/prisma/enums";
import { addDaysIso, todayInIST } from "../lib/availability";
import { DEFAULT_SERVICE_FEE_PCT, DEFAULT_TAX_PCT } from "../lib/constants";
import { hashPassword } from "../lib/password";
import { buildNightlyPrices, calculatePrice } from "../lib/pricing";
import { nightsBetween, normalizeIndianPhone } from "../lib/utils";

// ─────────────────────────────────────────────────────────────────────────────
// Prisma client (same adapter pattern as lib/db.ts, standalone for CLI use)
// ─────────────────────────────────────────────────────────────────────────────

// Load .env.local first (Next.js convention), then .env as a fallback.
config({ path: ".env.local", quiet: true });
config({ quiet: true });

const connectionString =
  process.env.DATABASE_URL ??
  "postgresql://rohouse:rohouse@localhost:5432/rohouse?schema=public";
// Session timezone UTC matches @prisma/adapter-pg's UTC datetime encoding.
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString, options: "-c timezone=UTC" }),
});

const DAY_MS = 86_400_000;

/** Deterministic UUID: `<group>-0000-4000-8000-<index>` (valid v4-shaped UUID). */
function seedUuid(group: number, index: number): string {
  const g = group.toString(16).padStart(8, "0");
  const i = index.toString(16).padStart(12, "0");
  return `${g}-0000-4000-8000-${i}`;
}

function mustGet<K, V>(map: ReadonlyMap<K, V>, key: K, label: string): V {
  const value = map.get(key);
  if (value === undefined) {
    throw new Error(`Seed error: unknown ${label} "${String(key)}"`);
  }
  return value;
}

function mustPhone(raw: string): string {
  const normalized = normalizeIndianPhone(raw);
  if (!normalized) throw new Error(`Seed error: invalid Indian mobile "${raw}"`);
  return normalized;
}

// ─────────────────────────────────────────────────────────────────────────────
// Users & amenities
// ─────────────────────────────────────────────────────────────────────────────

type UserKey = "admin" | "manager" | "owner" | "guestArjun" | "guestPriya";

type UserSeed = {
  key: UserKey;
  name: string;
  email: string;
  password: string;
  role: UserRole;
  phone: string;
};

const USERS: readonly UserSeed[] = [
  {
    key: "admin",
    name: "Ananya Sharma",
    email: "admin@rohouse.test",
    password: "Admin123!",
    role: "ADMIN",
    phone: mustPhone("9800000001"),
  },
  {
    key: "manager",
    name: "Rohan Mehta",
    email: "manager@rohouse.test",
    password: "Manager123!",
    role: "MANAGER",
    phone: mustPhone("9800000002"),
  },
  {
    key: "owner",
    name: "Meera Nair",
    email: "owner@rohouse.test",
    password: "Owner123!",
    role: "OWNER",
    phone: mustPhone("9800000003"),
  },
  {
    key: "guestArjun",
    name: "Arjun Kapoor",
    email: "guest@rohouse.test",
    password: "Guest123!",
    role: "GUEST",
    phone: mustPhone("9800000004"),
  },
  {
    key: "guestPriya",
    name: "Priya Deshpande",
    email: "priya@rohouse.test",
    password: "Guest123!",
    role: "GUEST",
    phone: mustPhone("9800000005"),
  },
];

type AmenitySeed = {
  key: string;
  label: string;
  icon: string;
  category: "essentials" | "features" | "safety" | "accessibility";
};

/** 16 amenities including India-relevant `power_backup` and `geyser`. */
const AMENITIES: readonly AmenitySeed[] = [
  { key: "wifi", label: "Wi-Fi", icon: "wifi", category: "essentials" },
  { key: "kitchen", label: "Kitchen", icon: "cooking-pot", category: "essentials" },
  { key: "ac", label: "Air conditioning", icon: "snowflake", category: "essentials" },
  { key: "pool", label: "Pool", icon: "waves", category: "features" },
  {
    key: "parking",
    label: "Free parking",
    icon: "square-parking",
    category: "essentials",
  },
  {
    key: "washer",
    label: "Washing machine",
    icon: "washing-machine",
    category: "essentials",
  },
  {
    key: "workspace",
    label: "Dedicated workspace",
    icon: "laptop",
    category: "features",
  },
  {
    key: "pet_friendly",
    label: "Pets allowed",
    icon: "paw-print",
    category: "features",
  },
  { key: "tv", label: "TV", icon: "tv", category: "essentials" },
  { key: "heating", label: "Heating", icon: "flame", category: "features" },
  { key: "elevator", label: "Elevator", icon: "arrow-up-down", category: "features" },
  { key: "balcony", label: "Balcony", icon: "sun", category: "features" },
  { key: "gym", label: "Gym", icon: "dumbbell", category: "features" },
  { key: "breakfast", label: "Breakfast", icon: "coffee", category: "features" },
  {
    key: "power_backup",
    label: "Power backup",
    icon: "battery-charging",
    category: "essentials",
  },
  { key: "geyser", label: "Geyser", icon: "shower-head", category: "essentials" },
];

// ─────────────────────────────────────────────────────────────────────────────
// Listings (12 published + 2 drafts across Goa, Mumbai, Jaipur, Manali)
// ─────────────────────────────────────────────────────────────────────────────

type OverrideSeed = {
  startOffset: number;
  endOffset: number;
  nightlyPricePaise: number;
  minNights?: number;
};

type ListingSeed = {
  slug: string;
  title: string;
  description: string;
  propertyType: PropertyType;
  status: ListingStatus;
  manager: UserKey;
  isFeatured: boolean;
  addressLine: string;
  city: string;
  region: string;
  neighborhood: string;
  postalCode: string;
  latitude: number;
  longitude: number;
  maxGuests: number;
  bedrooms: number;
  beds: number;
  bathrooms: number;
  basePricePaise: number;
  cleaningFeePaise: number;
  extraGuestFeePaise: number;
  includedGuests: number;
  weeklyDiscountPct: number;
  monthlyDiscountPct: number;
  minNights: number;
  maxNights: number;
  advanceNoticeDays: number;
  instantBook: boolean;
  cancellationPolicy: CancellationPolicy;
  ratingAvg: number | null;
  reviewCount: number;
  amenities: readonly string[];
  photoIds: readonly number[];
  overrides: readonly OverrideSeed[];
};

const LISTINGS: readonly ListingSeed[] = [
  // ── Goa (4 published) ──────────────────────────────────────────────────────
  {
    slug: "goa-casa-anjuna-sunlit-2bhk",
    title: "Casa Anjuna — Sunlit 2BHK near Vagator",
    description:
      "Sunlit two-bedroom apartment a five-minute scooter ride from Vagator and Anjuna beaches. Wake up to palm-framed balconies, a shared pool and a kitchen stocked for chai and breakfast. Fast Wi-Fi, inverter power backup and a dedicated workspace make it easy to mix beach days with remote work.",
    propertyType: "APARTMENT",
    status: "PUBLISHED",
    manager: "manager",
    isFeatured: true,
    addressLine: "House 214, Near Starco Junction, Anjuna",
    city: "Goa",
    region: "North Goa",
    neighborhood: "Anjuna",
    postalCode: "403509",
    latitude: 15.5736,
    longitude: 73.7404,
    maxGuests: 4,
    bedrooms: 2,
    beds: 3,
    bathrooms: 2,
    basePricePaise: 450_000, // ₹4,500
    cleaningFeePaise: 80_000, // ₹800
    extraGuestFeePaise: 60_000, // ₹600 / extra guest / night
    includedGuests: 2,
    weeklyDiscountPct: 10,
    monthlyDiscountPct: 0,
    minNights: 2,
    maxNights: 30,
    advanceNoticeDays: 1,
    instantBook: true,
    cancellationPolicy: "MODERATE",
    ratingAvg: 4.8,
    reviewCount: 42,
    amenities: [
      "wifi",
      "kitchen",
      "ac",
      "pool",
      "parking",
      "power_backup",
      "geyser",
      "balcony",
    ],
    photoIds: [1571460, 1643383, 262048, 1457842, 164595, 1396122],
    overrides: [
      { startOffset: 5, endOffset: 8, nightlyPricePaise: 650_000, minNights: 3 },
    ],
  },
  {
    slug: "goa-assagao-portuguese-villa",
    title: "Assagao Portuguese Villa with Private Pool",
    description:
      "A restored Portuguese-era villa set behind high laterite walls in leafy Assagao. Four airy bedrooms open onto a private pool and a courtyard made for long, slow breakfasts. Ideal for families or a group of friends — a caretaker lives on-site and fresh Goan breakfast can be arranged.",
    propertyType: "VILLA",
    status: "PUBLISHED",
    manager: "owner",
    isFeatured: true,
    addressLine: "Villa 7, Bairo Alto, Assagao",
    city: "Goa",
    region: "North Goa",
    neighborhood: "Assagao",
    postalCode: "403507",
    latitude: 15.5989,
    longitude: 73.766,
    maxGuests: 8,
    bedrooms: 4,
    beds: 5,
    bathrooms: 3.5,
    basePricePaise: 1_800_000, // ₹18,000
    cleaningFeePaise: 150_000, // ₹1,500
    extraGuestFeePaise: 120_000, // ₹1,200 / extra guest / night
    includedGuests: 4,
    weeklyDiscountPct: 0,
    monthlyDiscountPct: 0,
    minNights: 3,
    maxNights: 30,
    advanceNoticeDays: 2,
    instantBook: false,
    cancellationPolicy: "STRICT",
    ratingAvg: 4.9,
    reviewCount: 31,
    amenities: [
      "wifi",
      "kitchen",
      "ac",
      "pool",
      "parking",
      "washer",
      "workspace",
      "geyser",
      "power_backup",
      "balcony",
      "tv",
    ],
    photoIds: [261327, 1454806, 271816, 1571460, 1643383, 262048, 6585759],
    overrides: [],
  },
  {
    slug: "goa-panjim-riverside-studio",
    title: "Panjim Riverside Studio",
    description:
      "A compact, bright studio on the Mandovi riverside in Panjim's Latin Quarter. Step out to Fontainhas' colourful lanes, cafés and the ferry jetty, then come home to a quiet balcony and a comfortable queen bed. Perfect for solo travellers and couples exploring Goa without a car.",
    propertyType: "STUDIO",
    status: "PUBLISHED",
    manager: "manager",
    isFeatured: false,
    addressLine: "Flat 402, Riverside Residency, Rua de Ormuz, Panjim",
    city: "Goa",
    region: "Central Goa",
    neighborhood: "Panjim",
    postalCode: "403001",
    latitude: 15.4989,
    longitude: 73.8278,
    maxGuests: 2,
    bedrooms: 1,
    beds: 1,
    bathrooms: 1,
    basePricePaise: 240_000, // ₹2,400
    cleaningFeePaise: 45_000, // ₹450
    extraGuestFeePaise: 0,
    includedGuests: 2,
    weeklyDiscountPct: 0,
    monthlyDiscountPct: 0,
    minNights: 2,
    maxNights: 14,
    advanceNoticeDays: 1,
    instantBook: true,
    cancellationPolicy: "MODERATE",
    ratingAvg: 4.5,
    reviewCount: 18,
    amenities: [
      "wifi",
      "kitchen",
      "ac",
      "tv",
      "workspace",
      "elevator",
      "geyser",
      "power_backup",
    ],
    photoIds: [262039, 164595, 1090638, 271624, 1892960],
    overrides: [],
  },
  {
    slug: "goa-anjuna-party-pad",
    title: "Anjuna Party Pad — 3BHK with Pool Access",
    description:
      "A spacious third-floor apartment with pool access, built for groups who want to be close to Anjuna's cafés and sunset shacks. Three bedrooms, a large living room with smart TV and a balcony big enough for six. Flexible cancellation and self check-in make spontaneous plans easy.",
    propertyType: "APARTMENT",
    status: "PUBLISHED",
    manager: "manager",
    isFeatured: false,
    addressLine: "Flat 3A, Palm Grove Apartments, Anjuna",
    city: "Goa",
    region: "North Goa",
    neighborhood: "Anjuna",
    postalCode: "403509",
    latitude: 15.5833,
    longitude: 73.7417,
    maxGuests: 6,
    bedrooms: 3,
    beds: 4,
    bathrooms: 2,
    basePricePaise: 380_000, // ₹3,800
    cleaningFeePaise: 90_000, // ₹900
    extraGuestFeePaise: 70_000, // ₹700 / extra guest / night
    includedGuests: 3,
    weeklyDiscountPct: 0,
    monthlyDiscountPct: 0,
    minNights: 2,
    maxNights: 20,
    advanceNoticeDays: 1,
    instantBook: true,
    cancellationPolicy: "FLEXIBLE",
    ratingAvg: 4.6,
    reviewCount: 27,
    amenities: [
      "wifi",
      "kitchen",
      "ac",
      "pool",
      "parking",
      "tv",
      "geyser",
      "power_backup",
    ],
    photoIds: [1743229, 271624, 262039, 1457842, 276724],
    overrides: [],
  },

  // ── Mumbai (3 published) ───────────────────────────────────────────────────
  {
    slug: "mumbai-bandra-bandstand-sea-view-studio",
    title: "Bandra Bandstand Sea-View Studio",
    description:
      "Sea-facing studio steps from Bandstand Promenade with unobstructed views across the Arabian Sea. A plush queen bed, blackout curtains, a proper desk and high-speed Wi-Fi suit both weekenders and workations. The building has a gym, lift and 24×7 security.",
    propertyType: "STUDIO",
    status: "PUBLISHED",
    manager: "manager",
    isFeatured: true,
    addressLine: "Flat 903, Sea Breeze, Bandstand, Bandra West",
    city: "Mumbai",
    region: "Maharashtra",
    neighborhood: "Bandra West",
    postalCode: "400050",
    latitude: 19.043,
    longitude: 72.819,
    maxGuests: 2,
    bedrooms: 1,
    beds: 1,
    bathrooms: 1,
    basePricePaise: 520_000, // ₹5,200
    cleaningFeePaise: 80_000, // ₹800
    extraGuestFeePaise: 0,
    includedGuests: 2,
    weeklyDiscountPct: 0,
    monthlyDiscountPct: 0,
    minNights: 2,
    maxNights: 30,
    advanceNoticeDays: 1,
    instantBook: false,
    cancellationPolicy: "MODERATE",
    ratingAvg: 4.8,
    reviewCount: 39,
    amenities: [
      "wifi",
      "kitchen",
      "ac",
      "workspace",
      "elevator",
      "gym",
      "tv",
      "geyser",
      "power_backup",
      "washer",
    ],
    photoIds: [164595, 276724, 271618, 2029722, 262039, 6585598],
    overrides: [],
  },
  {
    slug: "mumbai-andheri-west-2bhk-near-metro",
    title: "Andheri West 2BHK near Metro",
    description:
      "Quiet two-bedroom apartment five minutes from Andheri West metro station. Two bathrooms, a full kitchen and a washing machine make longer city stays comfortable. Restaurants, pharmacies and a supermarket are all within walking distance.",
    propertyType: "APARTMENT",
    status: "PUBLISHED",
    manager: "manager",
    isFeatured: false,
    addressLine: "B-604, Lokhandwala Residency, Andheri West",
    city: "Mumbai",
    region: "Maharashtra",
    neighborhood: "Andheri West",
    postalCode: "400053",
    latitude: 19.1364,
    longitude: 72.8296,
    maxGuests: 4,
    bedrooms: 2,
    beds: 2,
    bathrooms: 2,
    basePricePaise: 360_000, // ₹3,600
    cleaningFeePaise: 70_000, // ₹700
    extraGuestFeePaise: 50_000, // ₹500 / extra guest / night
    includedGuests: 2,
    weeklyDiscountPct: 0,
    monthlyDiscountPct: 0,
    minNights: 2,
    maxNights: 60,
    advanceNoticeDays: 1,
    instantBook: true,
    cancellationPolicy: "MODERATE",
    ratingAvg: 4.4,
    reviewCount: 22,
    amenities: [
      "wifi",
      "kitchen",
      "ac",
      "parking",
      "washer",
      "workspace",
      "elevator",
      "tv",
      "geyser",
      "power_backup",
    ],
    photoIds: [276583, 1571460, 262048, 1080721, 262039, 4911746],
    overrides: [],
  },
  {
    slug: "mumbai-colaba-heritage-loft",
    title: "Colaba Heritage Loft",
    description:
      "An airy loft in a restored heritage building in Colaba, with high ceilings, tall windows and old-Bombay charm. Walk to the Gateway of India, Kala Ghoda galleries and Colaba Causeway. Two bedrooms, a reading nook and a compact kitchenette make it a rare city base.",
    propertyType: "LOFT",
    status: "PUBLISHED",
    manager: "admin",
    isFeatured: false,
    addressLine: "First Floor, Rampart House, Colaba Causeway",
    city: "Mumbai",
    region: "Maharashtra",
    neighborhood: "Colaba",
    postalCode: "400005",
    latitude: 18.922,
    longitude: 72.832,
    maxGuests: 4,
    bedrooms: 2,
    beds: 2,
    bathrooms: 1.5,
    basePricePaise: 580_000, // ₹5,800
    cleaningFeePaise: 100_000, // ₹1,000
    extraGuestFeePaise: 80_000, // ₹800 / extra guest / night
    includedGuests: 2,
    weeklyDiscountPct: 0,
    monthlyDiscountPct: 0,
    minNights: 2,
    maxNights: 30,
    advanceNoticeDays: 2,
    instantBook: false,
    cancellationPolicy: "MODERATE",
    ratingAvg: 4.7,
    reviewCount: 25,
    amenities: [
      "wifi",
      "kitchen",
      "ac",
      "workspace",
      "tv",
      "washer",
      "balcony",
      "elevator",
      "geyser",
      "power_backup",
    ],
    photoIds: [1080721, 2029722, 1396122, 271639, 2082087, 2635038],
    overrides: [],
  },

  // ── Jaipur (3 published) ───────────────────────────────────────────────────
  {
    slug: "jaipur-civil-lines-haveli-suite",
    title: "Civil Lines Haveli Suite",
    description:
      "A serene suite inside a family-run haveli in Civil Lines, Jaipur's greenest neighbourhood. Wake up to a home-cooked Rajasthani breakfast in the courtyard and spend evenings on the terrace. The suite has a private bathroom, quiet AC and a window seat overlooking the garden.",
    propertyType: "ROOM",
    status: "PUBLISHED",
    manager: "manager",
    isFeatured: true,
    addressLine: "Haveli 12, Jacob Road, Civil Lines",
    city: "Jaipur",
    region: "Rajasthan",
    neighborhood: "Civil Lines",
    postalCode: "302006",
    latitude: 26.9124,
    longitude: 75.7873,
    maxGuests: 3,
    bedrooms: 1,
    beds: 1,
    bathrooms: 1,
    basePricePaise: 280_000, // ₹2,800
    cleaningFeePaise: 50_000, // ₹500
    extraGuestFeePaise: 45_000, // ₹450 / extra guest / night
    includedGuests: 2,
    weeklyDiscountPct: 0,
    monthlyDiscountPct: 0,
    minNights: 1,
    maxNights: 14,
    advanceNoticeDays: 1,
    instantBook: true,
    cancellationPolicy: "MODERATE",
    ratingAvg: 4.6,
    reviewCount: 34,
    amenities: [
      "wifi",
      "ac",
      "breakfast",
      "parking",
      "power_backup",
      "geyser",
      "tv",
      "balcony",
    ],
    photoIds: [2082087, 262048, 1329711, 271624, 2373201],
    overrides: [],
  },
  {
    slug: "jaipur-c-scheme-modern-2bhk",
    title: "C-Scheme Modern 2BHK",
    description:
      "A contemporary two-bedroom apartment in the heart of C-Scheme, minutes from MI Road and the city's best cafés. Clean lines, cooling AC and a fully equipped kitchen — with monthly discounts for longer Jaipur stays. Self check-in and lift access make arrival effortless.",
    propertyType: "APARTMENT",
    status: "PUBLISHED",
    manager: "manager",
    isFeatured: false,
    addressLine: "Flat 702, Sapphire Heights, Ashok Marg, C-Scheme",
    city: "Jaipur",
    region: "Rajasthan",
    neighborhood: "C-Scheme",
    postalCode: "302001",
    latitude: 26.903,
    longitude: 75.804,
    maxGuests: 4,
    bedrooms: 2,
    beds: 2,
    bathrooms: 2,
    basePricePaise: 320_000, // ₹3,200
    cleaningFeePaise: 60_000, // ₹600
    extraGuestFeePaise: 50_000, // ₹500 / extra guest / night
    includedGuests: 2,
    weeklyDiscountPct: 0,
    monthlyDiscountPct: 20,
    minNights: 2,
    maxNights: 90,
    advanceNoticeDays: 1,
    instantBook: true,
    cancellationPolicy: "MODERATE",
    ratingAvg: 4.5,
    reviewCount: 16,
    amenities: [
      "wifi",
      "kitchen",
      "ac",
      "parking",
      "washer",
      "workspace",
      "elevator",
      "tv",
      "geyser",
      "power_backup",
    ],
    photoIds: [1571460, 276724, 262039, 1643383, 2635038, 1329711],
    overrides: [],
  },
  {
    slug: "jaipur-amer-road-heritage-courtyard-home",
    title: "Amer Road Heritage Courtyard Home",
    description:
      "A three-bedroom family home with a courtyard and plunge pool on Amer Road, close to the forts and Jal Mahal. Hand-carved jaali screens, a dining table for eight and a terrace for sundowners. Breakfast can be arranged and the home is ideal for multi-generational trips.",
    propertyType: "HOUSE",
    status: "PUBLISHED",
    manager: "owner",
    isFeatured: true,
    addressLine: "Kothi 9, Amer Road, Near Jal Mahal",
    city: "Jaipur",
    region: "Rajasthan",
    neighborhood: "Amer Road",
    postalCode: "302002",
    latitude: 26.9855,
    longitude: 75.8513,
    maxGuests: 8,
    bedrooms: 3,
    beds: 4,
    bathrooms: 3,
    basePricePaise: 750_000, // ₹7,500
    cleaningFeePaise: 120_000, // ₹1,200
    extraGuestFeePaise: 90_000, // ₹900 / extra guest / night
    includedGuests: 4,
    weeklyDiscountPct: 0,
    monthlyDiscountPct: 0,
    minNights: 2,
    maxNights: 30,
    advanceNoticeDays: 2,
    instantBook: false,
    cancellationPolicy: "MODERATE",
    ratingAvg: 4.9,
    reviewCount: 21,
    amenities: [
      "wifi",
      "kitchen",
      "ac",
      "pool",
      "parking",
      "breakfast",
      "balcony",
      "geyser",
      "power_backup",
      "pet_friendly",
      "tv",
    ],
    photoIds: [3155666, 3581916, 1603650, 6585759, 1571460, 1457842, 276724],
    overrides: [
      { startOffset: 26, endOffset: 29, nightlyPricePaise: 1_100_000, minNights: 2 },
    ],
  },

  // ── Manali (2 published) ───────────────────────────────────────────────────
  {
    slug: "manali-old-manali-wooden-chalet",
    title: "Old Manali Wooden Chalet",
    description:
      "A hand-built wooden chalet on a quiet lane above Old Manali's cafés. Three bedrooms, a living room with a wood stove and balconies facing the orchard and the Beas valley. Weekly discounts, parking and geysers in every bathroom make it a great base for snow days and summer treks.",
    propertyType: "VILLA",
    status: "PUBLISHED",
    manager: "owner",
    isFeatured: true,
    addressLine: "Chalet 3, Club House Road, Old Manali",
    city: "Manali",
    region: "Himachal Pradesh",
    neighborhood: "Old Manali",
    postalCode: "175131",
    latitude: 32.2432,
    longitude: 77.1892,
    maxGuests: 6,
    bedrooms: 3,
    beds: 4,
    bathrooms: 2,
    basePricePaise: 480_000, // ₹4,800
    cleaningFeePaise: 80_000, // ₹800
    extraGuestFeePaise: 70_000, // ₹700 / extra guest / night
    includedGuests: 3,
    weeklyDiscountPct: 10,
    monthlyDiscountPct: 0,
    minNights: 2,
    maxNights: 30,
    advanceNoticeDays: 1,
    instantBook: false,
    cancellationPolicy: "MODERATE",
    ratingAvg: 4.8,
    reviewCount: 37,
    amenities: [
      "wifi",
      "kitchen",
      "heating",
      "parking",
      "workspace",
      "balcony",
      "geyser",
      "power_backup",
      "tv",
    ],
    photoIds: [1271619, 417173, 276724, 1571460, 262048, 1542620, 271816],
    overrides: [
      { startOffset: 5, endOffset: 13, nightlyPricePaise: 750_000, minNights: 3 },
    ],
  },
  {
    slug: "manali-aleo-cozy-loft-valley-view",
    title: "Aleo Cozy Loft with Valley View",
    description:
      "A cosy hillside loft in Aleo with a picture-book view of the Manali valley. Sleeping up to three guests, it has a small kitchen, a reading corner and a private balcony for sunrise chai. Heating, geysers and power backup keep things comfortable through Himachal winters.",
    propertyType: "LOFT",
    status: "PUBLISHED",
    manager: "manager",
    isFeatured: false,
    addressLine: "Loft 2, Aleo Village, Left Bank Road",
    city: "Manali",
    region: "Himachal Pradesh",
    neighborhood: "Aleo",
    postalCode: "175131",
    latitude: 32.226,
    longitude: 77.185,
    maxGuests: 3,
    bedrooms: 1,
    beds: 2,
    bathrooms: 1,
    basePricePaise: 120_000, // ₹1,200
    cleaningFeePaise: 30_000, // ₹300
    extraGuestFeePaise: 40_000, // ₹400 / extra guest / night
    includedGuests: 2,
    weeklyDiscountPct: 0,
    monthlyDiscountPct: 0,
    minNights: 2,
    maxNights: 21,
    advanceNoticeDays: 1,
    instantBook: true,
    cancellationPolicy: "MODERATE",
    ratingAvg: 4.4,
    reviewCount: 12,
    amenities: [
      "wifi",
      "kitchen",
      "heating",
      "workspace",
      "balcony",
      "geyser",
      "tv",
      "power_backup",
    ],
    photoIds: [417173, 1542620, 271639, 276583, 1329711],
    overrides: [],
  },

  // ── Drafts (2) ─────────────────────────────────────────────────────────────
  {
    slug: "goa-siolim-riverfront-villa-draft",
    title: "Siolim Riverfront Villa (Draft)",
    description:
      "Coming soon — a riverside four-bedroom villa in Siolim with an infinity pool and a sunset deck overlooking the Chapora river. Photos and final pricing are still being added before we open bookings.",
    propertyType: "VILLA",
    status: "DRAFT",
    manager: "manager",
    isFeatured: false,
    addressLine: "Villa 4, Riverfront Lane, Siolim",
    city: "Goa",
    region: "North Goa",
    neighborhood: "Siolim",
    postalCode: "403517",
    latitude: 15.615,
    longitude: 73.765,
    maxGuests: 8,
    bedrooms: 4,
    beds: 5,
    bathrooms: 4,
    basePricePaise: 1_500_000, // ₹15,000
    cleaningFeePaise: 150_000, // ₹1,500
    extraGuestFeePaise: 100_000, // ₹1,000 / extra guest / night
    includedGuests: 4,
    weeklyDiscountPct: 0,
    monthlyDiscountPct: 0,
    minNights: 3,
    maxNights: 30,
    advanceNoticeDays: 2,
    instantBook: false,
    cancellationPolicy: "MODERATE",
    ratingAvg: null,
    reviewCount: 0,
    amenities: [
      "wifi",
      "kitchen",
      "ac",
      "pool",
      "parking",
      "washer",
      "balcony",
      "power_backup",
    ],
    photoIds: [1454806, 261327, 962291],
    overrides: [],
  },
  {
    slug: "jaipur-nahargarh-hilltop-haveli-draft",
    title: "Nahargarh Hilltop Haveli (Draft)",
    description:
      "Coming soon — a hilltop haveli on Nahargarh Road with five bedrooms, a pool and sweeping views of the Aravallis. We are putting the finishing touches on the interiors and photography.",
    propertyType: "HOUSE",
    status: "DRAFT",
    manager: "owner",
    isFeatured: false,
    addressLine: "Haveli 1, Nahargarh Road",
    city: "Jaipur",
    region: "Rajasthan",
    neighborhood: "Nahargarh Road",
    postalCode: "302001",
    latitude: 26.937,
    longitude: 75.816,
    maxGuests: 10,
    bedrooms: 5,
    beds: 6,
    bathrooms: 4,
    basePricePaise: 1_400_000, // ₹14,000
    cleaningFeePaise: 140_000, // ₹1,400
    extraGuestFeePaise: 100_000, // ₹1,000 / extra guest / night
    includedGuests: 4,
    weeklyDiscountPct: 0,
    monthlyDiscountPct: 0,
    minNights: 2,
    maxNights: 30,
    advanceNoticeDays: 2,
    instantBook: false,
    cancellationPolicy: "MODERATE",
    ratingAvg: null,
    reviewCount: 0,
    amenities: [
      "wifi",
      "kitchen",
      "ac",
      "pool",
      "parking",
      "breakfast",
      "balcony",
      "power_backup",
    ],
    photoIds: [3155666, 1603650],
    overrides: [],
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// Blocks, guests & bookings
// ─────────────────────────────────────────────────────────────────────────────

type BlockSeed = {
  listingSlug: string;
  startOffset: number;
  endOffset: number;
  reason: BlockReason;
  note: string;
};

const BLOCKS: readonly BlockSeed[] = [
  {
    listingSlug: "goa-panjim-riverside-studio",
    startOffset: 10,
    endOffset: 12,
    reason: "MAINTENANCE",
    note: "Bathroom re-grouting and deep clean",
  },
  {
    listingSlug: "manali-aleo-cozy-loft-valley-view",
    startOffset: 3,
    endOffset: 5,
    reason: "MAINTENANCE",
    note: "Roof snow-proofing and chimney service",
  },
];

type GuestSeed = {
  name: string;
  email: string;
  phone: string;
  userKey?: UserKey;
};

const GUESTS = {
  arjun: {
    name: "Arjun Kapoor",
    email: "guest@rohouse.test",
    phone: mustPhone("9800000004"),
    userKey: "guestArjun",
  },
  priya: {
    name: "Priya Deshpande",
    email: "priya@rohouse.test",
    phone: mustPhone("9800000005"),
    userKey: "guestPriya",
  },
  vikram: {
    name: "Vikram Singh",
    email: "vikram.singh@example.com",
    phone: mustPhone("9812345678"),
  },
  neha: {
    name: "Neha Kulkarni",
    email: "neha.kulkarni@example.com",
    phone: mustPhone("9820011223"),
  },
  rahul: {
    name: "Rahul Verma",
    email: "rahul.verma@example.com",
    phone: mustPhone("9811223344"),
  },
  sneha: {
    name: "Sneha Iyer",
    email: "sneha.iyer@example.com",
    phone: mustPhone("9833445566"),
  },
  karan: {
    name: "Karan Malhotra",
    email: "karan.malhotra@example.com",
    phone: mustPhone("9844556677"),
  },
} as const satisfies Record<string, GuestSeed>;

type BookingSeed = {
  reference: string;
  listingSlug: string;
  guest: GuestSeed;
  checkInOffset: number;
  checkOutOffset: number;
  adults: number;
  children?: number;
  infants?: number;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  paymentProvider: PaymentProvider;
  source: "WEB" | "MANUAL";
  createdDaysAgo: number;
  expiresInMinutes?: number;
  cancelledDaysAgo?: number;
  cancellationReason?: string;
  notes?: string;
};

const webPaid = {
  paymentStatus: "PAID",
  paymentProvider: "RAZORPAY",
  source: "WEB",
} as const;

const BOOKINGS: readonly BookingSeed[] = [
  // ── Upcoming confirmed web bookings ────────────────────────────────────────
  {
    reference: "RH-7F3K9Q",
    listingSlug: "goa-casa-anjuna-sunlit-2bhk",
    guest: GUESTS.arjun,
    checkInOffset: 14,
    checkOutOffset: 19,
    adults: 2,
    status: "CONFIRMED",
    ...webPaid,
    createdDaysAgo: 2,
  },
  {
    reference: "RH-4N9W2D",
    listingSlug: "goa-assagao-portuguese-villa",
    guest: GUESTS.priya,
    checkInOffset: 20,
    checkOutOffset: 25,
    adults: 6,
    status: "CONFIRMED",
    ...webPaid,
    createdDaysAgo: 5,
  },
  {
    reference: "RH-8Q2J5M",
    listingSlug: "mumbai-bandra-bandstand-sea-view-studio",
    guest: GUESTS.arjun,
    checkInOffset: 3,
    checkOutOffset: 6,
    adults: 2,
    status: "CONFIRMED",
    ...webPaid,
    createdDaysAgo: 1,
  },
  {
    reference: "RH-9K4R7P",
    listingSlug: "jaipur-amer-road-heritage-courtyard-home",
    guest: GUESTS.priya,
    checkInOffset: 26,
    checkOutOffset: 29,
    adults: 4,
    status: "CONFIRMED",
    ...webPaid,
    createdDaysAgo: 1,
  },
  {
    reference: "RH-5H8C2N",
    listingSlug: "jaipur-civil-lines-haveli-suite",
    guest: GUESTS.arjun,
    checkInOffset: 25,
    checkOutOffset: 27,
    adults: 2,
    status: "CONFIRMED",
    ...webPaid,
    createdDaysAgo: 3,
  },
  {
    reference: "RH-6D3V9L",
    listingSlug: "mumbai-andheri-west-2bhk-near-metro",
    guest: GUESTS.priya,
    checkInOffset: 1,
    checkOutOffset: 4,
    adults: 2,
    status: "CONFIRMED",
    ...webPaid,
    createdDaysAgo: 1,
  },
  {
    reference: "RH-2W7F4Q",
    listingSlug: "jaipur-c-scheme-modern-2bhk",
    guest: GUESTS.arjun,
    checkInOffset: 30,
    checkOutOffset: 37,
    adults: 2,
    status: "CONFIRMED",
    ...webPaid,
    createdDaysAgo: 4,
  },
  {
    reference: "RH-7M5X8T",
    listingSlug: "goa-anjuna-party-pad",
    guest: GUESTS.priya,
    checkInOffset: 10,
    checkOutOffset: 13,
    adults: 4,
    status: "CONFIRMED",
    ...webPaid,
    createdDaysAgo: 2,
  },
  {
    reference: "RH-4B9K3J",
    listingSlug: "manali-aleo-cozy-loft-valley-view",
    guest: GUESTS.arjun,
    checkInOffset: 18,
    checkOutOffset: 21,
    adults: 2,
    status: "CONFIRMED",
    ...webPaid,
    createdDaysAgo: 3,
  },
  {
    reference: "RH-8C2P6H",
    listingSlug: "mumbai-colaba-heritage-loft",
    guest: GUESTS.priya,
    checkInOffset: 40,
    checkOutOffset: 44,
    adults: 2,
    status: "CONFIRMED",
    ...webPaid,
    createdDaysAgo: 6,
  },
  {
    reference: "RH-3V7N5W",
    listingSlug: "goa-casa-anjuna-sunlit-2bhk",
    guest: GUESTS.priya,
    checkInOffset: 35,
    checkOutOffset: 42, // 7 nights → weekly 10% discount applies
    adults: 2,
    status: "CONFIRMED",
    ...webPaid,
    createdDaysAgo: 7,
  },

  // ── Phone booking created by the manager (manual, already confirmed) ───────
  {
    reference: "RH-3T6B9X",
    listingSlug: "manali-old-manali-wooden-chalet",
    guest: GUESTS.vikram,
    checkInOffset: 8,
    checkOutOffset: 12, // all 4 nights fall in the peak override window
    adults: 3,
    children: 1,
    status: "CONFIRMED",
    paymentStatus: "PAID",
    paymentProvider: "MANUAL",
    source: "MANUAL",
    createdDaysAgo: 4,
    notes: "Phone booking — advance collected via UPI",
  },

  // ── Two live PENDING holds (expire 15 / 12 minutes after seeding) ──────────
  {
    reference: "RH-6P2T9B",
    listingSlug: "goa-panjim-riverside-studio",
    guest: GUESTS.neha,
    checkInOffset: 2,
    checkOutOffset: 5,
    adults: 2,
    status: "PENDING",
    paymentStatus: "UNPAID",
    paymentProvider: "RAZORPAY",
    source: "WEB",
    createdDaysAgo: 0,
    expiresInMinutes: 15,
  },
  {
    reference: "RH-2K7H4R",
    listingSlug: "mumbai-andheri-west-2bhk-near-metro",
    guest: GUESTS.rahul,
    checkInOffset: 10,
    checkOutOffset: 12,
    adults: 2,
    status: "PENDING",
    paymentStatus: "UNPAID",
    paymentProvider: "RAZORPAY",
    source: "WEB",
    createdDaysAgo: 0,
    expiresInMinutes: 12,
  },

  // ── Cancelled booking — dates are free again ───────────────────────────────
  {
    reference: "RH-7X3W8C",
    listingSlug: "goa-panjim-riverside-studio",
    guest: GUESTS.arjun,
    checkInOffset: 20,
    checkOutOffset: 23,
    adults: 2,
    status: "CANCELLED",
    paymentStatus: "REFUNDED",
    paymentProvider: "RAZORPAY",
    source: "WEB",
    createdDaysAgo: 8,
    cancelledDaysAgo: 6,
    cancellationReason: "Change of travel plans",
  },

  // ── Past completed stays (last ~3 months) ──────────────────────────────────
  {
    reference: "RH-4R9D5V",
    listingSlug: "goa-casa-anjuna-sunlit-2bhk",
    guest: GUESTS.arjun,
    checkInOffset: -75,
    checkOutOffset: -70,
    adults: 2,
    status: "COMPLETED",
    ...webPaid,
    createdDaysAgo: 85,
  },
  {
    reference: "RH-8N6J2F",
    listingSlug: "goa-assagao-portuguese-villa",
    guest: GUESTS.priya,
    checkInOffset: -60,
    checkOutOffset: -55,
    adults: 6,
    status: "COMPLETED",
    ...webPaid,
    createdDaysAgo: 70,
  },
  {
    reference: "RH-3Q5B7M",
    listingSlug: "mumbai-bandra-bandstand-sea-view-studio",
    guest: GUESTS.sneha,
    checkInOffset: -45,
    checkOutOffset: -42,
    adults: 2,
    status: "COMPLETED",
    ...webPaid,
    createdDaysAgo: 52,
  },
  {
    reference: "RH-4W7B8L",
    listingSlug: "jaipur-amer-road-heritage-courtyard-home",
    guest: GUESTS.priya,
    checkInOffset: -52,
    checkOutOffset: -49,
    adults: 6,
    status: "COMPLETED",
    ...webPaid,
    createdDaysAgo: 60,
  },
  {
    reference: "RH-6F5R2N",
    listingSlug: "manali-old-manali-wooden-chalet",
    guest: GUESTS.karan,
    checkInOffset: -35,
    checkOutOffset: -31,
    adults: 2,
    status: "COMPLETED",
    ...webPaid,
    createdDaysAgo: 45,
  },
  {
    reference: "RH-9T2K6X",
    listingSlug: "jaipur-c-scheme-modern-2bhk",
    guest: GUESTS.priya,
    checkInOffset: -25,
    checkOutOffset: -22,
    adults: 2,
    status: "COMPLETED",
    ...webPaid,
    createdDaysAgo: 32,
  },
];

const PHOTO_LABELS = [
  "Living space",
  "Bedroom",
  "Kitchen & dining",
  "Pool",
  "Balcony view",
  "Bathroom",
  "Exterior",
  "Workspace",
] as const;

/** Verified Pexels CDN URL, cropped to a consistent 3:2 card size. */
function pexelsUrl(photoId: number): string {
  return `https://images.pexels.com/photos/${photoId}/pexels-photo-${photoId}.jpeg?auto=compress&cs=tinysrgb&w=1600&h=1067&fit=crop`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Main
// ─────────────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const now = new Date();
  const today = todayInIST(now);
  const day = (offset: number): string => addDaysIso(today, offset);
  const utcDate = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`);

  // 1. Users (upsert by email, lowercased) ────────────────────────────────────
  const userIdByKey = new Map<UserKey, string>();
  for (const user of USERS) {
    const email = user.email.toLowerCase();
    const saved = await prisma.user.upsert({
      where: { email },
      update: {
        name: user.name,
        passwordHash: hashPassword(user.password),
        role: user.role,
        phone: user.phone,
        timezone: "Asia/Kolkata",
      },
      create: {
        name: user.name,
        email,
        passwordHash: hashPassword(user.password),
        role: user.role,
        phone: user.phone,
        timezone: "Asia/Kolkata",
      },
    });
    userIdByKey.set(user.key, saved.id);
  }

  // 2. Amenities (upsert by key) ──────────────────────────────────────────────
  const amenityIdByKey = new Map<string, number>();
  for (const amenity of AMENITIES) {
    const saved = await prisma.amenity.upsert({
      where: { key: amenity.key },
      update: { label: amenity.label, icon: amenity.icon, category: amenity.category },
      create: amenity,
    });
    amenityIdByKey.set(amenity.key, saved.id);
  }

  // 3. Listings + images, amenities, price overrides ─────────────────────────
  const listingIdBySlug = new Map<string, string>();
  const listingSeedBySlug = new Map<string, ListingSeed>();

  for (const [index, seed] of LISTINGS.entries()) {
    const listingId = seedUuid(2, index + 1);
    const managerId = mustGet(userIdByKey, seed.manager, "user");

    const listingData = {
      title: seed.title,
      description: seed.description,
      propertyType: seed.propertyType,
      status: seed.status,
      managerId,
      isFeatured: seed.isFeatured,
      addressLine: seed.addressLine,
      city: seed.city,
      region: seed.region,
      country: "IN",
      postalCode: seed.postalCode,
      neighborhood: seed.neighborhood,
      latitude: seed.latitude,
      longitude: seed.longitude,
      maxGuests: seed.maxGuests,
      bedrooms: seed.bedrooms,
      beds: seed.beds,
      bathrooms: seed.bathrooms,
      basePricePaise: seed.basePricePaise,
      cleaningFeePaise: seed.cleaningFeePaise,
      extraGuestFeePaise: seed.extraGuestFeePaise,
      includedGuests: seed.includedGuests,
      currency: "INR",
      weeklyDiscountPct: seed.weeklyDiscountPct,
      monthlyDiscountPct: seed.monthlyDiscountPct,
      minNights: seed.minNights,
      maxNights: seed.maxNights,
      advanceNoticeDays: seed.advanceNoticeDays,
      checkInTime: "13:00",
      checkOutTime: "11:00",
      instantBook: seed.instantBook,
      cancellationPolicy: seed.cancellationPolicy,
      ratingAvg: seed.ratingAvg,
      reviewCount: seed.reviewCount,
    };

    const listing = await prisma.listing.upsert({
      where: { slug: seed.slug },
      update: listingData,
      create: { id: listingId, slug: seed.slug, ...listingData },
    });
    const savedListingId = listing.id;
    listingIdBySlug.set(seed.slug, savedListingId);
    listingSeedBySlug.set(seed.slug, seed);

    // Replace child rows so re-seeding reflects edits (no FK dependents).
    await prisma.$transaction([
      prisma.listingImage.deleteMany({ where: { listingId: savedListingId } }),
      prisma.listingAmenity.deleteMany({ where: { listingId: savedListingId } }),
      prisma.priceOverride.deleteMany({ where: { listingId: savedListingId } }),
    ]);

    await prisma.listingImage.createMany({
      data: seed.photoIds.map((photoId, photoIndex) => ({
        id: seedUuid(3, (index + 1) * 100 + photoIndex),
        listingId: savedListingId,
        url: pexelsUrl(photoId),
        alt: `${seed.title} — ${PHOTO_LABELS[photoIndex % PHOTO_LABELS.length] ?? "Photo"}`,
        width: 1600,
        height: 1067,
        position: photoIndex,
        isCover: photoIndex === 0,
      })),
    });

    await prisma.listingAmenity.createMany({
      data: seed.amenities.map((key) => ({
        listingId: savedListingId,
        amenityId: mustGet(amenityIdByKey, key, "amenity"),
      })),
    });

    if (seed.overrides.length > 0) {
      await prisma.priceOverride.createMany({
        data: seed.overrides.map((override, overrideIndex) => ({
          id: seedUuid(6, (index + 1) * 10 + overrideIndex),
          listingId: savedListingId,
          startDate: utcDate(day(override.startOffset)),
          endDate: utcDate(day(override.endOffset)),
          nightlyPricePaise: override.nightlyPricePaise,
          minNights: override.minNights ?? null,
        })),
      });
    }
  }

  // 4. Maintenance blocks (upsert by deterministic id) ────────────────────────
  const adminId = mustGet(userIdByKey, "admin", "user");
  for (const [index, seed] of BLOCKS.entries()) {
    const blockData = {
      listingId: mustGet(listingIdBySlug, seed.listingSlug, "listing slug"),
      startDate: utcDate(day(seed.startOffset)),
      endDate: utcDate(day(seed.endOffset)),
      reason: seed.reason,
      note: seed.note,
      createdBy: adminId,
    };
    const id = seedUuid(4, index + 1);
    await prisma.listingBlock.upsert({
      where: { id },
      update: blockData,
      create: { id, ...blockData },
    });
  }

  // 5. Bookings (price + snapshots computed with the real pricing engine) ────
  for (const [index, seed] of BOOKINGS.entries()) {
    const listingId = mustGet(listingIdBySlug, seed.listingSlug, "listing slug");
    const listingSeed = mustGet(listingSeedBySlug, seed.listingSlug, "listing seed");

    const checkIn = day(seed.checkInOffset);
    const checkOut = day(seed.checkOutOffset);
    const nights = nightsBetween(checkIn, checkOut);
    if (!Number.isInteger(nights) || nights <= 0) {
      throw new Error(`Seed error: bad date range for ${seed.reference}`);
    }

    const nightly = buildNightlyPrices({
      checkIn,
      checkOut,
      basePricePaise: listingSeed.basePricePaise,
      overrides: listingSeed.overrides.map((override) => ({
        startDate: day(override.startOffset),
        endDate: day(override.endOffset),
        nightlyPricePaise: override.nightlyPricePaise,
      })),
    });

    const children = seed.children ?? 0;
    const breakdown = calculatePrice({
      nightly,
      cleaningFeePaise: listingSeed.cleaningFeePaise,
      extraGuestFeePaise: listingSeed.extraGuestFeePaise,
      includedGuests: listingSeed.includedGuests,
      adults: seed.adults,
      children,
      infants: seed.infants ?? 0,
      serviceFeePct: DEFAULT_SERVICE_FEE_PCT,
      taxPct: DEFAULT_TAX_PCT,
      weeklyDiscountPct: listingSeed.weeklyDiscountPct,
      monthlyDiscountPct: listingSeed.monthlyDiscountPct,
      weeklyMinNights: 7,
      monthlyMinNights: 28,
    });
    if (breakdown.nights !== nights) {
      throw new Error(`Seed error: night count mismatch for ${seed.reference}`);
    }

    const refCode = seed.reference.replace(/^RH-/, "").toLowerCase();
    const isRazorpay = seed.paymentProvider === "RAZORPAY";
    const guestId = seed.guest.userKey
      ? mustGet(userIdByKey, seed.guest.userKey, "user")
      : null;

    const bookingData = {
      listingId,
      guestId,
      guestName: seed.guest.name,
      guestEmail: seed.guest.email.toLowerCase(),
      guestPhone: seed.guest.phone,
      checkIn: utcDate(checkIn),
      checkOut: utcDate(checkOut),
      nights,
      adults: seed.adults,
      children,
      infants: seed.infants ?? 0,
      nightlyTotalPaise: breakdown.nightlyTotalPaise,
      cleaningFeePaise: breakdown.cleaningFeePaise,
      extraGuestFeePaise: breakdown.extraGuestFeePaise,
      serviceFeePaise: breakdown.serviceFeePaise,
      taxPaise: breakdown.taxPaise,
      totalPaise: breakdown.totalPaise,
      currency: "INR",
      status: seed.status,
      paymentStatus: seed.paymentStatus,
      paymentProvider: seed.paymentProvider,
      paymentOrderId: isRazorpay ? `order_seed${refCode}` : null,
      paymentId:
        isRazorpay && seed.paymentStatus !== "UNPAID" ? `pay_seed${refCode}` : null,
      notes: seed.notes ?? null,
      source: seed.source,
      expiresAt:
        seed.expiresInMinutes !== undefined
          ? new Date(now.getTime() + seed.expiresInMinutes * 60_000)
          : null,
      cancelledAt:
        seed.cancelledDaysAgo !== undefined
          ? new Date(now.getTime() - seed.cancelledDaysAgo * DAY_MS)
          : null,
      cancellationReason: seed.cancellationReason ?? null,
      createdAt: new Date(now.getTime() - seed.createdDaysAgo * DAY_MS),
    };

    const id = seedUuid(5, index + 1);
    await prisma.booking.upsert({
      where: { id },
      update: bookingData,
      create: { id, reference: seed.reference, ...bookingData },
    });
  }

  // 6. Summary ────────────────────────────────────────────────────────────────
  const [userCount, listingCount, publishedCount, bookingCount, blockCount] =
    await Promise.all([
      prisma.user.count(),
      prisma.listing.count(),
      prisma.listing.count({ where: { status: "PUBLISHED" } }),
      prisma.booking.count(),
      prisma.listingBlock.count(),
    ]);

  console.log("\nRoHouse seed complete (idempotent).");
  console.log(
    `  ${userCount} users · ${AMENITIES.length} amenities · ${listingCount} listings (${publishedCount} published) · ${bookingCount} bookings · ${blockCount} blocks`,
  );
  console.log("  Prices: INR paise · listings from ₹1,200 to ₹18,000 / night");
  console.log("\nDemo accounts:");
  console.log("  ADMIN    admin@rohouse.test   / Admin123!");
  console.log("  MANAGER  manager@rohouse.test / Manager123!");
  console.log("  OWNER    owner@rohouse.test   / Owner123!");
  console.log("  GUEST    guest@rohouse.test   / Guest123!");
  console.log("  GUEST    priya@rohouse.test   / Guest123!");
  console.log("");
}

main()
  .catch((error: unknown) => {
    console.error("RoHouse seed failed:", error);
    process.exitCode = 1;
  })
  .finally(() => {
    void prisma.$disconnect();
  });
