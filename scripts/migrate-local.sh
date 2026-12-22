#!/usr/bin/env bash
# Applies migrations/*.sql to the local D1 database used by `npm run dev`.
# Needed until the remote D1 database exists and its id is set in cloudflare.config.ts;
# after that, use `npx cf d1 migrations apply <DATABASE_ID> --local` instead.
set -euo pipefail
cd "$(dirname "$0")/.."

dir=.cloudflare/state/v3/d1/miniflare-D1DatabaseObject
db=$(ls "$dir"/*.sqlite 2>/dev/null | grep -v metadata | head -1 || true)
if [ -z "$db" ]; then
	echo "No local D1 file yet. Start 'npm run dev', request any store route once (e.g. curl localhost:8787/stores/x/.well-known/ucp), then rerun." >&2
	exit 1
fi

sqlite3 "$db" "CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TEXT DEFAULT CURRENT_TIMESTAMP);"
for file in migrations/*.sql; do
	name=$(basename "$file")
	if [ -z "$(sqlite3 "$db" "SELECT 1 FROM d1_migrations WHERE name = '$name';")" ]; then
		sqlite3 -bail "$db" < "$file"
		sqlite3 "$db" "INSERT INTO d1_migrations (name) VALUES ('$name');"
		echo "applied $name"
	fi
done
echo "local D1 is up to date"
