# ── Build stage ──────────────────────────────────────────────────────────────
FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .

# Empty = same origin (/api is proxied by nginx to the backend container).
ARG VITE_API_URL=
ENV VITE_API_URL=$VITE_API_URL

RUN npm run build

# ── Runtime stage: static SPA + /api proxy ───────────────────────────────────
FROM nginx:1.28.3-alpine

# The official image renders /etc/nginx/templates/*.template with envsubst at start-up
# (only variables defined here or in compose are substituted; nginx $vars stay as-is).
# Defaults = local docker demo. Production overrides them in docker-compose.prod.yml.
ENV FILES_ORIGIN=http://localhost:4000 \
    REAL_IP_FROM=127.0.0.1/32

RUN rm -f /etc/nginx/conf.d/default.conf
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY nginx/security-headers.inc.template /etc/nginx/templates/security-headers.inc.template
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1

CMD ["nginx", "-g", "daemon off;"]
