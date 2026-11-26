import pino from "pino";
import { env } from "./env";

/**
 * Shared process logger. The `service` base field makes it easy to correlate
 * worker logs with the API/web services in a central log aggregator.
 */
export const logger = pino({
  level: env.logLevel,
  base: { service: "@xhare/worker" },
});