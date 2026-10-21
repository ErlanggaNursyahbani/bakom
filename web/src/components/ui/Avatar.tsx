import Image from "next/image";
import { cn } from "@/lib/cn";

/** Image columns as the DB returns them (officials.avatar_*, institutions.logo_*). Any row carrying them fits. */
export interface AvatarImages {
  avatarPath?: string | null;
  avatarCredit?: string | null;
  avatarSourceUrl?: string | null;
  logoPath?: string | null;
  logoCredit?: string | null;
  logoSourceUrl?: string | null;
}

export type AvatarPick =
  | { kind: "photo" | "logo"; src: string; credit: string | null; sourceUrl: string | null }
  | { kind: "initials" };

/** docs/avatars.md fallback: official photo -> institution logo -> initials monogram. */
export function pickAvatar(i: AvatarImages): AvatarPick {
  if (i.avatarPath) return { kind: "photo", src: i.avatarPath, credit: i.avatarCredit ?? null, sourceUrl: i.avatarSourceUrl ?? null };
  if (i.logoPath) return { kind: "logo", src: i.logoPath, credit: i.logoCredit ?? null, sourceUrl: i.logoSourceUrl ?? null };
  return { kind: "initials" };
}

// Rank / honorific tokens dropped before taking initials ("Brigjen TNI Honi Havana" -> "HH").
const PREFIX = new Set(["akbp", "akp", "kombes", "brigjen", "irjen", "komjen", "jenderal", "pol", "tni", "dr", "prof", "h"]);

/** Up to two initials. Single acronym ("JPPI") keeps two letters; a single name ("Guswanto") keeps one. */
export function initials(name: string): string {
  const words = name
    .replace(/\([^)]*\)/g, " ")
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}]/gu, ""))
    .filter(Boolean);
  let k = 0;
  while (k < words.length - 1 && PREFIX.has(words[k].toLowerCase())) k++;
  const core = words.slice(k);
  if (core.length === 0) return "?";
  if (core.length === 1) return core[0] === core[0].toUpperCase() ? core[0].slice(0, 2) : core[0][0].toUpperCase();
  return (core[0][0] + core[core.length - 1][0]).toUpperCase();
}

const SIZE = {
  28: { box: "size-7", text: "text-xs", square: "rounded-[6px]" },
  40: { box: "size-10", text: "text-sm", square: "rounded-[8px]" },
  64: { box: "size-16", text: "text-xl", square: "rounded-[12px]" },
} as const;

export interface AvatarProps {
  /** Person or institution name; used as alt text and for the monogram. */
  name: string;
  /** Monogram source when it differs from the name (an institution's abbr: "JPPI", not its full name). */
  monogram?: string;
  images?: AvatarImages;
  /** Monogram shape: rounded square for institutions, circle for people. Logos are always square. */
  institution?: boolean;
  size?: keyof typeof SIZE;
  className?: string;
}

/**
 * Official photo (circle), institution logo (white rounded chip in both themes: logos ship on white)
 * or an initials monogram on a neutral surface. Fixed box, so rows never shift while images load.
 */
export function Avatar({ name, monogram = name, images = {}, institution = false, size = 40, className }: AvatarProps) {
  const pick = pickAvatar(images);
  const s = SIZE[size];
  const shape = pick.kind === "logo" || (pick.kind === "initials" && institution) ? s.square : "rounded-full";
  const base = cn("shrink-0 ring-1 ring-line", s.box, shape, className);
  if (pick.kind === "initials") {
    return (
      <span role="img" aria-label={name} className={cn(base, "inline-grid place-items-center bg-sunken font-semibold text-fg-muted", s.text)}>
        <span aria-hidden>{initials(monogram)}</span>
      </span>
    );
  }
  return (
    <Image
      src={pick.src}
      alt={name}
      width={size}
      height={size}
      className={cn(base, pick.kind === "logo" ? "bg-white object-contain" : "bg-sunken object-cover")}
    />
  );
}

/** Attribution under a detail-view avatar: "Foto: <artist>, <license>, Wikimedia Commons", linked to the Commons page. */
export function AvatarCredit({ images, className }: { images: AvatarImages; className?: string }) {
  const pick = pickAvatar(images);
  if (pick.kind === "initials" || !pick.credit) return null;
  const text = `${pick.kind === "photo" ? "Foto" : "Logo"}: ${pick.credit}`;
  const cls = cn("text-xs leading-4 text-fg-subtle", className);
  return pick.sourceUrl && /^https:\/\//.test(pick.sourceUrl) ? (
    <a href={pick.sourceUrl} target="_blank" rel="noopener noreferrer" className={cn(cls, "underline decoration-line-strong underline-offset-2 hover:text-fg-muted")}>
      {text}
    </a>
  ) : (
    <span className={cn(cls, "block")}>{text}</span>
  );
}
