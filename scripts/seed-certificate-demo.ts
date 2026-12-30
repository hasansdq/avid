/**
 * Seed یک‌بارمصرف برای قابلیت استعلام گواهی‌نامه با کد ملی:
 *  • به دو کاربرِ موجود کد ملی معتبر می‌دهد
 *  • برای «زهرا تستی» دو گواهی‌نامه‌ی سیستمی (بدون فایل → مسیر ساخت PDF) می‌سازد
 *  • لینک «استعلام گواهی‌نامه» را به هدر و فوتر اضافه می‌کند (اگر نباشد)
 *
 * اجرا: bun scripts/seed-certificate-demo.ts
 */
import { randomBytes } from "crypto";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

function demoCode(): string {
  return `AVD-${randomBytes(4).toString("hex").toUpperCase()}`;
}

async function main() {
  // — ۱) زهرا تستی: کد ملی + دو گواهی‌نامه‌ی سیستمی —
  const zohreh = await db.user.update({
    where: { phone: "09121112233" },
    data: { nationalId: "1234567891" },
  });

  const zohrehCerts = await db.certificate.count({
    where: { userId: zohreh.id },
  });
  if (zohrehCerts === 0) {
    await db.certificate.createMany({
      data: [
        {
          code: demoCode(),
          userId: zohreh.id,
          courseTitle: "دیجیتال مارکتینگ",
          grade: 18.5,
          note: "پروژه‌ی پایانی: کمپین تبلیغاتی برند محلی",
          fileUrl: "",
          issuedAt: new Date("2025-02-18T10:00:00Z"),
        },
        {
          code: demoCode(),
          userId: zohreh.id,
          courseTitle: "هوش مصنوعی کاربردی",
          grade: 19.25,
          note: "",
          fileUrl: "",
          issuedAt: new Date("2025-06-22T10:00:00Z"),
        },
      ],
    });
    console.log("✓ دو گواهی‌نامه برای زهرا تستی ساخته شد");
  }

  // — ۲) مریم احمدی: کد ملی (گواهی‌نامه‌ی دارای فایل آپلودی موجود است) —
  await db.user.update({
    where: { phone: "09123334455" },
    data: { nationalId: "9876543210" },
  });
  console.log("✓ کد ملی مریم احمدی ثبت شد");

  // — ۳) لینک استعلام گواهی‌نامه در هدر و فوتر —
  for (const row of [
    {
      id: "seed-nav-header-cert",
      section: "header" as const,
      label: "استعلام گواهی‌نامه",
      url: "/certificate",
      sortOrder: 6,
    },
    {
      id: "seed-nav-footer-cert",
      section: "footer" as const,
      label: "استعلام گواهی‌نامه",
      url: "/certificate",
      sortOrder: 6,
    },
  ]) {
    await db.navLink.upsert({
      where: { id: row.id },
      create: {
        id: row.id,
        section: row.section,
        label: row.label,
        url: row.url,
        kind: "internal",
        target: "same",
        isButton: false,
        sortOrder: row.sortOrder,
        published: true,
      },
      update: {
        label: row.label,
        url: row.url,
        published: true,
      },
    });
  }
  console.log("✓ لینک استعلام گواهی‌نامه به هدر و فوتر اضافه شد");
}

main()
  .then(async () => {
    await db.$disconnect();
    console.log("تمام شد.");
  })
  .catch(async (error) => {
    console.error(error);
    await db.$disconnect();
    process.exit(1);
  });
