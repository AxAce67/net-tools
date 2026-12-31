FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY tsconfig.json ./
COPY src/lib ./src/lib
COPY scripts/monitor-standby.ts ./scripts/
ENV NODE_ENV=production
RUN apk add --no-cache iputils && mkdir /state && chown node:node /state
USER node
CMD ["node","--import","tsx","scripts/monitor-standby.ts"]
