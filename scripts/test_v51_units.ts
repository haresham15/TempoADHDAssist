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
import { decodedBytes } from "../src/lib/ocr";
import { normalizeHypotheses } from "../src/lib/missingData";
import { buildRsdInsertPayload } from "../src/lib/rsdSavePayload";
import { POST as rsdPOST } from "../src/app/api/rsd-buffer/route";
import { validateImageFile, stripDataUrlPrefix, nextModality, firstImageFromClipboard, isStaleResponse } from "../src/lib/screenshotIntake";
import { POST as ocrPOST } from "../src/app/api/v2/comm/extract-screenshot/route";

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

// ---- Task 8: isolated OCR endpoint ----
const PNG_1X1 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAAInRFWHRDb21tZW50AHRlbXBvIHRlc3QgZml4dHVyZSAxeDEgcG5nwX1GNwAAAAxJREFUeJxj+M/AAAADAQEAyf6S7wAAAABJRU5ErkJggg==";
function ocrReq(body: unknown, ip: string) {
  return new Request("http://localhost/api/v2/comm/extract-screenshot", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify(body),
  });
}
test("decodedBytes: 'QUJD' is 3, 'QUI=' is 2", () => {
  assert.equal(decodedBytes("QUJD"), 3);
  assert.equal(decodedBytes("QUI="), 2);
});
test("ocr route: image/gif -> 400", async () => {
  const res = await ocrPOST(ocrReq({ imageBase64: PNG_1X1, mimeType: "image/gif" }, "10.8.0.1"));
  assert.equal(res.status, 400);
});
test("ocr route: 7,000,001-char base64 -> 4xx", async () => {
  const res = await ocrPOST(ocrReq({ imageBase64: "A".repeat(7_000_001), mimeType: "image/png" }, "10.8.0.2"));
  assert.ok(res.status >= 400 && res.status < 500, `status ${res.status}`);
});
test("ocr route: decoded size over 5MB -> 413", async () => {
  const res = await ocrPOST(ocrReq({ imageBase64: "A".repeat(7_000_000), mimeType: "image/png" }, "10.8.0.4"));
  assert.equal(res.status, 413);
});
test("ocr route: no key -> 503 with vision_ocr span and traceparent", async () => {
  const saved = [process.env.GEMINI_API_KEY_TEMPO, process.env.GEMINI_API_KEY];
  delete process.env.GEMINI_API_KEY_TEMPO;
  delete process.env.GEMINI_API_KEY;
  try {
    const res = await ocrPOST(ocrReq({ imageBase64: PNG_1X1, mimeType: "image/png" }, "10.8.0.3"));
    assert.equal(res.status, 503);
    assert.ok(res.headers.get("traceparent"));
    assert.ok(res.headers.get("X-Tempo-Trace-Id"));
    const json = await res.json();
    assert.equal(json.error, "ocr_unavailable");
    assert.ok(json.trace.spans.some((s: { name: string }) => s.name === "vision_ocr"));
  } finally {
    if (saved[0] !== undefined) process.env.GEMINI_API_KEY_TEMPO = saved[0];
    if (saved[1] !== undefined) process.env.GEMINI_API_KEY = saved[1];
  }
});

test("ocr route: success path (stubbed Gemini) returns text, header key, no text in spans", async () => {
  const realFetch = globalThis.fetch;
  const savedKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "test-key";
  let seen: { url: string; key: string | null; temp: number } | null = null;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    seen = {
      url: String(url),
      key: new Headers(init?.headers).get("x-goog-api-key"),
      temp: JSON.parse(String(init?.body)).generationConfig.temperature,
    };
    return new Response(
      JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ extractedText: "SECRET-BODY please call me", senderContext: "boss" }) }] } }] }),
      { status: 200 }
    );
  }) as typeof fetch;
  try {
    const res = await ocrPOST(ocrReq({ imageBase64: PNG_1X1, mimeType: "image/png" }, "10.8.0.5"));
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.extractedText, "SECRET-BODY please call me");
    assert.equal(json.senderContext, "unknown");
    assert.ok(json.traceId);
    assert.ok(seen && !(seen as { url: string }).url.includes("key=") && (seen as { key: string }).key === "test-key" && (seen as { temp: number }).temp === 0);
    assert.ok(!JSON.stringify(json.trace).includes("SECRET-BODY"));
  } finally {
    globalThis.fetch = realFetch;
    if (savedKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = savedKey;
  }
});

// ---- Task 9: missing-data hypotheses ----
test("normalizeHypotheses pads a single valid item to 3 and keeps it first", () => {
  const out = normalizeHypotheses(["only one long enough item"]);
  assert.equal(out.length, 3);
  assert.equal(out[0], "only one long enough item");
  assert.equal(new Set(out).size, 3);
});
test("normalizeHypotheses returns defaults for junk input", () => {
  assert.deepEqual(normalizeHypotheses([1, null, "x"]), DEFAULT_MISSING_DATA_HYPOTHESES);
  assert.deepEqual(normalizeHypotheses("nope"), DEFAULT_MISSING_DATA_HYPOTHESES);
});
test("normalizeHypotheses truncates 4 valid items to the first 3", () => {
  const four = ["alpha explanation one", "bravo explanation two", "charlie explanation 3", "delta explanation four"];
  assert.deepEqual(normalizeHypotheses(four), four.slice(0, 3));
});
test("normalizeHypotheses drops a 300-char item", () => {
  const out = normalizeHypotheses(["x".repeat(300), "a valid short hypothesis"]);
  assert.equal(out[0], "a valid short hypothesis");
  assert.ok(out.every((h) => h.length <= 220));
});
test("normalizeHypotheses dedupes and trims", () => {
  const out = normalizeHypotheses(["  same hypothesis text ", "same hypothesis text"]);
  assert.equal(out[0], "same hypothesis text");
  assert.equal(new Set(out).size, 3);
});

test("rsd-buffer heuristic path returns 3 hypotheses and inputModality", async () => {
  const saved = [process.env.DEEPSEEK_API_KEY, process.env.GEMINI_API_KEY_TEMPO, process.env.GEMINI_API_KEY];
  delete process.env.DEEPSEEK_API_KEY; delete process.env.GEMINI_API_KEY_TEMPO; delete process.env.GEMINI_API_KEY;
  try {
    const res = await rsdPOST(new Request("http://x/api/rsd-buffer", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "9.9.9.9" },
      body: JSON.stringify({ message: "ok. we need to talk later.", inputModality: "screenshot" }),
    }));
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.deepEqual(json.missingDataHypotheses, DEFAULT_MISSING_DATA_HYPOTHESES);
    assert.equal(json.inputModality, "screenshot");
    const long = await rsdPOST(new Request("http://x/api/rsd-buffer", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "9.9.9.7" },
      body: JSON.stringify({ message: "ok ".repeat(1300) }),
    }));
    assert.equal(long.status, 200);
  } finally {
    if (saved[0] !== undefined) process.env.DEEPSEEK_API_KEY = saved[0];
    if (saved[1] !== undefined) process.env.GEMINI_API_KEY_TEMPO = saved[1];
    if (saved[2] !== undefined) process.env.GEMINI_API_KEY = saved[2];
  }
});
test("rsd-buffer rejects 4001-char input", async () => {
  const mk = (n: number) => new Request("http://x/api/rsd-buffer", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "9.9.9.8" },
    body: JSON.stringify({ message: "a".repeat(n) }),
  });
  assert.equal((await rsdPOST(mk(4001))).status, 400);
});

test("rsd save payload uses top-level columns, not distortions", () => {
  const p = buildRsdInsertPayload({
    originalMessage: "k.", translation: "tr", category: "manager", userId: "u1",
    emotion: "e", pattern: "p", userReframe: "r",
    inputModality: "screenshot", missingDataHypotheses: ["only one long enough item"],
  });
  assert.equal(p.input_modality, "screenshot");
  const hy = p.missing_data_hypotheses as string[];
  assert.equal(hy.length, 3);
  assert.equal(hy[0], "only one long enough item");
  assert.ok(!("input_modality" in (p.distortions as object)));
  assert.ok(!("missing_data_hypotheses" in (p.distortions as object)));
  assert.equal(buildRsdInsertPayload({ originalMessage: "k", translation: "t", category: "general", userId: null, inputModality: "bogus" }).input_modality, "text");
  assert.deepEqual(buildRsdInsertPayload({ originalMessage: "k", translation: "t", category: "general", userId: null }).missing_data_hypotheses, DEFAULT_MISSING_DATA_HYPOTHESES);
});

test("screenshotIntake: validateImageFile enforces mime and 5MB", () => {
  assert.equal(validateImageFile({ type: "image/png", size: 1000 }), null);
  assert.equal(validateImageFile({ type: "image/webp", size: 5 * 1024 * 1024 }), null);
  assert.ok(validateImageFile({ type: "image/gif", size: 10 }));
  assert.ok(validateImageFile({ type: "application/pdf", size: 10 }));
  assert.ok(validateImageFile({ type: "image/png", size: 5 * 1024 * 1024 + 1 }));
  assert.ok(validateImageFile({ type: "image/png", size: 0 }));
});

test("screenshotIntake: stripDataUrlPrefix returns bare base64", () => {
  assert.equal(stripDataUrlPrefix("data:image/png;base64,QUJD"), "QUJD");
  assert.equal(stripDataUrlPrefix("QUJD"), "QUJD");
});

test("screenshotIntake: modality resets only when textarea cleared", () => {
  assert.equal(nextModality("screenshot", "some text"), "screenshot");
  assert.equal(nextModality("screenshot", " \t "), "text");
  assert.equal(nextModality("screenshot", ""), "text");
  assert.equal(nextModality("text", "abc"), "text");
});

test("screenshotIntake: firstImageFromClipboard ignores text items", () => {
  const f = { name: "a" } as unknown as File;
  assert.equal(firstImageFromClipboard([{ kind: "string", type: "text/plain", getAsFile: () => null }]), null);
  assert.equal(firstImageFromClipboard([
    { kind: "string", type: "text/plain", getAsFile: () => null },
    { kind: "file", type: "image/png", getAsFile: () => f },
  ]), f);
  assert.equal(firstImageFromClipboard([{ kind: "file", type: "application/pdf", getAsFile: () => f }]), null);
});

test("screenshotIntake: isStaleResponse detects superseded requests", () => {
  assert.equal(isStaleResponse(3, 3), false);
  assert.equal(isStaleResponse(3, 4), true);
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
