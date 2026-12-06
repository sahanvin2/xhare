import { createHmac, randomBytes, timingSafeEqual } from "crypto";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/**
 * Minimal dependency-free RFC 6238 TOTP (HMAC-SHA1, 30s window, 6 digits) used
 * for the 2FA setup/verify flow. Implemented with Node's crypto so the API
 * does not need an external OTP library.
 */

/** Generate a random base32 secret of the given byte length. */
export function generateTotpSecret(byteLength = 20): string {
  const bytes = randomBytes(byteLength);
  let out = "";
  let buffer = 0;
  let bitsLeft = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bitsLeft += 8;
    while (bitsLeft >= 5) {
      out += BASE32_ALPHABET[(buffer >> (bitsLeft - 5)) & 0x1f];
      bitsLeft -= 5;
    }
  }
  if (bitsLeft > 0) {
    out += BASE32_ALPHABET[(buffer << (5 - bitsLeft)) & 0x1f];
  }
  return out;
}

/** Decode a base32 (RFC 4648) secret into bytes. */
function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/=+$/, "").replace(/\s+/g, "");
  const bits = clean
    .split("")
    .map((c) => {
      const idx = BASE32_ALPHABET.indexOf(c);
      if (idx < 0) throw new Error("Invalid base32 secret.");
      return idx;
    });
  const bytes: number[] = [];
  let buffer = 0;
  let bitsLeft = 0;
  for (const value of bits) {
    buffer = (buffer << 5) | value;
    bitsLeft += 5;
    if (bitsLeft >= 8) {
      bytes.push((buffer >> (bitsLeft - 8)) & 0xff);
      bitsLeft -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** Compute the current TOTP code for a base32 secret. */
export function totp(secret: string, stepSeconds = 30, digits = 6, at = Date.now()): string {
  const key = base32Decode(secret);
  const counter = Math.floor(at / 1000 / stepSeconds);
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(BigInt(counter));

  const hmac = createHmac("sha1", key).update(counterBuffer).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const binary =
    ((hmac[offset]! & 0x7f) << 24) |
    ((hmac[offset + 1]! & 0xff) << 16) |
    ((hmac[offset + 2]! & 0xff) << 8) |
    (hmac[offset + 3]! & 0xff);

  const modulus = 10 ** digits;
  return String(binary % modulus).padStart(digits, "0");
}

/** Verify a code against a base32 secret in constant time, allowing one step of clock drift. */
export function totpVerify(secret: string, code: string): boolean {
  const clean = String(code || "").trim();
  if (!/^\d{6}$/.test(clean) || !secret) return false;
  const now = Date.now();
  const actualBuf = Buffer.from(clean, "utf8");
  try {
    for (const drift of [-30_000, 0, 30_000]) {
      const expected = totp(secret, 30, 6, now + drift);
      const expectedBuf = Buffer.from(expected, "utf8");
      if (actualBuf.length === expectedBuf.length && timingSafeEqual(actualBuf, expectedBuf)) {
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}