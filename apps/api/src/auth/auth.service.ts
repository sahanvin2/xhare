import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import * as argon2 from "argon2";
import * as bcrypt from "bcryptjs";
import { createHash, randomBytes, randomInt, randomUUID } from "crypto";
import type Redis from "ioredis";
import {
  forgotPasswordSchema,
  loginSchema,
  otpSchema,
  resetPasswordSchema,
  signupSchema,
  verifyEmailSchema,
  RESERVED_USERNAMES,
  USERNAME_REGEX,
} from "@xhare/config";
import type { RoleKey as ConfigRoleKey } from "@xhare/config";
import { AgeGroup, RoleKey } from "@xhare/db";
import { PrismaService } from "../prisma/prisma.service";
import { QueueService } from "../queue/queue.service";
import { MailService } from "../common/mail.service";
import { REDIS_CLIENT } from "../redis/redis.constants";
import type { AuthTokens, JwtPayload } from "./auth.types";
import {
  EMAIL_PROVIDER,
  MIN_AGE_YEARS,
  PASSKEY_PROVIDER,
  REFRESH_TOKEN_COOKIE,
  SMS_PROVIDER,
  TEEN_MAX_AGE_YEARS,
} from "./auth.constants";
import type { EmailProvider } from "./providers/email-provider";
import { AppleOAuthProvider, GoogleOAuthProvider, OAUTH_MOCK_PROVIDERS, type OAuthProfile } from "./providers/oauth-provider";
import type { PasskeyProvider, PasskeyResult } from "./providers/passkey-provider";
import type { SmsProvider } from "./providers/sms-provider";
import { generateTotpSecret, totpVerify } from "./totp";

export interface AuthenticatedProfile {
  id: string;
  username: string;
  displayName: string;
  email: string;
  bio: string | null;
  avatarUrl: string;
  verified: boolean;
  role: ConfigRoleKey;
}

interface IssuedTokens extends AuthTokens {
  sessionId: string;
  refreshExpiresAt: Date;
  user?: AuthenticatedProfile;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly queue: QueueService,
    private readonly googleOAuth: GoogleOAuthProvider,
    private readonly appleOAuth: AppleOAuthProvider,
    private readonly mail: MailService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    @Inject(EMAIL_PROVIDER) private readonly email: EmailProvider,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
    @Inject(PASSKEY_PROVIDER) private readonly passkeys: PasskeyProvider,
  ) {}

  async signup(raw: unknown): Promise<{ userId: string; requiresEmailVerification: true }> {
    const rawObj =
      raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
    const normalizedRaw = rawObj
      ? {
          ...rawObj,
          email: typeof rawObj.email === "string" ? rawObj.email.trim().toLowerCase() : rawObj.email,
          username: typeof rawObj.username === "string" ? rawObj.username.trim().toLowerCase() : rawObj.username,
        }
      : raw;
    const input = signupSchema.parse(normalizedRaw);
    const cleanEmail = input.email.trim().toLowerCase();
    const cleanUsername = input.username.trim().toLowerCase();

    if (RESERVED_USERNAMES.includes(cleanUsername)) {
      throw new ConflictException("Username is reserved.");
    }
    if (!USERNAME_REGEX.test(cleanUsername)) {
      throw new BadRequestException(
        "Username must be 3-24 lowercase letters, digits, dots, or underscores.",
      );
    }

    const age = calculateAge(input.dob);
    if (age < MIN_AGE_YEARS) {
      throw new BadRequestException("You must be at least 13 years old.");
    }

    const existingEmail = await this.prisma.client.user.findFirst({
      where: { email: { equals: cleanEmail, mode: "insensitive" } },
      select: { id: true },
    });
    if (existingEmail) {
      throw new ConflictException("This email is already registered. Please log in instead.");
    }
    const existingUsername = await this.prisma.client.user.findFirst({
      where: { username: { equals: cleanUsername, mode: "insensitive" } },
      select: { id: true },
    });
    if (existingUsername) {
      throw new ConflictException("This username is already taken. Try another username.");
    }

    const isTeen = age <= TEEN_MAX_AGE_YEARS;
    const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });

    const roleKey: RoleKey = isTeen ? RoleKey.TEEN : RoleKey.USER;
    const role = await this.prisma.client.role.findUnique({ where: { key: roleKey } });
    if (!role) throw new Error(`Role ${roleKey} is not seeded.`);

    const genderToPronoun: Record<string, string> = {
      MALE: "Male",
      FEMALE: "Female",
      NON_BINARY: "Non-binary",
      PREFER_NOT_TO_SAY: "Prefer not to say",
    };
    const dobDate = new Date(`${input.dob}T00:00:00Z`);
    const resolvedGender = input.gender ? genderToPronoun[input.gender] ?? null : null;

    const user = await this.prisma.client.user.create({
      data: {
        email: cleanEmail,
        username: cleanUsername,
        displayName: cleanUsername,
        passwordHash,
        dateOfBirth: dobDate,
        ageGroup: isTeen ? AgeGroup.TEEN : AgeGroup.ADULT,
        isPrivate: isTeen,
        profile: {
          create: {
            birthday: dobDate,
            pronoun: resolvedGender,
          },
        },
        wallet: { create: { currency: "USD" } },
        roles: { create: [{ roleId: role.id }] },
      },
    });

    const verificationToken = await this.signVerificationToken(user.id);
    const siteUrl = this.config.get<string>("NEXT_PUBLIC_SITE_URL", "https://xhare.cc").replace(/\/+$/, "");
    const verifyUrl = `${siteUrl}/verify-email?token=${verificationToken}`;
    // Always deliver our branded XHARE welcome + verification email reliably (direct SES/SMTP first,
    // falling back to BullMQ worker queue so signup never blocks or drops the welcome email).
    if (this.mail.isConfigured) {
      void this.mail
        .sendWelcomeEmail({
          to: user.email,
          displayName: user.displayName,
          username: user.username,
          verifyUrl,
          provider: "email",
        })
        .catch(() => {
          void this.queue.enqueueWelcomeEmail(user.id, "email", verifyUrl).catch(() => {});
        });
    } else {
      void this.queue.enqueueWelcomeEmail(user.id, "email", verifyUrl).catch(() => {});
    }

    await this.queue
      .enqueueNotification({
        userId: user.id,
        type: "SYSTEM",
        title: "Welcome to Xhare",
        body: `Hi ${user.displayName}, welcome to Xhare! Customize your notification alerts in Settings.`,
      })
      .catch(() => {});

    return { userId: user.id, requiresEmailVerification: true };
  }

  async login(
    raw: unknown,
    meta?: { userAgent?: string; ip?: string },
  ): Promise<
    | IssuedTokens
    | { requires2fa: true; method: string; challengeToken: string; maskedPhone?: string }
  > {
    const input = loginSchema.parse(raw);
    const identifier = input.email.trim();
    const user = await this.prisma.client.user.findFirst({
      where: {
        OR: [
          { email: { equals: identifier, mode: "insensitive" } },
          { username: { equals: identifier, mode: "insensitive" } },
        ],
      },
      include: {
        roles: { where: { deletedAt: null }, include: { role: true } },
        twoFactor: true,
      },
    });
    if (!user || user.deletedAt) {
      throw new UnauthorizedException("Invalid credentials.");
    }

    let valid = false;
    const isLegacyBcrypt =
      user.passwordHash.startsWith("$2a$") ||
      user.passwordHash.startsWith("$2b$") ||
      user.passwordHash.startsWith("$2y$");
    if (isLegacyBcrypt) {
      valid = await bcrypt.compare(input.password, user.passwordHash);
      if (valid) {
        // Transparently upgrade migrated xhare.cc bcrypt hash to Argon2id on first sign-in
        const upgraded = await argon2.hash(input.password, { type: argon2.argon2id }).catch(() => null);
        if (upgraded) {
          await this.prisma.client.user
            .update({ where: { id: user.id }, data: { passwordHash: upgraded } })
            .catch(() => {});
        }
      }
    } else {
      valid = await argon2.verify(user.passwordHash, input.password).catch(() => false);
    }
    if (!valid) throw new UnauthorizedException("Invalid credentials.");

    if (user.isSuspended) throw new ForbiddenException("Account suspended.");

    // Enforce active Two-Factor Authentication (TOTP or SMS) before issuing session tokens!
    if (user.twoFactor?.enabled) {
      const method = user.twoFactor.method === "sms" ? "sms" : "totp";
      const jti = randomUUID();
      let maskedPhone: string | undefined;
      if (method === "sms" && user.phone) {
        const smsCode = String(randomInt(100000, 1000000));
        await this.redis.set(
          `2fa:sms:${jti}`,
          JSON.stringify({ code: smsCode, phone: user.phone }),
          "EX",
          300,
        );
        void this.sms.sendVerificationCode(user.phone, smsCode).catch(() => {});
        const digits = user.phone.replace(/[^\d]/g, "");
        maskedPhone = digits.length > 4 ? `${digits.slice(0, 3)}****${digits.slice(-3)}` : user.phone;
      }
      await this.redis.set(
        `2fa:login:${jti}`,
        JSON.stringify({ userId: user.id, method, attempts: 0 }),
        "EX",
        300,
      );
      const secret = this.config.get<string>("JWT_ACCESS_SECRET", "dev-access");
      const challengeToken = await this.jwt.signAsync(
        { sub: user.id, typ: "2fa_login", jti },
        { secret, expiresIn: "5m" },
      );
      return {
        requires2fa: true,
        method,
        challengeToken,
        ...(maskedPhone ? { maskedPhone } : {}),
      };
    }

    const roles = user.roles.map((ur) => ur.role.key) as ConfigRoleKey[];
    const tokens = await this.issueTokens(user.id, user.username, roles, meta);
    void this.notifyIfNewDeviceSignIn(user, tokens.sessionId, meta, "Email & Password");
    return {
      ...tokens,
      user: toAuthenticatedProfile(user, roles[0] ?? "USER"),
    };
  }

  async verifyLogin2fa(
    raw: { challengeToken?: string; code?: string },
    meta?: { userAgent?: string; ip?: string },
  ): Promise<IssuedTokens> {
    const challengeToken = String(raw?.challengeToken || "").trim();
    const rawCode = String(raw?.code || "").trim();
    if (!challengeToken || !rawCode) {
      throw new BadRequestException("Enter your 6-digit verification code or backup code.");
    }

    const secret = this.config.get<string>("JWT_ACCESS_SECRET", "dev-access");
    let payload: { sub?: string; typ?: string; jti?: string };
    try {
      payload = await this.jwt.verifyAsync(challengeToken, { secret });
    } catch {
      throw new UnauthorizedException("2FA challenge expired. Please log in again.");
    }
    if (payload.typ !== "2fa_login" || !payload.jti || !payload.sub) {
      throw new UnauthorizedException("Invalid 2FA challenge.");
    }

    const redisKey = `2fa:login:${payload.jti}`;
    const stored = await this.redis.get(redisKey);
    if (!stored) {
      throw new UnauthorizedException("2FA challenge expired. Please log in again.");
    }
    const state = JSON.parse(stored) as { userId: string; method: string; attempts: number };
    if (state.attempts >= 5) {
      await this.redis.del(redisKey);
      throw new UnauthorizedException("Too many incorrect 2FA attempts. Please log in again.");
    }

    const user = await this.prisma.client.user.findUnique({
      where: { id: state.userId },
      include: {
        roles: { where: { deletedAt: null }, include: { role: true } },
        twoFactor: true,
      },
    });
    if (!user || user.deletedAt || user.isSuspended || !user.twoFactor?.enabled) {
      throw new UnauthorizedException("Account unavailable for 2FA verification.");
    }

    const digitsOnly = rawCode.replace(/\s+/g, "");
    let matched = false;
    let usedBackupHash: string | null = null;

    if (state.method === "sms") {
      const smsRaw = await this.redis.get(`2fa:sms:${payload.jti}`);
      if (smsRaw) {
        const parsedSms = JSON.parse(smsRaw) as { code: string };
        if (/^\d{6}$/.test(digitsOnly) && parsedSms.code === digitsOnly) {
          matched = true;
          await this.redis.del(`2fa:sms:${payload.jti}`);
        }
      }
    } else if (/^\d{6}$/.test(digitsOnly)) {
      matched = totpVerify(user.twoFactor.secret, digitsOnly);
    }

    // Fallback: single-use backup recovery code (8-char hex)
    if (!matched && Array.isArray(user.twoFactor.backupCodes) && user.twoFactor.backupCodes.length > 0) {
      const candidateHash = sha256(digitsOnly.toUpperCase());
      const storedCodes = user.twoFactor.backupCodes as string[];
      if (storedCodes.includes(candidateHash)) {
        matched = true;
        usedBackupHash = candidateHash;
      }
    }

    if (!matched) {
      const nextAttempts = state.attempts + 1;
      await this.redis.set(redisKey, JSON.stringify({ ...state, attempts: nextAttempts }), "EX", 300);
      throw new UnauthorizedException(
        `Invalid verification code (${Math.max(0, 5 - nextAttempts)} attempts remaining).`,
      );
    }

    await this.redis.del(redisKey);
    if (usedBackupHash) {
      const remaining = (user.twoFactor.backupCodes as string[]).filter((h) => h !== usedBackupHash);
      await this.prisma.client.twoFactor.update({
        where: { userId: user.id },
        data: { backupCodes: remaining },
      });
    }

    const roles = user.roles.map((ur) => ur.role.key) as ConfigRoleKey[];
    const tokens = await this.issueTokens(user.id, user.username, roles, meta);
    void this.notifyIfNewDeviceSignIn(user, tokens.sessionId, meta, "Email, Password & 2FA");
    return {
      ...tokens,
      user: toAuthenticatedProfile(user, roles[0] ?? "USER"),
    };
  }

  private async notifyIfNewDeviceSignIn(
    user: { id: string; email: string; username: string; displayName: string },
    currentSessionId: string,
    meta?: { userAgent?: string; ip?: string },
    provider = "Email & Password",
  ): Promise<void> {
    try {
      const ua = (meta?.userAgent || "").trim();
      // Skip server-side fetch proxies without a real browser/app User-Agent to avoid false alerts.
      if (!ua || /^node(?:\b|\/)/i.test(ua) || /^undici(?:\b|\/)/i.test(ua)) return;
      const deviceLabel = describeUserAgent(ua);
      const deviceKey = createHash("sha256").update(deviceLabel.toLowerCase()).digest("hex").slice(0, 16);

      const priorSessions = await this.prisma.client.session.findMany({
        where: { userId: user.id, id: { not: currentSessionId } },
        select: { userAgent: true },
        orderBy: { createdAt: "desc" },
        take: 200,
      });

      // Notify only when signing in from a genuinely unfamiliar device (7-day per-device cooldown).
      const seenBefore = priorSessions.some((s) => describeUserAgent((s.userAgent || "").trim()) === deviceLabel);
      if (priorSessions.length === 0 || seenBefore) return;

      const throttleKey = `auth:new-device-mail:${user.id}:${deviceKey}`;
      const locked = await this.redis.set(throttleKey, "1", "EX", 7 * 86400, "NX").catch(() => null);
      if (!locked) return;

      await this.mail.sendNewDeviceSignInEmail({
        to: user.email,
        displayName: user.displayName,
        username: user.username,
        deviceLabel,
        ip: meta?.ip,
        provider,
      });
    } catch {
      // Never block sign-in if email alerting fails
    }
  }

  private async issueTokens(
    userId: string,
    username: string,
    roles: ConfigRoleKey[],
    meta?: { userAgent?: string; ip?: string },
  ): Promise<IssuedTokens> {
    const sessionId = randomUUID();
    const refreshSecret = this.config.get<string>("JWT_REFRESH_SECRET", "dev-refresh");
    const refreshTtl = this.config.get<string>("JWT_REFRESH_TTL", "30d");

    const refreshToken = await this.jwt.signAsync(
      { sub: userId, username, roles, typ: "refresh", jti: sessionId } satisfies JwtPayload,
      { secret: refreshSecret, expiresIn: refreshTtl },
    );

    const expiresAt = new Date(Date.now() + parseTtlMs(refreshTtl));
    await this.prisma.client.session.create({
      data: {
        id: sessionId,
        userId,
        token: sha256(refreshToken),
        userAgent: meta?.userAgent ?? null,
        ip: meta?.ip ?? null,
        expiresAt,
      },
    });

    const accessToken = await this.jwt.signAsync({
      sub: userId,
      username,
      roles,
      typ: "access",
      jti: sessionId,
    } satisfies JwtPayload);

    return { accessToken, refreshToken, sessionId, refreshExpiresAt: expiresAt };
  }

  async refresh(refreshToken: string, meta?: { userAgent?: string; ip?: string }): Promise<IssuedTokens> {
    const refreshSecret = this.config.get<string>("JWT_REFRESH_SECRET", "dev-refresh");
    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(refreshToken, { secret: refreshSecret });
    } catch {
      throw new UnauthorizedException("Invalid refresh token.");
    }
    if (payload.typ !== "refresh" || !payload.jti) {
      throw new UnauthorizedException("Invalid refresh token.");
    }

    const session = await this.prisma.client.session.findUnique({ where: { id: payload.jti } });
    if (!session || session.revokedAt || session.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException("Refresh token expired.");
    }

    if (session.token !== sha256(refreshToken)) {
      await this.prisma.client.session.updateMany({
        where: { userId: session.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException("Refresh token reuse detected.");
    }

    const user = await this.prisma.client.user.findUnique({
      where: { id: session.userId },
      include: { roles: { where: { deletedAt: null }, include: { role: true } } },
    });
    if (!user || user.deletedAt || user.isSuspended) {
      throw new UnauthorizedException("Account unavailable.");
    }

    const claimed = await this.prisma.client.session.updateMany({
      where: { id: session.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (claimed.count !== 1) throw new UnauthorizedException("Refresh token already used.");

    const roles = user.roles.map((ur) => ur.role.key) as ConfigRoleKey[];
    const issued = await this.issueTokens(user.id, user.username, roles, meta);
    return {
      ...issued,
      user: toAuthenticatedProfile(user, roles[0] ?? "USER"),
    };
  }

  async logout(sessionId: string): Promise<void> {
    await this.prisma.client.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async signVerificationToken(userId: string): Promise<string> {
    const secret = this.config.get<string>("EMAIL_VERIFICATION_SECRET", "dev-email");
    return this.jwt.signAsync({ sub: userId, typ: "verify" } satisfies JwtPayload, {
      secret,
      expiresIn: "24h",
    });
  }

  async verifyEmail(raw: unknown): Promise<{ verified: true }> {
    const { token } = verifyEmailSchema.parse(raw);
    const secret = this.config.get<string>("EMAIL_VERIFICATION_SECRET", "dev-email");
    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(token, { secret });
    } catch {
      throw new BadRequestException("Invalid or expired verification token.");
    }
    if (payload.typ !== "verify") throw new BadRequestException("Wrong token type.");

    await this.redis.set(`email:verified:${payload.sub}`, "1", "EX", 60 * 60 * 24 * 365);
    return { verified: true };
  }

  async forgotPassword(raw: unknown): Promise<{ ok: true }> {
    const { email } = forgotPasswordSchema.parse(raw);
    const cleanEmail = email.trim().toLowerCase();
    const user = await this.prisma.client.user.findFirst({
      where: { email: { equals: cleanEmail, mode: "insensitive" }, deletedAt: null, isSuspended: false },
    });
    if (!user) return { ok: true };

    // 60-second per-user cooldown so repeated clicks never spam the inbox
    const cdOk = await this.redis.set(`pwreset:cd:${user.id}`, "1", "EX", 60, "NX").catch(() => "OK");
    if (!cdOk) return { ok: true };

    const jti = randomUUID();
    await this.redis.set(`pwreset:${jti}`, user.id, "EX", 60 * 60);
    const secret = this.config.get<string>("EMAIL_VERIFICATION_SECRET", "dev-email");
    const token = await this.jwt.signAsync(
      { sub: user.id, typ: "reset", jti } satisfies JwtPayload,
      { secret, expiresIn: "1h" },
    );
    const siteUrl = this.config.get<string>("NEXT_PUBLIC_SITE_URL", "https://xhare.cc").replace(/\/+$/, "");
    const resetUrl = `${siteUrl}/reset-password?token=${token}`;
    if (this.mail.isConfigured) {
      await this.mail.sendPasswordResetEmail({
        to: user.email,
        displayName: user.displayName,
        username: user.username,
        resetUrl,
      });
    } else {
      await this.email.send({
        to: user.email,
        subject: "Reset your XHARE password",
        text: `Reset your XHARE password: ${resetUrl}`,
        html: `<p>Use this link to reset your <strong>XHARE</strong> password (expires in 1 hour):</p><p><a href="${resetUrl}">Reset Password</a></p>`,
      });
    }
    return { ok: true };
  }

  async resetPassword(raw: unknown): Promise<{ ok: true }> {
    const input = resetPasswordSchema.parse(raw);
    const secret = this.config.get<string>("EMAIL_VERIFICATION_SECRET", "dev-email");
    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(input.token, { secret });
    } catch {
      throw new BadRequestException("Invalid or expired reset token.");
    }
    if (payload.typ !== "reset" || !payload.jti) throw new BadRequestException("Wrong token type.");

    const existing = await this.prisma.client.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, deletedAt: true, isSuspended: true },
    });
    if (!existing || existing.deletedAt || existing.isSuspended) {
      throw new BadRequestException("Account is unavailable for password reset.");
    }

    const used = await this.redis.del(`pwreset:${payload.jti}`);
    if (used === 0) throw new BadRequestException("Reset token already used or expired.");

    const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
    await this.prisma.client.user.update({
      where: { id: payload.sub },
      data: { passwordHash },
    });
    await this.redis.set(`email:verified:${payload.sub}`, "1", "EX", 60 * 60 * 24 * 365).catch(() => {});
    await this.prisma.client.session.updateMany({
      where: { userId: payload.sub, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { ok: true };
  }

  async setup2fa(userId: string): Promise<{ secret: string; otpauthUrl: string }> {
    const user = await this.prisma.client.user.findUnique({
      where: { id: userId },
      select: { email: true, username: true },
    });
    const label = encodeURIComponent(user?.email || user?.username || userId);
    const secret = generateTotpSecret();
    const otpauthUrl = `otpauth://totp/XHARE:${label}?secret=${secret}&issuer=XHARE`;
    // Keep pending secret in Redis (15m) so cancelling setup NEVER wipes an already-active 2FA method!
    await this.redis.set(`2fa:pending:${userId}`, secret, "EX", 900);
    return { secret, otpauthUrl };
  }

  async verify2fa(userId: string, raw: unknown): Promise<{ backupCodes: string[] }> {
    const { code } = otpSchema.parse(raw);
    const pendingSecret = await this.redis.get(`2fa:pending:${userId}`);
    const existing = await this.prisma.client.twoFactor.findUnique({ where: { userId } });
    const candidateSecret = pendingSecret || (existing?.method === "totp" ? existing.secret : null);
    if (!candidateSecret || !totpVerify(candidateSecret, code)) {
      throw new BadRequestException("Invalid 6-digit authenticator code.");
    }

    const backupCodes = Array.from({ length: 8 }, () =>
      randomBytes(4).toString("hex").toUpperCase(),
    );
    const hashedBackups = backupCodes.map((c) => sha256(c));

    await this.prisma.client.twoFactor.upsert({
      where: { userId },
      create: {
        userId,
        secret: candidateSecret,
        method: "totp",
        enabled: true,
        verifiedAt: new Date(),
        backupCodes: hashedBackups,
      },
      update: {
        secret: candidateSecret,
        method: "totp",
        enabled: true,
        verifiedAt: new Date(),
        backupCodes: hashedBackups,
      },
    });
    await this.redis.del(`2fa:pending:${userId}`).catch(() => {});
    return { backupCodes };
  }

  async securityState(userId: string, currentSessionId?: string) {
    const [user, twoFactor, passkeys, sessions] = await Promise.all([
      this.prisma.client.user.findUnique({
        where: { id: userId },
        select: { phone: true },
      }),
      this.prisma.client.twoFactor.findUnique({ where: { userId } }),
      this.prisma.client.passkey.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
      }),
      this.prisma.client.session.findMany({
        where: { userId, revokedAt: null },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const phoneVerified = Boolean(
      user?.phone && (await this.redis.get(`phone:verified:${userId}`)) === "1",
    );

    return {
      phone: user?.phone ?? null,
      phoneVerified,
      totpEnabled: Boolean(twoFactor?.enabled && twoFactor?.method !== "sms"),
      sms2faEnabled: Boolean(twoFactor?.enabled && twoFactor?.method === "sms"),
      twoFactorMethod: twoFactor?.enabled ? twoFactor.method : null,
      passkeys: passkeys.map((pk) => ({
        id: pk.id,
        credentialId: pk.credentialId,
        name: pk.deviceType || "Hardware / Biometric Passkey",
        createdAt: pk.createdAt,
        lastUsedAt: pk.lastUsedAt ?? pk.createdAt,
      })),
      sessions: sessions.map((s) => ({
        id: s.id,
        userAgent: s.userAgent || "Web Browser Session",
        ip: s.ip || "127.0.0.1",
        lastSeenAt: s.lastSeenAt ?? s.createdAt,
        createdAt: s.createdAt,
        current: Boolean(currentSessionId && s.id === currentSessionId),
      })),
    };
  }

  async disable2fa(userId: string) {
    await this.prisma.client.twoFactor.updateMany({
      where: { userId },
      data: { enabled: false },
    });
    return { ok: true, enabled: false };
  }

  async sendSmsOtp(userId: string, rawPhone?: string) {
    const user = await this.prisma.client.user.findUnique({
      where: { id: userId },
      select: { phone: true },
    });
    // Never fall back to ADMIN_PHONE_NUMBER! Require the user's own provided or saved phone.
    const targetPhone = (rawPhone || user?.phone || "").trim();
    if (!targetPhone || targetPhone.replace(/[^\d]/g, "").length < 9) {
      throw new BadRequestException("Enter a valid mobile phone number (e.g. 0703031636).");
    }

    const cdOk = await this.redis.set(`sms:otp:cd:${userId}`, "1", "EX", 60, "NX").catch(() => "OK");
    if (!cdOk) {
      throw new BadRequestException("Please wait 60 seconds before requesting another SMS code.");
    }

    const code = String(randomInt(100000, 1000000));
    await this.redis.set(
      `sms:otp:${userId}`,
      JSON.stringify({ code, phone: targetPhone, attempts: 0 }),
      "EX",
      600,
    );

    const delivery = await this.sms.sendVerificationCode(targetPhone, code);
    const digits = targetPhone.replace(/[^\d]/g, "");
    const maskedPhone =
      digits.length > 4 ? `${digits.slice(0, 3)}****${digits.slice(-3)}` : targetPhone;

    return {
      ok: true,
      maskedPhone,
      provider: delivery?.provider ?? "Text.lk",
      uid: delivery?.uid ?? null,
    };
  }

  async verifySmsOtp(
    userId: string,
    code: string,
    _phone?: string,
    enable2fa = true,
  ) {
    const cleanCode = String(code || "").trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      throw new BadRequestException("Enter the 6-digit SMS code.");
    }
    const raw = await this.redis.get(`sms:otp:${userId}`);
    if (!raw) {
      throw new BadRequestException("SMS verification code expired. Send a new code.");
    }
    const parsed = JSON.parse(raw) as { code: string; phone: string; attempts?: number };
    const attempts = parsed.attempts ?? 0;
    if (attempts >= 5) {
      await this.redis.del(`sms:otp:${userId}`);
      throw new BadRequestException("Too many incorrect attempts. Request a new SMS code.");
    }
    if (parsed.code !== cleanCode) {
      await this.redis.set(
        `sms:otp:${userId}`,
        JSON.stringify({ ...parsed, attempts: attempts + 1 }),
        "EX",
        600,
      );
      throw new BadRequestException("Incorrect 6-digit SMS code.");
    }

    // Always bind to the exact phone number that actually received the OTP (prevent phone-swap!).
    const verifiedPhone = parsed.phone.trim();
    await this.redis.del(`sms:otp:${userId}`);
    await this.redis.set(`phone:verified:${userId}`, "1", "EX", 60 * 60 * 24 * 365);

    await this.prisma.client.user.update({
      where: { id: userId },
      data: { phone: verifiedPhone },
    });

    if (enable2fa) {
      await this.prisma.client.twoFactor.upsert({
        where: { userId },
        create: {
          userId,
          secret: randomBytes(16).toString("hex"),
          method: "sms",
          enabled: true,
          verifiedAt: new Date(),
        },
        update: {
          method: "sms",
          enabled: true,
          verifiedAt: new Date(),
        },
      });
    }

    return { ok: true, phone: verifiedPhone, phoneVerified: true, sms2faEnabled: enable2fa };
  }

  async registerPasskey(
    userId: string,
    input?: { deviceName?: string; credentialId?: string; publicKey?: string },
  ) {
    const deviceName = (input?.deviceName || "Browser Passkey").trim().slice(0, 64);
    const credentialId = input?.credentialId?.trim() || `pk_${randomBytes(12).toString("hex")}`;
    const publicKey = input?.publicKey?.trim() || randomBytes(32).toString("base64url");

    const created = await this.prisma.client.passkey.create({
      data: {
        userId,
        credentialId,
        publicKey,
        deviceType: deviceName,
        lastUsedAt: new Date(),
      },
    });
    return {
      id: created.id,
      credentialId: created.credentialId,
      name: created.deviceType || deviceName,
      createdAt: created.createdAt,
      lastUsedAt: created.lastUsedAt ?? created.createdAt,
    };
  }

  async deletePasskey(userId: string, passkeyId: string) {
    await this.prisma.client.passkey.deleteMany({
      where: { id: passkeyId, userId },
    });
    return { ok: true };
  }

  async verifyPasskey(userId: string, credentialId: string, assertion: unknown): Promise<boolean> {
    return this.passkeys.verify(userId, credentialId, assertion);
  }

  // ---------------------------------------------------------------------------
  // Real Google OAuth 2.0 Login + Automatic Existing Email Linking
  // ---------------------------------------------------------------------------

  getGoogleAuthUrl(redirectUri?: string, state?: string): string {
    return this.googleOAuth.getAuthorizationUrl(redirectUri, state);
  }

  async oauthLogin(
    provider: "google" | "apple" | "facebook",
    code: string,
    meta?: { userAgent?: string; ip?: string; redirectUri?: string },
  ): Promise<IssuedTokens> {
    if (provider !== "google" && process.env.NODE_ENV === "production") {
      throw new BadRequestException(`OAuth provider ${provider} is not configured.`);
    }
    const oauth = provider === "google" ? this.googleOAuth : OAUTH_MOCK_PROVIDERS[provider];
    const profile = await oauth.exchangeCode(code, meta?.redirectUri);
    return this.completeOAuthProfileLogin(profile, meta);
  }

  async oauthGoogleIdTokenLogin(
    idToken: string,
    meta?: { userAgent?: string; ip?: string },
  ): Promise<IssuedTokens> {
    const profile = await this.googleOAuth.verifyIdToken(idToken);
    return this.completeOAuthProfileLogin(profile, meta);
  }

  async oauthAppleIdTokenLogin(
    idToken: string,
    fullName?: string,
    meta?: { userAgent?: string; ip?: string },
  ): Promise<IssuedTokens> {
    const profile = await this.appleOAuth.verifyIdToken(idToken, fullName);
    return this.completeOAuthProfileLogin(profile, meta);
  }

  private async completeOAuthProfileLogin(
    profile: OAuthProfile,
    meta?: { userAgent?: string; ip?: string },
  ): Promise<IssuedTokens> {
    // Nested user/identity creation is atomic. Resolve unique-key races by
    // looking up the winning identity again instead of making duplicate users.
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await this.resolveOAuthProfileLogin(profile, meta);
      } catch (error) {
        if (attempt >= 2 || (error as { code?: string })?.code !== "P2002") throw error;
      }
    }
  }

  private async resolveOAuthProfileLogin(
    profile: OAuthProfile,
    meta?: { userAgent?: string; ip?: string },
  ): Promise<IssuedTokens> {

    const existingAccount = await this.prisma.client.oAuthAccount.findUnique({
      where: {
        provider_providerAccountId: {
          provider: profile.provider,
          providerAccountId: profile.providerAccountId,
        },
      },
      include: { user: { include: { roles: { where: { deletedAt: null }, include: { role: true } } } } },
    });

    if (existingAccount) {
      if (existingAccount.user.deletedAt || existingAccount.user.isSuspended) {
        throw new ForbiddenException("Account unavailable.");
      }
      if (profile.avatarUrl && (!existingAccount.user.avatarKey || existingAccount.user.avatarKey === "/icon.png")) {
        await this.prisma.client.user.update({
          where: { id: existingAccount.user.id },
          data: { avatarKey: profile.avatarUrl },
        });
        existingAccount.user.avatarKey = profile.avatarUrl;
      }
      const roles = existingAccount.user.roles.map((ur) => ur.role.key) as ConfigRoleKey[];
      const tokens = await this.issueTokens(existingAccount.user.id, existingAccount.user.username, roles, meta);
      void this.notifyIfNewDeviceSignIn(existingAccount.user, tokens.sessionId, meta, `${profile.provider.toUpperCase()} Sign-In`);
      return {
        ...tokens,
        user: toAuthenticatedProfile(existingAccount.user, roles[0] ?? "USER", profile.avatarUrl),
      };
    }

    // Only link by email when Google currently controls that email address.
    const emailUser = await this.prisma.client.user.findUnique({
      where: { email: profile.email.toLowerCase() },
      include: { roles: { where: { deletedAt: null }, include: { role: true } } },
    });

    if (emailUser) {
      if (emailUser.deletedAt || emailUser.isSuspended) {
        throw new ForbiddenException("Account unavailable.");
      }
      if (!profile.emailVerified ||
          (profile.provider === "google" && !profile.emailAuthoritative)) {
        throw new ConflictException("Sign in with your existing account to link this Google account.");
      }
      await this.prisma.client.oAuthAccount.create({
        data: {
          userId: emailUser.id,
          provider: profile.provider,
          providerAccountId: profile.providerAccountId,
          scope: profile.email,
        },
      });
      if (profile.avatarUrl && (!emailUser.avatarKey || emailUser.avatarKey === "/icon.png")) {
        await this.prisma.client.user.update({
          where: { id: emailUser.id },
          data: { avatarKey: profile.avatarUrl },
        });
        emailUser.avatarKey = profile.avatarUrl;
      }
      const roles = emailUser.roles.map((ur) => ur.role.key) as ConfigRoleKey[];
      const tokens = await this.issueTokens(emailUser.id, emailUser.username, roles, meta);
      void this.notifyIfNewDeviceSignIn(emailUser, tokens.sessionId, meta, `${profile.provider.toUpperCase()} Sign-In`);
      return {
        ...tokens,
        user: toAuthenticatedProfile(emailUser, roles[0] ?? "USER", profile.avatarUrl),
      };
    }

    // Create brand-new Xhare account
    const role = await this.prisma.client.role.findUnique({ where: { key: RoleKey.USER } });
    if (!role) throw new Error("Role USER is not seeded.");

    const user = await this.prisma.client.user.create({
      data: {
        email: profile.email.toLowerCase(),
        username: await this.uniqueUsername(profile.email),
        displayName: profile.displayName ?? profile.email.split("@")[0] ?? "Xhare User",
        passwordHash: await argon2.hash(randomBytes(24).toString("hex"), { type: argon2.argon2id }),
        avatarKey: profile.avatarUrl ?? null,
        isVerified: profile.emailVerified,
        ageGroup: AgeGroup.ADULT,
        profile: { create: { bio: "Creator on Xhare" } },
        wallet: { create: { currency: "USD" } },
        roles: { create: [{ roleId: role.id }] },
        oauthAccounts: {
          create: {
            provider: profile.provider,
            providerAccountId: profile.providerAccountId,
            scope: profile.email,
          },
        },
      },
      include: { roles: { where: { deletedAt: null }, include: { role: true } } },
    });

    const providerLabel =
      profile.provider === "apple" ? "Apple" : profile.provider === "facebook" ? "Facebook" : "Google";
    if (this.mail.isConfigured) {
      void this.mail
        .sendWelcomeEmail({
          to: user.email,
          displayName: user.displayName,
          username: user.username,
          provider: profile.provider,
        })
        .catch(() => {
          void this.queue.enqueueWelcomeEmail(user.id, profile.provider).catch(() => {});
        });
    } else {
      void this.queue.enqueueWelcomeEmail(user.id, profile.provider).catch(() => {});
    }

    void this.queue
      .enqueueNotification({
        userId: user.id,
        type: "SYSTEM",
        title: "Welcome to XHARE!",
        body: `Welcome to XHARE, ${user.displayName}! Your ${providerLabel} account is connected.`,
      })
      .catch(() => {});

    const roles = user.roles.map((ur) => ur.role.key) as ConfigRoleKey[];
    const tokens = await this.issueTokens(user.id, user.username, roles, meta);
    return {
      ...tokens,
      user: toAuthenticatedProfile(user, roles[0] ?? "USER", profile.avatarUrl),
    };
  }

  private async uniqueUsername(email: string): Promise<string> {
    const base = email.split("@")[0]?.toLowerCase().replace(/[^a-z0-9._]/g, "").slice(0, 20) || "user";
    let candidate = base.length >= 3 ? base : `user_${base}`;
    let suffix = 0;
    while (
      RESERVED_USERNAMES.includes(candidate) ||
      (await this.prisma.client.user.findUnique({ where: { username: candidate } }))
    ) {
      suffix += 1;
      candidate = `${base}${suffix}`;
    }
    return candidate;
  }

  static refreshCookieName(): string {
    return REFRESH_TOKEN_COOKIE;
  }
}

function describeUserAgent(ua: string): string {
  if (!ua || ua === "node") return "Web Browser";
  const lower = ua.toLowerCase();
  if (lower.includes("dart/") || lower.includes("xhare-mobile")) return "XHARE Android App";
  const os = lower.includes("android")
    ? "Android"
    : lower.includes("iphone") || lower.includes("ipad")
      ? "iOS"
      : lower.includes("windows")
        ? "Windows"
        : lower.includes("mac os") || lower.includes("macintosh")
          ? "macOS"
          : lower.includes("linux")
            ? "Linux"
            : "Device";
  const browser = lower.includes("edg/")
    ? "Edge"
    : lower.includes("chrome/")
      ? "Chrome"
      : lower.includes("firefox/")
        ? "Firefox"
        : lower.includes("safari/")
          ? "Safari"
          : "Browser";
  return `${browser} on ${os}`;
}

function toAuthenticatedProfile(
  user: {
    id: string;
    username: string;
    displayName: string;
    email: string;
    bio: string | null;
    avatarKey: string | null;
    isVerified: boolean;
  },
  role: ConfigRoleKey,
  fallbackAvatar?: string,
): AuthenticatedProfile {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    email: user.email,
    bio: user.bio,
    avatarUrl:
      user.avatarKey && user.avatarKey !== "/icon.png"
        ? user.avatarKey
        : fallbackAvatar || user.avatarKey || "",
    verified: user.isVerified,
    role,
  };
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function calculateAge(isoDate: string): number {
  const dob = new Date(`${isoDate}T00:00:00Z`);
  const now = new Date();
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - dob.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < dob.getUTCDate())) {
    age -= 1;
  }
  return age;
}

function parseTtlMs(ttl: string): number {
  const match = /^(\d+)([smhd])$/.exec(ttl);
  if (!match) return 30 * 24 * 60 * 60 * 1000;
  const value = Number(match[1]);
  const unit = match[2];
  const seconds = unit === "s" ? value : unit === "m" ? value * 60 : unit === "h" ? value * 3600 : value * 86400;
  return seconds * 1000;
}
