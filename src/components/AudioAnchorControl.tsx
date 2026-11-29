"use client";

import React, { useState, useEffect } from "react";
import { getAuditoryAnchor, AnchorMode } from "@/lib/audioAnchor";
import styles from "./AudioAnchorControl.module.css";

interface AudioAnchorControlProps {
  className?: string;
  style?: React.CSSProperties;
  defaultMode?: AnchorMode;
  /** Limit which sounds are offered. An explicit Off button is added when set. */
  modes?: AnchorMode[];
  /** Marks one sound as the suggestion. Never starts audio by itself. */
  suggestedMode?: AnchorMode;
}

const MODE_BUTTONS: { mode: AnchorMode; label: string; title: string }[] = [
  { mode: "brown", label: "[ BROWN NOISE ]", title: "Gentle low-frequency brown noise to block auditory overstimulation" },
  { mode: "pulse", label: "[ 65 BPM PULSE ]", title: "Subtle 65 BPM pulse to ground heart rate and stabilize pacing" },
  { mode: "drone", label: "[ 432HZ DRONE ]", title: "432Hz harmonic warm drone for sensory grounding" },
];

export default function AudioAnchorControl({ className = "", style, defaultMode = "off", modes, suggestedMode }: AudioAnchorControlProps) {
  const [currentMode, setCurrentMode] = useState<AnchorMode>(defaultMode);

  useEffect(() => {
    const timer = setTimeout(() => {
      const engine = getAuditoryAnchor();
      setCurrentMode(engine.getMode());
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const handleSelectMode = (mode: AnchorMode) => {
    const engine = getAuditoryAnchor();
    if (currentMode === mode) {
      engine.setMode("off");
      setCurrentMode("off");
    } else {
      engine.setMode(mode);
      setCurrentMode(mode);
    }
  };

  return (
    <div className={`${styles.anchorContainer} ${className}`} style={style} role="region" aria-label="Auditory Anchor Soundscape">
      <div className={styles.label}>
        <span className={`${styles.activeIndicator} ${currentMode !== "off" ? styles.on : ""}`} aria-hidden="true" />
        <span className={styles.labelText}>[ AUDIO ANCHOR ]</span>
      </div>
      <div className={styles.modeButtons}>
        {MODE_BUTTONS.filter((m) => !modes || modes.includes(m.mode)).map((m) => (
          <button
            key={m.mode}
            type="button"
            onClick={() => handleSelectMode(m.mode)}
            className={`${styles.modeBtn} ${currentMode === m.mode ? styles.active : ""}`}
            title={m.title}
            aria-pressed={currentMode === m.mode}
          >
            {m.label}
            {suggestedMode === m.mode && <span className={styles.suggested}>Suggested side</span>}
          </button>
        ))}
        {modes && modes.length > 0 && (
          <button
            type="button"
            onClick={() => handleSelectMode("off")}
            className={`${styles.modeBtn} ${currentMode === "off" ? styles.active : ""}`}
            title="Stop the sound"
            aria-pressed={currentMode === "off"}
          >
            [ OFF ]
          </button>
        )}
      </div>
    </div>
  );
}
