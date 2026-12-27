FROM node:26-bookworm-slim
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
WORKDIR /opt/studio
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npx playwright install --with-deps chromium && \
    apt-get update && apt-get install -y --no-install-recommends ffmpeg python3 && \
    rm -rf /var/lib/apt/lists/* && npm cache clean --force
COPY scripts ./scripts
COPY studio ./studio
COPY examples ./examples
COPY LICENSE ./
COPY licenses ./licenses
COPY docs/portable.md docs/studio-scenes.md ./docs/
COPY .agents/skills ./.agents/skills
USER node
CMD ["node", "scripts/headless.mjs", "--help"]
