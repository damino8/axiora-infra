# syntax=docker/dockerfile:1

# ---------- Stage 1 : build ----------
FROM node:24-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# Valeurs publiques du frontend (pas des secrets serveur). Elles sont compilées
# dans le bundle Vite et fournies par Docker Compose au moment du build.
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_ANON_KEY
ARG VITE_PADDLE_ENVIRONMENT
ARG VITE_PADDLE_CLIENT_TOKEN
ENV VITE_SUPABASE_URL=${VITE_SUPABASE_URL} \
    VITE_SUPABASE_ANON_KEY=${VITE_SUPABASE_ANON_KEY} \
    VITE_PADDLE_ENVIRONMENT=${VITE_PADDLE_ENVIRONMENT} \
    VITE_PADDLE_CLIENT_TOKEN=${VITE_PADDLE_CLIENT_TOKEN}

RUN npm run build

# ---------- Stage 2 : runtime ----------
FROM nginxinc/nginx-unprivileged:stable-alpine AS runtime

# Corrige les CVE de l'image de base (paquets Alpine en retard)
USER root
RUN apk upgrade --no-cache
USER 101

COPY nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1