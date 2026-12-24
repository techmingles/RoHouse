import type { Prisma } from "@/lib/generated/prisma/client";
import type {
  CancellationPolicy,
  ListingStatus,
  PropertyType,
} from "@/lib/generated/prisma/enums";
import { prisma } from "@/lib/db";
import { toIsoDate } from "@/lib/availability";
import { writeAuditLog } from "@/lib/audit";
import { MAX_IMAGES_PER_LISTING } from "@/lib/constants";
import { sniffImageType } from "@/lib/image-meta";
import {
  deleteStoredImage,
  saveListingImage,
  validateImageCandidate,
} from "@/lib/storage";
import { buildListingSlug, copySlugFor, numberedSlug } from "@/lib/admin/slug";
import { getWorkspaceSettings } from "@/lib/admin/settings";
import {
  failedPublishFields,
  isUuid,
  type AdminListingCreateInput,
  type AdminListingQuery,
  type AdminListingUpdateInput,
  type PriceOverrideInput,
} from "@/lib/validation/admin";

/**
 * Admin listings service (Phase 5).
 *
 * All reads/writes for `/api/admin/listings*`. Every successful mutation
 * writes an `audit_logs` row inside the same transaction as the change.
 * Money is integer paise; stay dates are calendar `DATE`s.
 */

export const ADMIN_LISTINGS_PER_PAGE = 10;

export type ListingActor = { id: string; ip?: string | null };

export type FieldError = { path: string; message: string };

export type AdminImageDto = {
  id: string;
  url: string;
  alt: string;
  width: number | null;
  height: number | null;
  position: number;
  isCover: boolean;
};

export type AdminOverrideDto = {
  id: string;
  startDate: string;
  endDate: string;
  nightlyPricePaise: number;
  minNights: number | null;
};

export type AdminListingDto = {
  id: string;
  slug: string;
  title: string;
  description: string;
  propertyType: PropertyType;
  status: ListingStatus;
  isFeatured: boolean;
  managerId: string | null;
  managerName: string | null;
  addressLine: string | null;
  city: string;
  region: string | null;
  country: string;
  postalCode: string | null;
  neighborhood: string | null;
  latitude: number | null;
  longitude: number | null;
  maxGuests: number;
  bedrooms: number;
  beds: number;
  bathrooms: number;
  basePricePaise: number;
  cleaningFeePaise: number;
  extraGuestFeePaise: number;
  includedGuests: number;
  currency: string;
  weeklyDiscountPct: number;
  monthlyDiscountPct: number;
  minNights: number;
  maxNights: number;
  advanceNoticeDays: number;
  checkInTime: string;
  checkOutTime: string;
  instantBook: boolean;
  cancellationPolicy: CancellationPolicy;
  rating: number | null;
  reviewCount: number;
  bookingsCount: number;
  createdAt: string;
  updatedAt: string;
  images: AdminImageDto[];
  amenities: string[];
  overrides: AdminOverrideDto[];
};

export type AdminListingRow = {
  id: string;
  slug: string;
  title: string;
  propertyType: PropertyType;
  status: ListingStatus;
  city: string;
  region: string | null;
  neighborhood: string | null;
  basePricePaise: number;
  currency: string;
  coverImageUrl: string | null;
  imagesCount: number;
  maxGuests: number;
  bedrooms: number;
  beds: number;
  bathrooms: number;
  bookingsCount: number;
  updatedAt: string;
  createdAt: string;
};

export type AdminListingCounts = {
  all: number;
  draft: number;
  published: number;
  archived: number;
};

export type AdminListingListResult = {
  data: AdminListingRow[];
  meta: {
    total: number;
    page: number;
    perPage: number;
    totalPages: number;
  };
  cities: string[];
  counts: AdminListingCounts;
};

export type AmenityOption = {
  key: string;
  label: string;
  icon: string;
  category: string;
};

// ─────────────────────────────────────────────────────────────────────────────
// Query shapes
// ─────────────────────────────────────────────────────────────────────────────

const adminListingInclude = {
  manager: { select: { name: true } },
  images: { orderBy: [{ isCover: "desc" }, { position: "asc" }] },
  amenities: { include: { amenity: true }, orderBy: { amenityId: "asc" } },
  overrides: { orderBy: { startDate: "asc" } },
  _count: { select: { bookings: true } },
} satisfies Prisma.ListingInclude;

type AdminListingRecord = Prisma.ListingGetPayload<{
  include: typeof adminListingInclude;
}>;

function toAdminImage(image: {
  id: string;
  url: string;
  alt: string | null;
  width: number | null;
  height: number | null;
  position: number;
  isCover: boolean;
}): AdminImageDto {
  return {
    id: image.id,
    url: image.url,
    alt: image.alt ?? "",
    width: image.width,
    height: image.height,
    position: image.position,
    isCover: image.isCover,
  };
}

function toAdminListing(record: AdminListingRecord): AdminListingDto {
  return {
    id: record.id,
    slug: record.slug,
    title: record.title,
    description: record.description,
    propertyType: record.propertyType,
    status: record.status,
    isFeatured: record.isFeatured,
    managerId: record.managerId,
    managerName: record.manager?.name ?? null,
    addressLine: record.addressLine,
    city: record.city,
    region: record.region,
    country: record.country,
    postalCode: record.postalCode,
    neighborhood: record.neighborhood,
    latitude: record.latitude === null ? null : Number(record.latitude),
    longitude: record.longitude === null ? null : Number(record.longitude),
    maxGuests: record.maxGuests,
    bedrooms: record.bedrooms,
    beds: record.beds,
    bathrooms: Number(record.bathrooms),
    basePricePaise: record.basePricePaise,
    cleaningFeePaise: record.cleaningFeePaise,
    extraGuestFeePaise: record.extraGuestFeePaise,
    includedGuests: record.includedGuests,
    currency: record.currency,
    weeklyDiscountPct: record.weeklyDiscountPct,
    monthlyDiscountPct: record.monthlyDiscountPct,
    minNights: record.minNights,
    maxNights: record.maxNights,
    advanceNoticeDays: record.advanceNoticeDays,
    checkInTime: record.checkInTime,
    checkOutTime: record.checkOutTime,
    instantBook: record.instantBook,
    cancellationPolicy: record.cancellationPolicy,
    rating: record.ratingAvg === null ? null : Number(record.ratingAvg),
    reviewCount: record.reviewCount,
    bookingsCount: record._count.bookings,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    images: record.images.map(toAdminImage),
    amenities: record.amenities.map((link) => link.amenity.key),
    overrides: record.overrides.map((override) => ({
      id: override.id,
      startDate: toIsoDate(override.startDate),
      endDate: toIsoDate(override.endDate),
      nightlyPricePaise: override.nightlyPricePaise,
      minNights: override.minNights,
    })),
  };
}

type AdminRowRecord = Prisma.ListingGetPayload<{
  include: {
    images: { select: { url: true; isCover: true; position: true } };
    _count: { select: { images: true; bookings: true } };
  };
}>;

function toAdminRow(record: AdminRowRecord): AdminListingRow {
  const cover =
    record.images.find((image) => image.isCover) ?? record.images[0] ?? null;
  return {
    id: record.id,
    slug: record.slug,
    title: record.title,
    propertyType: record.propertyType,
    status: record.status,
    city: record.city,
    region: record.region,
    neighborhood: record.neighborhood,
    basePricePaise: record.basePricePaise,
    currency: record.currency,
    coverImageUrl: cover?.url ?? null,
    imagesCount: record._count.images,
    maxGuests: record.maxGuests,
    bedrooms: record.bedrooms,
    beds: record.beds,
    bathrooms: Number(record.bathrooms),
    bookingsCount: record._count.bookings,
    updatedAt: record.updatedAt.toISOString(),
    createdAt: record.createdAt.toISOString(),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

async function resolveAmenityIds(
  client: Prisma.TransactionClient,
  keys: readonly string[],
): Promise<number[]> {
  if (keys.length === 0) return [];
  const rows = await client.amenity.findMany({
    where: { key: { in: [...keys] } },
    select: { id: true, key: true },
  });
  const byKey = new Map(rows.map((row) => [row.key, row.id]));
  const ids: number[] = [];
  for (const key of keys) {
    const id = byKey.get(key);
    if (typeof id === "number") ids.push(id);
  }
  return ids;
}

async function uniqueSlug(
  client: Prisma.TransactionClient,
  base: string,
  copy: boolean,
): Promise<string> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const candidate = copy ? copySlugFor(base, attempt) : numberedSlug(base, attempt);
    const existing = await client.listing.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });
    if (!existing) return candidate;
  }
  const fallback = `${base}-${Date.now().toString(36)}`;
  return copy ? `${fallback}-copy` : fallback;
}

function internalDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

function actionsForStatusChange(from: ListingStatus, to: ListingStatus): string {
  if (to === "ARCHIVED" && from !== "ARCHIVED") return "listing.archived";
  if (to === "PUBLISHED" && from !== "PUBLISHED") return "listing.published";
  if (from === "PUBLISHED" && to !== "PUBLISHED") return "listing.unpublished";
  return "listing.updated";
}

// ─────────────────────────────────────────────────────────────────────────────
// Read
// ─────────────────────────────────────────────────────────────────────────────

export async function getAmenityCatalogue(): Promise<AmenityOption[]> {
  return prisma.amenity.findMany({
    orderBy: { id: "asc" },
    select: { key: true, label: true, icon: true, category: true },
  });
}

export async function listAdminListings(
  query: AdminListingQuery,
): Promise<AdminListingListResult> {
  const where: Prisma.ListingWhereInput = {};
  if (query.status !== "ALL") where.status = query.status;
  if (query.city) where.city = { equals: query.city, mode: "insensitive" };
  if (query.q) {
    where.OR = [
      { title: { contains: query.q, mode: "insensitive" } },
      { city: { contains: query.q, mode: "insensitive" } },
      { neighborhood: { contains: query.q, mode: "insensitive" } },
      { slug: { contains: query.q, mode: "insensitive" } },
    ];
  }

  const [total, statusGroups, cityRows] = await Promise.all([
    prisma.listing.count({ where }),
    prisma.listing.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.listing.findMany({
      distinct: ["city"],
      select: { city: true },
      orderBy: { city: "asc" },
    }),
  ]);

  const counts: AdminListingCounts = {
    all: 0,
    draft: 0,
    published: 0,
    archived: 0,
  };
  for (const group of statusGroups) {
    const count = group._count._all;
    counts.all += count;
    if (group.status === "DRAFT") counts.draft = count;
    if (group.status === "PUBLISHED") counts.published = count;
    if (group.status === "ARCHIVED") counts.archived = count;
  }

  const totalPages = Math.max(1, Math.ceil(total / ADMIN_LISTINGS_PER_PAGE));
  const page = Math.min(Math.max(1, query.page), totalPages);

  const rows = await prisma.listing.findMany({
    where,
    orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
    skip: (page - 1) * ADMIN_LISTINGS_PER_PAGE,
    take: ADMIN_LISTINGS_PER_PAGE,
    include: {
      images: {
        select: { url: true, isCover: true, position: true },
        orderBy: [{ isCover: "desc" }, { position: "asc" }],
      },
      _count: { select: { images: true, bookings: true } },
    },
  });

  return {
    data: rows.map(toAdminRow),
    meta: { total, page, perPage: ADMIN_LISTINGS_PER_PAGE, totalPages },
    cities: cityRows.map((row) => row.city),
    counts,
  };
}

export async function getAdminListing(id: string): Promise<AdminListingDto | null> {
  if (!isUuid(id)) return null;
  const record = await prisma.listing.findUnique({
    where: { id },
    include: adminListingInclude,
  });
  return record ? toAdminListing(record) : null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Create / update / duplicate / archive
// ─────────────────────────────────────────────────────────────────────────────

export async function createAdminListing(
  input: AdminListingCreateInput,
  actor: ListingActor,
): Promise<AdminListingDto> {
  const baseSlug = buildListingSlug(input.title, input.city);
  const workspace = await getWorkspaceSettings();

  const created = await prisma.$transaction(async (tx) => {
    const slug = await uniqueSlug(tx, baseSlug, false);
    const amenityIds = await resolveAmenityIds(tx, input.amenities ?? []);
    const region = input.region !== undefined ? input.region : (input.state ?? null);
    const record = await tx.listing.create({
      data: {
        slug,
        title: input.title,
        description: input.description ?? "",
        propertyType: input.propertyType,
        status: "DRAFT",
        managerId: actor.id,
        isFeatured: input.isFeatured ?? false,
        addressLine: input.addressLine ?? null,
        city: input.city,
        region,
        country: input.country ?? "IN",
        postalCode: input.postalCode ?? null,
        neighborhood: input.neighborhood ?? null,
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
        maxGuests: input.maxGuests ?? 2,
        bedrooms: input.bedrooms ?? 1,
        beds: input.beds ?? 1,
        bathrooms: input.bathrooms ?? 1,
        basePricePaise: input.basePricePaise ?? 250_000,
        cleaningFeePaise: input.cleaningFeePaise ?? 0,
        extraGuestFeePaise: input.extraGuestFeePaise ?? 0,
        includedGuests: input.includedGuests ?? 2,
        currency: "INR",
        weeklyDiscountPct: input.weeklyDiscountPct ?? 0,
        monthlyDiscountPct: input.monthlyDiscountPct ?? 0,
        minNights: input.minNights ?? 1,
        maxNights: input.maxNights ?? 30,
        advanceNoticeDays: input.advanceNoticeDays ?? 1,
        checkInTime: input.checkInTime ?? "13:00",
        checkOutTime: input.checkOutTime ?? "11:00",
        instantBook: input.instantBook ?? false,
        cancellationPolicy:
          input.cancellationPolicy ?? workspace.defaultCancellationPolicy,
        amenities:
          amenityIds.length > 0
            ? { create: amenityIds.map((amenityId) => ({ amenityId })) }
            : undefined,
      },
      include: adminListingInclude,
    });

    await writeAuditLog(
      {
        actorId: actor.id,
        action: "listing.created",
        entity: "listing",
        entityId: record.id,
        metadata: {
          slug: record.slug,
          title: record.title,
          status: record.status,
        },
        ip: actor.ip ?? null,
      },
      tx,
    );
    return record;
  });

  return toAdminListing(created);
}

export type UpdateAdminListingResult =
  | { status: "ok"; listing: AdminListingDto }
  | { status: "not_found" }
  | { status: "invalid"; fields: FieldError[] };

export async function updateAdminListing(
  id: string,
  input: AdminListingUpdateInput,
  actor: ListingActor,
): Promise<UpdateAdminListingResult> {
  if (!isUuid(id)) return { status: "not_found" };

  return prisma.$transaction(async (tx) => {
    const existing = await tx.listing.findUnique({
      where: { id },
      include: {
        images: { select: { id: true } },
        amenities: { select: { amenityId: true } },
      },
    });
    if (!existing) return { status: "not_found" as const };

    const desiredStatus: ListingStatus = input.status ?? existing.status;
    const mergedRegion =
      input.region !== undefined
        ? input.region
        : input.state !== undefined
          ? input.state
          : existing.region;
    const mergedMinNights = input.minNights ?? existing.minNights;
    const mergedMaxNights = input.maxNights ?? existing.maxNights;

    if (mergedMaxNights < mergedMinNights) {
      return {
        status: "invalid" as const,
        fields: [
          {
            path: "maxNights",
            message: "Max nights must be at least min nights.",
          },
        ],
      };
    }

    // Publishing (or keeping a published listing valid) must satisfy the
    // publish checklist. On failure nothing is written.
    if (desiredStatus === "PUBLISHED") {
      const fields = failedPublishFields({
        title: input.title !== undefined ? input.title : existing.title,
        description:
          input.description !== undefined ? input.description : existing.description,
        city: input.city !== undefined ? input.city : existing.city,
        region: mergedRegion,
        neighborhood:
          input.neighborhood !== undefined ? input.neighborhood : existing.neighborhood,
        maxGuests: input.maxGuests ?? existing.maxGuests,
        bedrooms: input.bedrooms ?? existing.bedrooms,
        beds: input.beds ?? existing.beds,
        bathrooms: input.bathrooms ?? Number(existing.bathrooms),
        basePricePaise: input.basePricePaise ?? existing.basePricePaise,
        minNights: mergedMinNights,
        maxNights: mergedMaxNights,
        advanceNoticeDays: input.advanceNoticeDays ?? existing.advanceNoticeDays,
        imagesCount: existing.images.length,
        amenitiesCount:
          input.amenities !== undefined
            ? input.amenities.length
            : existing.amenities.length,
      });
      if (fields.length > 0) {
        return { status: "invalid" as const, fields };
      }
    }

    const data: Prisma.ListingUncheckedUpdateInput = {};
    const changed: string[] = [];

    if (input.title !== undefined) {
      data.title = input.title;
      changed.push("title");
    }
    if (input.description !== undefined) {
      data.description = input.description;
      changed.push("description");
    }
    if (input.propertyType !== undefined) {
      data.propertyType = input.propertyType;
      changed.push("propertyType");
    }
    if (input.status !== undefined) {
      data.status = input.status;
      changed.push("status");
    }
    if (input.isFeatured !== undefined) {
      data.isFeatured = input.isFeatured;
      changed.push("isFeatured");
    }
    if (input.addressLine !== undefined) {
      data.addressLine = input.addressLine;
      changed.push("addressLine");
    }
    if (input.city !== undefined) {
      data.city = input.city;
      changed.push("city");
    }
    if (input.region !== undefined || input.state !== undefined) {
      data.region = mergedRegion;
      changed.push("region");
    }
    if (input.country !== undefined) {
      data.country = input.country;
      changed.push("country");
    }
    if (input.postalCode !== undefined) {
      data.postalCode = input.postalCode;
      changed.push("postalCode");
    }
    if (input.neighborhood !== undefined) {
      data.neighborhood = input.neighborhood;
      changed.push("neighborhood");
    }
    if (input.latitude !== undefined) {
      data.latitude = input.latitude;
      changed.push("latitude");
    }
    if (input.longitude !== undefined) {
      data.longitude = input.longitude;
      changed.push("longitude");
    }
    if (input.maxGuests !== undefined) {
      data.maxGuests = input.maxGuests;
      changed.push("maxGuests");
    }
    if (input.bedrooms !== undefined) {
      data.bedrooms = input.bedrooms;
      changed.push("bedrooms");
    }
    if (input.beds !== undefined) {
      data.beds = input.beds;
      changed.push("beds");
    }
    if (input.bathrooms !== undefined) {
      data.bathrooms = input.bathrooms;
      changed.push("bathrooms");
    }
    if (input.includedGuests !== undefined) {
      data.includedGuests = input.includedGuests;
      changed.push("includedGuests");
    }
    if (input.basePricePaise !== undefined) {
      data.basePricePaise = input.basePricePaise;
      changed.push("basePricePaise");
    }
    if (input.cleaningFeePaise !== undefined) {
      data.cleaningFeePaise = input.cleaningFeePaise;
      changed.push("cleaningFeePaise");
    }
    if (input.extraGuestFeePaise !== undefined) {
      data.extraGuestFeePaise = input.extraGuestFeePaise;
      changed.push("extraGuestFeePaise");
    }
    if (input.weeklyDiscountPct !== undefined) {
      data.weeklyDiscountPct = input.weeklyDiscountPct;
      changed.push("weeklyDiscountPct");
    }
    if (input.monthlyDiscountPct !== undefined) {
      data.monthlyDiscountPct = input.monthlyDiscountPct;
      changed.push("monthlyDiscountPct");
    }
    if (input.minNights !== undefined) {
      data.minNights = input.minNights;
      changed.push("minNights");
    }
    if (input.maxNights !== undefined) {
      data.maxNights = input.maxNights;
      changed.push("maxNights");
    }
    if (input.advanceNoticeDays !== undefined) {
      data.advanceNoticeDays = input.advanceNoticeDays;
      changed.push("advanceNoticeDays");
    }
    if (input.checkInTime !== undefined) {
      data.checkInTime = input.checkInTime;
      changed.push("checkInTime");
    }
    if (input.checkOutTime !== undefined) {
      data.checkOutTime = input.checkOutTime;
      changed.push("checkOutTime");
    }
    if (input.instantBook !== undefined) {
      data.instantBook = input.instantBook;
      changed.push("instantBook");
    }
    if (input.cancellationPolicy !== undefined) {
      data.cancellationPolicy = input.cancellationPolicy;
      changed.push("cancellationPolicy");
    }

    await tx.listing.update({ where: { id }, data });

    if (input.amenities !== undefined) {
      await tx.listingAmenity.deleteMany({ where: { listingId: id } });
      const amenityIds = await resolveAmenityIds(tx, input.amenities);
      if (amenityIds.length > 0) {
        await tx.listingAmenity.createMany({
          data: amenityIds.map((amenityId) => ({ listingId: id, amenityId })),
        });
      }
      changed.push("amenities");
    }

    const updated = await tx.listing.findUniqueOrThrow({
      where: { id },
      include: adminListingInclude,
    });

    await writeAuditLog(
      {
        actorId: actor.id,
        action: actionsForStatusChange(existing.status, desiredStatus),
        entity: "listing",
        entityId: id,
        metadata: {
          fields: changed,
          fromStatus: existing.status,
          toStatus: desiredStatus,
          slug: updated.slug,
          title: updated.title,
        },
        ip: actor.ip ?? null,
      },
      tx,
    );

    return { status: "ok" as const, listing: toAdminListing(updated) };
  });
}

export type DuplicateAdminListingResult =
  { status: "ok"; listing: AdminListingDto } | { status: "not_found" };

export async function duplicateAdminListing(
  id: string,
  actor: ListingActor,
): Promise<DuplicateAdminListingResult> {
  if (!isUuid(id)) return { status: "not_found" };

  const copy = await prisma.$transaction(async (tx) => {
    const original = await tx.listing.findUnique({
      where: { id },
      include: {
        images: { orderBy: [{ isCover: "desc" }, { position: "asc" }] },
        amenities: { select: { amenityId: true } },
      },
    });
    if (!original) return null;

    const slug = await uniqueSlug(tx, original.slug, true);
    const title = `${original.title.slice(0, 114)} (copy)`;
    const created = await tx.listing.create({
      data: {
        slug,
        title,
        description: original.description,
        propertyType: original.propertyType,
        status: "DRAFT",
        managerId: original.managerId ?? actor.id,
        isFeatured: original.isFeatured,
        addressLine: original.addressLine,
        city: original.city,
        region: original.region,
        country: original.country,
        postalCode: original.postalCode,
        neighborhood: original.neighborhood,
        latitude: original.latitude,
        longitude: original.longitude,
        maxGuests: original.maxGuests,
        bedrooms: original.bedrooms,
        beds: original.beds,
        bathrooms: original.bathrooms,
        basePricePaise: original.basePricePaise,
        cleaningFeePaise: original.cleaningFeePaise,
        extraGuestFeePaise: original.extraGuestFeePaise,
        includedGuests: original.includedGuests,
        currency: original.currency,
        weeklyDiscountPct: original.weeklyDiscountPct,
        monthlyDiscountPct: original.monthlyDiscountPct,
        minNights: original.minNights,
        maxNights: original.maxNights,
        advanceNoticeDays: original.advanceNoticeDays,
        checkInTime: original.checkInTime,
        checkOutTime: original.checkOutTime,
        instantBook: original.instantBook,
        cancellationPolicy: original.cancellationPolicy,
        ratingAvg: null,
        reviewCount: 0,
        images:
          original.images.length > 0
            ? {
                create: original.images.map((image, index) => ({
                  url: image.url,
                  alt: image.alt,
                  width: image.width,
                  height: image.height,
                  position: index,
                  isCover: index === 0,
                })),
              }
            : undefined,
        amenities:
          original.amenities.length > 0
            ? {
                create: original.amenities.map((link) => ({
                  amenityId: link.amenityId,
                })),
              }
            : undefined,
      },
      include: adminListingInclude,
    });

    await writeAuditLog(
      {
        actorId: actor.id,
        action: "listing.duplicated",
        entity: "listing",
        entityId: created.id,
        metadata: {
          sourceId: original.id,
          sourceSlug: original.slug,
          slug: created.slug,
          title: created.title,
        },
        ip: actor.ip ?? null,
      },
      tx,
    );

    return created;
  });

  return copy
    ? { status: "ok", listing: toAdminListing(copy) }
    : { status: "not_found" };
}

export type ArchiveOrDeleteResult =
  | { status: "archived"; listing: AdminListingDto }
  | { status: "deleted"; id: string; title: string; slug: string }
  | { status: "not_found" };

export async function archiveOrDeleteAdminListing(
  id: string,
  actor: ListingActor,
): Promise<ArchiveOrDeleteResult> {
  if (!isUuid(id)) return { status: "not_found" };

  const outcome = await prisma.$transaction(async (tx) => {
    const existing = await tx.listing.findUnique({
      where: { id },
      include: {
        images: { select: { url: true } },
        _count: { select: { bookings: true } },
      },
    });
    if (!existing) return { kind: "not_found" as const };

    if (existing._count.bookings > 0) {
      await tx.listing.update({ where: { id }, data: { status: "ARCHIVED" } });
      const archived = await tx.listing.findUniqueOrThrow({
        where: { id },
        include: adminListingInclude,
      });
      await writeAuditLog(
        {
          actorId: actor.id,
          action: "listing.archived",
          entity: "listing",
          entityId: id,
          metadata: {
            slug: existing.slug,
            title: existing.title,
            fromStatus: existing.status,
            bookings: existing._count.bookings,
          },
          ip: actor.ip ?? null,
        },
        tx,
      );
      return { kind: "archived" as const, listing: toAdminListing(archived) };
    }

    await tx.listing.delete({ where: { id } });
    await writeAuditLog(
      {
        actorId: actor.id,
        action: "listing.deleted",
        entity: "listing",
        entityId: id,
        metadata: {
          slug: existing.slug,
          title: existing.title,
          fromStatus: existing.status,
        },
        ip: actor.ip ?? null,
      },
      tx,
    );
    return {
      kind: "deleted" as const,
      id,
      title: existing.title,
      slug: existing.slug,
      urls: [...new Set(existing.images.map((image) => image.url))],
    };
  });

  if (outcome.kind === "not_found") return { status: "not_found" };
  if (outcome.kind === "archived") {
    return { status: "archived", listing: outcome.listing };
  }

  for (const url of outcome.urls) {
    const references = await prisma.listingImage.count({ where: { url } });
    if (references === 0) await deleteStoredImage(url);
  }
  return {
    status: "deleted",
    id: outcome.id,
    title: outcome.title,
    slug: outcome.slug,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Images
// ─────────────────────────────────────────────────────────────────────────────

export type UploadImageFile = {
  name?: string;
  type: string;
  bytes: Buffer;
};

export type AddListingImagesResult =
  | { status: "ok"; images: AdminImageDto[]; listing: AdminListingDto }
  | { status: "not_found" }
  | { status: "invalid"; fields: FieldError[] };

export async function addListingImages(
  listingId: string,
  files: UploadImageFile[],
  actor: ListingActor,
): Promise<AddListingImagesResult> {
  if (!isUuid(listingId)) return { status: "not_found" };
  if (files.length === 0) {
    return {
      status: "invalid",
      fields: [{ path: "files", message: "Choose at least one image to upload." }],
    };
  }

  const existing = await prisma.listing.findUnique({
    where: { id: listingId },
    select: {
      id: true,
      images: { select: { id: true, isCover: true, position: true } },
    },
  });
  if (!existing) return { status: "not_found" };

  const fields: FieldError[] = [];
  const prepared: Array<{
    type: "image/jpeg" | "image/png" | "image/webp" | "image/avif";
    bytes: Buffer;
  }> = [];

  files.forEach((file, index) => {
    const candidateError = validateImageCandidate({
      type: file.type,
      size: file.bytes.byteLength,
    });
    if (candidateError) {
      fields.push({ path: `files.${index}`, message: candidateError });
      return;
    }
    const sniffed = sniffImageType(file.bytes);
    if (!sniffed) {
      fields.push({
        path: `files.${index}`,
        message: "This file is not a valid JPG, PNG, WebP or AVIF image.",
      });
      return;
    }
    if (sniffed !== file.type) {
      fields.push({
        path: `files.${index}`,
        message: "The file content does not match its image type.",
      });
      return;
    }
    prepared.push({ type: sniffed, bytes: file.bytes });
  });

  if (fields.length > 0) return { status: "invalid", fields };

  const limitMessage = `A listing can have up to ${MAX_IMAGES_PER_LISTING} photos.`;
  if (existing.images.length + prepared.length > MAX_IMAGES_PER_LISTING) {
    return {
      status: "invalid",
      fields: [{ path: "files", message: limitMessage }],
    };
  }

  const stored: Array<{
    type: (typeof prepared)[number]["type"];
    bytes: Buffer;
    url: string;
    width: number | null;
    height: number | null;
  }> = [];

  try {
    for (const item of prepared) {
      const saved = await saveListingImage(listingId, item);
      stored.push({
        type: item.type,
        bytes: item.bytes,
        url: saved.url,
        width: saved.width,
        height: saved.height,
      });
    }
  } catch (error) {
    await Promise.all(stored.map((item) => deleteStoredImage(item.url)));
    throw error;
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const rows = await tx.listingImage.findMany({
        where: { listingId },
        select: { isCover: true, position: true },
      });
      if (rows.length + stored.length > MAX_IMAGES_PER_LISTING) return null;
      const hasCover = rows.some((row) => row.isCover);
      const nextPosition = rows.reduce(
        (max, row) => Math.max(max, row.position + 1),
        0,
      );

      const created: AdminImageDto[] = [];
      for (const [index, item] of stored.entries()) {
        const row = await tx.listingImage.create({
          data: {
            listingId,
            url: item.url,
            alt: null,
            width: item.width,
            height: item.height,
            position: nextPosition + index,
            isCover: !hasCover && index === 0,
          },
        });
        created.push(toAdminImage(row));
      }

      await writeAuditLog(
        {
          actorId: actor.id,
          action: "listing.image.uploaded",
          entity: "listing",
          entityId: listingId,
          metadata: {
            count: created.length,
            imageIds: created.map((image) => image.id),
            urls: created.map((image) => image.url),
          },
          ip: actor.ip ?? null,
        },
        tx,
      );

      const listing = await tx.listing.findUniqueOrThrow({
        where: { id: listingId },
        include: adminListingInclude,
      });
      return { created, listing: toAdminListing(listing) };
    });

    if (!result) {
      await Promise.all(stored.map((item) => deleteStoredImage(item.url)));
      return {
        status: "invalid",
        fields: [{ path: "files", message: limitMessage }],
      };
    }
    return { status: "ok", images: result.created, listing: result.listing };
  } catch (error) {
    await Promise.all(stored.map((item) => deleteStoredImage(item.url)));
    throw error;
  }
}

export type ReorderImagesResult =
  | { status: "ok"; listing: AdminListingDto }
  | { status: "not_found" }
  | { status: "invalid"; fields: FieldError[] };

export async function reorderListingImages(
  listingId: string,
  order: string[],
  actor: ListingActor,
): Promise<ReorderImagesResult> {
  if (!isUuid(listingId)) return { status: "not_found" };

  return prisma.$transaction(async (tx) => {
    const listing = await tx.listing.findUnique({
      where: { id: listingId },
      select: { id: true },
    });
    if (!listing) return { status: "not_found" as const };

    const images = await tx.listingImage.findMany({
      where: { listingId },
      select: { id: true },
    });
    const known = new Set(images.map((image) => image.id));
    const uniqueOrder = new Set(order);
    const complete =
      order.length === images.length &&
      uniqueOrder.size === order.length &&
      order.every((imageId) => known.has(imageId));
    if (!complete) {
      return {
        status: "invalid" as const,
        fields: [
          {
            path: "order",
            message: "Order must include every photo exactly once.",
          },
        ],
      };
    }

    // Clear covers first so the partial unique index (one cover per listing)
    // is never violated while positions are rewritten.
    await tx.listingImage.updateMany({
      where: { listingId },
      data: { isCover: false },
    });
    for (const [index, imageId] of order.entries()) {
      await tx.listingImage.update({
        where: { id: imageId },
        data: { position: index, isCover: index === 0 },
      });
    }

    await writeAuditLog(
      {
        actorId: actor.id,
        action: "listing.image.reordered",
        entity: "listing",
        entityId: listingId,
        metadata: { order },
        ip: actor.ip ?? null,
      },
      tx,
    );

    const updated = await tx.listing.findUniqueOrThrow({
      where: { id: listingId },
      include: adminListingInclude,
    });
    return { status: "ok" as const, listing: toAdminListing(updated) };
  });
}

export type UpdateImageAltResult =
  { status: "ok"; listing: AdminListingDto } | { status: "not_found" };

export async function updateListingImageAlt(
  listingId: string,
  imageId: string,
  alt: string,
  actor: ListingActor,
): Promise<UpdateImageAltResult> {
  if (!isUuid(listingId) || !isUuid(imageId)) return { status: "not_found" };

  return prisma.$transaction(async (tx) => {
    const image = await tx.listingImage.findFirst({
      where: { id: imageId, listingId },
      select: { id: true },
    });
    if (!image) return { status: "not_found" as const };

    const nextAlt = alt.trim() === "" ? null : alt.trim();
    await tx.listingImage.update({
      where: { id: imageId },
      data: { alt: nextAlt },
    });
    await writeAuditLog(
      {
        actorId: actor.id,
        action: "listing.image.updated",
        entity: "listing",
        entityId: listingId,
        metadata: { imageId, alt: nextAlt },
        ip: actor.ip ?? null,
      },
      tx,
    );
    const updated = await tx.listing.findUniqueOrThrow({
      where: { id: listingId },
      include: adminListingInclude,
    });
    return { status: "ok" as const, listing: toAdminListing(updated) };
  });
}

export type DeleteImageResult =
  | { status: "ok"; listing: AdminListingDto; deletedId: string }
  | { status: "not_found" };

export async function deleteListingImage(
  listingId: string,
  imageId: string,
  actor: ListingActor,
): Promise<DeleteImageResult> {
  if (!isUuid(listingId) || !isUuid(imageId)) return { status: "not_found" };

  const outcome = await prisma.$transaction(async (tx) => {
    const image = await tx.listingImage.findFirst({
      where: { id: imageId, listingId },
      select: { id: true, url: true, alt: true },
    });
    if (!image) return null;

    await tx.listingImage.delete({ where: { id: imageId } });

    // Re-normalise the remaining photos: positions 0..n-1, first is cover.
    const remaining = await tx.listingImage.findMany({
      where: { listingId },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      select: { id: true },
    });
    await tx.listingImage.updateMany({
      where: { listingId },
      data: { isCover: false },
    });
    for (const [index, row] of remaining.entries()) {
      await tx.listingImage.update({
        where: { id: row.id },
        data: { position: index, isCover: index === 0 },
      });
    }

    // Duplicated listings share image URLs - only remove the file when no
    // other row still references it.
    const references = await tx.listingImage.count({
      where: { url: image.url },
    });

    await writeAuditLog(
      {
        actorId: actor.id,
        action: "listing.image.deleted",
        entity: "listing",
        entityId: listingId,
        metadata: { imageId, url: image.url, alt: image.alt },
        ip: actor.ip ?? null,
      },
      tx,
    );

    const listing = await tx.listing.findUniqueOrThrow({
      where: { id: listingId },
      include: adminListingInclude,
    });
    return {
      listing: toAdminListing(listing),
      url: image.url,
      references,
    };
  });

  if (!outcome) return { status: "not_found" };
  if (outcome.references === 0) await deleteStoredImage(outcome.url);
  return { status: "ok", listing: outcome.listing, deletedId: imageId };
}

// ─────────────────────────────────────────────────────────────────────────────
// Seasonal price overrides
// ─────────────────────────────────────────────────────────────────────────────

export type AddOverrideResult =
  | { status: "ok"; listing: AdminListingDto; override: AdminOverrideDto }
  | { status: "not_found" }
  | { status: "invalid"; fields: FieldError[] };

export async function addPriceOverride(
  listingId: string,
  input: PriceOverrideInput,
  actor: ListingActor,
): Promise<AddOverrideResult> {
  if (!isUuid(listingId)) return { status: "not_found" };
  const start = internalDate(input.startDate);
  const end = internalDate(input.endDate);

  return prisma.$transaction(async (tx) => {
    const listing = await tx.listing.findUnique({
      where: { id: listingId },
      select: { id: true },
    });
    if (!listing) return { status: "not_found" as const };

    const overlap = await tx.priceOverride.findFirst({
      where: {
        listingId,
        startDate: { lt: end },
        endDate: { gt: start },
      },
      select: { startDate: true, endDate: true },
    });
    if (overlap) {
      return {
        status: "invalid" as const,
        fields: [
          {
            path: "startDate",
            message: `This range overlaps an existing seasonal rate (${toIsoDate(overlap.startDate)} to ${toIsoDate(overlap.endDate)}).`,
          },
        ],
      };
    }

    const created = await tx.priceOverride.create({
      data: {
        listingId,
        startDate: start,
        endDate: end,
        nightlyPricePaise: input.nightlyPricePaise,
        minNights: input.minNights ?? null,
      },
    });

    await writeAuditLog(
      {
        actorId: actor.id,
        action: "listing.override.created",
        entity: "listing",
        entityId: listingId,
        metadata: {
          overrideId: created.id,
          startDate: input.startDate,
          endDate: input.endDate,
          nightlyPricePaise: created.nightlyPricePaise,
          minNights: created.minNights,
        },
        ip: actor.ip ?? null,
      },
      tx,
    );

    const updated = await tx.listing.findUniqueOrThrow({
      where: { id: listingId },
      include: adminListingInclude,
    });
    return {
      status: "ok" as const,
      listing: toAdminListing(updated),
      override: {
        id: created.id,
        startDate: toIsoDate(created.startDate),
        endDate: toIsoDate(created.endDate),
        nightlyPricePaise: created.nightlyPricePaise,
        minNights: created.minNights,
      },
    };
  });
}

export type DeleteOverrideResult =
  | { status: "ok"; listing: AdminListingDto; deletedId: string }
  | { status: "not_found" };

export async function deletePriceOverride(
  listingId: string,
  overrideId: string,
  actor: ListingActor,
): Promise<DeleteOverrideResult> {
  if (!isUuid(listingId) || !isUuid(overrideId)) return { status: "not_found" };

  const outcome = await prisma.$transaction(async (tx) => {
    const existing = await tx.priceOverride.findFirst({
      where: { id: overrideId, listingId },
      select: {
        id: true,
        startDate: true,
        endDate: true,
        nightlyPricePaise: true,
      },
    });
    if (!existing) return null;

    await tx.priceOverride.delete({ where: { id: overrideId } });
    await writeAuditLog(
      {
        actorId: actor.id,
        action: "listing.override.deleted",
        entity: "listing",
        entityId: listingId,
        metadata: {
          overrideId,
          startDate: toIsoDate(existing.startDate),
          endDate: toIsoDate(existing.endDate),
          nightlyPricePaise: existing.nightlyPricePaise,
        },
        ip: actor.ip ?? null,
      },
      tx,
    );

    const updated = await tx.listing.findUniqueOrThrow({
      where: { id: listingId },
      include: adminListingInclude,
    });
    return { listing: toAdminListing(updated), deletedId: overrideId };
  });

  return outcome ? { status: "ok", ...outcome } : { status: "not_found" };
}
