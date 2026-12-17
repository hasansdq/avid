import { NextRequest, NextResponse } from "next/server";
import { requireTeacher } from "@/lib/teacher";
import { db } from "@/lib/db";
import { getExerciseReport } from "@/lib/exercise-report";
import { bad } from "@/lib/api-helpers";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
  const { teacher, denial } = await requireTeacher(req);
  if (denial) return denial;
  if (!teacher) return bad("دسترسی مجاز نیست.", 401);
  const owned = await db.course.findFirst({ where: { id, teacherId: teacher.id }, select: { id: true } });
  if (!owned) return bad("دوره یافت نشد.", 404);
    const report = await getExerciseReport(id);
    if (!report) return bad("دوره یافت نشد.", 404);
    return NextResponse.json(report, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("exercise report", error);
    return bad("خطا در دریافت گزارش تمرین‌ها.", 500);
  }
}
