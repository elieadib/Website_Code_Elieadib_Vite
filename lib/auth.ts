/**
 * Authentication and session utilities for Elieadib's Media Portfolio.
 * Uses Web Crypto API so it works across Next.js Edge Middleware and Node.js Route Handlers.
 */

export const AUTH_COOKIE_NAME = "elieadib_auth_session";
export const AUTH_COOKIE_MAX_AGE = 30 * 24 * 60 * 60; // 30 days in seconds
export const DEFAULT_SITE_PASSWORD = "ElieRocks5x";

/**
 * Returns the configured password for the website.
 * Automatically cleans any surrounding quotes or whitespace from environment variables.
 */
export function getSitePassword(): string {
  let pwd = process.env.SITE_PASSWORD;
  if (!pwd || typeof pwd !== "string" || !pwd.trim()) {
    return DEFAULT_SITE_PASSWORD;
  }
  pwd = pwd.trim();
  // Strip surrounding quotes if present from Docker or .env formatting
  if (
    (pwd.startsWith('"') && pwd.endsWith('"')) ||
    (pwd.startsWith("'") && pwd.endsWith("'"))
  ) {
    pwd = pwd.slice(1, -1).trim();
  }
  return pwd || DEFAULT_SITE_PASSWORD;
}

export function isAuthConfigured(): boolean {
  const pwd = process.env.SITE_PASSWORD;
  return Boolean(pwd && typeof pwd === "string" && pwd.trim().length > 0);
}

/**
 * Sanitizes open-redirect URL parameter to prevent protocol-relative phishing (e.g. //evil.com).
 */
export function sanitizeRedirectPath(from: string | null | undefined): string {
  if (!from || typeof from !== "string") return "/";
  const trimmed = from.trim();
  if (
    trimmed.startsWith("/") &&
    !trimmed.startsWith("//") &&
    !trimmed.startsWith("/\\") &&
    !trimmed.includes("://")
  ) {
    return trimmed;
  }
  return "/";
}

function bufferToHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

/**
 * Constant-time string comparison to prevent timing attacks.
 */
export function timingSafeEqualStr(a: string, b: string): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const enc = new TextEncoder();
  const bufA = enc.encode(a);
  const bufB = enc.encode(b);
  if (bufA.length !== bufB.length) return false;
  let diff = 0;
  for (let i = 0; i < bufA.length; i++) {
    diff |= bufA[i] ^ bufB[i];
  }
  return diff === 0;
}

let cachedSessionKey = "";
let cachedSessionToken = "";

/**
 * Computes an HMAC-SHA256 session token using the Web Crypto API.
 * Caches the derived token in memory per (secretKey, password) pair to avoid
 * repeated CryptoKey imports on every media/thumbnail request in Edge Middleware.
 */
export async function generateSessionToken(password?: string): Promise<string> {
  const pwd = password ? password.trim() : getSitePassword();
  const secretKey = process.env.AUTH_SECRET || "elieadib_portfolio_hmac_secret_v2";
  const cacheKey = `${secretKey}:${pwd}`;

  if (cachedSessionKey === cacheKey && cachedSessionToken) {
    return cachedSessionToken;
  }

  const enc = new TextEncoder();

  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secretKey),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    enc.encode(`elieadib_session:${pwd}`)
  );

  const token = bufferToHex(signature);
  cachedSessionKey = cacheKey;
  cachedSessionToken = token;
  return token;
}

/**
 * Validates whether a provided session token matches the expected HMAC signature.
 */
export async function isValidSessionToken(token: string | null | undefined): Promise<boolean> {
  if (!token || typeof token !== "string" || token.length !== 64) {
    return false;
  }
  const expectedToken = await generateSessionToken();
  return timingSafeEqualStr(token, expectedToken);
}

/**
 * Validates candidate password against configured site password using timing-safe comparison.
 */
export function validatePassword(candidate: string | null | undefined): boolean {
  if (!candidate || typeof candidate !== "string") {
    return false;
  }
  const expected = getSitePassword();
  return timingSafeEqualStr(candidate.trim(), expected);
}

/**
 * Extracts a named cookie value from a raw HTTP Cookie header string.
 */
export function parseCookieValue(
  cookieHeader: string | null | undefined,
  name: string
): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      const raw = part.slice(idx + 1).trim();
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
  }
  return null;
}

/**
 * Extracts a Bearer token from an Authorization header if present.
 */
export function extractBearerToken(authHeader: string | null | undefined): string | null {
  if (!authHeader || typeof authHeader !== "string") return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

/**
 * Validates whether a candidate token matches either the HMAC session token
 * or an explicitly configured API_TOKEN (for mobile/external API clients).
 */
export async function isValidApiOrSessionToken(
  token: string | null | undefined
): Promise<boolean> {
  if (!token || typeof token !== "string") return false;
  if (await isValidSessionToken(token)) return true;

  const configuredApiToken = process.env.API_TOKEN?.trim();
  if (configuredApiToken && configuredApiToken.length >= 16) {
    return timingSafeEqualStr(token, configuredApiToken);
  }
  return false;
}

/**
 * Checks whether a standard Web Request is authenticated via either:
 * 1) HttpOnly session cookie (elieadib_auth_session), or
 * 2) Authorization: Bearer <sessionToken | API_TOKEN> header.
 */
export async function isRequestAuthenticated(req: Request): Promise<boolean> {
  const cookieToken = parseCookieValue(req.headers.get("cookie"), AUTH_COOKIE_NAME);
  if (cookieToken && (await isValidSessionToken(cookieToken))) {
    return true;
  }

  const bearerToken = extractBearerToken(req.headers.get("authorization"));
  if (bearerToken && (await isValidApiOrSessionToken(bearerToken))) {
    return true;
  }

  return false;
}
