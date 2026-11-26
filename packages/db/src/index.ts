import { PrismaClient } from "@prisma/client";

/**
 * A PrismaClient instance cached on `globalThis` so that Next.js / NestJS hot
 * reload cycles reuse a single connection pool instead of exhausting the
 * database with one client per reload.
 *
 * See https://www.prisma.io/docs/orm/more/help-and-troubleshooting/help-articles/nextjs-prisma-client-dev-practices
 */
const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

export const prisma: PrismaClient =
  globalForPrisma.prisma ??
  new PrismaClient({
    // Log queries and slow statements in development for observability.
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

export { PrismaClient };
export * from "@prisma/client";