# Base images are pinned by digest; Dependabot proposes updates.

# Stage 1: run the unit tests; the image only builds if they pass.
FROM node:24-alpine@sha256:c20202e30389495313c0525dea9595a486ff2b09dda6bdf40bf95706e2498a54 AS test
WORKDIR /app
COPY package.json index.html nginx.conf ./
COPY src ./src
COPY test ./test
RUN npm test

# Stage 2: static site on stock nginx, running as the non-root `nginx` user.
# No build step: the browser loads the ES modules directly.
FROM nginx:stable-alpine-slim@sha256:e9eaa7298465eab06d618c51556fdcf3fb5061f9ff40bd28ee898fbd7ee7f900
# Apply Alpine security fixes released since the pinned base was built, to
# every package except nginx itself: Alpine's own nginx package would replace
# nginx.org's build and its config layout.
# Non-root: drop the `user` directive (only root can switch users), keep the
# pid file and temp files where the nginx user can write, and own the cache.
# Docker lets unprivileged processes bind port 80 inside the container.
RUN apk upgrade --no-cache $(apk info -q | grep -vx nginx) \
 && sed -i -e '/^user /d' -e 's#^pid .*#pid /tmp/nginx.pid;#' /etc/nginx/nginx.conf \
 && chown -R nginx:nginx /var/cache/nginx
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
USER nginx
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1/healthz >/dev/null || exit 1
