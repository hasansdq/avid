/** Shared timing policy for an active sheet. A mandatory cutoff is never extended by grace. */
export const EXAM_SUBMIT_GRACE_MS = 30_000;
export type ExamSchedule = { durationMinutes: number; mandatory: boolean; endsAt: Date | null };

export function attemptTiming(
  startedAt: Date,
  durationMinutes: number,
  mandatoryEndMs: number | null,
) {
  const personal = Number.isFinite(durationMinutes) && durationMinutes > 0
    ? startedAt.getTime() + durationMinutes * 60_000
    : null;
  const cutoff = mandatoryEndMs !== null && Number.isFinite(mandatoryEndMs) ? mandatoryEndMs : null;
  const deadlineMs = personal === null ? cutoff : cutoff === null ? personal : Math.min(personal, cutoff);
  return {
    deadlineMs,
    mandatoryEndMs: cutoff,
    expired(nowMs: number, graceMs = EXAM_SUBMIT_GRACE_MS) {
      return (cutoff !== null && nowMs >= cutoff) || (personal !== null && nowMs > personal + graceMs);
    },
  };
}

/** Skip blank fields and unmatched pairs, but count choice index 0 and file-only answers. */
export function hasEffectiveAnswer(answers: unknown, fileCount: number): boolean {
  if (fileCount > 0) return true;
  if (!answers || typeof answers !== "object" || Array.isArray(answers)) return false;
  const filled = (v: unknown, depth = 0): boolean => {
    if (depth > 2) return false;
    if (typeof v === "string") return v.trim().length > 0;
    if (typeof v === "number") return Number.isFinite(v) && v >= 0;
    if (typeof v === "boolean") return true;
    if (Array.isArray(v)) return v.some((item) => filled(item, depth + 1));
    return !!v && typeof v === "object" && Object.values(v).some((item) => filled(item, depth + 1));
  };
  return Object.values(answers).some((item) => filled(item));
}
