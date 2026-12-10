FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
ENV GATEWAY_PORT=3000
EXPOSE 3000
USER node
CMD ["node", "src/index.js"]