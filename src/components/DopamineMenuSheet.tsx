"use client";

import React, { useState } from "react";
import AudioAnchorControl from "@/components/AudioAnchorControl";
import { useUserPrefs } from "@/lib/userPrefs";
import { DopamineMenuSchema, SIDE_TO_ANCHOR } from "@/lib/schemas/v5_1";
import type { SideMode } from "@/lib/schemas/v5_1";
import styles from "./DopamineMenuSheet.module.css";

interface DopamineMenuSheetProps {
  selectedAppetizer?: string;
  onSelectAppetizer: (a: string) => void;
  /** Called when the selected appetizer is removed from the menu. */
  onClearSelection?: () => void;
  /** Shown as a hint on the matching sound. Never starts audio. */
  recommendedSide?: SideMode;
}

export default function DopamineMenuSheet({ selectedAppetizer, onSelectAppetizer, onClearSelection, recommendedSide }: DopamineMenuSheetProps) {
  const { dopamineMenu, saveDopamineMenu } = useUserPrefs();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");

  const commit = async (appetizers: string[]) => {
    const parsed = DopamineMenuSchema.safeParse({ ...dopamineMenu, appetizers });
    if (!parsed.success) {
      setError(
        appetizers.length < 1
          ? "Keep at least one option."
          : appetizers.length > 12
            ? "That's the limit: 12 options."
            : "Use 2 to 120 characters."
      );
      return false;
    }
    setError("");
    await saveDopamineMenu(parsed.data);
    return true;
  };

  const add = async () => {
    const text = draft.trim();
    if (!text) return;
    if (dopamineMenu.appetizers.some((x) => x.toLowerCase() === text.toLowerCase())) {
      setError("That one is already on the menu.");
      return;
    }
    if (await commit([...dopamineMenu.appetizers, text])) setDraft("");
  };

  const remove = async (a: string) => {
    if (await commit(dopamineMenu.appetizers.filter((x) => x !== a)) && a === selectedAppetizer) onClearSelection?.();
  };

  return (
    <section className={styles.sheet} aria-label="Dopamine menu">
      <div className={styles.head}>
        <h3 className={styles.title}>Pick something small first</h3>
        <button
          type="button"
          className={styles.editBtn}
          aria-pressed={editing}
          onClick={() => {
            setEditing((v) => !v);
            setError("");
          }}
        >
          {editing ? "Done" : "Edit menu"}
        </button>
      </div>

      <ul className={styles.pills}>
        {dopamineMenu.appetizers.map((a) => (
          <li key={a} className={styles.pillItem}>
            {editing ? (
              <span className={styles.editPill}>
                <span className={styles.pillText}>{a}</span>
                <button type="button" className={styles.removeBtn} onClick={() => remove(a)} aria-label={`Remove ${a}`}>
                  Remove
                </button>
              </span>
            ) : (
              <button
                type="button"
                className={`${styles.pill} ${selectedAppetizer === a ? styles.selected : ""}`}
                aria-pressed={selectedAppetizer === a}
                onClick={() => onSelectAppetizer(a)}
              >
                {a}
              </button>
            )}
          </li>
        ))}
      </ul>

      {editing && (
        <form
          className={styles.addRow}
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <label className={styles.srOnly} htmlFor="dopamine-add">
            New menu option
          </label>
          <input
            id="dopamine-add"
            className={styles.input}
            value={draft}
            maxLength={120}
            placeholder="Add your own"
            onChange={(e) => setDraft(e.target.value)}
          />
          <button type="submit" className={styles.addBtn}>
            Add
          </button>
        </form>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      <div className={styles.sides}>
        <AudioAnchorControl
          modes={dopamineMenu.sides.map((s) => SIDE_TO_ANCHOR[s])}
          suggestedMode={recommendedSide ? SIDE_TO_ANCHOR[recommendedSide] : undefined}
        />
      </div>
    </section>
  );
}
