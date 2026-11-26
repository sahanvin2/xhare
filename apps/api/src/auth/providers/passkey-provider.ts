import { Injectable } from "@nestjs/common";

/** Result of a WebAuthn registration/authentication ceremony. */
export interface PasskeyResult {
  credentialId: string;
  publicKey: string;
  counter: number;
}

/**
 * Passkey (WebAuthn) provider abstraction. The real implementation verifies
 * attestation/assertion objects against the relying-party origin; the mock is
 * a no-op that returns a placeholder credential so the API surface is complete.
 */
export interface PasskeyProvider {
  register(userId: string, challenge: unknown): Promise<PasskeyResult>;
  verify(userId: string, credentialId: string, assertion: unknown): Promise<boolean>;
}

/**
 * Mock passkey provider. Does not perform cryptographic verification — it only
 * returns placeholder values to keep the auth flow stubbed until a FIDO2
 * server library is integrated.
 */
@Injectable()
export class MockPasskeyProvider implements PasskeyProvider {
  async register(userId: string): Promise<PasskeyResult> {
    return {
      credentialId: `passkey-${userId}-${Date.now()}`,
      publicKey: "mock-public-key",
      counter: 0,
    };
  }

  async verify(): Promise<boolean> {
    return true;
  }
}