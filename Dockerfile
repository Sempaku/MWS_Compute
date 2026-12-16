# --- Этап сборки ---
# Образ Node.js: npm ci ставит зависимости строго по package-lock.json
FROM node:22-alpine AS build-stage
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
# vite build складывает готовую статику в /app/dist
RUN npm run build

# --- Этап запуска ---
# В финальный образ попадает только собранная статика + nginx
FROM nginx:stable-alpine AS production-stage
COPY nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build-stage /app/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
