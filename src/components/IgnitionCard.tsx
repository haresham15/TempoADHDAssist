"use client";

import React, { useEffect, useRef, useState } from "react";
import DopamineMenuSheet from "@/components/DopamineMenuSheet";
import { getAuditoryAnchor } from "@/lib/audioAnchor";
import { secondsLeft } from "@/lib/countdown";
import type { SideMode } from "@/lib/schemas/v5_1";
import styles from "./IgnitionCard.module.css";

export const IGNITION_SECONDS = 90;
const R = 52;
const CIRC = 2 * Math.PI * R;

interface IgnitionCardProps {
  action: string;
  permissionToStop: string;
  recommendedSide?: SideMode;
  onKeepGoing: () => void;
  onStop: () => void;
}

function clock(s: number): string {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export default function IgnitionCard({ action, permissionToStop, recommendedSide, onKeepGoing, onStop }: IgnitionCardProps) {
  const [tick, setTick] = useState<{ start: number; now: number } | null>(null);
  const [appetizer, setAppetizer] = useState<string | undefined>();
  const keepRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const start = Date.now();
    const id = window.setInterval(() => {
      setTick((t) => ({ start: t?.start ?? start, now: Date.now() }));
    }, 250);
    return () => window.clearInterval(id);
  }, []);

  const left = tick ? secondsLeft(tick.start, tick.now, IGNITION_SECONDS) : IGNITION_SECONDS;
  const done = left === 0;

  useEffect(() => {
    if (!done) return;
    getAuditoryAnchor().playChime();
    keepRef.current?.focus();
  }, [done]);

  // A tap or key press in the card is the gesture that lets the chime sound later.
  const prime = () => getAuditoryAnchor().prime();

  return (
    <section
      className={`${styles.card} ${done ? styles.done : ""}`}
      aria-label="90 second start"
      onPointerDownCapture={prime}
      onKeyDownCapture={prime}
    >
      <h2 className={styles.action}>{action}</h2>
      <p className={styles.permission}>{permissionToStop}</p>

      <div className={styles.timer}>
        <svg className={styles.ring} viewBox="0 0 120 120" aria-hidden="true">
          <circle className={styles.track} cx="60" cy="60" r={R} />
          <circle
            className={styles.progress}
            cx="60"
            cy="60"
            r={R}
            strokeDasharray={CIRC}
            strokeDashoffset={CIRC * (1 - left / IGNITION_SECONDS)}
          />
        </svg>
        <span className={styles.time} aria-live="off">
          {done ? "Done" : clock(left)}
        </span>
      </div>

      <p className={styles.srOnly} role="status" aria-live="polite">
        {done ? "90 seconds are up. Keep going or stop guilt-free." : ""}
      </p>

      <div className={styles.actions}>
        {done && (
          <button ref={keepRef} type="button" className={styles.keep} onClick={onKeepGoing}>
            Keep going
          </button>
        )}
        <button type="button" className={styles.stop} onClick={onStop}>
          Stop guilt-free
        </button>
      </div>

      <DopamineMenuSheet selectedAppetizer={appetizer} onSelectAppetizer={setAppetizer} recommendedSide={recommendedSide} />
    </section>
  );
}
