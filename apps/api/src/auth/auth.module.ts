import { Global, Logger, Module, type OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtModule } from "@nestjs/jwt";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { JwtStrategy } from "./jwt.strategy";
import { EMAIL_PROVIDER, PASSKEY_PROVIDER, SMS_PROVIDER } from "./auth.constants";
import { SmtpEmailProvider } from "./providers/email-provider";
import { AppleOAuthProvider, GoogleOAuthProvider } from "./providers/oauth-provider";
import { MockPasskeyProvider } from "./providers/passkey-provider";
import { TextLkSmsProvider } from "./providers/sms-provider";

const INSECURE_DEFAULTS = new Set([
  "dev-access",
  "dev-refresh",
  "dev-email",
  "xhare-local-dev-access-secret-rotate-in-prod",
  "xhare-local-dev-refresh-secret-rotate-in-prod",
  "xhare-local-dev-email-secret-rotate-in-prod",
  "xhare-local-dev-cookie-secret-rotate-in-prod",
]);

@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const secret = config.get<string>("JWT_ACCESS_SECRET", "dev-access");
        if (config.get<string>("NODE_ENV") === "production" && (!secret || INSECURE_DEFAULTS.has(secret) || secret.length < 24)) {
          throw new Error("Unsafe JWT_ACCESS_SECRET configured for production.");
        }
        return {
          secret,
          signOptions: { expiresIn: config.get<string>("JWT_ACCESS_TTL", "7d") },
        };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtStrategy,
    GoogleOAuthProvider,
    AppleOAuthProvider,
    { provide: EMAIL_PROVIDER, useClass: SmtpEmailProvider },
    { provide: SMS_PROVIDER, useClass: TextLkSmsProvider },
    { provide: PASSKEY_PROVIDER, useClass: MockPasskeyProvider },
  ],
  exports: [AuthService, JwtStrategy, GoogleOAuthProvider, AppleOAuthProvider],
})
export class AuthModule implements OnModuleInit {
  private readonly logger = new Logger(AuthModule.name);

  constructor(private readonly config: ConfigService) {}

  onModuleInit(): void {
    const isProd = this.config.get<string>("NODE_ENV") === "production";
    const secrets = [
      "JWT_ACCESS_SECRET",
      "JWT_REFRESH_SECRET",
      "EMAIL_VERIFICATION_SECRET",
      "COOKIE_SECRET",
    ] as const;

    for (const key of secrets) {
      const value = this.config.get<string>(key, "");
      if (!value || INSECURE_DEFAULTS.has(value) || value.length < 24) {
        if (isProd) {
          throw new Error(`Security misconfiguration: ${key} must be a strong unique secret (>=24 chars) in production.`);
        }
        this.logger.warn(`${key} is using a development default; rotate before deploying.`);
      }
    }
  }
}
