FROM node:24-alpine
RUN apk upgrade --no-cache
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev && npm cache clean --force
COPY api.js worker.js ./
USER node
EXPOSE 4000
CMD ["node", "api.js"]
