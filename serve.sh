#!/bin/zsh
# Serve Handbell Hero on http://localhost:8000 (the microphone requires localhost or https).
cd "${0:A:h}"
PORT=${1:-8000}
echo "Open http://localhost:$PORT  (Ctrl-C to stop)"
( sleep 1; open "http://localhost:$PORT" ) &
exec python3 -m http.server "$PORT" --bind 127.0.0.1
