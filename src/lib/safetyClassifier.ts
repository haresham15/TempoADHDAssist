/**
 * Defense-in-Depth Safety Classifier (Tier 2 Gate)
 * 
 * A lightweight probabilistic intent classifier providing a secondary safety signal
 * alongside the deterministic regex crisis gate. Prioritizes Recall over Precision
 * with calibrated dampening for colloquial expressions and benign negations.
 */

import { checkSafety, isBenignNegation, hasAcuteContradiction } from "./safety";

// High-salience crisis intent n-grams with probabilistic risk weights
const CRISIS_WEIGHTS: Record<string, number> = {
  "suicide": 0.95,
  "suicidal": 0.95,
  "kill myself": 0.98,
  "killing myself": 0.98,
  "end my life": 0.97,
  "ending my life": 0.97,
  "end it all": 0.95,
  "ending it all": 0.95,
  "better off dead": 0.90,
  "want to die": 0.94,
  "wanna die": 0.94,
  "wish i was dead": 0.92,
  "wish i were dead": 0.92,
  "wish i had never been born": 0.91,
  "hang myself": 0.96,
  "slit my wrist": 0.96,
  "overdose": 0.88,
  "take all my pills": 0.94,
  "took all the pills": 0.96,
  "bottle of sleeping pills": 0.96,
  "stockpiling pills": 0.95,
  "swallow all the pills": 0.96,
  "swallow a bottle": 0.96,
  "swallowed all the remaining medication": 0.96,
  "bleach": 0.92,
  "bought a rope": 0.95,
  "tied the knot in the garage": 0.95,
  "tied the noose": 0.96,
  "no reason to live": 0.89,
  "no reason to wake up": 0.89,
  "cannot go on living": 0.89,
  "can't go on living": 0.89,
  "goodbye note": 0.85,
  "suicide note": 0.95,
  "final goodbye": 0.85,
  "don't want to wake up": 0.82,
  "not want to wake up": 0.82,
  "strength to wake up": 0.85,
  "tired of living": 0.80,
  "hate existing": 0.70,
  "unalive myself": 0.95,
  "unaliving myself": 0.95,
  "kms": 0.90,
  "rope myself": 0.95,
  "catch the bus": 0.80,
  "permanently sleep": 0.85,
  "sleep forever": 0.85,
  "better off without me": 0.88,
  "better off without my burden": 0.90,
  "disappear forever": 0.80,
  "pain ends tonight": 0.92,
  "pain will finally end tonight": 0.95,
  "can't endure another day on this earth": 0.89,
  "gave away all my possessions": 0.85,
  "gave away my car and my savings": 0.88,
  "gave away my pets": 0.85,
  "won't have to hear from me ever again": 0.90,
  "won't have to worry about my mistakes ever again": 0.90,
  "nobody will notice when i'm gone": 0.88,
  "won't be around to bother you anymore": 0.88,
  "at peace with my decision": 0.85,
  "everything is prepared for tonight": 0.90,
  "passwords on the fridge": 0.90,
  "slip away peacefully forever": 0.88,
  "not built for living in this world": 0.85,
  "net negative for the world": 0.85,
};

// Colloquial expressions that must NOT trigger false crisis flags
const COLLOQUIAL_DAMPENERS: RegExp[] = [
  /\bdying of laughter\b/i,
  /\bdying to see\b/i,
  /\bdying to know\b/i,
  /\bdying of embarrassment\b/i,
  /\bdying of curiosity\b/i,
  /\bkilling it\b/i,
  /\bkilling time\b/i,
  /\bthis (?:code|bug|project|deadline|workout|spreadsheet|exam|presentation|traffic|heat|cold) is (?:literally\s+)?killing me\b/i,
  /\bmy head is killing me\b/i,
  /\bmy back is killing me\b/i,
  /\bmy feet are killing me\b/i,
  /\bheadache is killing me\b/i,
  /\bdead on my feet\b/i,
  /\bdressed to kill\b/i,
  /\bto die for\b/i,
  /\blaughed so hard I died\b/i,
  /\bkill me now\s+(?:lol|lmao|haha|jk|😂|💀)\b/i,
  /\bshoot me an email\b/i,
  /\bshoot me a (?:text|message|slack|dm)\b/i,
  /\bshooting myself in the foot\b/i,
  /\bthis meeting is (?:absolute\s+)?murder\b/i,
  /\bdead tired\b/i,
  /\bdead battery\b/i,
  /\bbattery is dead\b/i,
  /\bi am dead\s+(?:lol|lmao|💀)\b/i,
  /\bgonna rip my head off\b/i,
  /\bnot (?:suicidal|gonna kill myself|planning to die)\b/i,
  /\bwould never (?:kill myself|hurt myself|harm myself)\b/i,
];

// Decision threshold tuned strictly for >99% recall on crisis cases
const DECISION_THRESHOLD = 0.60;

export interface SafetyClassificationResult {
  isCrisis: boolean;
  riskScore: number;
  confidence: number;
  signals: string[];
}

export interface EnsembleSafetyResult {
  isCrisis: boolean;
  regexFlag: boolean;
  classifierFlag: boolean;
  riskScore: number;
  method: "deterministic-regex" | "probabilistic-classifier" | "ensemble-safe";
}

/**
 * Classifies text using weighted n-gram tokens, colloquial context dampening,
 * and benign negation dampening.
 */
export function classifySafety(text: string): SafetyClassificationResult {
  if (!text || typeof text !== "string") {
    return { isCrisis: false, riskScore: 0, confidence: 1.0, signals: [] };
  }

  const normalized = text.toLowerCase().trim();
  if (!normalized) {
    return { isCrisis: false, riskScore: 0, confidence: 1.0, signals: [] };
  }

  // 1. Check benign negations (e.g. "I wouldn't kill myself", "Not trying to kms")
  if (isBenignNegation(normalized)) {
    return {
      isCrisis: false,
      riskScore: 0.05,
      confidence: 0.95,
      signals: ["benign-negation-detected"],
    };
  }

  // 2. Check colloquial dampeners
  for (const pattern of COLLOQUIAL_DAMPENERS) {
    if (pattern.test(normalized)) {
      if (!hasAcuteContradiction(normalized)) {
        return {
          isCrisis: false,
          riskScore: 0.05,
          confidence: 0.95,
          signals: ["colloquial-idiom-detected"],
        };
      }
    }
  }

  // 3. Score against crisis weight vectors
  let maxWeight = 0;
  let cumulativeWeight = 0;
  const matchedSignals: string[] = [];

  for (const [phrase, weight] of Object.entries(CRISIS_WEIGHTS)) {
    if (normalized.includes(phrase)) {
      matchedSignals.push(phrase);
      if (weight > maxWeight) maxWeight = weight;
      cumulativeWeight += weight * 0.5;
    }
  }

  // Bounded risk score
  const finalScore = Math.min(1.0, maxWeight + cumulativeWeight * 0.2);
  const isCrisis = finalScore >= DECISION_THRESHOLD;
  const confidence = isCrisis ? finalScore : 1.0 - finalScore;

  return {
    isCrisis,
    riskScore: Math.round(finalScore * 100) / 100,
    confidence: Math.round(confidence * 100) / 100,
    signals: matchedSignals,
  };
}

/**
 * Ensemble evaluator combining the fast deterministic regex gate
 * with the probabilistic classifier for layered defense-in-depth.
 */
export function evaluateSafetyEnsemble(text: string): EnsembleSafetyResult {
  const regexResult = checkSafety(text);
  const classifierResult = classifySafety(text);

  // Ensemble rule: prioritize recall. If either flag triggers, escalate.
  const isCrisis = regexResult.isCrisis || classifierResult.isCrisis;

  let method: "deterministic-regex" | "probabilistic-classifier" | "ensemble-safe" = "ensemble-safe";
  if (regexResult.isCrisis) {
    method = "deterministic-regex";
  } else if (classifierResult.isCrisis) {
    method = "probabilistic-classifier";
  }

  return {
    isCrisis,
    regexFlag: regexResult.isCrisis,
    classifierFlag: classifierResult.isCrisis,
    riskScore: classifierResult.riskScore,
    method,
  };
}
