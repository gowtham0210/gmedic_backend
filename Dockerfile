# Production image of the Gmedic portal (Next.js + SQLite through Node's built-in node:sqlite).
# The database file and uploaded files live in /data, a volume, so they survive new images.
FROM node:24-slim

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY . .

# `next build` loads the data layer, which opens a database file. Give it a throwaway one,
# so nothing from the build ends up in the image. config/index.js needs a long SESSION_SECRET
# in production; this one exists only during the build.
RUN SESSION_SECRET=build-only-secret-not-used-at-runtime-0000 \
    DB_FILE=/tmp/build.sqlite \
    NODE_ENV=production \
    npx next build \
  && rm -f /tmp/build.sqlite* \
  && mkdir -p /data/uploads \
  && chown -R node:node /data

ENV NODE_ENV=production \
    PORT=3000 \
    DB_FILE=/data/gmedic.sqlite \
    UPLOAD_DIR=/data/uploads \
    NODE_OPTIONS=--disable-warning=ExperimentalWarning

USER node
VOLUME /data
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/login').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "node_modules/next/dist/bin/next", "start", "-p", "3000"]
