import "reflect-metadata";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import test from "node:test";
import { ConfigService } from "@nestjs/config";
import { OAuth2Client } from "google-auth-library";
import { JwtService } from "@nestjs/jwt";
import { AuthService } from "./auth.service";
import { JwtStrategy } from "./jwt.strategy";
import { GoogleOAuthProvider, type OAuthProfile } from "./providers/oauth-provider";

const audience = "test-web-client.apps.googleusercontent.com";
const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const publicKey = keys.publicKey.export({ type: "spki", format: "pem" }).toString();

function token(overrides: Record<string, unknown> = {}, corruptSignature = false): string {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "RS256", kid: "fixture" })).toString("base64url");
  const body = Buffer.from(JSON.stringify({
    iss: "https://accounts.google.com", aud: audience, sub: "google-user",
    email: "person@gmail.com", email_verified: true, name: "Person",
    iat: now - 5, exp: now + 3600, ...overrides,
  })).toString("base64url");
  const signature = sign("RSA-SHA256", Buffer.from(`${header}.${body}`), keys.privateKey);
  if (corruptSignature) signature[0] = signature[0]! ^ 255;
  return `${header}.${body}.${signature.toString("base64url")}`;
}

function verifier(context: any, config: Record<string, string> = { GOOGLE_CLIENT_ID: audience }) {
  // Use real library signature/issuer/expiry/audience validation with fixture keys.
  context.mock.method(OAuth2Client.prototype, "getFederatedSignonCertsAsync", async () => ({
    certs: { fixture: publicKey }, format: "PEM",
  }));
  return new GoogleOAuthProvider(new ConfigService(config));
}

test("Google ID token signature and identity are verified", async (t) => {
  const profile = await verifier(t).verifyIdToken(token());
  assert.equal(profile.providerAccountId, "google-user");
  assert.equal(profile.emailAuthoritative, true);
});

for (const [label, claims, corrupt] of [
  ["wrong audience", { aud: "attacker" }, false],
  ["wrong issuer", { iss: "https://attacker.example" }, false],
  ["expired token", { exp: Math.floor(Date.now() / 1000) - 3600 }, false],
  ["forged signature", {}, true],
  ["unverified email", { email_verified: false }, false],
  ["missing subject", { sub: "" }, false],
] as const) {
  test(`Google rejects ${label}`, async (t) => {
    await assert.rejects(verifier(t).verifyIdToken(token(claims, corrupt)));
  });
}

test("Google fails closed when no audience is configured", async (t) => {
  await assert.rejects(verifier(t, {}).verifyIdToken(token()), /not configured/);
});

test("Google distinguishes third-party email from Workspace ownership", async (t) => {
  const provider = verifier(t);
  assert.equal((await provider.verifyIdToken(token({ email: "person@example.com" }))).emailAuthoritative, false);
  assert.equal((await provider.verifyIdToken(token({ email: "person@example.com", hd: "example.com" }))).emailAuthoritative, true);
});

test("Google rejects missing and non-string tokens without network calls", async (t) => {
  const provider = verifier(t);
  for (const input of [undefined, null, 42, {}, "", " ", "x".repeat(16385)]) {
    await assert.rejects(provider.verifyIdToken(input as string));
  }
});

const profile: OAuthProfile = {
  provider: "google", providerAccountId: "google-user", email: "person@gmail.com",
  emailVerified: true, emailAuthoritative: true,
};

function accountHarness(options: { linked?: boolean; suspended?: boolean; deleted?: boolean; race?: boolean } = {}) {
  const user = {
    id: "existing-web-user", email: profile.email, username: "person", displayName: "Person",
    avatarKey: "/avatar.png", bio: null, isVerified: false,
    isSuspended: !!options.suspended, deletedAt: options.deleted ? new Date() : null,
    roles: [{ role: { key: "USER" } }],
  };
  let linked = !!options.linked;
  let links = 0;
  let sessions = 0;
  const db = {
    oAuthAccount: {
      findUnique: async () => linked ? { user } : null,
      create: async () => {
        if (linked) throw Object.assign(new Error("Unique identity"), { code: "P2002" });
        linked = true;
        links += 1;
        if (options.race) throw Object.assign(new Error("Other request won"), { code: "P2002" });
        return {};
      },
    },
    user: { findUnique: async () => user, update: async () => user },
  };
  const service = new AuthService(
    { client: db } as any, {} as any, {} as any, {} as any,
    { verifyIdToken: async () => profile, exchangeCode: async () => profile } as any,
    {} as any, {} as any, {} as any, {} as any, {} as any, {} as any,
  );
  (service as any).issueTokens = async (id: string) => {
    sessions += 1;
    return { accessToken: `access-${id}`, refreshToken: "refresh", sessionId: `session-${sessions}` };
  };
  return { service, stats: () => ({ links, sessions }), user };
}

test("Native and web Google sign-in reuse the existing XHARE user", async () => {
  const h = accountHarness();
  const native = await h.service.oauthGoogleIdTokenLogin("fixture");
  const web = await h.service.oauthLogin("google", "fixture");
  assert.equal(native.user?.id, "existing-web-user");
  assert.equal(web.user?.id, native.user?.id);
  assert.deepEqual(h.stats(), { links: 1, sessions: 2 });
});

for (const linked of [false, true]) {
  for (const state of ["suspended", "deleted"] as const) {
    test(`Google rejects ${state} users (${linked ? "linked" : "email match"})`, async () => {
      const h = accountHarness({ linked, [state]: true });
      await assert.rejects(h.service.oauthGoogleIdTokenLogin("fixture"), /unavailable/);
      assert.deepEqual(h.stats(), { links: 0, sessions: 0 });
    });
  }
}

test("Concurrent identity-link race resolves to the same account", async () => {
  const h = accountHarness({ race: true });
  const results = await Promise.all([
    h.service.oauthGoogleIdTokenLogin("fixture"), h.service.oauthGoogleIdTokenLogin("fixture"),
  ]);
  assert.deepEqual(results.map((r) => r.user?.id), ["existing-web-user", "existing-web-user"]);
  assert.deepEqual(h.stats(), { links: 1, sessions: 2 });
});

test("A third-party Google email cannot silently take over a password account", async () => {
  const h = accountHarness();
  await assert.rejects(
    (h.service as any).completeOAuthProfileLogin({ ...profile, emailAuthoritative: false }),
    /existing account/,
  );
  assert.deepEqual(h.stats(), { links: 0, sessions: 0 });
});

function sessionHarness() {
  const user = { id: "web-user", username: "person", email: profile.email, displayName: "Person",
    deletedAt: null, isSuspended: false, roles: [{ role: { key: "USER" } }], avatarKey: null,
    bio: null, isVerified: false };
  const sessions = new Map<string, any>();
  const prisma: any = { client: {
    user: { findUnique: async () => user },
    oAuthAccount: { findUnique: async () => ({ user }) },
    session: {
      create: async ({ data }: any) => { sessions.set(data.id, { ...data, revokedAt: null }); return data; },
      findUnique: async ({ where }: any) => sessions.get(where.id),
      updateMany: async ({ where, data }: any) => {
        const row = sessions.get(where.id);
        if (!row || (where.revokedAt === null && row.revokedAt)) return { count: 0 };
        Object.assign(row, data); return { count: 1 };
      },
    },
  } };
  const jwt = new JwtService({ secret: "test-access-secret", signOptions: { expiresIn: "5m" } });
  const config = new ConfigService({ JWT_REFRESH_SECRET: "test-refresh-secret", JWT_REFRESH_TTL: "30d" });
  const service = new AuthService(prisma, jwt, config, {} as any,
    { verifyIdToken: async () => profile } as any, {} as any, {} as any,
    {} as any, {} as any, {} as any, {} as any);
  return { service, strategy: new JwtStrategy(jwt, prisma), jwt };
}

test("Google session supports revocation of both access and refresh tokens", async () => {
  const h = sessionHarness();
  const issued = await h.service.oauthGoogleIdTokenLogin("fixture");
  assert.equal((await h.strategy.validateAccessToken(issued.accessToken)).sessionId, issued.sessionId);
  await h.service.logout(issued.sessionId);
  await assert.rejects(h.strategy.validateAccessToken(issued.accessToken), /revoked/);
  await assert.rejects(h.service.refresh(issued.refreshToken));
});

test("Refresh rotates the session and cannot be replayed concurrently", async () => {
  const h = sessionHarness();
  const issued = await h.service.oauthGoogleIdTokenLogin("fixture");
  const results = await Promise.allSettled([h.service.refresh(issued.refreshToken), h.service.refresh(issued.refreshToken)]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  await assert.rejects(h.strategy.validateAccessToken(issued.accessToken));
  const result = results.find((r) => r.status === "fulfilled") as PromiseFulfilledResult<any>;
  assert.equal((await h.strategy.validateAccessToken(result.value.accessToken)).id, "web-user");
});

test("Existing website access tokens keep working during deployment", async () => {
  const h = sessionHarness();
  const legacy = await h.jwt.signAsync({ sub: "web-user", typ: "access" });
  assert.equal((await h.strategy.validateAccessToken(legacy)).id, "web-user");
});
