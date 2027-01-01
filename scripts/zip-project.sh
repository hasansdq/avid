#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# ساخت آرشیو ZIP از آخرین نسخه‌ی پروژه «آوید» — آماده‌ی استقرار روی VPS.
#
# امنیت:
#   • .env واقعی هرگز وارد آرشیو نمی‌شود (فقط .env.example)
#   • دیتابیس توسعه (db/custom.db) با همه‌ی هش‌ها/کلیدها حذف می‌شود —
#     روی VPS دیتابیس تازه با migrate + bootstrap ساخته می‌شود
#   • پوشه‌های سندباکس/پلتفرم (skills, .zscripts, examples و…) حذف می‌شوند
#   • public/uploads فقط شامل تصاویر «ریپو» می‌شود (course-*.png و
#     playlist-*.png و .gitkeep) — فایل‌های ران‌تایم سندباکس (ویدئوهای
#     آپلودی mw*، فاوآیکون‌ها، گواهینامه‌های کاربران، عکس‌های چت کلاس و
#     تمرین‌ها) هرگز وارد آرشیو نمی‌شوند تا آرشیو کم‌حجم و هم‌تراز با ریپوی
#     مرجع بماند (بند ۸)
#   • deploy/turn/private/ (کانفیگ خصوصی Coturn و کلید TURN) هرگز وارد
#     آرشیو نمی‌شود — این پوشه فقط هنگام setup روی VPS ساخته می‌شود
#
# سیاست پوشه‌ی تحویل:
#   • download/ و public/Download/ بعد از هر اجرا «فقط و فقط» شامل
#     آخرین نسخه‌ی ریپو (avid-latest.zip) هستند — هر فایل قدیمی
#     (ZIP تاریخ‌دار، README، TEST-RESULTS و…) به‌طور خودکار حذف می‌شود.
#
# استفاده:  bash scripts/zip-project.sh
# ---------------------------------------------------------------------------
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_DIR="$ROOT/public/Download"
DL_DIR="$ROOT/download"
OUT="$OUT_DIR/avid-latest.zip"
STAGE="$ROOT/.zip-stage"

for legacy in 1_add_zarinpal_code 2_complete_schema 3_v8_payment_attempt_and_clean_defaults; do
  if [[ -d "$ROOT/prisma/migrations/$legacy" ]]; then
    echo "STOP: incompatible migration directory: $legacy" >&2
    exit 1
  fi
done
mkdir -p "$OUT_DIR" "$DL_DIR"

# پاک‌سازی مرحله‌ی قبلی
rm -rf "$STAGE"
mkdir -p "$STAGE/avid"

# فهرست استثناها — چیزهایی که به آرشیو استقرار تعلق ندارند.
# توجه: الگوهای rsync بدون «/» ابتدایی در «هر عمقی» اعمال می‌شوند و
# به‌طور تصادفی مسیرهای درون سورس را هم حذف می‌کردند (مثل
# src/app/api/admin/upload/)؛ بنابراین همه به ریشه‌ی پروژه لنگر شده‌اند
# و فقط node_modules (در هر عمق) سراسری حذف می‌شود.
rsync -a --delete \
  --include='.env.example' \
  --exclude='.env' \
  --exclude='.env.*' \
  --exclude 'node_modules' \
  --exclude '/.next' \
  --exclude '/.next-prod' \
  --exclude '/.git' \
  --exclude '/.zip-stage' \
  --exclude '/.swap-backup' \
  --exclude '/.research' \
  --exclude '/.smoke' \
  --exclude '/.zscripts' \
  --exclude '/db' \
  --exclude '*.db' \
  --exclude '*.db-journal' \
  --exclude '*.db-wal' \
  --exclude '*.db-shm' \
  --exclude 'dev.log' \
  --exclude 'server.log' \
  --exclude '*.log' \
  --exclude '*.tsbuildinfo' \
  --exclude '/tool-results' \
  --exclude '/upload' \
  --exclude '/agent-ctx' \
  --exclude '/tmp-scripts' \
  --exclude '/public/Download' \
  --exclude '/download' \
  --exclude '/next-env.d.ts' \
  --include '/public/uploads/' \
  --include '/public/uploads/.gitkeep' \
  --include '/public/uploads/course-*.png' \
  --include '/public/uploads/playlist-*.png' \
  --exclude '/public/uploads/**' \
  --exclude '/deploy/turn/private' \
  --exclude '/screenshots' \
  --exclude '/docs/screenshots' \
  --exclude '/.tmp-*.ts' \
  --exclude '/--full-page' \
  --exclude '/skills' \
  --exclude '/examples' \
  --exclude '/.zcode-site' \
  --exclude '/.zcode-site.json' \
  --exclude '/Caddyfile' \
  --exclude '.DS_Store' \
  "$ROOT/" "$STAGE/avid/"

# محافظ: فایل‌های حیاتی باید در آرشیو باشند (regression: مسیر آپلود یک‌بار
# با exclude 'upload' سراسری حذف شده بود)؛ پوشه‌ی استقرار TURN
# (deploy/turn — بدون private/) هم جزو فایل‌های حیاتی است
for CRITICAL in \
  "src/app/manifest.ts" \
  "src/app/api/admin/distribution/route.ts" \
  "src/components/pwa/pwa-bootstrap.tsx" \
  "public/sw.js" \
  "public/images/icons/icon-192.png" \
  "public/images/icons/icon-512.png" \
  "public/images/icons/maskable-512.png" \
  "public/images/icons/apple-touch-icon.png" \
  "src/middleware.ts" \
  "src/lib/http.ts" \
  "src/lib/file-signature.ts" \
  "src/lib/svg-sanitize.ts" \
  "src/lib/html-sanitize.ts" \
  "src/lib/cert-files.ts" \
  "src/app/api/uploads/certificates/[...path]/route.ts" \
  "src/app/api/panel/certificates/route.ts" \
  "src/app/api/certificate/verify/route.ts" \
  "src/app/api/admin/certificates/route.ts" \
  "src/app/api/admin/certificates/[id]/route.ts" \
  "src/components/admin/modules/certificates-module.tsx" \
  "prisma/migrations/20261231000000_exam_mandatory/migration.sql" \
  "prisma/migrations/20261231000002_certificate_user_optional/migration.sql" \
  "prisma/migrations/20261231000003_hero_video/migration.sql" \
  "src/lib/exam-deadline.ts" \
  "src/app/api/admin/upload-image/route.ts" \
  "src/lib/uploaded-files.ts" \
  "src/app/uploads/[...path]/route.ts" \
  "src/app/api/payment/callback/route.ts" \
  "src/app/api/payment/start/route.ts" \
  "src/lib/payment.ts" \
  "src/lib/payment-finalize.ts" \
  "src/lib/media.ts" \
  "src/lib/default-settings.ts" \
  "src/app/api/health/route.ts" \
  "src/app/api/user/otp/request/route.ts" \
  "src/app/api/user/otp/verify/route.ts" \
  "src/app/api/user/phone/request/route.ts" \
  "src/app/api/user/phone/verify/route.ts" \
  "src/app/api/panel/otp/request/route.ts" \
  "src/app/api/panel/otp/verify/route.ts" \
  "src/app/api/auth/login/route.ts" \
  "src/app/api/auth/login/verify/route.ts" \
  "src/app/api/admin/account/2fa/route.ts" \
  "src/lib/rate-limit.ts" \
  "src/lib/sms.ts" \
  "src/lib/trust-seals.ts" \
  "src/components/site/trust-seal.tsx" \
  "src/app/api/admin/sms-settings/route.ts" \
  "src/app/api/admin/sms-test/route.ts" \
  "src/app/api/admin/sms-send/route.ts" \
  "src/app/api/admin/sms-logs/route.ts" \
  "src/components/admin/modules/sms-module.tsx" \
  "src/lib/backup.ts" \
  "src/app/api/admin/backup/route.ts" \
  "src/app/api/admin/backup/import/route.ts" \
  "src/components/admin/modules/backup-module.tsx" \
  "src/components/site/enroll-form.tsx" \
  "src/components/site/hero.tsx" \
  "src/components/site/atom-fingerprint-scene.tsx" \
  "src/components/site/atom-code-scene.tsx" \
  "src/lib/hero-animations.ts" \
  "src/app/api/admin/hero-animations/route.ts" \
  "src/components/admin/modules/homepage-module.tsx" \
  "src/lib/teacher.ts" \
  "src/lib/teacher-finance.ts" \
  "src/lib/shaba.ts" \
  "src/lib/course-write.ts" \
  "src/lib/streams.ts" \
  "src/app/api/teacher/exams/route.ts" \
  "src/app/api/teacher/exams/[id]/route.ts" \
  "src/app/api/teacher/exams/[id]/attempts/route.ts" \
  "src/app/api/teacher/exams/[id]/questions/route.ts" \
  "src/app/api/teacher/upload/route.ts" \
  "src/components/panel/teacher/teacher-exams.tsx" \
  "src/app/api/teacher/finance/route.ts" \
  "src/app/api/teacher/courses/route.ts" \
  "src/app/api/teacher/courses/[id]/route.ts" \
  "src/app/api/teacher/courses/[id]/enrollees/route.ts" \
  "src/app/api/teacher/classes/route.ts" \
  "src/app/api/teacher/classes/[id]/route.ts" \
  "src/app/api/teacher/classes/[id]/members/route.ts" \
  "src/app/api/teacher/classes/[id]/members/[memberId]/route.ts" \
  "src/app/api/teacher/streams/route.ts" \
  "src/app/api/teacher/streams/[id]/route.ts" \
  "src/app/api/admin/teachers/route.ts" \
  "src/app/api/admin/teachers/[id]/finance/route.ts" \
  "src/app/api/admin/teachers/[id]/payouts/route.ts" \
  "src/app/api/admin/teachers/[id]/payouts/[payoutId]/route.ts" \
  "src/components/admin/shared/teacher-payments-dialog.tsx" \
  "src/components/admin/shared/user-payments-dialog.tsx" \
  "src/components/panel/teacher/teacher-courses.tsx" \
  "src/components/panel/teacher/teacher-classes.tsx" \
  "src/components/panel/teacher/teacher-finance.tsx" \
  "src/components/panel/teacher/teacher-streams.tsx" \
  "src/components/panel/panel-dashboard.tsx" \
  "src/app/stream/[id]/page.tsx" \
  "src/components/stream/stream-room-client.tsx" \
  "src/components/stream/stream-room.tsx" \
  "src/components/stream/use-stream-room.ts" \
  "src/components/stream/types.ts" \
  "src/lib/socket-proxy.ts" \
  "src/app/stream-socket/[[...rest]]/route.ts" \
  "src/app/socket.io/[[...rest]]/route.ts" \
  "src/app/api/streams/[id]/route.ts" \
  "src/app/api/streams/[id]/join/route.ts" \
  "src/app/api/streams/[id]/leave/route.ts" \
  "src/app/api/streams/[id]/chat-file/route.ts" \
  "src/app/api/admin/streams/route.ts" \
  "src/app/api/admin/streams/[id]/route.ts" \
  "src/app/api/admin/streams/[id]/kick/route.ts" \
  "src/app/api/admin/streams/[id]/export/route.ts" \
  "src/components/admin/modules/streams-module.tsx" \
  "src/components/admin/modules/account-module.tsx" \
  "src/components/chat/chat-widget.tsx" \
  "src/components/chat/use-chat-socket.ts" \
  "src/lib/chat.ts" \
  "src/app/api/chat/bootstrap/route.ts" \
  "src/app/api/chat/messages/route.ts" \
  "src/lib/assignments.ts" \
  "src/app/api/uploads/assignments/[...path]/route.ts" \
  "src/app/api/panel/assignments/route.ts" \
  "src/app/api/panel/assignments/[assignmentId]/submit/route.ts" \
  "src/components/panel/panel-assignments.tsx" \
  "src/instrumentation.ts" \
  "src/lib/ensure-schema.ts" \
  "scripts/migrate.ts" \
  "scripts/ensure-schema.ts" \
  "scripts/sqlite-query.ts" \
  "scripts/bootstrap.ts" \
  "scripts/backup.ts" \
  "scripts/restore.ts" \
  "scripts/healthcheck.ts" \
  "prisma/migrations/0_init/migration.sql" \
  "prisma/migrations/20261112000000_payment_attempt_code/migration.sql" \
  "prisma/migrations/20261114000100_add_academy_features/migration.sql" \
  "prisma/migrations/20261115000100_clear_support_hours_default/migration.sql" \
  "prisma/migrations/20261115000200_installment_payments/migration.sql" \
  "prisma/migrations/20261116000100_pending_registration/migration.sql" \
  "prisma/migrations/20261117000100_admin_2fa_stats/migration.sql" \
  "prisma/migrations/20261117170000_homepage_section_visibility/migration.sql" \
  "prisma/migrations/20261118100000_exam_attempt_grades/migration.sql" \
  "prisma/migrations/20261119000000_exam_allow_back/migration.sql" \
  "prisma/migrations/20261130120000_class_stream_tables/migration.sql" \
  "prisma/migrations/20261130130000_exam_class_bank/migration.sql" \
  "prisma/migrations/20261201000000_teacher_role/migration.sql" \
  "prisma/migrations/20261202000000_hero_animations/migration.sql" \
  "prisma/migrations/20261203000000_teacher_shaba_payouts/migration.sql" \
  "prisma/migrations/20261204000000_teacher_exam_creator/migration.sql" \
  "prisma/migrations/20261205000000_chat_avatar_mode/migration.sql" \
  "prisma/migrations/20261206000000_security_hardening/migration.sql" \
  "prisma/migrations/20261207000000_site_text_responsive/migration.sql" \
  "prisma/migrations/20261208000000_chat_welcome_autohide/migration.sql" \
  "prisma/migrations/20261213000000_class_assignments/migration.sql" \
  "prisma/migrations/20261209000000_site_settings_favicon/migration.sql" \
  "prisma/migrations/20261210000000_course_finished_status/migration.sql" \
  "prisma/migrations/20261211000000_discount_course_specific/migration.sql" \
  "prisma/migrations/20261212000000_course_system_capacity/migration.sql" \
  "prisma/migrations/20261214000000_assignment_multi_files/migration.sql" \
  "prisma/migrations/20261216000000_register_page_lock/migration.sql" \
  "prisma/migrations/20261215000000_course_age_group/migration.sql" \
  "prisma/migrations/20261217000000_enrollment_learner_list/migration.sql" \
  "prisma/migrations/20261218000000_course_registration/migration.sql" \
  "prisma/migrations/20261219000000_attendee_contact_national_id/migration.sql" \
  "prisma/migrations/20261220000000_subordinate_accounts/migration.sql" \
  "prisma/migrations/20261221000000_installment_interval/migration.sql" \
  "prisma/migrations/20261222000000_course_exercises/migration.sql" \
  "prisma/migrations/20261223000000_background_exercise_progress/migration.sql" \
  "prisma/migrations/20261224000000_playlist_access_hero_symbols/migration.sql" \
  "src/lib/playlist-access.ts" \
  "src/app/api/videos/route.ts" \
  "src/lib/hero-animations.ts" \
  "prisma/migrations/20261225000000_promo_banner/migration.sql" \
  "src/lib/promo-banner.ts" \
  "src/components/site/promo-banner.tsx" \
  "src/app/api/admin/promo-banners/route.ts" \
  "src/app/api/admin/promo-banners/[id]/route.ts" \
  "src/lib/promo-banner-admin.ts" \
  "src/lib/promo-banner-server.ts" \
  "src/components/admin/modules/promo-banner-module.tsx" \
  "prisma/migrations/20261230000000_promo_banner_image_custom/migration.sql" \
  "src/app/api/admin/homepage-background/route.ts" \
  "src/app/api/panel/course/[id]/exercises/progress/route.ts" \
  "src/components/panel/course/exercise-done-toggle.tsx" \
  "src/app/api/admin/exercises/categories/route.ts" \
  "src/app/panel/course/[id]/exercises/page.tsx" \
  "src/components/admin/modules/exercises-module.tsx" \
  "prisma/migrations/20261226000000_promo_banner_behavior/migration.sql" \
  "prisma/migrations/20261227000000_exam_attempts_answer_files/migration.sql" \
  "prisma/migrations/20261228000000_exam_shuffle_review/migration.sql" \
  "src/lib/exam-shuffle.ts" \
  "src/lib/promo-code-validity.ts" \
  "src/lib/exam-attachments.ts" \
  "src/lib/exam-attachments-server.ts" \
  "src/app/api/exam-answer-files/[fileId]/route.ts" \
  "src/components/panel/exam-answer-files.tsx" \
  "src/app/api/admin/exams/settings/route.ts" \
  "src/lib/exercise-access.ts" \
  "src/lib/exercise-report.ts" \
  "src/components/panel/course/exercise-report.tsx" \
  "src/app/api/admin/courses/[id]/exercise-report/route.ts" \
  "src/app/api/teacher/courses/[id]/exercise-report/route.ts" \
  "src/app/api/uploads/exercises/[...path]/route.ts" \
  "tests/exam-upgrades-integration.ts" \
  "src/components/rich/rich-text-editor.tsx" \
  "src/components/rich/rich-text-field.tsx" \
  "src/components/rich/rich-content.tsx" \
  "src/components/rich/rich-text.css" \
  "src/components/rich/extensions/block-attrs.ts" \
  "src/components/rich/extensions/math-node.tsx" \
  "src/components/rich/special-chars.ts" \
  "src/components/rich/fonts.ts" \
  "src/lib/rich/rich-html.ts" \
  "src/lib/rich/word-paste.ts" \
  "src/lib/html-sanitize.ts" \
  "src/components/math/math-input.tsx" \
  "src/components/math/math-text.tsx" \
  "src/components/math/math-editor-dialog.tsx" \
  "src/components/math/math-paste-dialog.tsx" \
  "src/components/admin/modules/users-excel-module.tsx" \
  "src/app/api/admin/users-excel/route.ts" \
  "src/components/admin/modules/registry.ts" \
  "prisma/migrations/20261229000000_exam_scheduled_start/migration.sql" \
  "src/lib/upload-client.ts" \
  "src/components/shared/upload-progress-bar.tsx" \
  "src/components/shared/exam-countdown.tsx" \
  "prisma/migrations/migration_lock.toml" \
  "prisma/migrations/20261231000001_course_group_archive/migration.sql" \
  "src/components/admin/shared/course-groups-dialog.tsx" \
  "src/components/admin/shared/certificate-bulk-table.tsx" \
  "src/lib/group-schedule.ts" \
  "src/lib/appearance.ts" \
  "src/components/admin/shared/appearance-preview.tsx" \
  "src/app/api/admin/certificates/bulk/route.ts" \
  "prisma/migrations/20261231000004_appearance_config/migration.sql" \
  "prisma/migrations/20261231000005_cert_bulk_group_fields/migration.sql" \
  "prisma/migrations/20270101000000_course_assignments/migration.sql" \
  "prisma/migrations/20270101000001_exercise_category_image/migration.sql" \
  "src/lib/course-assignment-access.ts" \
  "deploy/check-v19.sh" \
  "src/app/api/admin/courses/[id]/groups/[groupId]/route.ts" \
  "src/lib/course-availability.ts" \
  "tests/enrollment-flow.cjs" \
  "src/lib/enrollment-duplicates.ts" \
  "src/lib/national-id.ts" \
  "src/app/api/enroll/participant-check/route.ts" \
  "prisma/baseline.sql" \
  "mini-services/chat-service/index.ts" \
  "mini-services/chat-service/web-dev-supervisor.ts" \
  "mini-services/chat-service/Dockerfile" \
  "mini-services/chat-service/tsconfig.json" \
  "mini-services/chat-service/package.json" \
  "mini-services/chat-service/bun.lock" \
  "mini-services/stream-service/index.ts" \
  "mini-services/stream-service/healthcheck.ts" \
  "mini-services/stream-service/Dockerfile" \
  "mini-services/stream-service/tsconfig.json" \
  "mini-services/stream-service/package.json" \
  "mini-services/stream-service/bun.lock" \
  "compose.yaml" \
  "Dockerfile" \
  "tsconfig.json" \
  "deploy/update.sh" \
  "deploy/backup.sh" \
  "deploy/restore.sh" \
  "deploy/directadmin-quickstart.md" \
  "deploy/apache/vhost-include.conf" \
  "deploy/nginx/vhost-proxy.conf" \
  "deploy/turn/setup.sh" \
  "deploy/turn/compose.yaml" \
  "deploy/turn/configure-csf.py" \
  "deploy/turn/repair-config.py" \
  "deploy/turn/README.md" \
  "deploy/turn/VALIDATION.md" \
  "deploy/turn/AUDIO-UPDATE.md" \
  "DEPLOY.md" \
  "TEST-RESULTS.md" \
  "tests/admin-login.test.ts" \
  "tests/dependency-compat.test.ts" \
  "tests/site-texts.test.ts" \
  "tests/stream-access.test.ts" \
  "tests/stream-ice.test.ts" \
  ".env.example" \
  ".dockerignore"
do
  if [ ! -e "$STAGE/avid/$CRITICAL" ]; then
    echo "✗ فایل حیاتی در آرشیو نیست: $CRITICAL" >&2
    exit 1
  fi
done

# محافظ امنیتی: کانفیگ خصوصی TURN و کلید TURN هرگز نباید وارد آرشیو شود —
# حتی اگر روی دیسک وجود داشته باشد (rsync باید آن را حذف کرده باشد).
if [ -e "$STAGE/avid/deploy/turn/private" ]; then
  echo "✗ نشت امنیتی: deploy/turn/private در آرشیو استقرار پیدا شد" >&2
  exit 1
fi

# ساخت ZIP (مرتب و تکرارپذیر) — سیاست «فقط آخرین نسخه»:
# ۱) همه‌ی فایل‌های قدیمی هر دو پوشه‌ی تحویل پاک می‌شوند
# ۲) فقط avid-latest.zip نوشته می‌شود (لینک پنل مدیریت: /Download/avid-latest.zip)
find "$DL_DIR" -mindepth 1 -maxdepth 1 -delete 2>/dev/null || true
find "$OUT_DIR" -mindepth 1 -maxdepth 1 -delete 2>/dev/null || true
(cd "$STAGE" && zip -r -q "$OUT" avid)

cp "$OUT" "$DL_DIR/avid-latest.zip"

rm -rf "$STAGE"

SIZE=$(du -h "$OUT" | cut -f1)
COUNT=$(unzip -l "$OUT" | tail -n 1 | awk '{print $2}')
echo "✔ $OUT ساخته شد ($SIZE — $COUNT فایل)"
echo "✔ download/ و public/Download/ فقط شامل آخرین نسخه: avid-latest.zip"
