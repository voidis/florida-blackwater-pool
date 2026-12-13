#!/usr/bin/env sh
# Start the pool and open it in the browser.
set -e
cd "$(dirname "$0")"

if command -v bun >/dev/null 2>&1; then
  RUN=bun
elif command -v npm >/dev/null 2>&1; then
  RUN=npm
else
  echo "This scene needs Bun or Node."
  echo "  Bun:  https://bun.sh"
  echo "  Node: https://nodejs.org"
  echo "Or open the live scene: https://voidis.github.io/florida-blackwater-pool/"
  exit 1
fi

[ -d node_modules ] || $RUN install

open_url() {
  if command -v open >/dev/null 2>&1; then
    open "$1"
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$1"
  fi
}

if [ "$NO_OPEN" != "1" ]; then
  (
    i=0
    while [ $i -lt 120 ]; do
      if curl -fsS -o /dev/null http://127.0.0.1:5173/ 2>/dev/null; then
        open_url http://127.0.0.1:5173/
        break
      fi
      i=$((i + 1))
      sleep 0.5
    done
  ) &
fi

exec $RUN run dev
