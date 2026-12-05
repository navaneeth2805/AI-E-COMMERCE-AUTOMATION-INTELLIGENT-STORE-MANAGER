FROM node:24-bookworm-slim
WORKDIR /app
COPY --chown=node:node dist ./dist
COPY --chown=node:node server ./server
COPY --chown=node:node db ./db
COPY --chown=node:node scripts ./scripts
COPY --chown=node:node package.json ./
RUN mkdir data && chown node:node data
USER node
ENV HOST=0.0.0.0 PORT=4173
EXPOSE 4173
CMD ["node","server/main.ts"]
