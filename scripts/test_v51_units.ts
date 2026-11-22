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
