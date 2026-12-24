import { toast } from "sonner";
import { AdminApiError } from "@/lib/admin/client";

type AdminRouter = {
  replace: (href: string) => void;
  refresh: () => void;
};

/**
 * Shared client-side handler for failed `/api/admin/*` calls:
 * - 401 → session-expired toast + redirect to login with `?next=`
 * - other errors → toast with message + up to two field messages as description
 * Returns true when the error was an AdminApiError (callers may add inline UI).
 */
export function handleAdminError(
  error: unknown,
  router: AdminRouter,
  nextPath: string,
): boolean {
  if (error instanceof AdminApiError) {
    if (error.status === 401) {
      toast.error("Your session has expired. Please sign in again.");
      router.replace(`/admin/login?next=${encodeURIComponent(nextPath)}`);
      return true;
    }
    const description = error.fields
      .map((field) => field.message)
      .slice(0, 2)
      .join(" ");
    toast.error(error.message, description ? { description } : undefined);
    return true;
  }
  toast.error("Something went wrong. Please try again.");
  return false;
}
