export type BroadcastResult = "shared" | "copied" | "cancelled" | "failed";

type BroadcastNav = {
  share?: (data: ShareData) => Promise<void>;
  clipboard?: { writeText: (text: string) => Promise<void> };
};

export async function broadcastText(
  text: string,
  nav: BroadcastNav | undefined
): Promise<BroadcastResult> {
  if (!nav) return "failed";
  if (typeof nav.share === "function") {
    try {
      await nav.share({ text });
      return "shared";
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return "cancelled";
      if ((err as { name?: string } | null)?.name === "AbortError") return "cancelled";
    }
  }
  if (nav.clipboard && typeof nav.clipboard.writeText === "function") {
    try {
      await nav.clipboard.writeText(text);
      return "copied";
    } catch {
      return "failed";
    }
  }
  return "failed";
}
