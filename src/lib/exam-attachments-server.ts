import { db } from "@/lib/db";
import { DEFAULT_EXAM_UPLOAD_LIMITS, parseExamUploadLimits } from "@/lib/exam-attachments";
import { sniffFileKind } from "@/lib/file-signature";

export async function getExamUploadLimits() {
  const row = await db.siteSettings.findUnique({ where: { id: "main" }, select: { examUploadMaxMb: true, examUploadMaxFiles: true } });
  return parseExamUploadLimits({ maxMb: row?.examUploadMaxMb, maxFiles: row?.examUploadMaxFiles }) ?? DEFAULT_EXAM_UPLOAD_LIMITS;
}

const MIME: Record<string, string> = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", avif: "image/avif", bmp: "image/bmp", pdf: "application/pdf" };
export function answerMime(bytes: Uint8Array): string | null {
  const kind = sniffFileKind(bytes);
  return kind ? MIME[kind] ?? null : null;
}

// Stream and bound the body before concatenating. No unbounded multipart parsing.
export async function readAnswerFile(req: Request, maxBytes: number): Promise<Buffer | null> {
  const size = Number(req.headers.get("content-length") ?? 0);
  if (size > maxBytes || !req.body) return null;
  const reader = req.body.getReader();
  let total = 0;
  const chunks: Uint8Array[] = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    return total ? Buffer.concat(chunks) : null;
  } finally { reader.releaseLock(); }
}
