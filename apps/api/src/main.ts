import { ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { IoAdapter } from "@nestjs/platform-socket.io";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { AppModule } from "./app.module";
import { HttpExceptionFilter } from "./common/filters/http-exception.filter";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
  const config = app.get(ConfigService);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.use(cookieParser(config.get<string>("COOKIE_SECRET", "dev-cookie")));
  app.useBodyParser("json", { limit: "25mb" });
  app.useBodyParser("urlencoded", { extended: true, limit: "25mb" });

  const configuredOrigins = (config.get<string>("CORS_ORIGINS", "http://localhost:3000") ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  const originSet = new Set(configuredOrigins);
  if (originSet.has("http://localhost:3000")) originSet.add("http://127.0.0.1:3000");
  if (originSet.has("http://127.0.0.1:3000")) originSet.add("http://localhost:3000");
  app.enableCors({
    origin: (reqOrigin, callback) => {
      if (!reqOrigin) return callback(null, true);
      if (originSet.has(reqOrigin) || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(reqOrigin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
  });

  // Real-time adapters (Socket.IO gateways).
  app.useWebSocketAdapter(new IoAdapter(app));

  // Global request validation (class-validator DTOs); zod schemas are applied
  // per-route via the ZodValidationPipe.
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: false,
    }),
  );

  app.useGlobalFilters(new HttpExceptionFilter());

  app.setGlobalPrefix("api/v1");

  const swaggerConfig = new DocumentBuilder()
    .setTitle("Xhare API")
    .setDescription("REST + WebSocket API for xhare.cc")
    .setVersion("0.1.0")
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup("api/docs", app, document);

  app.enableShutdownHooks();

  const port = config.get<number>("PORT", 3001);
  const server = await app.listen(port);
  server.requestTimeout = 0;
  server.headersTimeout = 120_000;
}

void bootstrap();