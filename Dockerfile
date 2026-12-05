# Stage 1: run the unit tests; the image only builds if they pass.
FROM node:22-alpine AS test
WORKDIR /app
COPY package.json ./
COPY src ./src
COPY test ./test
RUN npm test

# Stage 2: static site on nginx. No build step: the browser loads the ES modules directly.
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html /usr/share/nginx/html/
COPY assets /usr/share/nginx/html/assets
COPY --from=test /app/src /usr/share/nginx/html/src
# Content-versioned asset paths: src/ and assets/ move under v/<hash>/ and
# index.html points there. A CDN or browser cache can only ever hold a file
# under the hash of the code it belongs to, so a deploy never pairs fresh HTML
# with stale JS (Cloudflare rewrites no-cache on .js/.css to a 4h max-age).
# All imports are relative, so the module graph follows the directory.
RUN set -eu; cd /usr/share/nginx/html; \
    h=$(find src assets -type f | sort | xargs sha256sum | sha256sum | cut -c1-12); \
    mkdir -p "v/$h"; mv src assets "v/$h/"; \
    sed -i "s#\(href\|src\)=\"src/#\1=\"v/$h/src/#g" index.html; \
    grep -q "src=\"v/$h/src/main.js\"" index.html; \
    ! grep -Eq '(href|src)="(src|assets)/' index.html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1/healthz >/dev/null || exit 1
