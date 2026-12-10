FROM node:22-alpine

WORKDIR /app

# Copy package files first for better layer caching
COPY package*.json ./
RUN npm install --production

# Copy source
COPY . .

# Default port (override at runtime with -e PORT=xxxx; compose reads the same .env).
# EXPOSE is build-time metadata only — the actual published port comes from -p / ports.
ENV PORT=3117
EXPOSE 3117

# The app default is 127.0.0.1 so a bare `npm start` stays local-only. In a container
# that address is the container itself, which the published port cannot reach, so the
# image binds all interfaces and leaves the exposure decision to -p / compose ports.
ENV HOST=0.0.0.0

# Health check — the script expands the same PORT the app listens on, so changing
# PORT does not leave a healthy container flagged as unhealthy (F25).
HEALTHCHECK --interval=60s --timeout=10s --retries=3 \
  CMD sh /app/scripts/healthcheck.sh

CMD ["node", "server.mjs"]
