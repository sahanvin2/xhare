import { createPublicKey, createVerify, type JsonWebKey as CryptoJsonWebKey } from "node:crypto";
import { BadRequestException, Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { OAuth2Client } from "google-auth-library";

/** Normalized identity profile returned by an OAuth provider. */
export interface OAuthProfile {
  provider: "google" | "apple" | "facebook";
  providerAccountId: string;
  email: string;
  emailVerified: boolean;
  emailAuthoritative?: boolean;
  displayName?: string;
  avatarUrl?: string;
}

export interface OAuthProvider {
  readonly name: OAuthProfile["provider"];
  exchangeCode(code: string, redirectUri?: string): Promise<OAuthProfile>;
}

/**
 * Real Google OAuth 2.0 Authorization Code exchange using `GOOGLE_CLIENT_ID`
 * and `GOOGLE_CLIENT_SECRET`.
 */
@Injectable()
export class GoogleOAuthProvider implements OAuthProvider {
  readonly name = "google" as const;
  private readonly logger = new Logger(GoogleOAuthProvider.name);
  private readonly tokenVerifier = new OAuth2Client();

  constructor(private readonly config: ConfigService) {}

  getAuthorizationUrl(redirectUri?: string, state?: string): string {
    const clientId = this.config.get<string>("GOOGLE_CLIENT_ID", "");
    const callback =
      redirectUri ||
      this.config.get<string>("GOOGLE_CALLBACK_URL", "http://localhost:3000/api/auth/callback/google");
    if (!clientId) {
      throw new BadRequestException("GOOGLE_CLIENT_ID is not configured.");
    }
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: callback,
      response_type: "code",
      scope: "openid email profile",
      access_type: "offline",
      prompt: "select_account",
      ...(state ? { state } : {}),
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  async exchangeCode(code: string, redirectUri?: string): Promise<OAuthProfile> {
    const clientId = this.config.get<string>("GOOGLE_CLIENT_ID", "");
    const clientSecret = this.config.get<string>("GOOGLE_CLIENT_SECRET", "");
    const callback =
      redirectUri ||
      this.config.get<string>("GOOGLE_CALLBACK_URL", "http://localhost:3000/api/auth/callback/google");

    if (!clientId || !clientSecret) {
      throw new BadRequestException(
        "Google OAuth credentials (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET) are missing in server .env.",
      );
    }

    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: callback,
        grant_type: "authorization_code",
      }),
    });

    if (!tokenRes.ok) {
      this.logger.warn(`Google token exchange failed (${tokenRes.status}).`);
      throw new BadRequestException("Google authorization code exchange failed.");
    }

    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      throw new BadRequestException("Google did not return an access token.");
    }

    const userRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });

    if (!userRes.ok) {
      throw new BadRequestException("Failed to load Google user profile.");
    }

    const info = (await userRes.json()) as {
      sub: string;
      email: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
      hd?: string;
    };

    if (!info.email || !info.sub) {
      throw new BadRequestException("Google account profile missing email.");
    }

    return {
      provider: "google",
      providerAccountId: info.sub,
      email: info.email.toLowerCase(),
      emailVerified: Boolean(info.email_verified),
      emailAuthoritative: info.email_verified === true &&
        (info.email.toLowerCase().endsWith("@gmail.com") || Boolean(info.hd)),
      displayName: info.name,
      avatarUrl: info.picture,
    };
  }

  /**
   * Verify a native mobile Google Sign-In ID token (Flutter `google_sign_in`)
   * using Google's cached signing keys and verify the audience (`aud`) matches
   * this project's `GOOGLE_CLIENT_ID` (or optional comma-separated `GOOGLE_MOBILE_CLIENT_IDS`).
   */
  async verifyIdToken(idToken: string): Promise<OAuthProfile> {
    const clean = typeof idToken === "string" ? idToken.trim() : "";
    if (!clean || clean.length > 16384) {
      throw new BadRequestException("Missing Google ID token.");
    }
    const allowedAuds = [
      this.config.get<string>("GOOGLE_CLIENT_ID", ""),
      ...this.config.get<string>("GOOGLE_MOBILE_CLIENT_IDS", "").split(","),
    ]
      .map((v) => v.trim())
      .filter(Boolean);
    if (allowedAuds.length === 0) {
      throw new BadRequestException("Google Sign-In is not configured on this server.");
    }
    let payload;
    try {
      const ticket = await this.tokenVerifier.verifyIdToken({ idToken: clean, audience: allowedAuds });
      payload = ticket.getPayload();
    } catch {
      throw new BadRequestException("Invalid or expired Google ID token.");
    }
    if (!payload?.sub || !payload.email || payload.email_verified !== true) {
      throw new BadRequestException("Google account must have a verified email address.");
    }
    return {
      provider: "google",
      providerAccountId: payload.sub,
      email: payload.email.toLowerCase(),
      emailVerified: true,
      emailAuthoritative: payload.email.endsWith("@gmail.com") || Boolean(payload.hd),
      displayName: payload.name,
      avatarUrl: payload.picture,
    };
  }
}

interface AppleJwk {
  kty: string;
  kid: string;
  use?: string;
  alg?: string;
  n?: string;
  e?: string;
}

/**
 * Native Sign in with Apple JWT verification using Apple's public JWKS keys.
 */
@Injectable()
export class AppleOAuthProvider {
  private jwksCache: { keys: AppleJwk[]; fetchedAt: number } | null = null;

  constructor(private readonly config: ConfigService) {}

  private async getAppleKeys(forceRefresh = false): Promise<AppleJwk[]> {
    if (!forceRefresh && this.jwksCache && Date.now() - this.jwksCache.fetchedAt < 3600_000) {
      return this.jwksCache.keys;
    }
    const res = await fetch("https://appleid.apple.com/auth/keys");
    if (!res.ok) {
      throw new BadRequestException("Could not fetch Apple identity verification keys.");
    }
    const json = (await res.json()) as { keys?: AppleJwk[] };
    const keys = Array.isArray(json.keys) ? json.keys : [];
    this.jwksCache = { keys, fetchedAt: Date.now() };
    return keys;
  }

  async verifyIdToken(idToken: string, fullName?: string): Promise<OAuthProfile> {
    const clean = idToken?.trim();
    const parts = clean ? clean.split(".") : [];
    if (parts.length !== 3) {
      throw new BadRequestException("Invalid Apple identity token format.");
    }

    const [encodedHeader, encodedPayload, encodedSig] = parts;
    let header: { kid?: string; alg?: string };
    let payload: {
      iss?: string;
      aud?: string;
      exp?: number;
      sub?: string;
      email?: string;
      email_verified?: string | boolean;
    };
    try {
      header = JSON.parse(Buffer.from(encodedHeader!, "base64url").toString("utf8"));
      payload = JSON.parse(Buffer.from(encodedPayload!, "base64url").toString("utf8"));
    } catch {
      throw new BadRequestException("Malformed Apple identity token.");
    }

    if (!header.kid || header.alg !== "RS256") {
      throw new BadRequestException("Unsupported Apple identity token header.");
    }

    let keys = await this.getAppleKeys();
    let matched = keys.find((k) => k.kid === header.kid);
    if (!matched) {
      keys = await this.getAppleKeys(true);
      matched = keys.find((k) => k.kid === header.kid);
    }
    if (!matched) {
      throw new BadRequestException("Apple signing key not recognized.");
    }

    const keyObject = createPublicKey({
      key: matched as unknown as CryptoJsonWebKey,
      format: "jwk",
    });
    const verified = createVerify("RSA-SHA256")
      .update(`${encodedHeader}.${encodedPayload}`)
      .end()
      .verify(keyObject, Buffer.from(encodedSig!, "base64url"));

    if (!verified) {
      throw new BadRequestException("Apple identity token signature check failed.");
    }
    if (payload.iss !== "https://appleid.apple.com") {
      throw new BadRequestException("Invalid Apple token issuer.");
    }
    if (!payload.exp || payload.exp * 1000 < Date.now()) {
      throw new BadRequestException("Expired Apple identity token.");
    }

    const allowedAuds = [
      this.config.get<string>("APPLE_CLIENT_ID", ""),
      this.config.get<string>("APPLE_BUNDLE_ID", ""),
    ]
      .map((v) => v.trim())
      .filter(Boolean);
    if (allowedAuds.length > 0 && (!payload.aud || !allowedAuds.includes(payload.aud))) {
      throw new BadRequestException("Apple ID token audience mismatch.");
    }
    if (!payload.sub || !payload.email) {
      throw new BadRequestException("Apple ID token missing account email or subject.");
    }

    return {
      provider: "apple",
      providerAccountId: payload.sub,
      email: payload.email.toLowerCase(),
      emailVerified: payload.email_verified === true || payload.email_verified === "true",
      displayName: fullName?.trim() || undefined,
    };
  }
}

/**
 * Non-production fallback OAuth provider for local test harnesses only.
 */
@Injectable()
export class MockOAuthProvider implements OAuthProvider {
  constructor(readonly name: OAuthProfile["provider"]) {}

  async exchangeCode(code: string): Promise<OAuthProfile> {
    return {
      provider: this.name,
      providerAccountId: `${this.name}-${code}`,
      email: `user-${code.slice(0, 8)}@xhare.cc`,
      emailVerified: true,
      displayName: `${this.name} User`,
    };
  }
}

export const OAUTH_MOCK_PROVIDERS = {
  apple: new MockOAuthProvider("apple"),
  facebook: new MockOAuthProvider("facebook"),
} as const;
