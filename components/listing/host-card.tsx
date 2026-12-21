import Image from "next/image";
import { BadgeCheck, Clock } from "lucide-react";
import type { ListingHostDto } from "@/lib/listing-detail";

const ROLE_LABEL: Record<string, string> = {
  OWNER: "Host",
  MANAGER: "Property manager",
  ADMIN: "RoHouse team",
};

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function HostCard({ host }: { host: ListingHostDto | null }) {
  if (!host) return null;
  const roleLabel = ROLE_LABEL[host.role] ?? "Host";

  return (
    <section aria-label="Hosted by" className="flex items-center gap-4">
      <div className="relative size-14 shrink-0 overflow-hidden rounded-full bg-primary-soft">
        {host.avatarUrl ? (
          <Image
            src={host.avatarUrl}
            alt=""
            fill
            sizes="56px"
            className="object-cover"
          />
        ) : (
          <span
            className="flex size-full items-center justify-center text-base font-semibold text-primary"
            aria-hidden
          >
            {initials(host.name) || "RH"}
          </span>
        )}
      </div>
      <div className="min-w-0">
        <p className="text-base font-semibold text-foreground">Hosted by {host.name}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <BadgeCheck className="size-4 text-success" aria-hidden />
            Verified {roleLabel.toLowerCase()}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="size-4" aria-hidden />
            Responds within a few hours
          </span>
        </p>
      </div>
    </section>
  );
}
