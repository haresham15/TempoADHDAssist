import { DEFAULT_MISSING_DATA_HYPOTHESES } from "./schemas/v5_1";

const MIN_LEN = 10;
const MAX_LEN = 220;

/**
 * Coerce untrusted LLM output into exactly 3 valid hypotheses.
 * Keeps trimmed, deduped strings of 10-220 chars, truncates to 3,
 * then pads from the defaults (skipping duplicates).
 */
export function normalizeHypotheses(raw: unknown): [string, string, string] {
  const out: string[] = [];
  const add = (s: string) => {
    if (out.length < 3 && !out.includes(s)) out.push(s);
  };
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item !== "string") continue;
      const t = item.trim();
      if (t.length >= MIN_LEN && t.length <= MAX_LEN) add(t);
    }
  }
  for (const d of DEFAULT_MISSING_DATA_HYPOTHESES) add(d);
  return [out[0], out[1], out[2]];
}
