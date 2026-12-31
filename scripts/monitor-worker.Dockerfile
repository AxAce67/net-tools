FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY tsconfig.json ./
COPY src/lib ./src/lib
COPY scripts/monitor-worker.ts ./scripts/
ENV NODE_ENV=production
USER node
CMD ["node","--import","tsx","scripts/monitor-worker.ts"]
