import { db } from "@/lib/db";
import { getPublicAvailability } from "@/lib/course-availability";
import { toPublicAvailability } from "@/lib/availability";
import { richTextPreview } from "@/lib/rich/rich-html";

export const dynamic = "force-dynamic";
const origin = "https://avidium.ir";
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Accept, Content-Type",
  "Cache-Control": "no-store",
};

export function OPTIONS() {
  return new Response(null, { status: 204, headers });
}

function imageUrl(input: string): string | null {
  if (!input.trim()) return null;
  try {
    const url = new URL(input, origin);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

export async function GET() {
  try {
    const [rows, availability, settings] = await Promise.all([
      db.course.findMany({
        where: { published: true, finished: false },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
        select: {
          id: true, title: true, description: true, category: true, type: true,
          level: true, instructor: true, imageUrl: true, ageGroup: true,
          hours: true, sessions: true, schedule: true, startDate: true,
          cashTuition: true, installmentTuition: true, installmentCount: true,
        },
      }),
      getPublicAvailability(),
      db.siteSettings.findUnique({ where: { id: "main" }, select: { registerLocked: true } }),
    ]);
    const byTitle = toPublicAvailability(availability);
    const courses = rows.map((course) => {
      const info = Object.prototype.hasOwnProperty.call(byTitle, course.title)
        ? byTitle[course.title] : undefined;
      const registrationStatus = settings?.registerLocked ? "locked"
        : !info ? "unavailable" : info.full ? "full" : "open";
      return {
        ...course,
        description: richTextPreview(course.description),
        imageUrl: imageUrl(course.imageUrl),
        capacity: info?.capacity ?? null,
        groups: info?.groups ?? [],
        systemsFull: info?.systemsFull ?? null,
        registrationStatus,
        registrationUrl: registrationStatus === "open"
          ? origin + "/enroll?course=" + encodeURIComponent(course.title) : null,
      };
    });
    return Response.json({ currency: "TOMAN", count: courses.length, courses }, { headers });
  } catch {
    return Response.json({ error: "خطا در دریافت فهرست دوره‌ها." }, { status: 500, headers });
  }
}
