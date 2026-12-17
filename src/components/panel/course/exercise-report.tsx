"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { faDigits } from "@/lib/fa";
type Report = { courseTitle: string; total: number; students: { id: string; name: string; done: number; total: number }[]; unlinkedEnrollments: number };
export function ExerciseReport({ courseId, role }: { courseId: string; role: "admin" | "teacher" }) {
  const [data, setData] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!courseId) return;
    const controller = new AbortController();
    setData(null); setError("");
    void fetch(`/api/${role}/courses/${encodeURIComponent(courseId)}/exercise-report`, { cache: "no-store", signal: controller.signal })
      .then(async r => { if (!r.ok) throw new Error("دریافت گزارش ممکن نشد."); return r.json() as Promise<Report>; })
      .then(r => { if (!controller.signal.aborted) setData(r); })
      .catch(() => { if (!controller.signal.aborted) setError("دریافت گزارش ممکن نشد."); });
    return () => controller.abort();
  }, [courseId, role, reload]);
  if (!courseId) return null;
  return <section className="space-y-3 rounded-xl border border-border p-3" dir="rtl">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-bold">گزارش پیشرفت تمرین‌ها</h3><Button type="button" size="sm" variant="outline" onClick={() => setReload(v => v + 1)}>به‌روزرسانی</Button></div>
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : !data ? <p className="text-sm text-muted-foreground">در حال دریافت گزارش…</p> : <>
      <p className="text-xs text-muted-foreground">{data.courseTitle} · {faDigits(data.total)} تمرین منتشرشده · {faDigits(data.students.length)} حساب فراگیر</p>
      {data.unlinkedEnrollments > 0 && <p className="text-xs text-muted-foreground">{faDigits(data.unlinkedEnrollments)} ثبت‌نام بدون حساب متصل در گزارش پیشرفت نیست.</p>}
      <div className="max-h-80 space-y-2 overflow-y-auto">{data.students.map(s => {
        const pct = s.total ? Math.round(s.done * 100 / s.total) : 0;
        return <div key={s.id} className="space-y-1 rounded-lg border border-border p-2"><div className="flex flex-wrap justify-between gap-2 text-xs"><span className="font-bold">{s.name}</span><span>{faDigits(s.done)} از {faDigits(s.total)} · {faDigits(pct)}٪</span></div><progress className="h-2 w-full accent-teal-600" aria-label={`پیشرفت ${s.name}`} value={s.done} max={s.total || 1}/></div>;
      })}{!data.students.length && <p className="text-xs text-muted-foreground">فراگیری یافت نشد.</p>}</div>
      <p className="text-[11px] text-muted-foreground">پیشرفت بر اساس علامت انجام‌شده توسط کاربر است، نه نمره یا تأیید استاد.</p>
    </>}
  </section>;
}
