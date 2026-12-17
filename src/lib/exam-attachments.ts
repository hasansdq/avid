// Shared client/server contract for private exam answer attachments.
export const ANSWER_FILE_TYPES = ["fill_blank", "short_answer", "essay"] as const;
export function acceptsAnswerFiles(type: string): boolean {
  return (ANSWER_FILE_TYPES as readonly string[]).includes(type);
}
export const DEFAULT_EXAM_UPLOAD_LIMITS = { maxMb: 5, maxFiles: 10 };
export const MAX_EXAM_UPLOAD_MB = 20;
export const MAX_EXAM_UPLOAD_FILES = 30;
export type ExamUploadLimits = typeof DEFAULT_EXAM_UPLOAD_LIMITS;
export interface AnswerFile {
  id: string;
  questionId: string;
  name: string;
  mime: string;
  size: number;
}
export const answerFileSelect = { id: true, questionId: true, name: true, mime: true, size: true } as const;
export function answerFileUrl(id: string) {
  return "/api/exam-answer-files/" + encodeURIComponent(id);
}
export function parseExamUploadLimits(raw: unknown): ExamUploadLimits | null {
  if (!raw || typeof raw !== "object") return null;
  const { maxMb, maxFiles } = raw as Record<string, unknown>;
  if (typeof maxMb !== "number" || !Number.isInteger(maxMb) || maxMb < 1 || maxMb > MAX_EXAM_UPLOAD_MB ||
      typeof maxFiles !== "number" || !Number.isInteger(maxFiles) || maxFiles < 1 || maxFiles > MAX_EXAM_UPLOAD_FILES) return null;
  return { maxMb, maxFiles };
}
