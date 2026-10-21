import "server-only";
import { buildDailyDraft, type BriefSection, type EditionDraftData } from "./template";

export type DraftSource = "template" | "llm";

/**
 * LLM DRAFTER HOOK — off by default.
 * Set BAKOM_LLM_DRAFTER=on to route "Buat draft dari edisi" through `llmDraft` below. It is not
 * implemented: wire a provider here, keep it grounded in `data` only (no invented numbers or quotes),
 * and return sections in the same shape as the template. Any failure falls back to the template.
 */
async function llmDraft(data: EditionDraftData): Promise<BriefSection[]> {
  void data;
  throw new Error("LLM drafter belum dikonfigurasi");
}

export async function draftDailyBrief(data: EditionDraftData): Promise<{ sections: BriefSection[]; source: DraftSource }> {
  if (process.env.BAKOM_LLM_DRAFTER === "on") {
    try {
      return { sections: await llmDraft(data), source: "llm" };
    } catch (err) {
      console.warn(`[reports] LLM drafter gagal, memakai templat: ${(err as Error).message}`);
    }
  }
  return { sections: buildDailyDraft(data), source: "template" };
}
