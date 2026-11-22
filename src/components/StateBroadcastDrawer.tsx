"use client";

import { useEffect, useRef, useState } from "react";
import { X, Pencil } from "lucide-react";
import { useUserPrefs } from "@/lib/userPrefs";
import { broadcastText } from "@/lib/broadcast";
import { StateBroadcastCardSchema } from "@/lib/schemas/v5_1";
import styles from "./StateBroadcastDrawer.module.css";

interface StateBroadcastDrawerProps {
  open: boolean;
  onClose: () => void;
  /** Element to refocus on close. Parents set it from event.currentTarget (Safari does not focus buttons on click). */
  returnFocusRef?: React.RefObject<HTMLElement | null>;
}

const FOCUSABLE =
  'button:not([disabled]), textarea:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

export default function StateBroadcastDrawer({ open, onClose, returnFocusRef }: StateBroadcastDrawerProps) {
  const { stateBroadcasts, saveStateBroadcasts } = useUserPrefs();
  const panelRef = useRef<HTMLDivElement>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [toastTone, setToastTone] = useState<"ok" | "warn">("ok");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [editError, setEditError] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const editBtnRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const focusEditFor = useRef<string | null>(null);

  // Focus in on open, back to the trigger on close.
  useEffect(() => {
    if (!open) return;
    const trigger = returnFocusRef?.current ?? (document.activeElement as HTMLElement | null);
    panelRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    return () => {
      setEditingId(null); // reopening starts clean
      trigger?.focus();
    };
  }, [open, returnFocusRef]);

  // Focus follows the edit/read swap so the keyboard never falls to <body>.
  useEffect(() => {
    if (editingId) {
      textareaRef.current?.focus();
    } else if (focusEditFor.current) {
      editBtnRefs.current.get(focusEditFor.current)?.focus();
      focusEditFor.current = null;
    }
  }, [editingId]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
        return;
      }
      const panel = panelRef.current;
      if (e.key !== "Tab" || !panel) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!panel.contains(active)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown, { capture: true });
    return () => document.removeEventListener("keydown", onKeyDown, { capture: true });
  }, [open, onClose]);

  if (!open) return null;

  const send = async (text: string) => {
    const result = await broadcastText(text, typeof navigator !== "undefined" ? navigator : undefined);
    if (result === "copied") {
      setToastTone("ok");
      setToast("Copied — ready to paste");
    } else if (result === "failed") {
      setToastTone("warn");
      setToast("Couldn't share — long-press the text to copy");
    }
  };

  const startEdit = (id: string, text: string) => {
    setEditingId(id);
    setDraft(text);
    setEditError("");
  };

  const saveEdit = async (id: string) => {
    const card = stateBroadcasts.find((c) => c.id === id);
    if (!card) return;
    const parsed = StateBroadcastCardSchema.safeParse({ ...card, text: draft.trim() });
    if (!parsed.success) {
      setEditError("Use 5 to 320 characters.");
      return;
    }
    try {
      await saveStateBroadcasts(stateBroadcasts.map((c) => (c.id === id ? parsed.data : c)));
      focusEditFor.current = id;
      setEditingId(null);
    } catch {
      setEditError("Couldn't save that. Try again.");
    }
  };

  return (
    <div className={styles.backdrop} onClick={onClose}>
      <div
        ref={panelRef}
        className={styles.panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-broadcast-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.header}>
          <h2 id="quick-broadcast-title" className={styles.title}>Quick Broadcast</h2>
          <button type="button" className={styles.iconBtn} onClick={onClose} aria-label="Close Quick Broadcast">
            <X size={18} />
          </button>
        </div>
        <p className={styles.hint}>Tap a card to send it. No account needed.</p>

        <ul className={styles.list}>
          {stateBroadcasts.map((card) => (
            <li key={card.id} className={styles.card}>
              {editingId === card.id ? (
                <div className={styles.editor}>
                  <label className={styles.label} htmlFor={`bc-${card.id}`}>{card.label}</label>
                  <textarea
                    id={`bc-${card.id}`}
                    ref={textareaRef}
                    className={styles.textarea}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    rows={4}
                    maxLength={320}
                  />
                  {editError && <p className={styles.error} role="alert">{editError}</p>}
                  <div className={styles.editActions}>
                    <button type="button" className={styles.primaryBtn} onClick={() => saveEdit(card.id)}>Save</button>
                    <button type="button" className={styles.ghostBtn} onClick={() => { focusEditFor.current = card.id; setEditingId(null); }}>Cancel</button>
                  </div>
                </div>
              ) : (
                <>
                  <button type="button" className={styles.sendBtn} onClick={() => send(card.text)}>
                    <span className={styles.label}>{card.label}</span>
                    <span className={styles.text}>{card.text}</span>
                  </button>
                  <button
                    type="button"
                    ref={(el) => {
                      if (el) editBtnRefs.current.set(card.id, el);
                      else editBtnRefs.current.delete(card.id);
                    }}
                    className={styles.editBtn}
                    onClick={() => startEdit(card.id, card.text)}
                    aria-label={`Edit ${card.label}`}
                  >
                    <Pencil size={13} /> Edit
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>

        <div className={styles.toastRegion} aria-live="polite">
          {toast && (
            <div className={`${styles.toast} ${toastTone === "ok" ? styles.toastOk : styles.toastWarn}`}>{toast}</div>
          )}
        </div>
      </div>
    </div>
  );
}
