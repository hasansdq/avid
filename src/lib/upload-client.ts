/**
 * کلاینت مشترک بارگذاری فایل با «نوار پیشرفت» — زیرساخت یکپارچه‌ی همه‌ی
 * آپلودهای سایت (پنل مدیریت، پنل استاد و پنل کاربر).
 *
 * چرا XHR و نه fetch؟ fetch استاندارد هنوز رویداد پیشرفتِ «آپلود» را
 * پشتیبانی نمی‌کند؛ XMLHttpRequest با xhr.upload.onprogress درصد ارسال
 * را لحظه‌ای می‌دهد (فایل‌های چندصد مگابایتی بدون بازخورد غیرقابل تحمل‌اند).
 *
 * هر دو نوع بدنه پشتیبانی می‌شود:
 *   • FormData — الگوی رایج (file + kind + section …)
 *   • Blob/File خام — آپلود octet-stream با هدرهای دلخواه (مثل فایل‌های
 *     پاسخ آزمون که نام فایل را با X-File-Name می‌برند)
 *
 * نکته‌ی Content-Type: برای FormData هدر ست نمی‌شود تا مرورگر boundary
 * را خودش بگذارد؛ برای بدنه‌ی خام، فراخواننده باید Content-Type را در
 * headers بفرستد.
 */

export interface UploadProgress {
  /** بایت ارسال‌شده */
  loaded: number;
  /** کل بایت‌ها (اگر سرور length ندهد = ۰) */
  total: number;
  /** درصد ۰ تا ۱۰۰ (اگر total نامعلوم → ۰ تا وقتی پاسخ بیاید) */
  percent: number;
}

export type OnUploadProgress = (p: UploadProgress) => void;

export interface UploadOptions {
  /** رویداد پیشرفت فاز ارسال (پیش از پردازش سرور) */
  onProgress?: OnUploadProgress;
  /** هدرهای اضافی (Content-Type برای بدنه‌ی خام، X-File-Name و …) */
  headers?: Record<string, string>;
  /** لغو بارگذاری */
  signal?: AbortSignal;
}

/**
 * آپلود با پیشرفت — هم‌ارزِ `fetch(url, { method: "POST", body })` ولی
 * با گزارش درصد. پاسخ JSON سرور را برمی‌گرداند و در خطا پیام `error`
 * سرور را (یا پیام عمومی) در Error قرار می‌دهد.
 *
 * الگوی استفاده:
 * ```ts
 * const data = await uploadWithProgress<{ url: string }>(
 *   uploadUrl,
 *   body, // FormData یا File
 *   { onProgress: (p) => setPct(p.percent) },
 * );
 * ```
 */
export function uploadWithProgress<T = Record<string, unknown>>(
  url: string,
  body: FormData | Blob,
  options: UploadOptions = {},
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    for (const [k, v] of Object.entries(options.headers ?? {})) {
      try {
        xhr.setRequestHeader(k, v);
      } catch {
        /* هدرهای ممنوع (مثل Content-Length) نادیده گرفته می‌شوند */
      }
    }
    if (options.signal) {
      if (options.signal.aborted) {
        xhr.abort();
        return;
      }
      options.signal.addEventListener(
        "abort",
        () => xhr.abort(),
        { once: true },
      );
    }
    xhr.upload.onprogress = (e) => {
      if (!options.onProgress) return;
      const percent = e.lengthComputable
        ? Math.min(100, Math.round((e.loaded / e.total) * 100))
        : 0;
      options.onProgress({
        loaded: e.loaded,
        total: e.total,
        percent,
      });
    };
    xhr.onload = () => {
      let data: unknown = null;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        data = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data as T);
      } else {
        const msg =
          (data as { error?: string } | null)?.error ??
          `خطا در بارگذاری (کد ${xhr.status})`;
        reject(new Error(msg));
      }
    };
    xhr.onerror = () => reject(new Error("خطای شبکه هنگام بارگذاری فایل."));
    xhr.onabort = () => reject(new Error("بارگذاری فایل لغو شد."));
    xhr.send(body);
  });
}

/**
 * پیشرفت تجمعیِ آپلود ترتیبیِ چند فایل — درصد کل را از روی شاخه‌ی
 * فایل جاری + کسری از پیشرفت همان فایل می‌سازد:
 *
 * ```ts
 * const files = [...];
 * const progress = batchProgress(files.length, setPct);
 * for (let i = 0; i < files.length; i++) {
 *   await uploadWithProgress(url, formOf(files[i]), {
 *     onProgress: progress.step(i),
 *   });
 * }
 * ```
 */
export function batchProgress(
  fileCount: number,
  onProgress: OnUploadProgress,
): { step: (index: number) => OnUploadProgress } {
  return {
    step: (index: number) => (p) => {
      const fraction = (index + (p.total > 0 ? p.percent / 100 : 0)) / fileCount;
      onProgress({
        loaded: p.loaded,
        total: p.total,
        percent: Math.min(100, Math.round(fraction * 100)),
      });
    },
  };
}
