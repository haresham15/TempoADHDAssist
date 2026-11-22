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
