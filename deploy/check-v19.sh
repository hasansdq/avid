#!/usr/bin/env bash
# Preflight only: no production service, tag, volume or checkout is changed.
# Run from /opt/avid: git show "$rev:deploy/check-v19.sh" | bash -s -- "$rev"
set -euo pipefail
umask 077
rev="${1:?Expected commit SHA}"
[[ "$rev" =~ ^[0-9a-f]{40}$ ]]
unset PYTHONOPTIMIZE
[[ "$(id -u)" == 0 && "$(pwd -P)" == /opt/avid ]]
command -v python3 >/dev/null
command -v docker >/dev/null
project="avidv19check$$"
work="$(mktemp -d /root/avid-check-v19.XXXXXXXX)"
cleanup() {
  for svc in web chat stream migrate; do
    docker image rm "$project-$svc:latest" >/dev/null 2>&1 || :
  done
  rm -rf -- "$work"
}
trap cleanup EXIT
mkdir "$work/source" "$work/data" "$work/backups"
(umask 022; git archive "$rev" | tar -xf - -C "$work/source")
src="$(docker volume inspect avid_avid_db --format '{{.Mountpoint}}')/custom.db"
test -s "$src"
export COMPOSE_PROJECT_NAME="$project" COMPOSE_PARALLEL_LIMIT=1
export BUN_IMAGE="${BUN_IMAGE:-docker.arvancloud.ir/oven/bun:1.3.14}"
export CHAT_AUTH_SECRET="$(python3 -c 'import secrets; print(secrets.token_hex(32))')"
cd "$work/source"
echo "===== Isolated build ====="
docker compose -p "$project" --parallel 1 build
image="$project-migrate:latest"
owner="$(docker run --rm --network none "$image" sh -c 'echo "$(id -u):$(id -g)"')"
[[ "$owner" =~ ^[0-9]+:[0-9]+$ ]]
echo "===== Read-only SQLite snapshot ====="
python3 - "$src" "$work" <<'PY'
import pathlib, sqlite3, sys
src, root = map(pathlib.Path, sys.argv[1:])
db = sqlite3.connect(src.as_uri() + '?mode=ro', uri=True, timeout=15)
dst = sqlite3.connect(root / 'data' / 'custom.db')
db.backup(dst, pages=512, sleep=0.1)
db.close()
assert dst.execute('PRAGMA quick_check').fetchone() == ('ok',)
assert dst.execute('SELECT count(*) FROM AdminUser').fetchone()[0] > 0, 'No admin account'
dst.backup(sqlite3.connect(root / 'original.db'))
dst.close()
PY
chown -R "$owner" "$work/data" "$work/backups"
echo "===== Isolated migration ====="
docker run --rm --network none \
  --mount "type=bind,src=$work/data,dst=/app/data" \
  --mount "type=bind,src=$work/backups,dst=/app/backups" \
  -e DATABASE_URL=file:/app/data/custom.db -e BACKUP_DIR=/app/backups \
  "$image" bun scripts/migrate.ts
python3 - "$work" <<'PY'
import pathlib, sqlite3, sys, itertools
root = pathlib.Path(sys.argv[1])
old = sqlite3.connect((root / 'original.db').as_uri() + '?mode=ro', uri=True)
new = sqlite3.connect((root / 'data' / 'custom.db').as_uri() + '?mode=ro', uri=True)
assert new.execute('PRAGMA integrity_check').fetchone() == ('ok',), 'SQLite integrity failed'
assert not new.execute('PRAGMA foreign_key_check').fetchone(), 'Foreign key check failed'
def quote(k):
    return '"' + k.replace('"', '""') + '"'
for (table,) in old.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name != '_prisma_migrations'"):
    cols = old.execute('PRAGMA table_info(' + quote(table) + ')').fetchall()
    primary = sorted((c[5], quote(c[1])) for c in cols if c[5])
    order = ','.join(c[1] for c in primary) or 'rowid'
    sql = 'SELECT ' + ','.join(quote(c[1]) for c in cols) + ' FROM ' + quote(table) + ' ORDER BY ' + order
    for a, b in itertools.zip_longest(old.execute(sql), new.execute(sql)):
        if a != b: raise SystemExit('STOP: data differs in ' + table)
    print('PRESERVED:', table)
for name in ('20270101000000_course_assignments', '20270101000001_exercise_category_image'):
    assert new.execute('SELECT 1 FROM _prisma_migrations WHERE migration_name=? AND finished_at IS NOT NULL AND rolled_back_at IS NULL', (name,)).fetchone(), name
print('V19 TEST PASSED - production unchanged')
PY
