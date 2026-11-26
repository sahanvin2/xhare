/** DI tokens for the swappable third-party providers used by the auth module. */
export const EMAIL_PROVIDER = "EMAIL_PROVIDER";
export const SMS_PROVIDER = "SMS_PROVIDER";
export const PASSKEY_PROVIDER = "PASSKEY_PROVIDER";

/** Cookie names set on the client. */
export const ACCESS_TOKEN_COOKIE = "access_token";
export const REFRESH_TOKEN_COOKIE = "refresh_token";

/** Minimum age (years) allowed to register. */
export const MIN_AGE_YEARS = 13;
/** Age at which accounts are classified as TEEN (13-17). */
export const TEEN_MAX_AGE_YEARS = 17;