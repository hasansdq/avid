// Private, server-created snapshot. Never return the stored JSON to exam takers.
import { EXAM_SUBMIT_GRACE_MS } from "./exam-deadline";
import type { ExamQuestion } from "@prisma/client";

export type ExamSnapshot = {
  durationMinutes: number;
  /** null = optional; missing on pre-v15 snapshots. */
  mandatoryEndMs?: number | null;
  allowBack: boolean;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  showReviewResult: boolean;
  questions: ExamQuestion[];
  minSecondsPerQuestion?: number;
  allowReviewRestart?: boolean;
};

export function readExamSnapshot(value: string | null | undefined): ExamSnapshot | null {
  if (!value) return null;
  try {
    const snapshot = JSON.parse(value) as ExamSnapshot;
    return Array.isArray(snapshot.questions) && Number.isFinite(snapshot.durationMinutes)
      ? snapshot : null;
  } catch { return null; }
}

export function makeExamSnapshot(
  exam: Omit<ExamSnapshot, "questions"> & { mandatory?: boolean; endsAt?: Date | null },
  questions: ExamQuestion[],
  legacy = false,
): ExamSnapshot {
  return {
    durationMinutes: exam.durationMinutes,
    mandatoryEndMs: exam.mandatory && exam.endsAt ? exam.endsAt.getTime() : null,
    allowBack: exam.allowBack,
    shuffleQuestions: !legacy && exam.shuffleQuestions,
    shuffleOptions: !legacy && exam.shuffleOptions,
    showReviewResult: exam.showReviewResult,
    questions,
    minSecondsPerQuestion: exam.minSecondsPerQuestion,
    allowReviewRestart: exam.allowReviewRestart,
  };
}

export { EXAM_SUBMIT_GRACE_MS };
export function isExamExpired(startedAt: Date, durationMinutes: number, now = Date.now(), graceMs = EXAM_SUBMIT_GRACE_MS) {
  return durationMinutes > 0 && now > startedAt.getTime() + durationMinutes * 60_000 + graceMs;
}
