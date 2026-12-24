import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { BookingStatus, PaymentStatus } from "@/lib/generated/prisma/enums";

const BOOKING_STYLES: Record<BookingStatus, string> = {
  PENDING: "border-warning/30 bg-warning/10 text-warning",
  CONFIRMED: "border-success/30 bg-success/10 text-success",
  COMPLETED: "border-primary/30 bg-primary-soft text-primary",
  CANCELLED: "border-destructive/30 bg-destructive/10 text-destructive",
};

const BOOKING_LABELS: Record<BookingStatus, string> = {
  PENDING: "Pending",
  CONFIRMED: "Confirmed",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

export function BookingStatusBadge({
  status,
  className,
}: {
  status: BookingStatus;
  className?: string;
}) {
  return (
    <Badge
      variant="outline"
      className={cn("font-medium", BOOKING_STYLES[status], className)}
    >
      {BOOKING_LABELS[status]}
    </Badge>
  );
}

const PAYMENT_STYLES: Record<PaymentStatus, string> = {
  UNPAID: "border-warning/30 bg-warning/10 text-warning",
  PAID: "border-success/30 bg-success/10 text-success",
  REFUNDED: "border-border bg-muted text-muted-foreground",
  PARTIALLY_REFUNDED: "border-warning/30 bg-warning/10 text-warning",
  FAILED: "border-destructive/30 bg-destructive/10 text-destructive",
};

const PAYMENT_LABELS: Record<PaymentStatus, string> = {
  UNPAID: "Unpaid",
  PAID: "Paid",
  REFUNDED: "Refunded",
  PARTIALLY_REFUNDED: "Partially refunded",
  FAILED: "Failed",
};

export function PaymentStatusBadge({
  status,
  className,
}: {
  status: PaymentStatus;
  className?: string;
}) {
  return (
    <Badge
      variant="outline"
      className={cn("font-medium", PAYMENT_STYLES[status], className)}
    >
      {PAYMENT_LABELS[status]}
    </Badge>
  );
}

export { BOOKING_LABELS, PAYMENT_LABELS };
