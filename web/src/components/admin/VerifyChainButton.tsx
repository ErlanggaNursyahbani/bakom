"use client";

import { useActionState } from "react";
import { ShieldCheck } from "lucide-react";
import { Chip } from "@/components/ui";
import { useAdminActions } from "./AdminActions";
import { fmtNumber } from "@/lib/format";
import { SubmitButton } from "./Form";

/** Recomputes the audit hash chain on the server and shows OK / broken-at-id. */
export function VerifyChainButton() {
  const [state, action] = useActionState(useAdminActions().verifyChain, {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <SubmitButton variant="secondary">
        <ShieldCheck aria-hidden className="size-4" />
        Verifikasi rantai
      </SubmitButton>
      <span role="status" aria-live="polite">
        {state.error && <Chip tone="negative">{state.error}</Chip>}
        {state.ok === true && (
          <Chip tone="positive" dot>
            Utuh · <span className="num">{fmtNumber(state.checked)}</span> entri
          </Chip>
        )}
        {state.ok === false && (
          <Chip tone="negative-solid">
            Rusak di entri #<span className="num">{state.brokenAt}</span>
          </Chip>
        )}
      </span>
    </form>
  );
}
