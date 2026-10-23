import {
  BookOpen,
  Building2,
  Crown,
  FileText,
  Flag,
  HeartPulse,
  Landmark,
  LayoutDashboard,
  Network,
  Newspaper,
  ScrollText,
  Settings,
  Users,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  /** Short scope, matched by the command palette search. */
  section: string;
  /** The one question this screen answers (command palette sublabel). */
  question: string;
  icon: LucideIcon;
}

/** The eight numbered modules ("MODUL UTAMA"); the number is the position + 1 and its hotkey. */
export const PRODUCT_NAV: NavItem[] = [
  { href: "/", label: "Command Overview", section: "Situasi nasional", question: "Apa yang harus saya tahu pagi ini?", icon: LayoutDashboard },
  { href: "/presiden", label: "President Watch", section: "Presiden & Wapres", question: "Bagaimana Presiden dan Wapres diberitakan?", icon: Crown },
  { href: "/kl", label: "K/L Watch", section: "K/L & pejabat", question: "Siapa bicara apa, dan apakah sejalan?", icon: Landmark },
  { href: "/media", label: "Media & Social Watch", section: "Berita & medsos", question: "Media mana yang membentuk narasi?", icon: Newspaper },
  { href: "/program", label: "Program Prioritas", section: "Program unggulan", question: "Bagaimana persepsi program prioritas?", icon: Flag },
  { href: "/isu", label: "Issue & Actor Discovery", section: "Isu & aktor", question: "Isu mana yang paling viral, dan siapa aktornya?", icon: Network },
  { href: "/laporan", label: "Generate Report", section: "Laporan & brief", question: "Brief mana yang perlu disusun, disetujui, diterbitkan?", icon: FileText },
  { href: "/org", label: "Organisasi Deputi I", section: "Penugasan & follow-up", question: "Siapa menindaklanjuti apa, dan sampai kapan?", icon: Building2 },
];

/** "SISTEM" group, for everyone. */
export const SYSTEM_NAV: NavItem[] = [
  { href: "/panduan", label: "Knowledge Management", section: "Panduan & referensi", question: "Bagaimana Viral Meter dan level eskalasi dihitung?", icon: BookOpen },
];

/** "SISTEM" group, admins only. */
export const ADMIN_NAV: NavItem[] = [
  { href: "/admin/pengguna", label: "Pengguna", section: "Admin", question: "Siapa punya akses?", icon: Users },
  { href: "/admin/log", label: "Log Audit", section: "Admin", question: "Siapa melakukan apa, kapan?", icon: ScrollText },
  { href: "/admin/kesehatan", label: "Kesehatan Sistem", section: "Admin", question: "Apakah data hari ini lengkap dan segar?", icon: HeartPulse },
  { href: "/admin/pengaturan", label: "Pengaturan", section: "Admin", question: "Ambang Viral Meter dan aturan persetujuan", icon: Settings },
];

export function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

/** Top-bar title for a path: the matching menu item, else an account/system label. */
export function pageTitle(pathname: string): string {
  const item = [...PRODUCT_NAV, ...SYSTEM_NAV, ...ADMIN_NAV].find((n) => isActive(pathname, n.href));
  if (item) return item.label;
  return pathname.startsWith("/profil") ? "Profil & keamanan" : "COMINT";
}
