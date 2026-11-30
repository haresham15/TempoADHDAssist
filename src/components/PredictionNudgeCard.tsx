"use client";

import { useState, useEffect } from "react";
import { 
  getPendingPrediction, 
  resolveLocalPrediction, 
  dismissPredictionNudge, 
  PredictionRecord, 
  ActualOutcome 
} from "@/lib/predictions";
import { Sparkles, X, Check, ArrowRight, Frown, AlertTriangle, Leaf, HelpCircle } from "lucide-react";
import Link from "next/link";
import styles from "./PredictionNudgeCard.module.css";

interface PredictionNudgeCardProps {
  onResolved?: () => void;
  className?: string;
}

export default function PredictionNudgeCard({ onResolved, className = "" }: PredictionNudgeCardProps) {
  const [pending, setPending] = useState<PredictionRecord | null>(null);
  const [resolvedOutcome, setResolvedOutcome] = useState<ActualOutcome | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string>("");
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      const p = getPendingPrediction();
      if (p) {
        setPending(p);
        setIsVisible(true);
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  if (!isVisible || !pending) return null;

  const handleResolve = (outcome: ActualOutcome) => {
    setResolvedOutcome(outcome);
    resolveLocalPrediction(pending.id, outcome);

    const wasCatastrophicPrediction = pending.predictedOutcome === "upset" || pending.predictedOutcome === "worse";
    const wasRelief = wasCatastrophicPrediction && (outcome === "fine" || outcome === "unsure");

    if (wasRelief) {
      setFeedbackMessage("Reality check: Your fear didn't happen. This evidence has been added to your Insights track record.");
    } else if (outcome === "fine") {
      setFeedbackMessage("Logged as fine. Real evidence continually trains the brain away from catastrophic assumptions.");
    } else {
      setFeedbackMessage("Outcome recorded. Grounded data replaces runaway rumination.");
    }

    if (onResolved) {
      onResolved();
    }

    setTimeout(() => {
      setIsVisible(false);
    }, 4500);
  };

  const handleDismiss = () => {
    dismissPredictionNudge(pending.id);
    setIsVisible(false);
  };

  const predictionLabels: Record<string, string> = {
    upset: "They'll be upset",
    worse: "It'll get worse",
    fine: "It'll be fine",
    unsure: "Not sure",
  };

  const relLabel = pending.relationshipCategory && pending.relationshipCategory !== "general"
    ? `with your ${pending.relationshipCategory}`
    : "";

  return (
    <div className={`${styles.card} ${className}`} role="region" aria-label="Prediction follow-up check-in">
      <div className={styles.topRow}>
        <div className={styles.badge}>
          <Sparkles size={12} />
          <span>Follow-up Check-in</span>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          className={styles.dismissBtn}
          title="Remind me later"
          aria-label="Dismiss check-in for now"
        >
          <X size={14} />
        </button>
      </div>

      {!resolvedOutcome ? (
        <>
          <div className={styles.content}>
            <h3 className={styles.question}>
              Earlier you reframed a message {relLabel}. What actually happened?
            </h3>
            {pending.messageSnippet && (
              <p className={styles.snippet}>&ldquo;{pending.messageSnippet}&rdquo;</p>
            )}
            <p className={styles.predictedPrompt}>
              You predicted: <strong>{predictionLabels[pending.predictedOutcome] || pending.predictedOutcome}</strong>
            </p>
          </div>

          <div className={styles.optionsGrid}>
            {[
              { id: "upset" as ActualOutcome, label: "They were upset", Icon: Frown },
              { id: "worse" as ActualOutcome, label: "It got worse", Icon: AlertTriangle },
              { id: "fine" as ActualOutcome, label: "It was fine", Icon: Leaf },
              { id: "unsure" as ActualOutcome, label: "Didn't send / Not sure", Icon: HelpCircle },
            ].map((opt) => {
              const Icon = opt.Icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={styles.outcomeBtn}
                  onClick={() => handleResolve(opt.id)}
                >
                  <span className={styles.outcomeIcon} aria-hidden="true">
                    <Icon size={15} strokeWidth={1.8} />
                  </span>
                  <span className={styles.outcomeLabel}>{opt.label}</span>
                </button>
              );
            })}
          </div>

          <div className={styles.footerRow}>
            <button type="button" className={styles.remindLaterBtn} onClick={handleDismiss}>
              Skip / Remind later
            </button>
          </div>
        </>
      ) : (
        <div className={styles.successState} aria-live="polite">
          <div className={styles.successIconWrapper}>
            <Check size={18} />
          </div>
          <div className={styles.successText}>
            <p className={styles.successMessage}>{feedbackMessage}</p>
            <Link href="/history" className={styles.insightsLink}>
              <span>View your reality track record</span>
              <ArrowRight size={13} />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
