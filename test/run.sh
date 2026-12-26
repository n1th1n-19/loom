#!/usr/bin/env bash
# Test the built site in a real browser. Needs agent-browser: npm install -g agent-browser
cd "$(dirname "$0")/.." || exit 1
port=${PORT:-4179}
site=${SITE:-http://localhost:$port/}
out=$(mktemp -d)
if [ -z "$SITE" ]; then
  pnpm exec vite preview --port "$port" --strictPort > "$out/server" 2>&1 &
  server=$!
  for _ in {1..25}; do curl -s -o /dev/null "$site" && break; sleep 0.2; done
fi
trap '[ -n "$server" ] && kill "$server" 2>/dev/null; rm -rf "$out"' EXIT

ab() { timeout 90 agent-browser "$@"; }
# page <name> <width> <height> <script> [what to run before loading the page again]
page() {
  export AGENT_BROWSER_SESSION="loom-$1-$$"
  ab --args "--autoplay-policy=no-user-gesture-required" open "$site" > /dev/null 2>&1
  ab set viewport "$2" "$3" > /dev/null
  if [ -n "$5" ]; then ab eval "$5" > /dev/null; ab reload > /dev/null; fi
  { ab eval "$(cat "test/$4")" | sed 's/\\n/\n/g; s/^"//; s/"$//'
    ab errors | sed 's/^/FAIL page error: /'; } > "$out/$1" 2>&1
  ab close > /dev/null 2>&1
}

old='localStorage.setItem("loom-take",JSON.stringify({ev:[[100,0,"harp",3,0.5,0],[200,0,"box",5,0.5,0],[300,0,"drums",0,0.6,0],[400,1,0,0.5,1],[500,2,0,0.5,0.5,2],[900,3,30],[1000,0,"flute",7,0.7,0],[1100,0,"choir",4,0.4,0],[1200,0,"hum",0,0.9,0]],ms:1700,seed:19,log:[[0,40,30,1]],n:200,m:140}))'
jobs=()
if [ -z "$SITE" ]; then node test/cloths.mjs > "$out/cloths" 2>&1 & jobs+=($!); fi
page recorder 1000 700 recorder.js & jobs+=($!)
page old-take 390 844 old-take.js "$old" & jobs+=($!)
page instruments 800 600 instruments.js & jobs+=($!)
wait "${jobs[@]}"
for part in cloths recorder old-take instruments; do [ -s "$out/$part" ] && { echo "== $part"; cat "$out/$part"; }; done
! grep -q '^FAIL' "$out"/{recorder,old-take,instruments} "$out/cloths" 2>/dev/null
