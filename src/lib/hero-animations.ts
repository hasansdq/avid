/**
 * «انیمیشن‌های هیرو» — زیرمجموعه‌ی سکشن هیرو در مدیریت صفحه‌ی اول.
 *
 * سه گروه سه‌سوئیچه‌ای (موبایل < 768px · تبلت 768–1023px · دسکتاپ ≥ 1024px):
 *  • scene   — انیمیشن «اتم ↔ اثر انگشت» (هسته، مدارها، الکترون‌ها، رگه‌ها
 *             و درخشش محیطی) — پیش‌فرض در همه‌ی پلتفرم‌ها «خاموش»
 *  • symbols — نمادهای شناور هیرو (π، ∑، ∞، √x، λ، </> و آیکون‌های شناور
 *             دور اتم) — پیش‌فرض روشن
 *  • chips   — آیکون‌های شناور پس‌زمینه‌ی «اتمی مشبک» (مغز، کد، …) —
 *             پیش‌فرض روشن
 *
 * متن‌ها، آیکون‌های ثابت هیرو و دکمه‌ها تابعِ این سوئیچ‌ها نیستند و همیشه
 * نمایان می‌مانند؛ مخفی‌سازی کل هیرو از سوئیچ‌های خودِ سکشن هیرو انجام
 * می‌شود.
 *
 * همان معماری سکشن‌ها: جدول HeroAnimation فقط overrideهای مدیر را نگه می‌دارد؛
 * نبودِ رکورد = مقدار پیش‌فرض همان کلید (scene خاموش · بقیه روشن).
 * کلاس‌های ریسپانسیو با همان sectionVisibilityClass سکشن‌ها ساخته می‌شوند
 * (کلاس پایه = موبایل · md = تبلت · lg = دسکتاپ).
 */

import type { LucideIcon } from "lucide-react";
import { Brain, Fingerprint, Sparkles } from "lucide-react";
import type { HeroAnimation as HeroAnimationRow } from "@prisma/client";
import {
  DEFAULT_SECTION_VISIBILITY,
  type SectionVisibility,
} from "@/lib/homepage-sections";

/** کلیدهای رکورد DB */
export const HERO_ANIMATION_KEYS = ["scene", "symbols", "chips"] as const;

export type HeroAnimationKey = (typeof HERO_ANIMATION_KEYS)[number];

/** فرم نمایشی انیمیشن برای لیست پنل مدیریت */
export interface HeroAnimationDef {
  key: HeroAnimationKey;
  /** عنوان نمایشی انیمیشن */
  label: string;
  /** توضیح محتوا — آنچه مدیر می‌بیند */
  description: string;
  icon: LucideIcon;
}

/** انیمیشن‌های هیرو — همان ترتیبی که در پنل نمایش داده می‌شوند */
export const HERO_ANIMATIONS: HeroAnimationDef[] = [
  {
    key: "scene",
    label: "اتم ↔ اثر انگشت",
    description:
      "صحنه‌ی مورفینگ پیوسته — هسته، مدارها، الکترون‌ها و رگه‌های اثر انگشت. پیش‌فرض در همه‌ی پلتفرم‌ها خاموش است؛ نمادهای شناور و متن‌ها جداگانه کنترل می‌شوند.",
    icon: Fingerprint,
  },
  {
    key: "symbols",
    label: "نمادهای شناور هیرو",
    description:
      "نمادهای ریاضی و برنامه‌نویسی دور صحنه‌ی هیرو — π، ∑، ∞، √x، λ، </> و آیکون‌های شناور.",
    icon: Sparkles,
  },
  {
    key: "chips",
    label: "آیکون‌های شناور پس‌زمینه",
    description:
      "آیکون‌های شناور تکنولوژی پس‌زمینه‌ی «اتمی مشبک» — مغز، کد، شبکه، ابر و… (سبک پس‌زمینه‌ی پیشین).",
    icon: Brain,
  },
];

/** وضعیت نمایش انیمیشن‌های هیرو — کلید → نمایش در پلتفرم‌ها */
export type HeroAnimationVisibilityMap = Record<HeroAnimationKey, SectionVisibility>;

/** پیش‌فرض هر کلید — scene خاموش در همه‌جا؛ نمادها و آیکون‌ها روشن */
export const HERO_ANIMATION_DEFAULTS: HeroAnimationVisibilityMap = {
  scene: { mobile: false, tablet: false, desktop: false },
  symbols: { ...DEFAULT_SECTION_VISIBILITY },
  chips: { ...DEFAULT_SECTION_VISIBILITY },
};

/** ادغام رکوردهای DB با پیش‌فرض‌ها — نبودِ رکورد یعنی مقدار پیش‌فرض کلید */
export function resolveHeroAnimations(
  rows: Pick<HeroAnimationRow, "key" | "mobile" | "tablet" | "desktop">[]
): HeroAnimationVisibilityMap {
  const find = (key: HeroAnimationKey): SectionVisibility | null => {
    const row = rows.find((r) => r.key === key);
    return row
      ? { mobile: row.mobile, tablet: row.tablet, desktop: row.desktop }
      : null;
  };
  return {
    scene: find("scene") ?? { ...HERO_ANIMATION_DEFAULTS.scene },
    symbols: find("symbols") ?? { ...HERO_ANIMATION_DEFAULTS.symbols },
    chips: find("chips") ?? { ...HERO_ANIMATION_DEFAULTS.chips },
  };
}
