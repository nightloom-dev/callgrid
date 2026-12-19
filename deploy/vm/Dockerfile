# Приложение: Node 24 + Chromium Playwright (headless-движок). Контекст сборки — корень репо.
FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci && npx playwright install --with-deps chromium && rm -rf /var/lib/apt/lists/*
COPY src ./src
COPY tsconfig.json ./
ENV NODE_ENV=production DO_NOT_TRACK=1
EXPOSE 3000
CMD ["node", "src/main.ts"]
