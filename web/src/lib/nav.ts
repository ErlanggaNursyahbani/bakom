import {
  BarChart3,
  FileText,
  Flame,
  Gauge,
  HeartPulse,
  Landmark,
  Newspaper,
  ScrollText,
  Settings,
  Users,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  /** The one question this screen answers (used in the command palette and as eyebrow). */
  question: string;
  icon: LucideIcon;
}

export const PRODUCT_NAV: NavItem[] = [
  { href: "/", label: "Hari Ini", question: "Apa yang harus saya tahu pagi ini?", icon: Gauge },
  { href: "/isu", label: "Isu", question: "Isu mana yang paling viral dan kenapa berubah?", icon: Flame },
  { href: "/tokoh", label: "Tokoh & K/L", question: "Siapa bicara apa, dan apakah sejalan?", icon: Landmark },
  { href: "/media", label: "Media & Bukti", question: "Media mana yang membentuk narasi?", icon: Newspaper },
  { href: "/program", label: "Program", question: "Bagaimana persepsi program prioritas?", icon: BarChart3 },
  { href: "/laporan", label: "Laporan", question: "Brief mana yang perlu disusun, disetujui, diterbitkan?", icon: FileText },
];

export const ADMIN_NAV: NavItem[] = [
  { href: "/admin/pengguna", label: "Pengguna", question: "Siapa punya akses?", icon: Users },
  { href: "/admin/log", label: "Log Audit", question: "Siapa melakukan apa, kapan?", icon: ScrollText },
  { href: "/admin/kesehatan", label: "Kesehatan Sistem", question: "Apakah data hari ini lengkap dan segar?", icon: HeartPulse },
  { href: "/admin/pengaturan", label: "Pengaturan", question: "Ambang Viral Meter dan aturan persetujuan", icon: Settings },
];

export function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
