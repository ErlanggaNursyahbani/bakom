"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { LoginForm } from "@/components/auth/AuthForms";
import type { FormState } from "@/lib/auth/actions";
import { safeNext } from "@/lib/auth/redirect";
import { olrFetch } from "@/lib/olr/client/core";
import type { OlrAuthMode, OlrLoginResponse } from "@/lib/olr/types";

const ERRORS: Record<string, string> = {
  mfa_locked: "Terlalu banyak kode salah. Silakan masuk ulang.",
};

/** OLR build: the production login screen, posting to /api/olr/login (same rate limit, audit and demo mode). */
function Login() {
  const router = useRouter();
  const sp = useSearchParams();
  const next = sp.get("next") ?? undefined;
  const [mode, setMode] = useState<OlrAuthMode | null>(null);

  useEffect(() => {
    olrFetch<OlrAuthMode>("GET", "/api/olr/auth-mode")
      .then((r) => (r.data?.signedIn ? router.replace(safeNext(next ?? null)) : setMode(r.data)))
      .catch(() => null);
  }, [next, router]);

  async function submit(_prev: FormState, form: FormData): Promise<FormState> {
    const email = String(form.get("email") ?? "");
    const body = { email, password: String(form.get("password") ?? ""), remember: form.get("remember") === "on" };
    const r = await olrFetch<OlrLoginResponse>("POST", "/api/olr/login", body).catch(() => null);
    if (!r) return { error: "Server tidak terjangkau. Coba lagi.", email };
    if (!r.data) return { error: r.error ?? "Email atau kata sandi salah.", email };
    if (r.data.next !== "done") return { error: "Akun ini memerlukan MFA, yang belum tersedia di versi uji ini.", email };
    router.replace(safeNext(next ?? null));
    return { email };
  }

  const err = sp.get("e");
  return (
    <>
      <h1 className="font-display text-[26px] leading-8 font-black text-fg">Masuk ke Command Center</h1>
      <p className="mt-1 mb-6 text-sm text-fg-muted">
        {mode?.demo ? "Mode demo: masuk dengan akun demo, tanpa kode MFA." : "Gunakan akun yang diberikan administrator."}
      </p>
      <LoginForm next={next} initialError={err ? ERRORS[err] : undefined} submit={submit} />
    </>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <Login />
    </Suspense>
  );
}
