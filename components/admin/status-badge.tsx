import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { ListingStatus } from "@/lib/generated/prisma/enums";

const STYLES: Record<ListingStatus, string> = {
  PUBLISHED: "border-success/30 bg-success/10 text-success",
  DRAFT: "border-warning/30 bg-warning/10 text-warning",
  ARCHIVED: "border-border bg-muted text-muted-foreground",
};

const LABELS: Record<ListingStatus, string> = {
  PUBLISHED: "Published",
  DRAFT: "Draft",
  ARCHIVED: "Archived",
};

export function StatusBadge({
  status,
  className,
}: {
  status: ListingStatus;
  className?: string;
}) {
  return (
    <Badge variant="outline" className={cn("font-medium", STYLES[status], className)}>
      {LABELS[status]}
    </Badge>
  );
}
