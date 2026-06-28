# Bun runs TypeScript directly — no build step. Multi-stage just to keep the
# runtime image free of the build cache.
FROM oven/bun:1.3.14-slim AS deps
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

FROM oven/bun:1.3.14-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
# Source + migrations (drizzle/) + SDL files. Secrets come from the
# environment at runtime, never baked into the image (see .dockerignore).
COPY . .
EXPOSE 4000
CMD ["bun", "index.ts"]
