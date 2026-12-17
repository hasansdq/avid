import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/user-auth";
import { getSessionAdmin } from "@/lib/auth";
import { answerMime } from "@/lib/exam-attachments-server";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const notFound = () => new NextResponse(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });

export async function GET(req: NextRequest, ctx: { params: Promise<{ fileId: string }> }) {
  try {
    const { fileId } = await ctx.params;
    const admin = await getSessionAdmin(req);
    const session = admin ? null : await getSessionUser(req);
    if (!admin && !session) return notFound();
    const file = await db.examAnswerFile.findUnique({ where: { id: fileId }, select: { id: true, name: true, mime: true, attempt: { select: { userId: true, finishedAt: true, exam: { select: { creatorId: true } } } } } });
    if (!file) return notFound();
    if (!admin) {
      const user = await db.user.findUnique({ where: { id: session!.id }, select: { status: true, role: true } });
      if (!user || user.status === "blocked") return notFound();
      if (file.attempt.userId !== session!.id && !(file.attempt.finishedAt && user.role === "teacher" && file.attempt.exam.creatorId === session!.id)) return notFound();
    }
    const stored = await db.examAnswerFile.findUnique({ where: { id: file.id }, select: { content: true } });
    if (!stored) return notFound();
    const bytes = Buffer.from(stored.content, "base64");
    const mime = answerMime(bytes);
    if (!mime || mime !== file.mime) return notFound();
    const disposition = mime === "application/pdf" ? "attachment" : "inline";
    return new NextResponse(new Uint8Array(bytes), { headers: {
      "Content-Type": mime, "Content-Length": String(bytes.length), "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox",
      "Content-Disposition": disposition + "; filename*=UTF-8''" + encodeURIComponent(file.name).replace(/['()*]/g, c => "%" + c.charCodeAt(0).toString(16)),
    } });
  } catch (e) { console.error("exam answer file read:", e); return notFound(); }
}
