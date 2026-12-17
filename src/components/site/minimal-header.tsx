"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, GraduationCap, Sparkles } from "lucide-react";
import type { SiteSettings } from "@prisma/client";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";

/**
 * هدر مینیمال صفحات مستقل «ثبت‌نام در دوره‌ها» و «ثبت‌نام و پرداخت» —
 * لوگو + نام سایت، تغییر تم و دکمه‌ی بازگشت به سایت (بدون منوی کامل).
 * با sticky=true هدر هنگام اسکرول بالای صفحه می‌ماند (نوار جستجوی
 * صفحه‌ی دوره‌ها زیر آن می‌چسبد).
 */
export function MinimalHeader({
  settings,
  sticky = false,
}: {
  settings: SiteSettings;
  /** هدر چسبان — در اسکرول بالای صفحه ثابت می‌ماند */
  sticky?: boolean;
}) {
  const [logoFailed, setLogoFailed] = React.useState(false);

  return (
    <header
      className={
        sticky
          ? "sticky z-40 px-4 pb-2 pt-3 backdrop-blur-xl transition-[top] duration-500 ease-in-out supports-[backdrop-filter]:bg-background/80 max-md:[padding-top:calc(env(safe-area-inset-top,0px)+0.75rem)]"
          : "px-4 pt-5"
      }
      style={sticky ? { top: "var(--promo-h, 0px)" } : undefined}
    >
      <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 rounded-2xl border border-foreground/[0.06] bg-foreground/[0.02] px-4 backdrop-blur-md md:px-6 dark:border-white/[0.06] dark:bg-white/[0.02]">
        <Link href="/" className="flex items-center gap-3" aria-label="بازگشت به صفحه اصلی">
          {settings.logoUrl && !logoFailed ? (
            <Image
              src={settings.logoUrl}
              alt={settings.siteName}
              width={44}
              height={44}
              onError={() => setLogoFailed(true)}
              className="size-11 rounded-2xl border border-foreground/10 bg-background object-cover shadow-lg"
            />
          ) : (
            <span className="relative flex size-11 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-400 to-emerald-600 shadow-lg shadow-teal-500/25">
              <GraduationCap className="size-6 text-teal-950" strokeWidth={2.2} />
              <span className="absolute -top-1 -right-1 flex size-3.5 items-center justify-center rounded-full bg-violet-400 shadow shadow-violet-500/40">
                <Sparkles className="size-2 text-violet-950" />
              </span>
            </span>
          )}
          <span className="leading-tight">
            <span className="block text-lg font-black tracking-tight text-foreground">
              {settings.siteName}
            </span>
            <span className="block text-[0.65rem] font-medium text-muted-foreground">
              {settings.tagline}
            </span>
          </span>
        </Link>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Button
            asChild
            variant="outline"
            className="hidden h-10 rounded-xl border-foreground/[0.12] bg-foreground/[0.04] px-4 text-sm font-bold text-foreground transition-colors hover:border-teal-500/40 hover:text-teal-700 sm:inline-flex dark:border-white/15 dark:bg-white/[0.04] dark:hover:border-teal-400/40 dark:hover:text-teal-200"
          >
            <Link href="/">
              <ArrowRight className="size-4" />
              بازگشت به سایت
            </Link>
          </Button>
        </div>
      </nav>
    </header>
  );
}
