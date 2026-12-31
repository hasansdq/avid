import {
  Award,
  BarChart3,
  Bot,
  BookUser,
  ClipboardCheck,
  ClipboardList,
  ClipboardPen,
  CreditCard,
  DatabaseBackup,
  Dumbbell,
  FileQuestion,
  FileSpreadsheet,
  FolderOpen,
  GraduationCap,
  Images,
  LayoutDashboard,
  LayoutPanelTop,
  LayoutTemplate,
  Megaphone,
  MessageSquare,
  MessagesSquare,
  MonitorPlay,
  PanelTop,
  PlugZap,
  Radio,
  School,
  Settings,
  ShieldCheck,
  Smartphone,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Palette } from "lucide-react";
import type { ComponentType } from "react";
import type { ModuleKey, ModuleProps } from "../types";
import { DashboardModule } from "./dashboard-module";
import { StatsModule } from "./stats-module";
import { HomepageSectionsModule } from "./homepage-module";
import { SettingsModule } from "./settings-module";
import { CoursesModule } from "./courses-module";
import { VideosModule } from "./videos-module";
import { ExamsModule } from "./exams-module";
import { CertificatesModule } from "./certificates-module";
import { SamplesModule } from "./samples-module";
import { ExercisesModule } from "./exercises-module";
import { TestimonialsModule } from "./testimonials-module";
import { EnrollmentsModule } from "./enrollments-module";
import { PaymentModule } from "./payment-module";
import { PaymentsModule } from "./payments-module";
import { RegisterPageModule } from "./register-page-module";
import { PromoBannersModule } from "./promo-banner-module";
import { MobileNavModule } from "./mobile-nav-module";
import { UsersModule } from "./users-module";
import { UsersExcelModule } from "./users-excel-module";
import { ClassesModule } from "./classes-module";
import { SmsModule } from "./sms-module";
import { ChatModule } from "./chat-module";
import { AppearanceModule } from "./appearance-module";
import { HeaderFooterModule } from "./header-footer-module";
import { AccountModule } from "./account-module";
import { BackupModule } from "./backup-module";
import { GalleryModule } from "./gallery-module";
import { StreamsModule } from "./streams-module";

/**
 * رجیستری ماژول‌های CMS — قلب معماری ماژولار پنل.
 * افزودن ماژول جدید = یک فایل کامپوننت + یک ردیف در این آرایه.
 */
export interface AdminModule {
  key: ModuleKey;
  label: string;
  description: string;
  icon: LucideIcon;
  component: ComponentType<ModuleProps>;
}

export const MODULES: AdminModule[] = [
  {
    key: "dashboard",
    label: "داشبورد",
    description: "نمای کلی آمار سایت و آخرین ثبت‌نام‌ها",
    icon: LayoutDashboard,
    component: DashboardModule,
  },
  {
    key: "stats",
    label: "آمار و نمودارها",
    description: "کاربران آنلاین، بازدید سایت، ثبت‌نام و ورود — نمودارهای روزانه و ساعتی",
    icon: BarChart3,
    component: StatsModule,
  },
  {
    key: "homepageSections",
    label: "مدیریت صفحه اول",
    description:
      "نمایش/مخفی‌سازی ۸ سکشن صفحه‌ی اصلی در موبایل، تبلت و دسکتاپ + زیرمجموعه‌ی «انیمیشن‌ها»ی هیرو",
    icon: LayoutTemplate,
    component: HomepageSectionsModule,
  },
  {
    key: "courses",
    label: "دوره‌ها",
    description: "مدیریت دوره‌های آنلاین، حضوری و ترکیبی",
    icon: GraduationCap,
    component: CoursesModule,
  },
  {
    key: "videos",
    label: "ویدئوها",
    description: "مدیریت ویدئوها و لیست‌های پخش آموزشی سایت",
    icon: MonitorPlay,
    component: VideosModule,
  },
  {
    key: "exams",
    label: "آزمون‌ها",
    description: "آزمون‌های دوره‌ای، آزاد و رمزدار — سوالات، پاسخ‌ها و تصحیح تشریحی",
    icon: ClipboardCheck,
    component: ExamsModule,
  },
  {
    key: "certificates",
    label: "صدور گواهینامه",
    description: "صدور گواهینامه برای کاربران — بارگذاری فایل (PDF یا تصویر) یا ثبت لینک مستقیم آن و تخصیص به کاربر و (اختیاری) دوره",
    icon: Award,
    component: CertificatesModule,
  },
  {
    key: "samples",
    label: "نمونه سوالات",
    description: "مدیریت دسته‌بندی‌ها و بارگذاری نمونه سوالات (تصویر، PDF، ویدئو)",
    icon: FileQuestion,
    component: SamplesModule,
  },
  {
    key: "headerFooter",
    label: "ویرایش هدر و فوتر",
    description: "مدیریت لینک‌ها و دکمه‌های هدر و فوتر + فونت هرکدام",
    icon: PanelTop,
    component: HeaderFooterModule,
  },
  {
    key: "registerPage",
    label: "صفحه ثبت نام در دوره‌ها",
    description:
      "مدیریت مسیر ثبت‌نام (کارت‌های دوره → صفحه‌ی دوره → ثبت‌نام و پرداخت) — متن‌ها، قوانین و قفل صفحه",
    icon: ClipboardPen,
    component: RegisterPageModule,
  },
  {
    key: "promoBanners",
    label: "بنر تخفیف",
    description: "کمپین‌های بنر زمان‌دار بالای هدر — زمان‌بندی جلالی، کد تخفیف متصل و پیش‌نمایش زنده",
    icon: Megaphone,
    component: PromoBannersModule,
  },
  {
    key: "mobileNav",
    label: "تنظیمات منوی موبایل",
    description:
      "مدیریت دکمه‌های منوی پایین موبایل — متن، لینک، آیکون (آپلود SVG)، شماره‌ی تماس و جایگاه دکمه‌ها",
    icon: Smartphone,
    component: MobileNavModule,
  },
  {
    key: "testimonials",
    label: "نظرات کاربران",
    description: "مدیریت نظرات و تجربه‌های کاربران",
    icon: MessagesSquare,
    component: TestimonialsModule,
  },
  {
    key: "enrollments",
    label: "مدیریت پیش‌ثبت‌نام‌ها",
    description: "لیست پیش‌ثبت‌نام‌های دریافت‌شده و وضعیت پرداخت هر مورد",
    icon: ClipboardList,
    component: EnrollmentsModule,
  },
  {
    key: "exercises",
    label: "تمرین‌ها",
    description: "دسته‌بندی تمرین‌ها، اختصاص به دوره‌ها و مدیریت تمرین‌ها با پیوست",
    icon: Dumbbell,
    component: ExercisesModule,
  },
  {
    key: "payment",
    label: "تنظیمات درگاه پرداخت",
    description: "درگاه پرداخت، طرح اقساطی و کدهای تخفیف پیش‌ثبت‌نام",
    icon: CreditCard,
    component: PaymentModule,
  },
  {
    key: "payments",
    label: "پرداختی‌ها",
    description:
      "پرداخت‌های نقدی، وضعیت اقساط کاربران و اقساط باقیمانده — تسویه‌ی دستی و مدیریت پرداخت‌های هر کاربر",
    icon: Wallet,
    component: PaymentsModule,
  },
  {
    key: "users",
    label: "مدیریت کاربران",
    description: "کاربران سایت، وضعیت حساب و اساتید آکادمی",
    icon: Users,
    component: UsersModule,
  },
  {
    key: "usersExcel",
    label: "خروجی اکسل کاربران",
    description:
      "دانلود اکسل دانشجویان دوره (با بدهی باقی‌مانده)، اعضای کلاس، شماره تماس‌ها برای ارسال پیامک (قالب ملی پیامک) و کل کاربران",
    icon: FileSpreadsheet,
    component: UsersExcelModule,
  },
  {
    key: "classes",
    label: "کلاس‌ها",
    description: "تعریف کلاس‌ها و لینک دعوت یکتا — عضویت کاربران از طریق لینک دعوت",
    icon: School,
    component: ClassesModule,
  },
  {
    key: "streams",
    label: "مدیریت استریم",
    description: "برگزاری کلاس ویدئویی زنده برای دوره‌ها/کلاس‌ها — دعوت کاربران، چت، اخراج و گزارش اکسل حضور",
    icon: Radio,
    component: StreamsModule,
  },
  {
    key: "sms",
    label: "پنل پیامکی",
    description: "اتصال به ملی پیامک، ارسال پیامک و گزارش ارسال",
    icon: MessageSquare,
    component: SmsModule,
  },
  {
    key: "chat",
    label: "مدیریت چت",
    description: "گفتگو با کاربران سایت و تنظیمات چت‌بات پشتیبانی",
    icon: Bot,
    component: ChatModule,
  },
  {
    key: "appearance",
    label: "مدیریت ظاهر",
    description:
      "رنگ‌بندی، سایدبار و منوها، دکمه‌ها، فرم‌ها و فونت‌های سایت — با تفکیک حالت تیره/روشن و موبایل/تبلت/دسکتاپ + پیش‌نمایش زنده",
    icon: Palette,
    component: AppearanceModule,
  },
  {
    key: "gallery",
    label: "گالری",
    description: "آرشیو همه‌ی فایل‌های بارگذاری‌شده — دسته‌بندی فرمت، مرتب‌سازی تاریخ/حجم و مشخصات بارگذاری‌کننده",
    icon: Images,
    component: GalleryModule,
  },
  {
    key: "settings",
    label: "تنظیمات سایت",
    description: "هویت، اطلاعات تماس و پیکربندی عمومی",
    icon: Settings,
    component: SettingsModule,
  },
  {
    key: "backup",
    label: "بکاپ و بازیابی",
    description: "دانلود بکاپ داده‌ها و فایل‌ها + بازیابی از فایل بکاپ",
    icon: DatabaseBackup,
    component: BackupModule,
  },
  {
    key: "account",
    label: "حساب و امنیت",
    description: "تغییر رمز عبور مدیر و ابطال نشست‌های ورود",
    icon: ShieldCheck,
    component: AccountModule,
  },
];

/**
 * دسته‌های ناوبری سایدبار — آکاردئون تک‌باز: با کلیک روی عنوان دسته،
 * زیرمجموعه‌ها باز می‌شوند و دسته‌ی بازِ قبلی بسته می‌شود.
 * ماژول‌های خارج از دسته‌ها به‌صورت آیتم مستقل باقی می‌مانند.
 */
export interface NavCategory {
  key: string;
  label: string;
  icon: LucideIcon;
  items: ModuleKey[];
}

export const NAV_CATEGORIES: NavCategory[] = [
  {
    // دوره‌ها و کلاس‌ها — چرخه‌ی کامل آموزش: دوره‌ها، کلاس‌ها، آزمون‌ها و پیش‌ثبت‌نام‌ها
    key: "course-management",
    label: "دوره‌ها و کلاس‌ها",
    icon: GraduationCap,
    items: ["courses", "classes", "exams", "enrollments", "exercises"],
  },
  {
    key: "post-types",
    label: "پست تایپ‌ها",
    icon: FolderOpen,
    items: ["videos", "samples", "certificates"],
  },
  {
    key: "users-signup",
    label: "مدیریت کاربران",
    icon: BookUser,
    items: ["users", "payments", "usersExcel"],
  },
  {
    key: "connections",
    label: "اتصالات",
    icon: PlugZap,
    items: ["sms", "payment"],
  },
  {
    key: "pages",
    label: "مدیریت صفحات",
    icon: LayoutPanelTop,
    items: [
      "homepageSections",
      "headerFooter",
      "registerPage",
      "promoBanners",
      "mobileNav",
      "testimonials",
    ],
  },
];
