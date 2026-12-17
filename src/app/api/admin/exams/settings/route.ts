import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { getExamUploadLimits } from "@/lib/exam-attachments-server";
import { parseExamUploadLimits } from "@/lib/exam-attachments";
export async function GET(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;
  return NextResponse.json(await getExamUploadLimits(), { headers: { "Cache-Control": "no-store" } });
}
export async function PATCH(req: NextRequest) {
  const { denial } = await requireAdmin(req);
  if (denial) return denial;
  const limits = parseExamUploadLimits(await req.json().catch(() => null));
  if (!limits) return NextResponse.json({ error: "حجم باید بین ۱ تا ۲۰ مگابایت و تعداد بین ۱ تا ۳۰ باشد." }, { status: 400 });
  const data = { examUploadMaxMb: limits.maxMb, examUploadMaxFiles: limits.maxFiles };
  await db.siteSettings.upsert({ where: { id: "main" }, update: data, create: { id: "main", ...data } });
  return NextResponse.json(limits);
}
