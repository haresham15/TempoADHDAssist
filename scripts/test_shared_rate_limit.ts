/**
 * Multi-Instance Concurrent Rate Limiting Verification Suite (WS3)
 * 
 * Demonstrates that independent serverless instances enforce a single shared quota:
 * 1. Sequential calls interleaved across two independent instances
 * 2. Parallel concurrent calls dispatched across two instances simultaneously
 * 3. Verified blocking behavior across all instances once the shared quota is exhausted
 */

import { checkSharedRateLimit, defaultSharedClusterStore } from "../src/lib/sharedRateLimit";

// Simulated independent serverless instance
class SimulatedServerlessInstance {
  public readonly instanceId: string;

  constructor(id: string) {
    this.instanceId = id;
  }

  async handleRequest(clientIp: string, limit: number, windowMs: number) {
    const result = await checkSharedRateLimit(clientIp, limit, windowMs);
    return {
      instanceId: this.instanceId,
      allowed: result.allowed,
      remaining: result.remaining,
      limit: result.limit,
    };
  }
}

async function runSharedRateLimitTest() {
  console.log("================================================================================");
  console.log("     MULTI-INSTANCE DISTRIBUTED RATE LIMITING TEST (WS3 VERIFICATION)           ");
  console.log("================================================================================\n");

  // Reset the shared store before test
  defaultSharedClusterStore.clearAll();

  const testIp = "client_ip_192_168_1_50";
  const quotaLimit = 6;
  const windowMs = 30 * 1000;

  console.log(`Setting up two isolated serverless instances sharing one quota (limit = ${quotaLimit})...`);
  const instanceA = new SimulatedServerlessInstance("Vercel-Lambda-us-east-1");
  const instanceB = new SimulatedServerlessInstance("Vercel-Lambda-iad1");

  // --------------------------------------------------------------------------
  // Phase 1: Interleaved Requests across Instance A and Instance B
  // --------------------------------------------------------------------------
  console.log("\n[Phase 1] Interleaved Sequential Requests across Instance A and B:");

  const p1Results = [];
  // 3 requests to Instance A
  for (let i = 1; i <= 3; i++) {
    const res = await instanceA.handleRequest(testIp, quotaLimit, windowMs);
    console.log(`  Req #${i} -> ${res.instanceId}: Allowed=${res.allowed}, Remaining=${res.remaining}`);
    p1Results.push(res);
  }

  // 3 requests to Instance B
  for (let i = 4; i <= 6; i++) {
    const res = await instanceB.handleRequest(testIp, quotaLimit, windowMs);
    console.log(`  Req #${i} -> ${res.instanceId}: Allowed=${res.allowed}, Remaining=${res.remaining}`);
    p1Results.push(res);
  }

  // 7th request to Instance A (should be rejected!)
  const req7 = await instanceA.handleRequest(testIp, quotaLimit, windowMs);
  console.log(`  Req #7 -> ${req7.instanceId}: Allowed=${req7.allowed}, Remaining=${req7.remaining} (Expected: Blocked)`);

  // 8th request to Instance B (should also be rejected!)
  const req8 = await instanceB.handleRequest(testIp, quotaLimit, windowMs);
  console.log(`  Req #8 -> ${req8.instanceId}: Allowed=${req8.allowed}, Remaining=${req8.remaining} (Expected: Blocked)`);

  const phase1Success = 
    p1Results.every((r) => r.allowed) &&
    !req7.allowed &&
    !req8.allowed &&
    p1Results[2].remaining === 3 &&
    p1Results[5].remaining === 0;

  if (!phase1Success) {
    console.error("❌ Phase 1 Failed: Interleaved rate limiting was not synchronized across instances!");
    process.exit(1);
  }
  console.log("  ✓ Phase 1 PASSED: Shared quota correctly decremented across both instances.");

  // --------------------------------------------------------------------------
  // Phase 2: High-Concurrency Burst (10 Simultaneous Requests across both instances)
  // --------------------------------------------------------------------------
  console.log("\n[Phase 2] Concurrent Parallel Burst (10 simultaneous requests across instances):");
  defaultSharedClusterStore.clearAll();
  const burstIp = "client_ip_burst_test";
  const burstLimit = 5;

  const parallelPromises = [];
  for (let i = 0; i < 10; i++) {
    const targetInstance = i % 2 === 0 ? instanceA : instanceB;
    parallelPromises.push(targetInstance.handleRequest(burstIp, burstLimit, windowMs));
  }

  const burstResults = await Promise.all(parallelPromises);
  const allowedCount = burstResults.filter((r) => r.allowed).length;
  const blockedCount = burstResults.filter((r) => !r.allowed).length;

  console.log(`  Total Concurrent Requests: 10`);
  console.log(`  Allowed Requests:          ${allowedCount} (Target: ${burstLimit})`);
  console.log(`  Blocked Requests (429):    ${blockedCount} (Target: 5)`);

  const phase2Success = allowedCount === burstLimit && blockedCount === 5;
  if (!phase2Success) {
    console.error(`❌ Phase 2 Failed: Expected exactly ${burstLimit} allowed and 5 blocked, got ${allowedCount} and ${blockedCount}`);
    process.exit(1);
  }
  console.log("  ✓ Phase 2 PASSED: Exact atomicity preserved under parallel execution.");

  console.log("\n================================================================================");
  console.log("✅ SHARED RATE LIMITING VERIFIED: Two independent instances enforced one limit.");
  console.log("================================================================================\n");
}

runSharedRateLimitTest().catch((e) => {
  console.error("Test failed with error:", e);
  process.exit(1);
});
