import { Hono } from "hono";
import { setCookie, deleteCookie } from "hono/cookie";
import {
  AUTH_COOKIE_NAME,
  AUTH_COOKIE_MAX_AGE,
  validatePassword,
  generateSessionToken,
  isAuthConfigured,
  isRequestAuthenticated,
} from "@/lib/auth";

const authRoutes = new Hono();

// Simple in-memory rate limiter for brute-force protection
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
const MAX_ATTEMPTS = 8;
const WINDOW_MS = 15 * 60 * 1000; // 15 minutes

function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  return req.headers.get("x-real-ip") || "unknown";
}

function isHttpsRequest(req: Request): boolean {
  const forwardedProto = req.headers.get("x-forwarded-proto");
  if (forwardedProto) {
    return forwardedProto.split(",")[0].trim().toLowerCase() === "https";
  }
  try {
    return new URL(req.url).protocol === "https:";
  } catch {
    return false;
  }
}

authRoutes.post("/login", async (c) => {
  try {
    const ip = getClientIp(c.req.raw);
    const now = Date.now();

    const record = loginAttempts.get(ip);
    if (record) {
      if (now < record.resetAt) {
        if (record.count >= MAX_ATTEMPTS) {
          const minutesLeft = Math.ceil((record.resetAt - now) / 60000);
          return c.json(
            { error: `Too many login attempts. Please try again in ${minutesLeft} minutes.` },
            429
          );
        }
      } else {
        loginAttempts.delete(ip);
      }
    }

    const body = await c.req.json().catch(() => null);
    const password = body?.password;

    if (typeof password !== "string" || !password.trim()) {
      return c.json({ error: "Please enter a password." }, 400);
    }

    if (!validatePassword(password)) {
      const current = loginAttempts.get(ip) || { count: 0, resetAt: now + WINDOW_MS };
      current.count += 1;
      loginAttempts.set(ip, current);
      return c.json({ error: "Incorrect password. Please try again." }, 401);
    }

    // Success: reset rate limiter and issue HMAC session token
    loginAttempts.delete(ip);
    const sessionToken = await generateSessionToken();
    const isSecure = isHttpsRequest(c.req.raw);

    setCookie(c, AUTH_COOKIE_NAME, sessionToken, {
      httpOnly: true,
      secure: isSecure,
      sameSite: "Lax",
      path: "/",
      maxAge: AUTH_COOKIE_MAX_AGE,
    });

    // Optional Bearer token opt-in for future mobile / external API clients
    if (body?.includeToken === true) {
      return c.json({ success: true, token: sessionToken });
    }

    return c.json({ success: true });
  } catch (err) {
    console.error("[api/auth/login] Error:", err);
    return c.json({ error: "An error occurred while logging in." }, 500);
  }
});

authRoutes.post("/logout", (c) => {
  const isSecure = isHttpsRequest(c.req.raw);
  deleteCookie(c, AUTH_COOKIE_NAME, {
    path: "/",
    httpOnly: true,
    secure: isSecure,
    sameSite: "Lax",
  });
  return c.json({ success: true });
});

authRoutes.get("/status", async (c) => {
  const configured = isAuthConfigured();
  const authenticated = await isRequestAuthenticated(c.req.raw);
  return c.json({ authenticated, configured });
});

export default authRoutes;
