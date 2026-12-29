#!/bin/sh
# Attacks the running system and checks that every attack fails.
set -u
cd "$(dirname "$0")"
url=${1:-http://localhost:8120}
bad=0
check() { # what, expected, got
  if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FAIL  $1: expected '$2', got '$3'"; bad=1; fi
}
code() { curl -s -o /dev/null -m 10 -w '%{http_code}' "$@"; }
header() { curl -sI "$1" | tr -d '\r' | grep -ic "^$2:"; }
inside() { service=$1; shift; docker compose exec -T "$service" "$@" >/dev/null 2>&1 && echo yes || echo no; }

asset=$(curl -s "$url/" | grep -oE '[^"]+\.js' | grep -v theme | head -1)
for path in / "/${asset#/}"; do
  for name in Content-Security-Policy X-Content-Type-Options Permissions-Policy; do check "$name on $path" 1 "$(header "$url$path" $name)"; done
done
check "a body of 1 MB" 413 "$(head -c 1000000 /dev/zero | code -X POST --data-binary @- "$url/api/departments")"
for s in planner site; do
  check "$s does not run as root" no "$(inside $s sh -c '[ "$(id -u)" = 0 ]')"
  check "$s cannot change its files" no "$(inside $s sh -c 'touch /usr/local/bin/x || touch /etc/x')"
done
check "planner cannot reach the internet" no "$(inside planner python -c "import urllib.request as r; r.urlopen('https://example.com', timeout=3)")"
check "a department that was guessed" 404 "$(code "$url/api/departments/aaaaaaaaaaaa")"
id=$(curl -s -X POST "$url/api/departments" | grep -oE '"id":"[^"]+"' | head -1 | cut -d'"' -f4)
send() { code -X POST -H 'Content-Type: application/json' -d "$2" "$url/api/departments/$1"; }
send "$id/edit" '{"version":1,"change":{"kind":"publish"}}' >/dev/null
key=$(curl -s -X POST -H 'Content-Type: application/json' -d '{}' "$url/api/departments/$id/view" | cut -d'"' -f4)
check "the staff can look" 200 "$(code "$url/api/views/$key")"
check "the staff cannot edit" 404 "$(send "$key/edit" '{"version":2,"change":{"kind":"clear"}}')"
check "the staff do not learn the link of the head" 0 "$(curl -s "$url/api/views/$key" | grep -cF -- "$id")"
check "the staff do not learn who is ill" 0 "$(curl -s "$url/api/views/$key" | grep -cE '"(ill|vacation)"')"
exit $bad
