import Redis from "ioredis";
import { env } from "./env";

let connection: Redis | undefined;

/**
 * Return the process-wide ioredis connection shared by every BullMQ queue and
 * worker. `maxRetriesPerRequest` is set to `null` because BullMQ relies on the
 * connection being able to block without throwing during long-running commands.
 */
export function getRedis(): Redis {
  if (!connection) {
    connection = new Redis(env.redisUrl, {
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
    });
  }
  return connection;
}

/** Gracefully close the shared Redis connection (called during shutdown). */
export async function closeRedis(): Promise<void> {
  if (!connection) return;
  const current = connection;
  connection = undefined;
  try {
    await current.quit();
  } catch {
    current.disconnect();
  }
}