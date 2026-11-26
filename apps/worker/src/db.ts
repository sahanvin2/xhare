import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  __xhareWorkerPrisma?: PrismaClient;
};

/**
 * Prisma client singleton for the worker process. Cached on `globalThis` so
 * tsx watch reloads reuse one connection pool instead of exhausting the
 * database with a new client per reload.
 *
 * Note: the worker imports `@prisma/client` directly so the `tsc` build emits a
 * self-contained `dist/` that only requires compiled packages. `@xhare/db`
 * re-exports this exact client and its types.
 */
export const prisma: PrismaClient =
  globalForPrisma.__xhareWorkerPrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.__xhareWorkerPrisma = prisma;
}