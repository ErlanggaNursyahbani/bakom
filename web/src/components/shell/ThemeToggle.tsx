"use client";

import { useState } from "react";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/cn";
import { THEME_COOKIE, type Theme } from "@/lib/theme";

const ONE_YEAR = 60 * 60 * 24 * 365;

export function ThemeToggle({ initial, className }: { initial: Theme; className?: string }) {
  const [theme, setTheme] = useState<Theme>(initial);
  const next: Theme = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      onClick={() => {
        document.documentElement.dataset.theme = next;
        document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=${ONE_YEAR}; samesite=lax`;
        setTheme(next);
      }}
      aria-label={next === "dark" ? "Gunakan tema gelap" : "Gunakan tema terang"}
      className={cn(
        "inline-flex size-10 items-center justify-center rounded-[var(--radius-md)] transition-colors duration-[var(--dur-fast)]",
        className ?? "text-fg-muted hover:bg-sunken hover:text-fg active:bg-line",
      )}
    >
      {theme === "dark" ? <Sun aria-hidden className="size-5" /> : <Moon aria-hidden className="size-5" />}
    </button>
  );
}
