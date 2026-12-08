import fs from "fs";
import path from "path";
import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { isRequestAuthenticated } from "@/lib/auth";
import authRoutes from "./routes/auth";
import assetsRoutes from "./routes/assets";
import searchRoutes from "./routes/search";
import facesRoutes from "./routes/faces";
import staticMediaRoutes from "./routes/static-media";

const app = new Hono();

const CLIENT_DIST_DIR = path.resolve(process.cwd(), "dist", "client");
const PUBLIC_PREFIXES = [
  "/api/auth/login",
  "/api/auth/logout",
  "/api/auth/status",
  "/Elie_Logo_Avatar/",
  "/_app/",
];
const PUBLIC_EXACT = new Set(["/favicon.ico", "/robots.txt"]);

const STATIC_MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
};

// 1. Global security headers
app.use("*", async (c, next) => {
  await next();
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
  c.header("X-Frame-Options", "SAMEORIGIN");
});

// 2. Global Authentication Gate (Cookie + Bearer token)
app.use("*", async (c, next) => {
  const pathname = c.req.path;

  if (
    PUBLIC_EXACT.has(pathname) ||
    PUBLIC_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix))
  ) {
    return next();
  }

  const isAuthenticated = await isRequestAuthenticated(c.req.raw);

  // If already logged in and visiting /login, redirect to /
  if (pathname === "/login") {
    if (isAuthenticated) {
      return c.redirect("/", 302);
    }
    return next();
  }

  if (!isAuthenticated) {
    const isApiOrMedia =
      pathname.startsWith("/api/") ||
      pathname.startsWith("/assets/") ||
      pathname.startsWith("/Photo_Thumbs/") ||
      pathname.startsWith("/Video_Thumbs/") ||
      pathname.startsWith("/audio/");

    if (isApiOrMedia) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const from = pathname !== "/" ? `?from=${encodeURIComponent(pathname)}` : "";
    return c.redirect(`/login${from}`, 302);
  }

  return next();
});

// 3. API Routes
app.route("/api/auth", authRoutes);
app.route("/api", assetsRoutes);
app.route("/api/search", searchRoutes);
app.route("/api/faces", facesRoutes);

// 4. Media & Thumbnail Streaming Routes
app.route("/", staticMediaRoutes);

// 5. Production Static Vite Frontend + SPA Fallback
app.get("*", async (c) => {
  if (!fs.existsSync(CLIENT_DIST_DIR)) {
    return c.text(
      "Frontend bundle not built yet. Run `npm run build` or access the Vite dev server on :5173.",
      503
    );
  }

  const reqPath = c.req.path;
  // Never fall back to index.html for unknown API or media routes
  if (
    reqPath.startsWith("/api/") ||
    reqPath.startsWith("/assets/") ||
    reqPath.startsWith("/Photo_Thumbs/") ||
    reqPath.startsWith("/Video_Thumbs/") ||
    reqPath.startsWith("/audio/")
  ) {
    return c.text("Not Found", 404);
  }

  // Try serving an exact static asset from dist/client (e.g. /_app/*, /favicon.ico)
  const relPath = reqPath.replace(/^\/+/, "");
  if (relPath) {
    const candidate = path.resolve(CLIENT_DIST_DIR, relPath);
    if (
      candidate.startsWith(CLIENT_DIST_DIR + path.sep) &&
      fs.existsSync(candidate) &&
      fs.statSync(candidate).isFile()
    ) {
      const ext = path.extname(candidate).toLowerCase();
      const contentType = STATIC_MIME[ext] || "application/octet-stream";
      const isHashedBundle = reqPath.startsWith("/_app/");
      const buffer = await fs.promises.readFile(candidate);
      return new Response(new Uint8Array(buffer), {
        status: 200,
        headers: {
          "Content-Type": contentType,
          "Cache-Control": isHashedBundle
            ? "public, max-age=31536000, immutable"
            : "public, max-age=3600",
        },
      });
    }
  }

  // SPA fallback: serve dist/client/index.html
  const indexPath = path.join(CLIENT_DIST_DIR, "index.html");
  if (!fs.existsSync(indexPath)) {
    return c.text("Frontend index.html missing.", 503);
  }

  const html = await fs.promises.readFile(indexPath, "utf-8");
  return c.html(html, 200, {
    "Cache-Control": "no-cache, no-store, must-revalidate",
  });
});

const PORT = Number(process.env.PORT || 3003);
const HOSTNAME = process.env.HOSTNAME || "0.0.0.0";

serve(
  {
    fetch: app.fetch,
    port: PORT,
    hostname: HOSTNAME,
  },
  (info) => {
    console.log(
      `[Website_Code_Elieadib_Vite] Hono server listening on http://${info.address}:${info.port}`
    );
  }
);
