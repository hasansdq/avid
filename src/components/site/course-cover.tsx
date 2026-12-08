"use client";

import * as React from "react";
import Image from "next/image";
import type { LucideIcon } from "lucide-react";
import { getCourseIcon, getCourseTheme } from "@/lib/course-theme";
import { cn } from "@/lib/utils";

/**
 * CourseCover — تصویر جلد دوره برای صفحه‌ی تکی دوره.
 *
 * والد باید یک ظرف `relative` با ابعاد مشخص (مثل aspect-[16/9]) بسازد؛
 * این کامپوننت کل ظرف را پر می‌کند. اگر تصویری ثبت نشده یا بارگذاری‌اش
 * شکست بخورد، جایگزین دفاعی (گرادیان تم دوره + آیکون رجیستری) رندر می‌شود
 * — همان رفتار امن کارت‌های دوره‌ی صفحه‌ی اول.
 */
export function CourseCover({
  icon,
  imageUrl,
  theme,
  alt,
  sizes,
  priority = false,
  className,
}: {
  icon: string;
  imageUrl: string;
  theme: string;
  alt: string;
  sizes: string;
  priority?: boolean;
  className?: string;
}) {
  const [failed, setFailed] = React.useState(false);
  const courseTheme = getCourseTheme(theme);
  const Icon: LucideIcon = getCourseIcon(icon);
  const showImage = Boolean(imageUrl?.trim()) && !failed;

  if (!showImage) {
    return (
      <div
        className={cn(
          "absolute inset-0 flex items-center justify-center bg-gradient-to-br",
          courseTheme.tile,
          className
        )}
        role="img"
        aria-label={alt}
      >
        <Icon className="size-24 text-white/90" strokeWidth={1.4} />
      </div>
    );
  }

  return (
    <Image
      src={imageUrl}
      alt={alt}
      fill
      priority={priority}
      sizes={sizes}
      onError={() => setFailed(true)}
      className={cn("object-cover", className)}
    />
  );
}
