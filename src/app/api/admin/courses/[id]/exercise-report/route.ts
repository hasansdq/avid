import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";

import { getExerciseReport } from "@/lib/exercise-report";
import { bad } from "@/lib/api-helpers";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
  const { denial } = await requireAdmin(req);
  if (denial) return denial;
    const report = await getExerciseReport(id);
    if (!report) return bad("دوره یافت نشد.", 404);
    return NextResponse.json(report, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("exercise report", error);
    return bad("خطا در دریافت گزارش تمرین‌ها.", 500);
  }
}
