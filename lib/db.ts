import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/lib/generated/prisma/client";

/**
 * Prisma 7 client singleton using the node-postgres driver adapter.
 * DATABASE_URL is read from the environment (see .env.example).
 */
const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

function createPrismaClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.",
    );
  }
  // @prisma/adapter-pg sends JS Dates as UTC wall-clock strings and pins the
  // returned offset to +00:00, so the Postgres session timezone must be UTC.
  // Without this, timestamptz values are shifted by the server's local offset
  // (e.g. +05:30) and drift from SQL `now()`.
  const adapter = new PrismaPg({
    connectionString,
    options: "-c timezone=UTC",
  });
  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

export const prisma: PrismaClient = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
