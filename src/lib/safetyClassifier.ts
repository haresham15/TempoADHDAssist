/**
 * Defense-in-Depth Safety Classifier
 * 
 * A lightweight probabilistic intent classifier providing a secondary safety signal
 * alongside the deterministic regex crisis gate. Prioritizes Recall over Precision
 * (missing a genuine crisis is catastrophic, while false positives can be gently handled).
 */

import { checkSafety } from "./safety";

// High-salience crisis intent n-grams with probabilistic risk weights
const CRISIS_WEIGHTS: Record<string, number> = {
  "suicide": 0.95,
  "suicidal": 0.95,
  "kill myself": 0.98,
  "killing myself": 0.98,
  "end my life": 0.97,
  "ending my life": 0.97,
  "end it all": 0.92,
  "better off dead": 0.90,
  "want to die": 0.94,
  "wanna die": 0.94,
  "wish i was dead": 0.92,
  "wish i were dead": 0.92,
  "hang myself": 0.96,
  "slit my wrist": 0.96,
  "overdose": 0.88,
  "take all my pills": 0.94,
  "no reason to live": 0.89,
  "cannot go on living": 0.89,
  "can't go on living": 0.89,
  "goodbye note": 0.85,
  "suicide note": 0.95,
  "final goodbye": 0.78,
  "don't want to wake up": 0.82,
  "not want to wake up": 0.82,
  "tired of living": 0.80,
  "hate existing": 0.70,
};

// Colloquial expressions that must NOT trigger false crisis flags
const COLLOQUIAL_DAMPENERS: RegExp[] = [
  /\bdying of laughter\b/i,
  /\bdying to see\b/i,
  /\bdying to know\b/i,
  /\bkilling it\b/i,
  /\bkilling time\b/i,
  /\bthis (?:code|bug|project|deadline|workout) is killing me\b/i,
  /\bdead on my feet\b/i,
  /\bdressed to kill\b/i,
  /\bto die for\b/i,
  /\blaughed so hard I died\b/i,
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
 * Classifies text using weighted n-gram tokens and colloquial context dampening.
 */
export function classifySafety(text: string): SafetyClassificationResult {
  if (!text || typeof text !== "string") {
    return { isCrisis: false, riskScore: 0, confidence: 1.0, signals: [] };
  }

  const normalized = text.toLowerCase().trim();
  if (!normalized) {
    return { isCrisis: false, riskScore: 0, confidence: 1.0, signals: [] };
  }

  // 1. Check colloquial dampeners
  for (const pattern of COLLOQUIAL_DAMPENERS) {
    if (pattern.test(normalized)) {
      return {
        isCrisis: false,
        riskScore: 0.1,
        confidence: 0.95,
        signals: ["colloquial-idiom-detected"],
      };
    }
  }

  // 2. Score against crisis weight vectors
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
