"use client";

import React, { useState, useEffect, useRef } from "react";
import { Users } from "lucide-react";
import { getAuditoryAnchor } from "@/lib/audioAnchor";
import { SIDE_TO_ANCHOR, type SideMode } from "@/lib/schemas/v5_1";
import { CADENCES, getBreathPhase, type Cadence } from "@/lib/breathCadence";
import styles from "./BodyDoublingSyndicate.module.css";

interface BodyDoublingSyndicateProps {
  className?: string;
  cadence?: Cadence;
  autoAudio?: SideMode;
}

const CADENCE_LABELS: Record<Cadence, string> = {
  box: "Box (4-4-4-4)",
  downregulate: "Down-Regulate (6-3-8-3)",
};

export default function BodyDoublingSyndicate({ className = "", cadence: initialCadence = "box", autoAudio }: BodyDoublingSyndicateProps) {
  const [peerCount, setPeerCount] = useState<number>(4);
  const [recentEvent, setRecentEvent] = useState<string | null>(null);

  const [cadence, setCadence] = useState<Cadence>(initialCadence);
  const [tick, setTick] = useState(0);
  const startRef = useRef<number>(0);
  const audioStarted = useRef(false);

  useEffect(() => {
    if (audioStarted.current || !autoAudio) return;
    audioStarted.current = true;
    getAuditoryAnchor().setMode(SIDE_TO_ANCHOR[autoAudio]);
    // mount only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    startRef.current = Date.now();
    const id = setInterval(() => setTick(Date.now() - startRef.current), 250);
    return () => clearInterval(id);
  }, [cadence]);

  const breath = getBreathPhase(cadence, tick);
  const step = CADENCES[cadence][breath.index];
  const scale = breath.phase === "Inhale" || (breath.phase === "Hold" && breath.index === 1) ? 1 : 0.55;

  useEffect(() => {
    let isMounted = true;
    const clientId = "client_" + Math.random().toString(36).substring(7);

    const pingPresence = async () => {
      try {
        const res = await fetch("/api/presence", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ clientId }),
        });
        if (res.ok) {
          const data = await res.json();
          if (isMounted && data.activeCount) {
            setPeerCount(data.activeCount);
          }
        }
      } catch {
        // Quiet fallback
      }
    };

    pingPresence();
    const interval = setInterval(pingPresence, 35000);

    const encouragementPhrases = [
      "Someone just checked off a step",
      "A peer completed a micro-task",
      "Someone started their first step",
    ];

    const rippleInterval = setInterval(() => {
      if (!isMounted) return;
      const phrase = encouragementPhrases[Math.floor(Math.random() * encouragementPhrases.length)];
      setRecentEvent(phrase);
      setTimeout(() => {
        if (isMounted) setRecentEvent(null);
      }, 4200);
    }, 28000);

    return () => {
      isMounted = false;
      clearInterval(interval);
      clearInterval(rippleInterval);
    };
  }, []);

  return (
    <div className={`${styles.syndicateWrapper} ${className}`}>
      <div className={styles.presenceStrip} role="status" aria-live="polite" title="Anonymous co-working syndicate. Zero chat, zero video.">
        <Users size={12} className={styles.usersIcon} />
        <span className={styles.statusDot} aria-hidden="true" />
        <span className={styles.countText}>
          <span className={styles.peerNumber}>{peerCount} focusing right now</span>
          <span className={styles.divider}>&bull;</span>
          <span>Ambient Body Doubling</span>
        </span>
      </div>
      <div className={styles.breath} aria-live="off">
        <div className={styles.toggle} role="group" aria-label="Breathing cadence">
          {(Object.keys(CADENCE_LABELS) as Cadence[]).map((c) => (
            <button
              key={c}
              type="button"
              className={styles.toggleBtn}
              aria-pressed={cadence === c}
              onClick={() => {
                setTick(0);
                setCadence(c);
              }}
            >
              {CADENCE_LABELS[c]}
            </button>
          ))}
        </div>
        <div className={styles.breathRow}>
          <div
            className={styles.circle}
            aria-hidden="true"
            style={{ transform: `scale(${scale})`, transitionDuration: `${step.seconds}s` }}
          />
          <div className={styles.breathText}>
            <span className={styles.phase}>{breath.phase}</span>
            <span className={styles.seconds}>{breath.secondsLeft}s</span>
          </div>
        </div>
      </div>
      {recentEvent && <div className={styles.subtleEvent} role="status" aria-live="polite">{recentEvent}</div>}
    </div>
  );
}
