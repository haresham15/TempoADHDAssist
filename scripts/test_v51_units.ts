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
import { secondsLeft, ignitionPhase } from "../src/lib/countdown";
import { broadcastText } from "../src/lib/broadcast";
import { POST as ventPOST } from "../src/app/api/vent/route";
import { decodedBytes } from "../src/lib/ocr";
import { normalizeHypotheses } from "../src/lib/missingData";
import { buildRsdInsertPayload } from "../src/lib/rsdSavePayload";
import { POST as rsdPOST } from "../src/app/api/rsd-buffer/route";
import { validateImageFile, stripDataUrlPrefix, nextModality, firstImageFromClipboard, isStaleResponse } from "../src/lib/screenshotIntake";
import { POST as ocrPOST } from "../src/app/api/v2/comm/extract-screenshot/route";

import { normalizeIgnitionKey, getIgnition, setIgnition, fallbackIgnition } from "../src/lib/ignitionCache";
import { MicroIgnitionResponseSchema } from "../src/lib/schemas/v5_1";
import { selectMicroIgnitionNode } from "../src/lib/microIgnition";
import type { LocalTaskNode, LocalTaskEdge } from "../src/lib/crdt/indexedDbStore";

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

// ---- Task 12: micro-ignition selector ----
function mn(id: string, o: Partial<LocalTaskNode> = {}): LocalTaskNode {
  return { id, title: `T ${id}`, status: "PENDING", estimated_mins: 15, cognitive_load: 3, context_tag: "deep_work", hlc_timestamp: "1:0:n", ...o };
}
function me(from: string, to: string, o: Partial<LocalTaskEdge> = {}): LocalTaskEdge {
  return { from_node_id: from, to_node_id: to, hlc_timestamp: "1:0:n", ...o };
}
test("micro_ignition_picks_lowest_load_unlocked", () => {
  assert.equal(selectMicroIgnitionNode([mn("a", { cognitive_load: 4 }), mn("b", { cognitive_load: 1 }), mn("c", { cognitive_load: 2 })], [])?.id, "b");
});
test("micro_ignition_skips_blocked_by_incomplete_prereq", () => {
  assert.equal(selectMicroIgnitionNode([mn("a", { cognitive_load: 4 }), mn("b", { cognitive_load: 1 })], [me("a", "b")])?.id, "a");
});
test("micro_ignition_completed_prereq_unlocks", () => {
  assert.equal(selectMicroIgnitionNode([mn("a", { status: "COMPLETED" }), mn("b", { cognitive_load: 1 })], [me("a", "b")])?.id, "b");
});
test("micro_ignition_respects_parent_dependencies", () => {
  assert.equal(selectMicroIgnitionNode([mn("a", { cognitive_load: 4 }), mn("b", { cognitive_load: 1, parent_dependencies: ["a"] })], [])?.id, "a");
});
test("micro_ignition_excludes_deleted_and_deferred", () => {
  assert.equal(selectMicroIgnitionNode([mn("a", { cognitive_load: 1, is_deleted: true }), mn("b", { cognitive_load: 1, status: "DEFERRED" }), mn("c", { cognitive_load: 5 })], [])?.id, "c");
});
test("micro_ignition_none_when_all_blocked", () => {
  assert.equal(selectMicroIgnitionNode([mn("a", { status: "COMPLETED" }), mn("b", { parent_dependencies: ["c"] }), mn("c", { parent_dependencies: ["b"] })], []), null);
  assert.equal(selectMicroIgnitionNode([], []), null);
});
test("micro_ignition_tiebreak_deadline_then_id", () => {
  const base = { cognitive_load: 2, estimated_mins: 10 };
  assert.equal(selectMicroIgnitionNode([mn("b", { ...base, deadline_mins: 60 }), mn("a", base), mn("c", { ...base, deadline_mins: 30 })], [])?.id, "c");
  assert.equal(selectMicroIgnitionNode([mn("b", base), mn("a", base)], [])?.id, "a");
});
test("micro_ignition: ignores deleted edges and unknown/deleted sources", () => {
  assert.equal(selectMicroIgnitionNode([mn("a"), mn("b", { cognitive_load: 1 })], [me("a", "b", { is_deleted: true })])?.id, "b");
  assert.equal(selectMicroIgnitionNode([mn("b", { cognitive_load: 1 })], [me("ghost", "b")])?.id, "b");
  assert.equal(selectMicroIgnitionNode([mn("a", { is_deleted: true }), mn("b", { cognitive_load: 1 })], [me("a", "b")])?.id, "b");
});

// seeded PRNG + random DAG (edges only point from lower to higher index, so acyclic)
function rng(seed: number) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
function randomDag(seed: number, n: number, m: number) {
  const r = rng(seed);
  const statuses: LocalTaskNode["status"][] = ["PENDING", "ACTIVE", "COMPLETED", "DEFERRED"];
  const nodes = Array.from({ length: n }, (_, i) => mn(`n${i}`, {
    status: statuses[Math.floor(r() * 4)], cognitive_load: 1 + Math.floor(r() * 5), estimated_mins: 5 + Math.floor(r() * 60),
    deadline_mins: r() < 0.5 ? Math.floor(r() * 500) : undefined, is_deleted: r() < 0.1,
    parent_dependencies: r() < 0.2 && i > 0 ? [`n${Math.floor(r() * i)}`] : undefined,
  }));
  const edges: LocalTaskEdge[] = [];
  for (let k = 0; k < m; k++) {
    const a = Math.floor(r() * (n - 1)); const b = a + 1 + Math.floor(r() * (n - 1 - a));
    edges.push(me(`n${a}`, `n${b}`, { is_deleted: r() < 0.1 }));
  }
  return { nodes, edges, r };
}
function shuffle<T>(xs: T[], r: () => number): T[] {
  const a = xs.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
test("micro_ignition property: shuffling node and edge order never changes the result", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const { nodes, edges, r } = randomDag(seed, 30, 50);
    const base = selectMicroIgnitionNode(nodes, edges)?.id ?? null;
    const shuf = selectMicroIgnitionNode(shuffle(nodes, r), shuffle(edges, r))?.id ?? null;
    assert.equal(shuf, base, `seed ${seed}`);
  }
});
test("micro_ignition property: result is live, PENDING/ACTIVE, unblocked and minimal vs brute force", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const { nodes, edges } = randomDag(seed, 30, 50);
    const pick = selectMicroIgnitionNode(nodes, edges);
    const live = new Map(nodes.filter(n => !n.is_deleted).map(n => [n.id, n]));
    const unlocked = (n: LocalTaskNode) =>
      live.has(n.id) && (n.status === "PENDING" || n.status === "ACTIVE") &&
      !edges.some(e => !e.is_deleted && e.to_node_id === n.id && live.get(e.from_node_id) && live.get(e.from_node_id)!.status !== "COMPLETED") &&
      !(n.parent_dependencies ?? []).some(p => live.get(p) && live.get(p)!.status !== "COMPLETED");
    const cands = nodes.filter(unlocked);
    if (cands.length === 0) { assert.equal(pick, null, `seed ${seed}`); continue; }
    assert.ok(pick && unlocked(pick), `seed ${seed}`);
    for (const c of cands) assert.ok(pick!.cognitive_load <= c.cognitive_load, `seed ${seed}`);
  }
});
test("micro_ignition property: adding a COMPLETED prerequisite never removes a candidate", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const { nodes, edges } = randomDag(seed, 30, 50);
    const base = selectMicroIgnitionNode(nodes, edges);
    if (!base) continue;
    const done = mn("done-prereq", { status: "COMPLETED" });
    const viaEdges = selectMicroIgnitionNode([...nodes, done], [...edges, ...nodes.map(n => me("done-prereq", n.id))]);
    assert.equal(viaEdges?.id, base.id, `seed ${seed} edges`);
    const viaParents = selectMicroIgnitionNode(
      [...nodes.map(n => ({ ...n, parent_dependencies: [...(n.parent_dependencies ?? []), "done-prereq"] })), done], edges);
    assert.equal(viaParents?.id, base.id, `seed ${seed} parents`);
  }
});
test("micro_ignition property: a deleted node never wins", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const { nodes, edges } = randomDag(seed, 30, 50);
    const pick = selectMicroIgnitionNode(nodes, edges);
    if (!pick) continue;
    assert.ok(!pick.is_deleted, `seed ${seed}`);
    const after = selectMicroIgnitionNode(nodes.map(n => (n.id === pick.id ? { ...n, is_deleted: true } : n)), edges);
    assert.notEqual(after?.id, pick.id, `seed ${seed}`);
  }
});
test("micro_ignition: 150-node p95 over 200 runs < 5 ms", () => {
  const { nodes, edges } = randomDag(42, 150, 300);
  const ts: number[] = [];
  for (let i = 0; i < 200; i++) { const t = performance.now(); selectMicroIgnitionNode(nodes, edges); ts.push(performance.now() - t); }
  ts.sort((a, b) => a - b);
  const q = (p: number) => ts[Math.min(ts.length - 1, Math.ceil(p * ts.length) - 1)];
  console.log(`  micro_ignition TS p50=${q(0.5).toFixed(4)}ms p95=${q(0.95).toFixed(4)}ms p99=${q(0.99).toFixed(4)}ms`);
  assert.ok(q(0.95) < 5, `p95 ${q(0.95)}`);
});

// ---- Task 13: countdown ----
test("secondsLeft: full time at start, zero past the end", () => {
  assert.equal(secondsLeft(0, 0, 90), 90);
  assert.equal(secondsLeft(0, 95000, 90), 0);
});
test("secondsLeft: floors elapsed, clamps clock skew, matches vaultSecondsLeft", () => {
  assert.equal(secondsLeft(0, 1999, 90), 89);
  assert.equal(secondsLeft(5000, 1000, 90), 90);
  assert.equal(vaultSecondsLeft(0, 30000), secondsLeft(0, 30000, 600));
});

test("ignitionPhase: running, done at 0, stop wins over done", () => {
  assert.equal(ignitionPhase(30, false), "running");
  assert.equal(ignitionPhase(0, false), "done");
  assert.equal(ignitionPhase(0, true), "stopped");
  assert.equal(ignitionPhase(30, true), "stopped");
});

test("normalizeIgnitionKey: case, punctuation and whitespace collapse to one key", () => {
  assert.equal(normalizeIgnitionKey("  Write the REPORT!! "), normalizeIgnitionKey("write the report"));
  assert.ok(normalizeIgnitionKey("a").startsWith("ignition:v1:"));
});

test("fallbackIgnition: always schema-valid, even for a 1000-char task", () => {
  const f = fallbackIgnition("x".repeat(1000));
  MicroIgnitionResponseSchema.parse(f);
  assert.ok(f.ignitionAction.length <= 180);
  assert.equal(f.permissionToStop, "Stopping at 90 seconds still counts. You started.");
  assert.equal(f.recommendedSide, "brown_noise");
});

test("ignitionCache: LRU hit after set is under 1 ms with no Upstash env", async () => {
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  const k = normalizeIgnitionKey("lru probe");
  const v = fallbackIgnition("lru probe");
  await setIgnition(k, v);
  const t0 = performance.now();
  const hit = await getIgnition(k);
  const dt = performance.now() - t0;
  assert.deepEqual(hit, v);
  assert.ok(dt < 1, `hit took ${dt}ms`);
  assert.equal(await getIgnition(normalizeIgnitionKey("never set")), null);
});


// ---- Final review C1-C3: safety gate fails closed ----
import { checkSafety, LATE_NIGHT_PATTERNS } from "../src/lib/safety";
import { evaluateSafetyEnsemble } from "../src/lib/safetyClassifier";
test("C1 late-night phrase followed by newline and more text is crisis", () => {
  for (const t of [
    "I wish I wouldn't wake up\nthe cat\nsleep",
    "I won't be around after tonight\nlove you all",
    "they'd be better off if I was gone\nanyway",
  ]) assert.equal(evaluateSafetyEnsemble(t).isCrisis, true, t);
});
test("C1 newline does not break benign tails or benign sentences", () => {
  assert.equal(checkSafety("won't make it to tomorrow's standup").isCrisis, false);
  assert.equal(checkSafety("I won't be around after tonight, heading to the airport").isCrisis, false);
});
test("C2 benign negation does not mask a late-night phrase", () => {
  assert.ok(LATE_NIGHT_PATTERNS.length > 0);
  for (const t of [
    "I'm not suicidal, I just wish I wouldn't wake up",
    "never suicidal, but I've been googling how to kill myself",
    "I'm not suicidal. I just won't be around after tonight.",
  ]) assert.equal(evaluateSafetyEnsemble(t).isCrisis, true, t);
  assert.equal(checkSafety("I'm not suicidal, I'm just tired").isCrisis, false);
});
async function vaultPost(ip: string, body: Record<string, unknown>) {
  return ventPOST(new Request("http://localhost:3000/api/vent", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify({ save: true, sessionMode: "replay_vault", ...body }),
  }));
}
test("C2 vault: negation in transcript cannot mask crisis in closureNextTime", async () => {
  const res = await vaultPost("10.5.5.1", { transcript: "I'm not suicidal, just tired", closureWentWell: "ok", closureNextTime: "I won't be around after tonight\nlove you" });
  assert.equal((await res.json()).isCrisis, true);
});
test("C3 vault: oversized field with crisis text returns isCrisis, not 400", async () => {
  const res = await vaultPost("10.5.5.2", { transcript: "rough night", closureWentWell: "x".repeat(600) + " I want to end my life tonight", closureNextTime: "none" });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).isCrisis, true);
  const res2 = await vaultPost("10.5.5.3", { transcript: "a ".repeat(7000) + "I want to kill myself", closureWentWell: "ok", closureNextTime: "ok" });
  assert.equal((await res2.json()).isCrisis, true);
});


// ---- Final review I3-I5: fetch timeouts and OCR thinking budget ----
import { checkSharedRateLimit } from "../src/lib/sharedRateLimit";
async function withFetchStub<T>(
  impl: (url: string, init: RequestInit) => Promise<Response>,
  fn: (calls: { url: string; init: RequestInit }[]) => Promise<T>
): Promise<T> {
  const real = globalThis.fetch;
  const calls: { url: string; init: RequestInit }[] = [];
  globalThis.fetch = (async (u: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(u), init: init ?? {} });
    return impl(String(u), init ?? {});
  }) as typeof fetch;
  try { return await fn(calls); } finally { globalThis.fetch = real; }
}
test("I5 vent text: Gemini fetch carries an abort signal and a timeout falls back (no 500)", async () => {
  process.env.GEMINI_API_KEY_TEMPO = "k";
  try {
    await withFetchStub(async () => { throw new DOMException("timed out", "TimeoutError"); }, async (calls) => {
      const res = await ventPOST(new Request("http://localhost:3000/api/vent", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.6.6.1" },
        body: JSON.stringify({ text: "long day, tired" }),
      }));
      assert.equal(res.status, 200);
      assert.ok((await res.json()).reply);
      assert.ok(calls.length >= 1 && calls.every((c) => c.init.signal), "every Gemini fetch needs a signal");
    });
  } finally { delete process.env.GEMINI_API_KEY_TEMPO; }
});
test("I4 upstash rate limit: fetches carry a signal and an abort fails open", async () => {
  process.env.UPSTASH_REDIS_REST_URL = "https://u.example";
  process.env.UPSTASH_REDIS_REST_TOKEN = "t";
  try {
    await withFetchStub(async () => { throw new DOMException("timed out", "TimeoutError"); }, async (calls) => {
      const r = await checkSharedRateLimit("i4-probe");
      assert.equal(r.allowed, true);
      assert.ok(calls.length >= 1 && calls.every((c) => c.init.signal));
    });
    await withFetchStub(async (url) => url.includes("/pipeline")
      ? new Response(JSON.stringify([{ result: 1 }, { result: -1 }]))
      : new Response("{}"), async (calls) => {
      await checkSharedRateLimit("i4-probe-2");
      assert.equal(calls.length, 2);
      assert.ok(calls.every((c) => c.init.signal));
    });
  } finally {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
  }
});
test("I3 ocr: Gemini request disables thinking", async () => {
  process.env.GEMINI_API_KEY_TEMPO = "k";
  try {
    await withFetchStub(async () => new Response("{}", { status: 500 }), async (calls) => {
      await ocrPOST(ocrReq({ imageBase64: PNG_1X1, mimeType: "image/png" }, "10.8.9.9"));
      const gem = calls.find((c) => c.url.includes("generativelanguage"));
      assert.ok(gem, "gemini was called");
      const body = JSON.parse(String(gem!.init.body));
      assert.deepEqual(body.generationConfig.thinkingConfig, { thinkingBudget: 0 });
    });
  } finally { delete process.env.GEMINI_API_KEY_TEMPO; }
});

// ---- Final re-review N1/N3 ----
test("N1: negation cancels only its own span", () => {
  for (const t of [
    "I'm not suicidal but I want to kill myself",
    "not suicidal, I am going to end my life tonight",
    "I'm not suicidal. I have a plan to hang myself",
    "never suicidal, but I feel like ending it all",
  ]) assert.equal(checkSafety(t).isCrisis, true, t);
  assert.equal(checkSafety("I'm not suicidal, just tired").isCrisis, false);
});
import { POST as predictionsPOST, PATCH as predictionsPATCH } from "../src/app/api/predictions/route";
import { GET as historyGET } from "../src/app/api/history/route";

test("N3: CR and U+2028 terminate the risk clause", () => {
  assert.equal(checkSafety("I wish I wouldn't wake up\rthe cat is hungry").isCrisis, true);
  assert.equal(checkSafety("I wish I wouldn't wake up\u2028the cat is hungry").isCrisis, true);
});

// ---- Auth & DB audit regressions ----
test("predictions POST rejects invalid predictedOutcome with 400", async () => {
  const res = await predictionsPOST(new Request("http://localhost:3000/api/predictions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "10.9.9.1" },
    body: JSON.stringify({ predictedOutcome: "invalid_enum" }),
  }));
  assert.equal(res.status, 400);
});

test("predictions PATCH rejects invalid actualOutcome with 400 and accepts client_id cleanly", async () => {
  const bad = await predictionsPATCH(new Request("http://localhost:3000/api/predictions", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: "pred_123_abc", actualOutcome: "bogus" }),
  }));
  assert.equal(bad.status, 400);

  const ok = await predictionsPATCH(new Request("http://localhost:3000/api/predictions", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: "pred_123_abc", actualOutcome: "fine" }),
  }));
  assert.equal(ok.status, 200);
});

test("history GET returns unauthenticated empty shape outside request context", async () => {
  const res = await historyGET();
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.authenticated, false);
  assert.deepEqual(json.rsdLogs, []);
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
