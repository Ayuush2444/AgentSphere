FROM node:24-bookworm-slim
WORKDIR /app
ENV SCARF_ANALYTICS=false
COPY package*.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY migrations ./migrations
EXPOSE 4000
CMD ["node","src/server.ts"]
