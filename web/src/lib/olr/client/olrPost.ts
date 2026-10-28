"use client";

import { useCallback } from "react";
import { useToast } from "@/components/ui/Toast";
import { loginHref, olrFetch, OlrHttpError } from "./core";
import { invalidateOlr } from "./useOlr";

/**
 * POST JSON to an iMac mutation route (/api/olr/actions/<name>) and return its JSON. 401 → /login?next=…;
 * any other non-2xx throws OlrHttpError with the route's `error` message.
 */
export async function olrPost<T = unknown>(path: string, body?: unknown): Promise<T> {
  const r = await olrFetch<T>("POST", path, body).catch(() => {
    throw new OlrHttpError(0, "Server data tidak terjangkau.");
  });
  if (r.status === 401) {
    window.location.assign(loginHref());
    throw new OlrHttpError(401, r.error ?? "Tidak terautentikasi");
  }
  if (r.error !== null) throw new OlrHttpError(r.status, r.error);
  return r.data as T;
}

/**
 * olrPost with production-style feedback: error → toast (tone "error"), success → optional toast, then
 * invalidateOlr(`invalidate`) so the page refetches. Resolves to the response, or undefined on error.
 */
export function useOlrPost() {
  const { toast } = useToast();
  return useCallback(
    async <T = unknown>(path: string, body?: unknown, opts: { success?: string; invalidate?: string } = {}): Promise<T | undefined> => {
      try {
        const res = await olrPost<T>(path, body);
        if (opts.success) toast(opts.success, "success");
        if (opts.invalidate !== undefined) invalidateOlr(opts.invalidate);
        return res;
      } catch (e) {
        if (!(e instanceof OlrHttpError && e.status === 401)) toast(e instanceof Error ? e.message : String(e), "error");
        return undefined;
      }
    },
    [toast],
  );
}
