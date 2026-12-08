# ==============================================================================
# Stage 1: Build Vite React 19 Client + esbuild Hono Server
# ==============================================================================
FROM node:20-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# ==============================================================================
# Stage 2: Lean Production Runner (Node 20 + Hono + FFmpeg + Sharp)
# ==============================================================================
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3003
ENV HOSTNAME=0.0.0.0

# Install ffmpeg (video thumbnails) and wget (Docker healthcheck)
RUN apk add --no-cache ffmpeg wget

# Install production dependencies only (includes sharp, hono, @google/genai, @vladmandic/face-api)
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy compiled frontend & backend bundles
COPY --from=builder /app/dist ./dist

# Copy runtime config, scripts, and brand logo assets
COPY --from=builder /app/config ./config
COPY --from=builder /app/scripts ./scripts
COPY --from=builder /app/public/Elie_Logo_Avatar ./public/Elie_Logo_Avatar

# Ensure mount target directories exist
RUN mkdir -p /app/public/assets /app/public/Photo_Thumbs /app/public/Video_Thumbs /app/public/audio /app/public/data

EXPOSE 3003

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://127.0.0.1:${PORT}/api/auth/status || exit 1

CMD ["node", "dist/server/index.mjs"]
