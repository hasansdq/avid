#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# ساخت «استیج» انتشار برای ZCode Sites از خروجی standalone تولیدشده با
# `NEXT_DIST_DIR=.next-prod bun run build`.
#
# فقط فایل‌های لازم در زمان اجرا وارد می‌شوند (server.js، node_modules ردیابی‌شده،
# .next-prod + static، public)؛ چیزهایی که tracer اشتباهاً کنار standalone کپی
# کرده (‎.env، db/، download/، agent-ctx، deploy و…) هرگز وارد نمی‌شوند.
# دیتابیس از نسخه‌ی پاک‌سازیشده (scripts/zcode-site-snapshot.ts) می‌آید.
#
# استفاده:  bash scripts/zcode-site-stage.sh
# ---------------------------------------------------------------------------
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST="$ROOT/.next-prod"
STAGE="$ROOT/.zcode-site/stage"
SNAPSHOT="$ROOT/.zcode-site/initial.db"

[ -f "$DIST/standalone/server.js" ] || { echo "✗ خروجی standalone نیست؛ ابتدا NEXT_DIST_DIR=.next-prod bun run build" >&2; exit 1; }
[ -f "$SNAPSHOT" ] || { echo "✗ نسخه‌ی پاک‌سازیشده‌ی دیتابیس نیست؛ ابتدا bun run scripts/zcode-site-snapshot.ts" >&2; exit 1; }

rm -rf "$STAGE"
mkdir -p "$STAGE/data" "$STAGE/public"

# ۱) زمان‌اجرای Next (standalone)
cp "$DIST/standalone/server.js" "$STAGE/server.js"
cp "$DIST/standalone/package.json" "$STAGE/package.json"
cp -r "$DIST/standalone/node_modules" "$STAGE/node_modules"
cp -r "$DIST/standalone/.next-prod" "$STAGE/.next-prod"
rm -rf "$STAGE/.next-prod/static" "$STAGE/.next-prod/cache"
cp -r "$DIST/static" "$STAGE/.next-prod/static"

# ۱b) Turbopack برای بسته‌های خارجیِ سرور (prisma/exceljs/sanitize-html) در
# ‎.next-prod/node_modules فقط «symlink» به node_modules می‌سازد. بسته‌بندی
# ZCode Sites لینک‌ها را دنبال می‌کند و پوشه‌ی واقعیِ مقصد را «دیده‌شده»
# فرض می‌کند → فایل‌های node_modules/@prisma/client در بسته حذف می‌شوند و
# ‎.prisma/client نمی‌تواند @prisma/client/runtime/library.js را پیدا کند (۵۰۰).
# راه‌حل: symlink ها را به کپی واقعی تبدیل می‌کنیم تا هر دو مسیر در بسته باشند.
find "$STAGE/.next-prod/node_modules" -type l | while read -r link; do
  target="$(readlink -f "$link")"
  rm -f "$link"
  cp -rL "$target" "$link"
done

# ۲) فایل‌های عمومی — بدون گواهینامه‌های کاربران، فایل‌های آزمایشی و آرشیو ریپو
rsync -a --delete \
  --exclude '/uploads/certificates/**' \
  --exclude '/uploads/probe.*' \
  --exclude '/uploads/test-alpha-probe.png' \
  --exclude '/Download/**' \
  "$ROOT/public/" "$STAGE/public/"

# ۳) دیتابیس اولیه
cp "$SNAPSHOT" "$STAGE/data/initial.db"

# ۴) start.sh — بایگانی در $DATA_DIR، گوش‌دادن روی 0.0.0.0:$PORT
cat > "$STAGE/start.sh" <<'EOF'
#!/usr/bin/env bash
# آوید — راه‌انداز نسخه‌ی منتشرشده (Next.js standalone + Prisma/SQLite)
# بدون «set -e»: گام‌های اختیاری (جابه‌جایی آپلود/کش به فضای داده) نباید
# مانع اجرای سرور شوند — پوشه‌ی برنامه در محیط ابری ممکن است فقط‌خواندنی باشد.
set -uo pipefail
cd "$(dirname "$0")" || exit 1
export NODE_ENV=production
export PORT="${PORT:-3000}"
export HOSTNAME="0.0.0.0"
export TZ=Asia/Tehran

# فضای داده‌ی قابل‌نوشتن (در ابر: $DATA_DIR=/data؛ در اجرای محلی: .data)
DATA_DIR="${DATA_DIR:-$(pwd)/.data}"
if ! mkdir -p "$DATA_DIR" 2>/dev/null; then DATA_DIR="$(mktemp -d)"; fi

# دیتابیس — اولین بوت از نسخه‌ی اولیه، بوت‌های بعدی همان فایل موجود
if [ ! -s "$DATA_DIR/custom.db" ]; then
  cp data/initial.db "$DATA_DIR/custom.db"
fi
export DATABASE_URL="file:$DATA_DIR/custom.db"

# آپلودهای زمان‌اجرا و کش بهینه‌ساز تصویر در فضای داده — فقط اگر ساخت
# symlink در پوشه‌ی برنامه ممکن باشد (در غیر این صورت همان پوشه‌ی فقط‌خواندنی
# می‌ماند و آپلود جدید در این نسخه کار نمی‌کند)
UPLOADS="$DATA_DIR/uploads"
CACHE="$DATA_DIR/next-cache"
mkdir -p "$UPLOADS" "$CACHE" 2>/dev/null || true
if ln -s "$UPLOADS" .link-probe 2>/dev/null; then
  rm -f .link-probe
  if [ -d public/uploads ] && [ ! -L public/uploads ]; then
    cp -an public/uploads/. "$UPLOADS"/ 2>/dev/null || true
    rm -rf public/uploads
    ln -s "$UPLOADS" public/uploads
  fi
  if [ ! -L .next-prod/cache ]; then
    rm -rf .next-prod/cache
    ln -s "$CACHE" .next-prod/cache
  fi
fi

echo "avid-start: node=$(node -v) cwd=$(pwd) DATA_DIR=$DATA_DIR db=$DATABASE_URL app_writable=$([ -w . ] && echo yes || echo no)"
exec node server.js
EOF
chmod +x "$STAGE/start.sh"

echo "✔ استیج ساخته شد: $STAGE"
du -sh "$STAGE" "$STAGE/node_modules" "$STAGE/.next-prod" "$STAGE/public" | sed 's/^/   /'
echo "   فایل‌ها: $(find "$STAGE" -type f | wc -l)"
