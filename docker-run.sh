#!/bin/zsh
# Build the container (tests run during the build) and serve it on http://localhost:8080.
set -e
cd "${0:A:h}"
PORT=${1:-8080}
docker build -t handbellhero:latest .
docker rm -f handbellhero >/dev/null 2>&1 || true
docker run -d --name handbellhero -p "127.0.0.1:$PORT:80" handbellhero:latest
echo "Running at http://localhost:$PORT  (stop with: docker rm -f handbellhero)"
