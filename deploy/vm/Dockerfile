# App: Node 24 + Playwright Chromium (headless engine). Build context is the repo root.
FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci && npx playwright install --with-deps chromium && rm -rf /var/lib/apt/lists/*
COPY src ./src
COPY tsconfig.json ./
COPY scripts/build.mjs ./scripts/
RUN node scripts/build.mjs # dist/engine.js for headless Chromium (ADR-0003)
ENV NODE_ENV=production DO_NOT_TRACK=1
EXPOSE 3000
CMD ["node", "src/main.ts"]
