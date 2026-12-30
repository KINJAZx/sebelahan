FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8787
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server server
COPY shared shared
COPY web web
RUN mkdir -p data && chown node:node data
USER node
VOLUME /app/data
EXPOSE 8787
CMD ["node", "server/index.js"]
