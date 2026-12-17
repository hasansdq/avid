"use client";

import * as React from "react";
import {
  Brain,
  Cpu,
  GitBranch,
  Binary,
  Database,
  Cloud,
  Network,
  Code,
} from "lucide-react";
import type { HomepageBackgroundKey } from "@/lib/homepage-background";

/* ------------------------------------------------------------------ */
/*  Parallax engine: a single rAF loop drives every registered layer   */
/* ------------------------------------------------------------------ */

const ParallaxContext = React.createContext<
  ((el: HTMLElement, depth: number) => () => void) | null
>(null);

export function ParallaxProvider({ children }: { children: React.ReactNode }) {
  const items = React.useRef(new Map<HTMLElement, number>());

  const register = React.useCallback((el: HTMLElement, depth: number) => {
    items.current.set(el, depth);
    return () => {
      items.current.delete(el);
    };
  }, []);

  React.useEffect(() => {
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    // روی دستگاه‌های لمسی/موبایل حلقه‌ی rAF اصلاً اجرا نمی‌شود —
    // نوشتن transform در هر فریم روی موبایل عامل لگ هنگام اسکرول است.
    const finePointer = window.matchMedia("(pointer: fine)").matches;
    if (reduceMotion || !finePointer) return;

    const target = { x: 0, y: 0 };
    const current = { x: 0, y: 0 };
    let raf = 0;
    let running = false;

    const onMove = (e: MouseEvent) => {
      target.x = e.clientX / window.innerWidth - 0.5;
      target.y = e.clientY / window.innerHeight - 0.5;
      wake();
    };

    const loop = () => {
      // smooth interpolation
      current.x += (target.x - current.x) * 0.055;
      current.y += (target.y - current.y) * 0.055;
      items.current.forEach((depth, el) => {
        const dx = (-current.x * depth).toFixed(2);
        const dy = (-current.y * depth).toFixed(2);
        el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
      });
      // وقتی حرکت کاملاً فروکش کرد، حلقه متوقف می‌شود (با حرکت بعدی موس دوباره روشن می‌شود)
      if (
        Math.abs(target.x - current.x) < 0.0005 &&
        Math.abs(target.y - current.y) < 0.0005
      ) {
        running = false;
        return;
      }
      raf = requestAnimationFrame(loop);
    };

    const wake = () => {
      if (!running) {
        running = true;
        raf = requestAnimationFrame(loop);
      }
    };

    window.addEventListener("mousemove", onMove, { passive: true });
    wake();

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("mousemove", onMove);
    };
  }, []);

  return (
    <ParallaxContext.Provider value={register}>
      {children}
    </ParallaxContext.Provider>
  );
}

/** Wraps children in a layer that drifts with the mouse. */
export function ParallaxLayer({
  depth = 20,
  className,
  style,
  children,
}: {
  depth?: number;
  className?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}) {
  const register = React.useContext(ParallaxContext);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!register || !ref.current) return;
    return register(ref.current, depth);
  }, [register, depth]);

  return (
    <div ref={ref} className={className} style={style}>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Shared decorative primitives                                      */
/* ------------------------------------------------------------------ */

/** deterministic pseudo random (SSR-safe, no hydration mismatch) */
function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function CursorGlow() {
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!window.matchMedia("(pointer: fine)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const target = { x: window.innerWidth / 2, y: window.innerHeight * 0.35 };
    const current = { ...target };
    let raf = 0;

    const onMove = (e: MouseEvent) => {
      target.x = e.clientX;
      target.y = e.clientY;
    };
    const loop = () => {
      current.x += (target.x - current.x) * 0.08;
      current.y += (target.y - current.y) * 0.08;
      el.style.transform = `translate3d(${(current.x - 260).toFixed(1)}px, ${(
        current.y - 260
      ).toFixed(1)}px, 0)`;
      raf = requestAnimationFrame(loop);
    };

    window.addEventListener("mousemove", onMove, { passive: true });
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("mousemove", onMove);
    };
  }, []);

  return (
    <div
      ref={ref}
      className="absolute left-0 top-0 size-[520px] rounded-full"
      style={{
        background:
          "radial-gradient(circle, rgba(45,212,191,0.09) 0%, rgba(167,139,250,0.05) 38%, transparent 70%)",
      }}
    />
  );
}

/* ————————————— سطح «اتمی مشبک» (سبک پیشین سایت) ————————————— */

const floatingChips = [
  { Icon: Brain, left: "7%", top: "17%", color: "text-teal-600/70 dark:text-teal-300/70", dur: 6.5, cls: "animate-float-rotate" },
  { Icon: Cpu, left: "88%", top: "13%", color: "text-violet-600/70 dark:text-violet-300/70", dur: 7.5, cls: "animate-float" },
  { Icon: Database, left: "4%", top: "46%", color: "text-emerald-600/70 dark:text-emerald-300/70", dur: 5.5, cls: "animate-float-soft" },
  { Icon: Cloud, left: "91%", top: "42%", color: "text-sky-600/60 dark:text-sky-200/60", dur: 8, cls: "animate-float-rotate" },
  { Icon: GitBranch, left: "13%", top: "72%", color: "text-fuchsia-600/60 dark:text-fuchsia-300/60", dur: 6, cls: "animate-float" },
  { Icon: Binary, left: "84%", top: "70%", color: "text-amber-600/60 dark:text-amber-200/60", dur: 7, cls: "animate-float-soft" },
  { Icon: Network, left: "32%", top: "12.5%", color: "text-teal-600/50 dark:text-teal-200/50", dur: 9, cls: "animate-float" },
  { Icon: Code, left: "66%", top: "88%", color: "text-violet-600/50 dark:text-violet-200/50", dur: 8.5, cls: "animate-float-rotate" },
];

function Particles() {
  const dots = React.useMemo(() => {
    const rand = mulberry32(42);
    return Array.from({ length: 26 }, (_, i) => ({
      id: i,
      left: `${(rand() * 100).toFixed(2)}%`,
      top: `${(rand() * 100).toFixed(2)}%`,
      size: 2 + Math.round(rand() * 2),
      delay: `${(rand() * 5).toFixed(2)}s`,
      duration: `${(3.5 + rand() * 4).toFixed(2)}s`,
      opacity: 0.25 + rand() * 0.4,
    }));
  }, []);

  return (
    <>
      {dots.map((d) => (
        <span
          key={d.id}
          className="animate-pulse-glow absolute rounded-full bg-teal-600 dark:bg-teal-200"
          style={{
            left: d.left,
            top: d.top,
            width: d.size,
            height: d.size,
            opacity: d.opacity,
            animationDelay: d.delay,
            animationDuration: d.duration,
          }}
        />
      ))}
    </>
  );
}

function AtomicLatticeBackground({ chipsVisible = true }: { chipsVisible?: boolean }) {
  return (
    <>
      {/* base vignette */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_60%_at_50%_-10%,rgba(20,184,166,0.12),transparent_60%)] dark:bg-[radial-gradient(ellipse_80%_60%_at_50%_-10%,rgba(20,184,166,0.13),transparent_60%)]" />

      {/* tech grid */}
      <ParallaxLayer depth={14} className="absolute inset-[-70px]">
        <div className="bg-grid-tech absolute inset-0" />
      </ParallaxLayer>

      {/*
       * موبایل/تبلت (< lg): پس‌زمینه‌ی کاملاً ثابت و سبک —
       * درخشش‌های گرادیانی بدون blur و بدون هیچ انیمیشنی؛
       * رنگ درخشش‌ها برای «هر دو تم» جداگانه تنظیم شده است
       * (تم روشن: سایه‌ی ملایمِ سبز/بنفشِ تیره؛ تم تیره: نورِ
       * teal/violet ملایم) تا پس‌زمینه همیشه هم‌خانواده‌ی تم فعال باشد؛
       * المان‌های متحرک (orbها، ذرات، چیپ‌ها و نویز) فقط در دسکتاپ رندر می‌شوند.
       */}
      <div className="absolute inset-0 lg:hidden">
        <div className="absolute -top-24 right-[8%] size-[300px] rounded-full bg-[radial-gradient(circle,rgba(13,148,136,0.08),transparent_70%)] dark:bg-[radial-gradient(circle,rgba(45,212,191,0.13),transparent_70%)]" />
        <div className="absolute bottom-[18%] -left-20 size-[280px] rounded-full bg-[radial-gradient(circle,rgba(124,58,237,0.06),transparent_70%)] dark:bg-[radial-gradient(circle,rgba(167,139,250,0.10),transparent_70%)]" />
      </div>

      {/* glowing orbs — فقط دسکتاپ */}
      <ParallaxLayer depth={30} className="absolute inset-0 hidden lg:block">
        <div className="animate-drift absolute -top-40 right-[6%] size-[440px] rounded-full bg-teal-400/25 blur-[130px] dark:bg-teal-500/[0.16]" />
      </ParallaxLayer>
      <ParallaxLayer depth={46} className="absolute inset-0 hidden lg:block">
        <div
          className="animate-drift absolute top-[52%] -left-44 size-[480px] rounded-full bg-violet-400/20 blur-[140px] dark:bg-violet-500/[0.14]"
          style={{ animationDelay: "-6s" }}
        />
        <div
          className="animate-drift absolute -bottom-44 right-[28%] size-[320px] rounded-full bg-emerald-400/20 blur-[120px] dark:bg-emerald-500/[0.12]"
          style={{ animationDelay: "-12s" }}
        />
      </ParallaxLayer>

      {/* particles — فقط دسکتاپ */}
      <ParallaxLayer depth={62} className="absolute inset-0 hidden lg:block">
        <Particles />
      </ParallaxLayer>

      {/* floating tech icon chips — فقط دسکتاپ؛ با سوئیچ «آیکون‌های شناور
          پس‌زمینه» (مدیریت صفحه اول) خاموش/روشن می‌شود */}
      {chipsVisible ? (
      <ParallaxLayer depth={88} className="absolute inset-0 hidden lg:block">
        {floatingChips.map(({ Icon, left, top, color, dur, cls }, i) => (
          <div
            key={i}
            className={`absolute hidden lg:block ${cls}`}
            style={{
              left,
              top,
              animationDuration: `${dur}s`,
              animationDelay: `${-(i * 1.3).toFixed(1)}s`,
            }}
          >
            <div className="flex size-11 items-center justify-center rounded-xl border border-foreground/10 bg-foreground/[0.03] shadow-lg shadow-black/10 dark:border-white/10 dark:bg-white/[0.04] dark:shadow-black/20 lg:size-12">
              <Icon className={`size-5 lg:size-6 ${color}`} strokeWidth={1.6} />
            </div>
          </div>
        ))}
      </ParallaxLayer>
      ) : null}

      {/* cursor glow — فقط دسکتاپ با موس */}
      <div className="hidden lg:block">
        <CursorGlow />
      </div>

      {/* film grain — فقط دسکتاپ (feTurbulence روی موبایل سنگین است) */}
      <div className="noise-overlay absolute inset-0 hidden opacity-[0.04] mix-blend-overlay lg:block" />
    </>
  );
}

/* ————————————— سطح «تکنولوژی ۱» ————————————— */

/** مسیرهای مدار — مختصات در فضای 1600×900 (با برشِ slice تمام‌صفحه) */
const TECH_TRACES: number[][][] = [
  // مسیرهای افقی با زانوهای ۴۵°
  [[-40, 150], [430, 150], [510, 230], [960, 230], [1040, 310], [1640, 310]],
  [[1640, 520], [1180, 520], [1080, 620], [640, 620], [560, 700], [-40, 700]],
  // مسیرهای عمودی
  [[250, -40], [250, 300], [330, 380], [330, 600], [250, 680], [250, 940]],
  [[1330, -40], [1330, 240], [1250, 320], [1250, 560], [1330, 640], [1330, 940]],
  // شاخه‌های کوتاه
  [[-40, 420], [220, 420], [300, 340], [560, 340]],
  [[940, -40], [940, 200], [1020, 280], [1240, 280]],
  [[700, 940], [700, 760], [780, 680], [1060, 680]],
  [[-40, 840], [380, 840], [460, 760]],
];

/** گره‌ها — نقاط اتصال/انتهای مسیر (همان فضای 1600×900) */
const TECH_NODES: [number, number][] = [
  [430, 150], [960, 230], [1180, 520], [640, 620],
  [250, 300], [330, 600], [1330, 240], [1250, 560],
  [220, 420], [940, 200], [780, 680], [380, 840],
  [510, 230], [1080, 620], [330, 380], [1250, 320],
];

/** پالس‌های سیگنال — روی مسیر انتخابی با سرعت/فاز متفاوت */
const TECH_PULSES: {
  trace: number;
  dur: number;
  /** فاز اولیه (ثانیه) — پالس‌ها از لحظه‌های مختلف مسیر شروع می‌کنند */
  phase: number;
  cls: string;
}[] = [
  { trace: 0, dur: 9, phase: 0, cls: "tech-pulse" },
  { trace: 1, dur: 11, phase: 4, cls: "tech-pulse--violet" },
  { trace: 2, dur: 8, phase: 2.5, cls: "tech-pulse" },
  { trace: 3, dur: 10, phase: 6, cls: "tech-pulse--emerald" },
  { trace: 4, dur: 7, phase: 1, cls: "tech-pulse--violet" },
  { trace: 6, dur: 7.5, phase: 3, cls: "tech-pulse" },
];

/** جریان‌های داده‌ی نزولی — ستون‌های کم‌رنگ با دنباله‌ی گرادیانی */
const TECH_STREAMS = [
  { left: "12%", dur: 11, delay: 0, color: "rgba(20,184,166,0.35)", h: 150 },
  { left: "28%", dur: 14, delay: -6, color: "rgba(139,92,246,0.30)", h: 190 },
  { left: "47%", dur: 12, delay: -3, color: "rgba(16,185,129,0.28)", h: 130 },
  { left: "63%", dur: 15, delay: -9, color: "rgba(20,184,166,0.30)", h: 170 },
  { left: "78%", dur: 10, delay: -5, color: "rgba(139,92,246,0.26)", h: 140 },
  { left: "91%", dur: 13, delay: -11, color: "rgba(16,185,129,0.30)", h: 160 },
];

/** گره‌های نورانی با حلقه‌ی نبض — تقریبِ محل تقاطع‌ها به درصد صفحه */
const TECH_RINGS = [
  { left: "27%", top: "25%", color: "teal" },
  { left: "60%", top: "69%", color: "violet" },
  { left: "83%", top: "27%", color: "emerald" },
  { left: "14%", top: "47%", color: "violet" },
  { left: "47%", top: "22%", color: "teal" },
];

/** کاشی‌های دودویی شناور */
const TECH_GLYPHS = [
  { text: "01", left: "6%", top: "14%", dur: 7, cls: "animate-float-rotate", color: "text-teal-600/60 dark:text-teal-300/60" },
  { text: "</>", left: "87%", top: "9%", dur: 8, cls: "animate-float", color: "text-violet-600/60 dark:text-violet-300/60" },
  { text: "{ }", left: "4%", top: "68%", dur: 6.5, cls: "animate-float-soft", color: "text-emerald-600/60 dark:text-emerald-300/60" },
  { text: "0x1", left: "90%", top: "74%", dur: 7.5, cls: "animate-float-rotate", color: "text-amber-600/55 dark:text-amber-200/55" },
  { text: "10", left: "40%", top: "6%", dur: 9, cls: "animate-float", color: "text-teal-600/50 dark:text-teal-200/50" },
  { text: "λ", left: "70%", top: "86%", dur: 8.5, cls: "animate-float-soft", color: "text-fuchsia-600/55 dark:text-fuchsia-300/55" },
];

/** شمار پالس‌ها در موبایل/تبلت — محدود و کم‌هزینه (سرعت سایت را کم نمی‌کند) */
const MOBILE_PULSE_COUNT = 2;

const RING_COLORS = {
  teal: "border-teal-500/50 bg-teal-500",
  violet: "border-violet-500/50 bg-violet-500",
  emerald: "border-emerald-500/50 bg-emerald-500",
} as const;

function pointsToPath(points: number[][]): string {
  return points
    .map(([x, y], i) => `${i === 0 ? "M" : "L"}${x} ${y}`)
    .join(" ");
}

function TechOneBackground() {
  const pulseRefs = React.useRef<(SVGCircleElement | null)[]>([]);

  React.useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const activeCount = () =>
      window.matchMedia("(min-width: 1024px)").matches
        ? TECH_PULSES.length
        : MOBILE_PULSE_COUNT;
    // مسیرها در همین SVG (همان سند) — با id
    const paths = TECH_PULSES.map((p) =>
      document.querySelector<SVGPathElement>(`#tech-trace-${p.trace}`)
    );
    const lens = paths.map((p) => {
      try {
        return p ? p.getTotalLength() : 0;
      } catch {
        return 0;
      }
    });
    let raf = 0;
    let start = 0;
    const loop = (now: number) => {
      if (!start) start = now;
      const t = (now - start) / 1000;
      const count = activeCount();
      TECH_PULSES.slice(0, count).forEach((p, i) => {
        const path = paths[i];
        const circle = pulseRefs.current[i];
        if (!path || !circle || !lens[i]) return;
        const k = ((((t + p.phase) % p.dur) + p.dur) % p.dur) / p.dur;
        const pt = path.getPointAtLength(k * lens[i]);
        circle.setAttribute("cx", pt.x.toFixed(1));
        circle.setAttribute("cy", pt.y.toFixed(1));
      });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <>
      {/* — پایه‌ی گرادیانی — روبان مورب + درخشش گوشه‌ها — */}
      <div className="absolute inset-0 bg-[linear-gradient(115deg,rgba(20,184,166,0.07)_0%,transparent_38%,rgba(124,58,237,0.05)_64%,transparent_100%)] dark:bg-[linear-gradient(115deg,rgba(45,212,191,0.08)_0%,transparent_38%,rgba(167,139,250,0.06)_64%,transparent_100%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_50%_at_85%_15%,rgba(16,185,129,0.08),transparent_60%)] dark:bg-[radial-gradient(ellipse_70%_50%_at_85%_15%,rgba(16,185,129,0.09),transparent_60%)]" />

      {/* — مدارهای الکترونیکی (ایستا — همه‌ی پلتفرم‌ها؛ با ماسک محوشونده لبه‌ها) — */}
      <ParallaxLayer depth={14} className="absolute inset-0">
        <div
          className="absolute inset-0 opacity-95 [mask-image:radial-gradient(ellipse_120%_120%_at_50%_45%,black_60%,transparent_100%)] [-webkit-mask-image:radial-gradient(ellipse_120%_120%_at_50%_45%,black_60%,transparent_100%)] lg:opacity-70 lg:[mask-image:radial-gradient(ellipse_95%_85%_at_50%_45%,black_55%,transparent_100%)] lg:[-webkit-mask-image:radial-gradient(ellipse_95%_85%_at_50%_45%,black_55%,transparent_100%)]"
        >
          <svg
            aria-hidden="true"
            className="absolute inset-0 size-full"
            viewBox="0 0 1600 900"
            preserveAspectRatio="xMidYMid slice"
          >
            {TECH_TRACES.map((points, i) => (
              <path
                key={`t-${i}`}
                id={`tech-trace-${i}`}
                className={`tech-trace ${i % 3 === 1 ? "tech-trace--soft" : ""}`}
                d={pointsToPath(points)}
              />
            ))}
            {TECH_NODES.map(([cx, cy], i) => (
              <circle key={`n-${i}`} className="tech-node" cx={cx} cy={cy} r={i % 4 === 0 ? 4.5 : 3} />
            ))}
            {/* پالس‌های سیگنال — داخل همان SVG مدارها تا با پارالاکس جابه‌جایی هم‌راستا بمانند */}
            {TECH_PULSES.map((p, i) => (
              <circle
                key={`p-${i}`}
                ref={(el) => {
                  pulseRefs.current[i] = el;
                }}
                r={3.4}
                cx={-60}
                cy={-60}
                className={`${p.cls} ${i < MOBILE_PULSE_COUNT ? "" : "hidden lg:block"}`}
              />
            ))}
          </svg>
        </div>
      </ParallaxLayer>

      {/* — موبایل/تبلت (< lg): فقط درخشش‌های ایستای هماهنگ با تم — */}
      <div className="absolute inset-0 lg:hidden">
        <div className="absolute -top-24 right-[10%] size-[300px] rounded-full bg-[radial-gradient(circle,rgba(13,148,136,0.07),transparent_70%)] dark:bg-[radial-gradient(circle,rgba(45,212,191,0.12),transparent_70%)]" />
        <div className="absolute bottom-[14%] -left-16 size-[280px] rounded-full bg-[radial-gradient(circle,rgba(124,58,237,0.05),transparent_70%)] dark:bg-[radial-gradient(circle,rgba(167,139,250,0.09),transparent_70%)]" />
      </div>

      {/* — جریان‌های داده‌ی نزولی — فقط دسکتاپ — */}
      <ParallaxLayer depth={34} className="absolute inset-0 hidden lg:block">
        {TECH_STREAMS.map((st, i) => (
          <span
            key={`s-${i}`}
            className="animate-tech-stream absolute top-0 w-0.5 rounded-full"
            style={{
              left: st.left,
              height: st.h,
              background: `linear-gradient(to bottom, transparent, ${st.color})`,
              animationDuration: `${st.dur}s`,
              animationDelay: `${st.delay}s`,
            }}
          />
        ))}
      </ParallaxLayer>

      {/* — گره‌های نورانی با حلقه‌ی نبض — فقط دسکتاپ — */}
      <ParallaxLayer depth={52} className="absolute inset-0 hidden lg:block">
        {TECH_RINGS.map((n, i) => (
          <span
            key={`r-${i}`}
            className="absolute"
            style={{ left: n.left, top: n.top }}
          >
            <span className="relative flex size-2.5">
              <span
                className={`animate-tech-ring absolute inset-0 rounded-full border ${RING_COLORS[n.color]}`}
                style={{ animationDelay: `${-(i * 0.9).toFixed(1)}s` }}
              />
              <span className={`relative size-2.5 rounded-full ${RING_COLORS[n.color]}`} />
            </span>
          </span>
        ))}
      </ParallaxLayer>

      {/* — هاله‌های نورانی درشت — فقط دسکتاپ — */}
      <ParallaxLayer depth={40} className="absolute inset-0 hidden lg:block">
        <div className="animate-drift absolute -top-32 left-[18%] size-[420px] rounded-full bg-teal-400/[0.18] blur-[130px] dark:bg-teal-500/[0.12]" />
        <div
          className="animate-drift absolute -bottom-40 right-[12%] size-[440px] rounded-full bg-violet-400/[0.16] blur-[140px] dark:bg-violet-500/[0.12]"
          style={{ animationDelay: "-7s" }}
        />
      </ParallaxLayer>

      {/* — کاشی‌های دودویی شناور — فقط دسکتاپ — */}
      <ParallaxLayer depth={88} className="absolute inset-0 hidden lg:block">
        {TECH_GLYPHS.map((g, i) => (
          <div
            key={`g-${i}`}
            className={`absolute hidden lg:block ${g.cls}`}
            style={{
              left: g.left,
              top: g.top,
              animationDuration: `${g.dur}s`,
              animationDelay: `${-(i * 1.1).toFixed(1)}s`,
            }}
          >
            <div className="flex h-10 items-center rounded-lg border border-foreground/10 bg-foreground/[0.03] px-2.5 font-mono text-xs font-black shadow-lg shadow-black/10 dark:border-white/10 dark:bg-white/[0.04] dark:shadow-black/20 lg:h-11 lg:px-3 lg:text-sm">
              <span className={g.color} dir="ltr">
                {g.text}
              </span>
            </div>
          </div>
        ))}
      </ParallaxLayer>

      {/* — درخشش مکان‌نما — فقط دسکتاپ با موس — */}
      <div className="hidden lg:block">
        <CursorGlow />
      </div>

      {/* — نویز فیلم — فقط دسکتاپ — */}
      <div className="noise-overlay absolute inset-0 hidden opacity-[0.04] mix-blend-overlay lg:block" />
    </>
  );
}

/* ------------------------------------------------------------------ */
/*  Decorative fixed background                                        */
/* ------------------------------------------------------------------ */

/**
 * پس‌زمینه‌ی ثابت تزئینی پشت کل صفحه — با سبک انتخابی از
 * «مدیریت صفحه اول» (SiteSettings.homepageBackground).
 * المان‌های متحرک هر دو سبک فقط در دسکتاپ (≥1024px) فعال‌اند؛
 * موبایل/تبلت نسخه‌ی ایستا را می‌بینند.
 */
export function ParallaxBackground({
  style = "atomic-lattice",
  chipsVisible = true,
}: {
  style?: HomepageBackgroundKey;
  /** نمایش آیکون‌های شناور پس‌زمینه (سوئیچ «آیکون‌های شناور پس‌زمینه») */
  chipsVisible?: boolean;
}) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      {style === "tech-1" ? (
        <TechOneBackground />
      ) : (
        <AtomicLatticeBackground chipsVisible={chipsVisible} />
      )}
    </div>
  );
}
