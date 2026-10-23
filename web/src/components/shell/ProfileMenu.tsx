"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LogOut, UserRound } from "lucide-react";
import { logoutAction } from "@/lib/auth/actions";

/** Role names as shown to users; an unknown role shows as stored. */
const ROLE_LABEL: Record<string, string> = { admin: "Admin", user: "Pengguna" };

/** Avatar button with the account menu: name, email, role, Profil, Logout. Closes on outside click and Esc. */
export function ProfileMenu({ name, email, role }: { name: string; email: string; role: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const initials = (name || email).split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((s) => s[0]!.toUpperCase()).join("");

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="profile-menu"
        aria-label={`${initials} · Menu akun`}
        className="inline-flex size-10 items-center justify-center rounded-full bg-brand text-sm font-bold text-on-brand ring-2 ring-transparent ring-offset-2 ring-offset-bg transition-[background-color,box-shadow] duration-[var(--dur-fast)] hover:bg-brand-hover aria-expanded:ring-line-strong"
      >
        {initials}
      </button>
      {open && (
        <div
          id="profile-menu"
          className="absolute right-0 z-40 mt-2 w-64 origin-top-right animate-[rise-in_var(--dur-fast)_var(--ease-out)] rounded-[var(--radius-md)] border border-line bg-surface p-1.5 shadow-2"
        >
          <div className="px-3 py-2">
            <p className="truncate text-sm font-bold text-fg">{name || email}</p>
            <p className="truncate text-xs text-fg-subtle">{email}</p>
            <p className="mt-1.5 inline-flex rounded-full bg-accent-soft px-2 py-0.5 font-display text-xs font-extrabold text-accent-fg">
              {ROLE_LABEL[role] ?? role}
            </p>
          </div>
          <div className="my-1 h-px bg-line" />
          <Link
            href="/profil"
            onClick={() => setOpen(false)}
            className="flex h-10 items-center gap-2 rounded-[var(--radius-sm)] px-3 text-sm font-semibold text-fg hover:bg-sunken"
          >
            <UserRound aria-hidden className="size-4" /> Profil
          </Link>
          <form action={logoutAction}>
            <button
              type="submit"
              className="flex h-10 w-full items-center gap-2 rounded-[var(--radius-sm)] px-3 text-sm font-semibold text-negative-fg hover:bg-negative-soft"
            >
              <LogOut aria-hidden className="size-4" /> Logout
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
