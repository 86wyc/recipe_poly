#!/usr/bin/env bash
set -euo pipefail
API_BASE="${1:-http://127.0.0.1:3000}"
echo "== Health =="
curl -fsS "$API_BASE/api" | head -c 200; echo
echo "== Recipe count =="
DB_URL="$(grep '^DATABASE_URL=' .env | cut -d= -f2- | tr -d '"')"
psql "$DB_URL" -tAc "SELECT count(*) FROM recipes;" | xargs echo "recipes:"
echo "== Recommendation latency (3 runs) =="
for i in 1 2 3; do
  T=$( { /usr/bin/time -f "%e" curl -fsS -X POST "$API_BASE/api/recommendations" \
      -H "Content-Type: application/json" \
      -d '{"primaryVector":[0.5,0.5,0.5,0.5],"limit":10}' > /dev/null; } 2>&1 )
  echo "run $i: ${T}s"
done
echo "OK"
