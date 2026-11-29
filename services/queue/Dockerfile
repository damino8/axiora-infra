FROM node:24-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY api.js worker.js ./
USER node
EXPOSE 4000
CMD ["node", "api.js"]
