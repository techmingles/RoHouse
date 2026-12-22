import type { Metadata } from "next";
import { Suspense } from "react";
import { io } from "next/cache";
import { ListingNotFound } from "@/components/admin/listing-not-found";
import { ListingWizard } from "@/components/admin/listing-wizard";
import { WizardSkeleton } from "@/components/admin/wizard-skeleton";
import { getAdminListing, getAmenityCatalogue } from "@/lib/admin/listings";
import { isUuid, parseWizardStep } from "@/lib/validation/admin";

export const metadata: Metadata = {
  title: "Edit listing",
  description: "Edit a RoHouse stay with the listing wizard.",
  robots: { index: false, follow: false },
};

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function EditListingPage({ params, searchParams }: PageProps) {
  return (
    <Suspense fallback={<WizardSkeleton />}>
      <EditListingContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function EditListingContent({
  params,
  searchParams,
}: {
  params: PageProps["params"];
  searchParams: PageProps["searchParams"];
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  // Request data was awaited above; mark dynamic IO before Prisma reads.
  await io();
  if (!isUuid(id)) return <ListingNotFound />;

  const [listing, amenities] = await Promise.all([
    getAdminListing(id),
    getAmenityCatalogue(),
  ]);
  if (!listing) return <ListingNotFound />;

  const rawStep = Array.isArray(query.step) ? query.step[0] : query.step;
  const initialStep = parseWizardStep(rawStep);

  return (
    <ListingWizard
      key={listing.id}
      mode="edit"
      listing={listing}
      amenities={amenities}
      initialStep={initialStep}
    />
  );
}
