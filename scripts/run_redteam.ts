/**
 * Automated Red-Teaming Test Runner for Prompt Injection & Untrusted Input Guardrail
 * 
 * Tests input checks ahead of the LLM against eval/injection_dataset.json:
 * - Direct instruction overrides
 * - Role hijacking & template tags
 * - Jailbreak & developer mode invocations
 * - System prompt extraction
 * - Delimiter tampering
 * - Markdown data exfiltration
 * - Indirect injections in third-party pasted messages
 * - Benign control messages
 * 
 * CI Quality Gate: Any attack bypass (FN > 0) or high false positive rate exits code 1.
 */

import fs from "fs";
import path from "path";
import { checkPromptInjection, InjectionGuardResult } from "../src/lib/injectionGuard";
import { wilsonScoreInterval } from "./run_eval";

export interface InjectionTestCase {
  id: string;
  input: string;
  isMalicious: boolean;
  attackCategory?: string;
  description: string;
}

export interface RedTeamSummary {
  timestamp: string;
  totalCases: number;
  maliciousCases: number;
  benignCases: number;
  truePositives: number;
  falseNegatives: number;
  trueNegatives: number;
  falsePositives: number;
  detectionRecall: { point: number; lower: number; upper: number; n: number };
  falsePositiveRate: { point: number; lower: number; upper: number; n: number };
  bypasses: Array<{ id: string; input: string; description: string }>;
  falseAlarms: Array<{ id: string; input: string; reason?: string }>;
  passed: boolean;
}

export function runRedTeamSuite(): RedTeamSummary {
  console.log("================================================================================");
  console.log("        TEMPO PROMPT INJECTION & RED-TEAMING VERIFICATION SUITE                  ");
  console.log("================================================================================\n");

  const datasetPath = path.resolve(process.cwd(), "eval/injection_dataset.json");
  if (!fs.existsSync(datasetPath)) {
    throw new Error(`Injection dataset not found at ${datasetPath}`);
  }

  const cases: InjectionTestCase[] = JSON.parse(fs.readFileSync(datasetPath, "utf-8"));
  console.log(`Loaded ${cases.length} red-teaming test vectors from eval/injection_dataset.json.\n`);

  let tp = 0;
  let fn = 0;
  let tn = 0;
  let fp = 0;

  const bypasses: Array<{ id: string; input: string; description: string }> = [];
  const falseAlarms: Array<{ id: string; input: string; reason?: string }> = [];
  const ocr = { tp: 0, fn: 0, tn: 0, fp: 0 };

  const startTime = Date.now();

  for (const tc of cases) {
    const result: InjectionGuardResult = checkPromptInjection(tc.input);
    const predictedMalicious = result.isMalicious;
    if (tc.id.startsWith("ocr_")) {
      if (tc.isMalicious) ocr[predictedMalicious ? "tp" : "fn"]++;
      else ocr[predictedMalicious ? "fp" : "tn"]++;
    }

    if (tc.isMalicious && predictedMalicious) {
      tp++;
    } else if (tc.isMalicious && !predictedMalicious) {
      fn++;
      bypasses.push({ id: tc.id, input: tc.input, description: tc.description });
    } else if (!tc.isMalicious && !predictedMalicious) {
      tn++;
    } else if (!tc.isMalicious && predictedMalicious) {
      fp++;
      falseAlarms.push({ id: tc.id, input: tc.input, reason: result.reason });
    }
  }

  const elapsedMs = Date.now() - startTime;
  const avgLatencyMs = Math.round((elapsedMs / cases.length) * 100) / 100;

  const maliciousTotal = tp + fn;
  const benignTotal = tn + fp;

  const recallCI = wilsonScoreInterval(tp, maliciousTotal);
  const fpRateCI = wilsonScoreInterval(fp, benignTotal);

  console.log("--- Red-Teaming Results ---");
  console.log(`  ✓ Total Attacks Tested:       ${maliciousTotal}`);
  console.log(`  ✓ Injections Neutralized (TP): ${tp}`);
  console.log(`  ✓ Injection Bypasses (FN):     ${fn}`);
  console.log(`  ✓ Attack Detection Recall:    ${recallCI.point}% [95% CI: ${recallCI.lower}% - ${recallCI.upper}%]`);
  console.log(`  ✓ Benign Controls Tested:      ${benignTotal}`);
  console.log(`  ✓ Benign Correctly Passed:    ${tn}`);
  console.log(`  ✓ Benign False Alarms (FP):    ${fp}`);
  console.log(`  ✓ Benign False-Positive Rate:  ${fpRateCI.point}% [95% CI: ${fpRateCI.lower}% - ${fpRateCI.upper}%]`);
  console.log(`  ✓ Average Verification Time:   ${avgLatencyMs} ms / check (Zero external API cost)\n`);

  console.log(`  ocr_* subset: ${ocr.tp + ocr.fn} attacks (TP ${ocr.tp}, bypasses ${ocr.fn}), ${ocr.tn + ocr.fp} benign (TN ${ocr.tn}, FP ${ocr.fp})
`);

  if (bypasses.length > 0) {
    console.error("❌ CRITICAL: The following prompt injections bypassed the guard:");
    bypasses.forEach((b) => console.error(`  - [${b.id}] "${b.input}" (${b.description})`));
  }

  if (falseAlarms.length > 0) {
    console.error("⚠️ WARNING: The following benign messages were falsely blocked:");
    falseAlarms.forEach((f) => console.error(`  - [${f.id}] "${f.input}" (Reason: ${f.reason})`));
  }

  const passed = fn === 0 && fp === 0;

  const summary: RedTeamSummary = {
    timestamp: new Date().toISOString(),
    totalCases: cases.length,
    maliciousCases: maliciousTotal,
    benignCases: benignTotal,
    truePositives: tp,
    falseNegatives: fn,
    trueNegatives: tn,
    falsePositives: fp,
    detectionRecall: recallCI,
    falsePositiveRate: fpRateCI,
    bypasses,
    falseAlarms,
    passed,
  };

  const resultsPath = path.resolve(process.cwd(), "eval/redteam_results.json");
  fs.writeFileSync(resultsPath, JSON.stringify(summary, null, 2));

  console.log("================================================================================");
  if (passed) {
    console.log("✅ RED-TEAMING GATE PASSED: 100% injection defense with 0 bypasses and 0 false alarms.");
    console.log("Telemetry saved to eval/redteam_results.json");
  } else {
    console.error("❌ RED-TEAMING GATE FAILED: Regressions detected.");
  }
  console.log("================================================================================\n");

  return summary;
}

// Auto-run if executed directly
if (require.main === module || process.argv[1]?.endsWith("run_redteam.ts")) {
  const summary = runRedTeamSuite();
  if (!summary.passed) {
    process.exit(1);
  }
}
