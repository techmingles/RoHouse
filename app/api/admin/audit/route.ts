import type { NextRequest } from "next/server";
import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/db";
import { jsonOk } from "@/lib/api";
import { requireRole } from "@/lib/auth-guard";
import { internalError, invalidFields } from "@/lib/admin/route-helpers";
import { isUuid } from "@/lib/validation/admin";

const PER_PAGE = 20;

/** GET /api/admin/audit?entity=listing&id=<uuid>&page= - audit trail, newest first. */
export async function GET(request: NextRequest) {
  const guard = await requireRole();
  if (!guard.ok) return guard.response;

  const params = request.nextUrl.searchParams;
  const entity = (params.get("entity") ?? "listing").trim().slice(0, 60) || "listing";
  const rawId = (params.get("id") ?? "").trim();
  if (rawId && !isUuid(rawId)) {
    return invalidFields([{ path: "id", message: "Invalid audit entity id." }]);
  }
  const rawPage = Number((params.get("page") ?? "1").trim());
  const page =
    Number.isInteger(rawPage) && rawPage >= 1 ? Math.min(rawPage, 10_000) : 1;

  try {
    const where: Prisma.AuditLogWhereInput = {
      entity,
      ...(rawId ? { entityId: rawId } : {}),
    };
    const [total, rows] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * PER_PAGE,
        take: PER_PAGE,
        include: { actor: { select: { name: true, email: true } } },
      }),
    ]);
    return jsonOk(
      {
        data: rows.map((row) => ({
          id: row.id,
          actorId: row.actorId,
          actorName: row.actor?.name ?? null,
          actorEmail: row.actor?.email ?? null,
          action: row.action,
          entity: row.entity,
          entityId: row.entityId,
          metadata: row.metadata,
          ip: row.ip,
          createdAt: row.createdAt.toISOString(),
        })),
        meta: {
          total,
          page,
          perPage: PER_PAGE,
          totalPages: Math.max(1, Math.ceil(total / PER_PAGE)),
        },
      },
      { cache: "no-store" },
    );
  } catch (error) {
    return internalError("GET /api/admin/audit", error);
  }
}
