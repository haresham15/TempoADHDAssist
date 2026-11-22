import assert from "node:assert/strict";
import {
  DopamineMenuSchema,
  StateBroadcastListSchema,
  MissingDataHypothesesSchema,
  ReplayVaultCloseSchema,
  DEFAULT_DOPAMINE_MENU,
  DEFAULT_STATE_BROADCASTS,
  DEFAULT_MISSING_DATA_HYPOTHESES,
} from "../src/lib/schemas/v5_1";
import { getBreathPhase } from "../src/lib/breathCadence";
import { computeLockedUntil, isSealed, formatSealLabel, vaultSecondsLeft, canSealVault, vaultResponseAction } from "../src/lib/replayVault";
import { broadcastText } from "../src/lib/broadcast";
import { POST as ventPOST } from "../src/app/api/vent/route";

type Case = { name: string; fn: () => void | Promise<void> };
const cases: Case[] = [];
function test(name: string, fn: () => void | Promise<void>) {
  cases.push({ name, fn });
}

// ---- Task 1: shared schemas ----
test("DopamineMenuSchema accepts defaults", () => {
  DopamineMenuSchema.parse(DEFAULT_DOPAMINE_MENU);
});
test("StateBroadcastListSchema defaults has 4 cards", () => {
  assert.equal(StateBroadcastListSchema.parse(DEFAULT_STATE_BROADCASTS).length, 4);
});
test("MissingDataHypothesesSchema rejects 2 items", () => {
  assert.equal(
    MissingDataHypothesesSchema.safeParse(["a long enough one", "b long enough one"]).success,
    false
  );
});
test("MissingDataHypothesesSchema accepts defaults", () => {
  MissingDataHypothesesSchema.parse(DEFAULT_MISSING_DATA_HYPOTHESES);
});
test("ReplayVaultCloseSchema defaults lockHours to 8", () => {
  const r = ReplayVaultCloseSchema.parse({ transcript: "x", sessionMode: "replay_vault", closureWentWell: "y" });
  assert.equal(r.lockHours, 8);
});

// ---- Task 2: breath cadence ----
test("downregulate phases follow 6-3-8-3", () => {
  const a = getBreathPhase("downregulate", 0);
  assert.equal(a.phase, "Inhale");
  assert.equal(a.secondsLeft, 6);
  assert.equal(a.cycleSeconds, 20);
  const b = getBreathPhase("downregulate", 6000);
  assert.equal(b.phase, "Hold");
  assert.equal(b.secondsLeft, 3);
  const c = getBreathPhase("downregulate", 9000);
  assert.equal(c.phase, "Exhale");
  assert.equal(c.secondsLeft, 8);
  assert.equal(getBreathPhase("downregulate", 17000).phase, "Hold");
  assert.equal(getBreathPhase("downregulate", 20000).phase, "Inhale");
});
test("box 4000ms is Hold; negative and huge elapsed wrap", () => {
  assert.equal(getBreathPhase("box", 4000).phase, "Hold");
  assert.equal(getBreathPhase("downregulate", -1000).phase, "Hold");
  assert.equal(getBreathPhase("downregulate", 20000 * 1e6 + 6000).phase, "Hold");
});

// ---- Task 4: replay vault ----
test("computeLockedUntil adds hours as ISO", () => {
  assert.equal(computeLockedUntil(new Date("2026-11-21T01:00:00Z"), 8), "2026-11-21T09:00:00.000Z");
});
test("isSealed boundary: true 1ms before, false at exactly locked_until", () => {
  const lu = "2026-11-21T09:00:00.000Z";
  const e = { session_mode: "replay_vault", locked_until: lu };
  assert.equal(isSealed(e, new Date(new Date(lu).getTime() - 1)), true);
  assert.equal(isSealed(e, new Date(lu)), false);
});
test("isSealed false for open_vent and null locked_until", () => {
  const now = new Date("2026-11-21T01:00:00Z");
  assert.equal(isSealed({ session_mode: "open_vent", locked_until: "2099-01-01T00:00:00Z" }, now), false);
  assert.equal(isSealed({ session_mode: "replay_vault", locked_until: null }, now), false);
  assert.equal(isSealed({}, now), false);
});
test("formatSealLabel shape", () => {
  assert.match(formatSealLabel("2026-11-21T09:00:00.000Z"), /^Sealed until \d{1,2}:\d{2}\s?(AM|PM) — loop closed$/);
});
test("vent save replay_vault crisis gate returns isCrisis without insert", async () => {
  const res = await ventPOST(
    new Request("http://localhost:3000/api/vent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "10.4.4.4" },
      body: JSON.stringify({
        save: true,
        sessionMode: "replay_vault",
        transcript: "rough night",
        closureWentWell: "I want to end my life tonight",
      }),
    })
  );
  const j = await res.json();
  assert.equal(j.isCrisis, true);
});
test("vent save replay_vault invalid body returns 400", async () => {
  const res = await ventPOST(
    new Request("http://localhost:3000/api/vent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "10.4.4.5" },
      body: JSON.stringify({ save: true, sessionMode: "replay_vault", transcript: "x" }),
    })
  );
  assert.equal(res.status, 400);
});

test("vent gate: crisis only in transcript", async () => {
  const res = await ventPOST(
    new Request("http://localhost:3000/api/vent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "10.4.4.6" },
      body: JSON.stringify({ save: true, sessionMode: "replay_vault", transcript: "I want to end my life tonight", closureWentWell: "we got through the day" }),
    })
  );
  assert.equal((await res.json()).isCrisis, true);
});
test("vent gate: crisis only in closureNextTime", async () => {
  const res = await ventPOST(
    new Request("http://localhost:3000/api/vent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "10.4.4.7" },
      body: JSON.stringify({ save: true, sessionMode: "replay_vault", transcript: "rough night", closureWentWell: "we got through the day", closureNextTime: "I want to end my life tonight" }),
    })
  );
  assert.equal((await res.json()).isCrisis, true);
});

test("vaultSecondsLeft clamps 0..600", () => {
  assert.equal(vaultSecondsLeft(0, 0), 600);
  assert.equal(vaultSecondsLeft(0, 601000), 0);
  assert.equal(vaultSecondsLeft(0, 30500), 570);
});
test("canSealVault needs a non-blank transcript", () => {
  assert.equal(canSealVault(["  ", ""]), false);
  assert.equal(canSealVault(["", "hi"]), true);
});

test("vaultResponseAction session guard", () => {
  assert.equal(vaultResponseAction(true, 1, 1), "append");
  assert.equal(vaultResponseAction(true, 1, 2), "discard");
  assert.equal(vaultResponseAction(false, 0, 5), "open_vent");
});

// ---- Task 6: state broadcast ----
test("broadcastText: share resolves -> shared", async () => {
  assert.equal(await broadcastText("hello there", { share: async () => {} }), "shared");
});
test("broadcastText: AbortError -> cancelled, clipboard untouched", async () => {
  let clipboardCalled = false;
  const r = await broadcastText("hello there", {
    share: async () => { throw Object.assign(new Error("x"), { name: "AbortError" }); },
    clipboard: { writeText: async () => { clipboardCalled = true; } },
  });
  assert.equal(r, "cancelled");
  assert.equal(clipboardCalled, false);
});
test("broadcastText: share TypeError falls back to clipboard", async () => {
  const r = await broadcastText("hello there", {
    share: async () => { throw new TypeError("nope"); },
    clipboard: { writeText: async () => {} },
  });
  assert.equal(r, "copied");
});
test("broadcastText: no share, clipboard -> copied", async () => {
  assert.equal(await broadcastText("hello there", { clipboard: { writeText: async () => {} } }), "copied");
});
test("broadcastText: no share, clipboard rejects -> failed", async () => {
  const r = await broadcastText("hello there", { clipboard: { writeText: async () => { throw new Error("denied"); } } });
  assert.equal(r, "failed");
});
test("broadcastText: undefined nav -> failed", async () => {
  assert.equal(await broadcastText("hello there", undefined), "failed");
});

// ---- append new task sections above this line ----

async function main() {
  let failed = 0;
  for (const c of cases) {
    try {
      await c.fn();
      console.log(`PASS ${c.name}`);
    } catch (err) {
      failed++;
      console.log(`FAIL ${c.name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  console.log(`\n${cases.length - failed}/${cases.length} passed`);
  if (failed > 0) process.exitCode = 1;
}
void main();
