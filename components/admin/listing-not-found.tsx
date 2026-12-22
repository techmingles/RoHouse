import Link from "next/link";
import { Building2, SearchX } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Shown on admin listing pages when the id is invalid, missing or deleted. */
export function ListingNotFound({
  title = "Listing not found",
  message = "This listing may have been deleted, or the link is incorrect.",
}: {
  title?: string;
  message?: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card px-6 py-16 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary">
        <SearchX className="size-5" aria-hidden />
      </span>
      <h1 className="mt-4 text-lg font-semibold text-foreground">{title}</h1>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">{message}</p>
      <Link
        href="/admin/listings"
        className={cn(buttonVariants({ variant: "outline" }), "mt-5 h-9 px-4")}
      >
        <Building2 className="size-4" aria-hidden />
        Back to listings
      </Link>
    </div>
  );
}
