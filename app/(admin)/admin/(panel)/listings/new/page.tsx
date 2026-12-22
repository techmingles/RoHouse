import type { Metadata } from "next";
import { Suspense } from "react";
import { io } from "next/cache";
import { ListingWizard } from "@/components/admin/listing-wizard";
import { WizardSkeleton } from "@/components/admin/wizard-skeleton";
import { getAmenityCatalogue } from "@/lib/admin/listings";
import { parseWizardStep } from "@/lib/validation/admin";

export const metadata: Metadata = {
  title: "New listing",
  description: "Create a new RoHouse stay with the listing wizard.",
  robots: { index: false, follow: false },
};

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default function NewListingPage({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<WizardSkeleton />}>
      <NewListingContent searchParams={searchParams} />
    </Suspense>
  );
}

async function NewListingContent({
  searchParams,
}: {
  searchParams: PageProps["searchParams"];
}) {
  const query = await searchParams;
  // searchParams was awaited above; mark dynamic IO before Prisma reads.
  await io();
  const amenities = await getAmenityCatalogue();
  const rawStep = Array.isArray(query.step) ? query.step[0] : query.step;
  const initialStep = parseWizardStep(rawStep);
  return (
    <ListingWizard
      mode="new"
      listing={null}
      amenities={amenities}
      initialStep={initialStep}
    />
  );
}
