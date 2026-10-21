import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 px-4 text-center">
      <p className="eyebrow">404</p>
      <h1 className="text-xl font-bold text-fg">Halaman tidak ditemukan</h1>
      <Link href="/" className="text-sm font-semibold text-fg underline underline-offset-4">
        Kembali ke Hari Ini
      </Link>
    </div>
  );
}
