#!/usr/bin/env bash
# Test the built site in a real browser. Needs agent-browser: npm install -g agent-browser
cd "$(dirname "$0")/.." || exit 1
port=${PORT:-4179}
site=${SITE:-http://localhost:$port/}
out=$(mktemp -d)
if [ -z "$SITE" ]; then
  pnpm exec vite preview --port "$port" --strictPort > "$out/server" 2>&1 &
  server=$!
  # The sharing server, with an empty store that is thrown away afterwards.
  (cd worker && exec pnpm exec wrangler dev --port 8787 --var SITE:http://localhost --persist-to "$out.store" < /dev/null) > "$out.api" 2>&1 &
  api=$!
  for _ in {1..75}; do curl -s -o /dev/null "$site" && curl -s -o /dev/null http://localhost:8787/ && break; sleep 0.2; done
fi
trap '[ -n "$server" ] && kill "$server" "$api" 2>/dev/null; rm -rf "$out" "$out.store" "$out.api"' EXIT

ab() { timeout 90 agent-browser "$@"; }
# page <name> <width> <height> <script> [what to run before loading the page again] [address ending]
page() {
  local began=$SECONDS
  export AGENT_BROWSER_SESSION="loom-$1-$$"
  ab --args "--autoplay-policy=no-user-gesture-required${BROWSER_ARGS:+,$BROWSER_ARGS}" open "$site$6" > /dev/null 2>&1
  ab set viewport "$2" "$3" > /dev/null
  # Come back as someone who has been here before, so that the tour does not start.
  ab eval "localStorage.setItem('loom-new', ''); $5" > /dev/null; ab reload > /dev/null
  # The label shows the cloth's name once the page's script is running.
  ab eval '(async () => { for (let i = 0; i < 100 && !/^Low sun/.test(document.getElementById("hint")?.textContent); i++) await new Promise((r) => setTimeout(r, 200)); return document.getElementById("hint")?.textContent })()' > "$out/$1.ready" 2>&1
  grep -q 'Low sun' "$out/$1.ready" || { echo "FAIL the page did not start: $(cat "$out/$1.ready")" > "$out/$1"; ab close > /dev/null 2>&1; return; }
  # One call may last only 30 seconds, so start the script, then keep asking for its answer.
  ab eval "window.answer = ''; var job =
$(cat "test/$4")
; job.then((r) => (window.answer = r), (e) => (window.answer = 'FAIL ' + e)); 0" > /dev/null
  local answer='""'
  for _ in {1..90}; do
    answer=$(ab eval 'window.answer')
    [ "$answer" != '""' ] && break
    sleep 1
  done
  { sed 's/\\n/\n/g; s/^"//; s/"$//' <<< "$answer"
    ab errors | sed 's/^/FAIL page error: /'; } > "$out/$1" 2>&1
  ab close > /dev/null 2>&1
  echo "$((SECONDS - began)) s" > "$out/$1.time"
}

old='localStorage.setItem("loom-take",JSON.stringify({ev:[[100,0,"harp",3,0.5,0],[200,0,"box",5,0.5,0],[300,0,"drums",0,0.6,0],[400,1,0,0.5,1],[500,2,0,0.5,0.5,2],[900,3,30],[1000,0,"flute",7,0.7,0],[1100,0,"choir",4,0.4,0],[1200,0,"hum",0,0.9,0]],ms:1700,seed:19,log:[[0,40,30,1]],n:200,m:140}))'
jobs=()
if [ -z "$SITE" ]; then { node test/cloths.mjs || echo "FAIL it stopped with an error"; } > "$out/cloths" 2>&1 & jobs+=($!); fi
# Four browsers at a time. Any more, and the timings suffer.
{ page recorder 1000 700 recorder.js; page old-take 390 844 old-take.js "$old"; page instruments 800 600 instruments.js; } & jobs+=($!)
{ page tools 1000 700 tools.js; page tour 1000 760 tour.js; } & jobs+=($!)
{ page wind 800 600 wind.js; page still 800 600 wind.js "" "?still"; page keep 700 500 keep.js; } & jobs+=($!)
{ page together 600 400 together.js; page share 800 600 share.js; [ -n "$SITE" ] || { node test/server.mjs || echo "FAIL it stopped with an error"; } > "$out/server-api" 2>&1; } & jobs+=($!)
wait "${jobs[@]}"
[ -n "$SITE" ] || parts="cloths server-api"
parts="$parts recorder old-take instruments tools wind still keep share together tour"
failed=0
for part in $parts; do
  echo "== $part $(cat "$out/$part.time" 2>/dev/null)"
  cat "$out/$part"
  grep -q '^PASS' "$out/$part" && ! grep -q '^FAIL' "$out/$part" || failed=1
done
exit $failed
