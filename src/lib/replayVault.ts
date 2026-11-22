export type LocalVentRecord = {
  id: string;
  created_at: string;
  transcript: string;
  ai_reply: string;
  session_mode?: string;
  closure_went_well?: string | null;
  closure_next_time?: string | null;
  locked_until?: string | null;
};

export function computeLockedUntil(now: Date, lockHours: number): string {
  return new Date(now.getTime() + lockHours * 3600_000).toISOString();
}

export function isSealed(
  e: { session_mode?: string; locked_until?: string | null },
  now: Date
): boolean {
  if (e.session_mode !== "replay_vault" || !e.locked_until) return false;
  const until = new Date(e.locked_until).getTime();
  return Number.isFinite(until) && now.getTime() < until;
}

export function formatSealLabel(lockedUntilIso: string): string {
  const t = new Date(lockedUntilIso).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
  return `Sealed until ${t} — loop closed`;
}

export const VAULT_SECONDS = 600;

export function vaultSecondsLeft(startedAtMs: number, nowMs: number): number {
  const left = VAULT_SECONDS - Math.floor((nowMs - startedAtMs) / 1000);
  return Math.max(0, Math.min(VAULT_SECONDS, left));
}

export function canSealVault(transcripts: string[]): boolean {
  return transcripts.some((t) => t.trim().length > 0);
}

export function vaultResponseAction(
  startedInVault: boolean,
  startedSession: number,
  currentSession: number
): "append" | "discard" | "open_vent" {
  if (!startedInVault) return "open_vent";
  return startedSession === currentSession ? "append" : "discard";
}
