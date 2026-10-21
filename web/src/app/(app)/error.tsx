"use client";

import { CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";

export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <EmptyState
      icon={<CircleAlert aria-hidden className="size-6 text-negative-fg" />}
      title="Terjadi kesalahan saat memuat halaman"
      description="Coba lagi. Jika berulang, hubungi administrator — kejadian ini tercatat di log server."
      action={
        <Button variant="secondary" onClick={reset}>
          Coba lagi
        </Button>
      }
    />
  );
}
