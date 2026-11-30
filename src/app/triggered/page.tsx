"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { 
  ChevronLeft, 
  Clipboard, 
  Copy, 
  Check, 
  Sparkles, 
  Bookmark, 
  RefreshCw,
  HeartHandshake,
  ShieldCheck,
  Heart,
  Edit3,
  Compass,
  Radio,
  ImageUp,
  Frown,
  AlertTriangle,
  Leaf,
  HelpCircle
} from "lucide-react";
import { useTempo } from "@/lib/TempoContext";
import { saveLocalPrediction, PredictedOutcome } from "@/lib/predictions";
import type { SimilarReflection } from "@/lib/embeddings";
import MissingDataCard from "@/components/MissingDataCard";
import {
  validateImageFile,
  stripDataUrlPrefix,
  nextModality,
  firstImageFromClipboard,
  isStaleResponse,
  type InputModality,
} from "@/lib/screenshotIntake";
import StateBroadcastDrawer from "@/components/StateBroadcastDrawer";
import styles from "./page.module.css";

interface RsdResult {
  isCrisis?: boolean;
  emotion: string;
  pattern: string;
  translation: string;
  relationshipAnchor?: string;
  userReframe?: string;
  missingDataHypotheses?: string[];
}

const MAX_CHARS = 3000;

export default function Triggered() {
  const router = useRouter();
  const { copingCard } = useTempo();
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const broadcastTriggerRef = useRef<HTMLElement | null>(null);
  const [message, setMessage] = useState("");
  const [relationshipCategory, setRelationshipCategory] = useState("general");
  const [tryFirst, setTryFirst] = useState(false);
  const [userDraft, setUserDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<RsdResult | null>(null);
  const [isCrisis, setIsCrisis] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [selectedPrediction, setSelectedPrediction] = useState<PredictedOutcome | null>(null);
  const [predictionLogged, setPredictionLogged] = useState(false);
  const [similarReflections, setSimilarReflections] = useState<SimilarReflection[]>([]);
  const [similarLoading, setSimilarLoading] = useState(false);
  const [inputModality, setInputModality] = useState<InputModality>("text");
  const [ocrTraceparent, setOcrTraceparent] = useState("");
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrError, setOcrError] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepth = useRef(0);
  const ocrReqId = useRef(0);

  const handleImageFile = async (file: File) => {
    const problem = validateImageFile(file);
    if (problem) {
      setOcrError(problem);
      return;
    }
    const myId = ++ocrReqId.current;
    setOcrError("");
    setOcrLoading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("read_failed"));
        reader.readAsDataURL(file);
      });
      if (isStaleResponse(myId, ocrReqId.current)) return;
      const res = await fetch("/api/v2/comm/extract-screenshot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64: stripDataUrlPrefix(dataUrl), mimeType: file.type }),
      });
      const data = await res.json().catch(() => ({}));
      if (isStaleResponse(myId, ocrReqId.current)) return;
      if (!res.ok) {
        setOcrError(
          typeof data?.message === "string" && data.message
            ? data.message
            : "Couldn't read that screenshot. You can type or paste the text instead."
        );
        return;
      }
      if (typeof data.extractedText !== "string" || !data.extractedText.trim()) {
        setOcrError("No text found in that screenshot. You can type or paste it instead.");
        return;
      }
      setMessage(data.extractedText.slice(0, MAX_CHARS));
      setInputModality("screenshot");
      setOcrTraceparent(res.headers.get("traceparent") ?? "");
    } catch {
      if (!isStaleResponse(myId, ocrReqId.current)) {
        setOcrError("Couldn't read that screenshot. You can type or paste the text instead.");
      }
    } finally {
      if (!isStaleResponse(myId, ocrReqId.current)) setOcrLoading(false);
    }
  };

  const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) void handleImageFile(file);
  };

  const handleFormPaste = (e: React.ClipboardEvent<HTMLFormElement>) => {
    const file = firstImageFromClipboard(e.clipboardData.items);
    if (!file) return;
    e.preventDefault();
    if (ocrLoading || loading) return;
    void handleImageFile(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepth.current = 0;
    setDragOver(false);
    if (ocrLoading || loading) return;
    const file = e.dataTransfer.files?.[0];
    if (file) void handleImageFile(file);
  };

  const fetchSimilarReflections = async (query: string) => {
    setSimilarLoading(true);
    try {
      const res = await fetch("/api/rsd-buffer/similar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: query, limit: 3 }),
      });
      if (res.ok) {
        const simData = await res.json();
        if (Array.isArray(simData.similar)) {
          setSimilarReflections(simData.similar);
        }
      }
    } catch (err) {
      console.warn("Semantic retrieval lookup error:", err);
    } finally {
      setSimilarLoading(false);
    }
  };

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setMessage((prev) => (prev ? prev + "\n" + text : text).slice(0, MAX_CHARS));
      }
    } catch (e) {
      console.error("Clipboard read error:", e);
    }
  };

  const handleProcess = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = message.trim();
    if (!trimmed || trimmed.length > MAX_CHARS) return;

    setLoading(true);
    setError("");
    setResult(null);
    setIsCrisis(false);
    setCopied(false);
    setSaved(false);
    setSimilarReflections([]);

    try {
      const response = await fetch("/api/rsd-buffer", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(inputModality === "screenshot" && ocrTraceparent ? { traceparent: ocrTraceparent } : {}),
        },
        body: JSON.stringify({ 
          message: trimmed,
          relationshipContext: relationshipCategory !== "general" ? relationshipCategory : undefined,
          inputModality,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to process message.");
      }

      if (data.isCrisis) {
        setIsCrisis(true);
        return;
      }

      setResult({
        emotion: data.emotion,
        pattern: data.pattern,
        translation: data.translation,
        relationshipAnchor: data.relationshipAnchor,
        missingDataHypotheses: Array.isArray(data.missingDataHypotheses) ? data.missingDataHypotheses : undefined,
        userReframe: tryFirst && userDraft.trim() ? userDraft.trim() : undefined,
      });

      // Semantic pgvector retrieval for related emotional memories
      fetchSimilarReflections(trimmed);
    } catch (err: unknown) {
      if (err instanceof Error) {
        setError(err.message || "An unexpected error occurred.");
      } else {
        setError("An unexpected error occurred.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = () => {
    if (result?.translation) {
      navigator.clipboard.writeText(result.translation);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleSavePrivately = async () => {
    if (!result || saving || saved) return;

    setSaving(true);
    setError("");

    try {
      const response = await fetch("/api/rsd-buffer/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          originalMessage: message,
          translation: result.translation,
          emotion: result.emotion,
          pattern: result.pattern,
          relationshipCategory: relationshipCategory,
          userReframe: result.userReframe,
          inputModality,
          missingDataHypotheses: result.missingDataHypotheses,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Failed to save privately.");
      }

      // Local fallback persistence for guest sessions
      if (typeof window !== "undefined") {
        try {
          const raw = localStorage.getItem("tempo_local_rsd_logs");
          const existing = raw ? JSON.parse(raw) : [];
          const newEntry = {
            id: "local_rsd_" + Date.now(),
            created_at: new Date().toISOString(),
            original_message: message,
            neutral_translation: result.translation,
            relationship_category: relationshipCategory,
            input_modality: inputModality,
            missing_data_hypotheses: result.missingDataHypotheses,
            distortions: {
              emotion: result.emotion,
              pattern: result.pattern,
              relationship_category: relationshipCategory,
              user_reframe: result.userReframe,
            },
          };
          localStorage.setItem("tempo_local_rsd_logs", JSON.stringify([newEntry, ...existing]));
        } catch {
          // ignore localstorage errors
        }
      }

      setSaved(true);
    } catch (err: unknown) {
      if (err instanceof Error) {
        setError(err.message || "Failed to save session.");
      }
    } finally {
      setSaving(false);
    }
  };

  const handlePredictionSelect = (outcome: PredictedOutcome) => {
    setSelectedPrediction(outcome);
    setPredictionLogged(true);

    if (result) {
      saveLocalPrediction({
        relationshipCategory,
        messageSnippet: message.slice(0, 140),
        reframedSnippet: result.translation.slice(0, 140),
        pattern: result.pattern,
        predictedOutcome: outcome,
      });
    }
  };

  const handleReset = () => {
    ocrReqId.current += 1;
    setOcrLoading(false);
    setMessage("");
    setInputModality("text");
    setOcrTraceparent("");
    setOcrError("");
    setUserDraft("");
    setResult(null);
    setIsCrisis(false);
    setError("");
    setCopied(false);
    setSaved(false);
    setSelectedPrediction(null);
    setPredictionLogged(false);
    setSimilarReflections([]);
    setSimilarLoading(false);
  };

  const relationshipOptions = [
    { value: "general", label: "General" },
    { value: "manager", label: "Manager / Boss" },
    { value: "partner", label: "Partner" },
    { value: "friend", label: "Friend" },
    { value: "family", label: "Family" },
    { value: "colleague", label: "Colleague" },
  ];

  return (
    <main className={`page-container ${styles.container}`}>
      {/* Top Bar Navigation */}
      <div className={styles.topBar}>
        <button 
          type="button" 
          className={styles.backButton} 
          onClick={() => router.push("/")}
          aria-label="Back to home"
        >
          <ChevronLeft size={16} />
          <span>Home</span>
        </button>
        <span className={styles.protocolBadge}>
          <Sparkles size={12} strokeWidth={2.2} /> Communication Buffer
        </span>
      </div>

      <header className={styles.header}>
        <h1 className={styles.pageTitle}>What message triggered you?</h1>
        <p className={styles.pageSubtitle}>
          Pause and find calm words before sending an impulsive, defensive reply.
        </p>
      </header>

      {/* 1. Crisis View (Deterministic Safety Path) */}
      {isCrisis ? (
        <section className={styles.crisisSection} aria-live="assertive">
          <div className={styles.crisisCard}>
            <div className={styles.crisisIconWrapper}>
              <HeartHandshake size={24} />
            </div>
            <h2 className={styles.crisisTitle}>A pause for something heavier</h2>
            <p className={styles.crisisIntro}>
              It sounds like you may be carrying something really heavy right now. This is more than just a communication moment, and you don&apos;t have to navigate it alone.
            </p>

            <div className={styles.resourceList}>
              <div className={styles.resourceItem}>
                <span className={styles.resourceName}>988 Suicide &amp; Crisis Lifeline</span>
                <span className={styles.resourceDetail}>Call or text <strong>988</strong> (Free, confidential, 24/7 in US &amp; Canada)</span>
              </div>
              <div className={styles.resourceItem}>
                <span className={styles.resourceName}>Crisis Text Line</span>
                <span className={styles.resourceDetail}>Text <strong>HOME</strong> to <strong>741741</strong> to connect with a crisis counselor 24/7</span>
              </div>
              <div className={styles.resourceItem}>
                <span className={styles.resourceName}>International Support</span>
                <span className={styles.resourceDetail}>
                  Find confidential support services worldwide at{" "}
                  <a href="https://findahelpline.com" target="_blank" rel="noopener noreferrer" className={styles.resourceLink}>
                    findahelpline.com
                  </a>
                </span>
              </div>
            </div>

            <div className={styles.crisisActions}>
              <button type="button" className={styles.outlineBtn} onClick={handleReset}>
                Return to Buffer
              </button>
            </div>
          </div>
        </section>
      ) : !result ? (
        /* 2. Input Screen */
        <section className={styles.inputSection}>
          {copingCard && (
            <div className={styles.copingBanner}>
              <div className={styles.copingBannerHeader}>
                <div className={styles.copingTitleRow}>
                  <Heart size={14} className={styles.copingHeart} />
                  <span className={styles.copingKicker}>From your calm self</span>
                </div>
                <button
                  type="button"
                  className={styles.copingEditBtn}
                  onClick={() => router.push("/settings")}
                  title="Customize your coping card in Settings"
                >
                  <Edit3 size={11} />
                  <span>Edit note</span>
                </button>
              </div>
              <p className={styles.copingText}>&ldquo;{copingCard}&rdquo;</p>
            </div>
          )}

          <form onSubmit={handleProcess} onPaste={handleFormPaste} className={styles.form}>
            <div
              className={`${styles.dropZone} ${dragOver ? styles.dropZoneActive : ""}`}
              onDragEnter={(e) => {
                e.preventDefault();
                dragDepth.current += 1;
                setDragOver(true);
              }}
              onDragOver={(e) => e.preventDefault()}
              onDragLeave={() => {
                dragDepth.current = Math.max(0, dragDepth.current - 1);
                if (dragDepth.current === 0) setDragOver(false);
              }}
              onDrop={handleDrop}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className={styles.fileInput}
                onChange={handleFilePicked}
                tabIndex={-1}
                aria-hidden="true"
              />
              <ImageUp size={18} className={styles.dropIcon} aria-hidden="true" />
              <p className={styles.dropText}>Drop, paste, or upload a screenshot</p>
              <button
                type="button"
                className={styles.dropBtn}
                onClick={() => fileInputRef.current?.click()}
                disabled={ocrLoading || loading}
              >
                Choose image
              </button>
            </div>
            <div className={styles.intakeStatus} role="status" aria-live="polite">
              {ocrLoading && <span className={styles.intakeBusy} aria-busy="true">Reading your screenshot...</span>}
              {!ocrLoading && ocrError && <span className={styles.intakeError}>{ocrError}</span>}
              {!ocrLoading && !ocrError && inputModality === "screenshot" && (
                <span className={styles.intakeNote}>
                  Read from screenshot — check it and fix anything before continuing
                </span>
              )}
            </div>

            <div className={styles.deskPanel}>
              <div className={styles.deskHeader}>
                <span className={styles.deskLabel}>Source Message</span>
                <button
                  type="button"
                  onClick={handlePasteClipboard}
                  className={styles.pasteBtn}
                  title="Paste from clipboard"
                  aria-label="Paste text from clipboard"
                >
                  <Clipboard size={12} />
                  <span>Paste clipboard</span>
                </button>
              </div>

              <textarea
                className={styles.textarea}
                placeholder="Paste the text message, Slack ping, or email that felt like a blow..."
                value={message}
                onChange={(e) => {
                  const v = e.target.value.slice(0, MAX_CHARS);
                  setMessage(v);
                  setOcrError("");
                  setInputModality((m) => nextModality(m, v));
                  if (v.trim() === "") {
                    ocrReqId.current += 1;
                    setOcrLoading(false);
                    setOcrTraceparent("");
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    if (!loading && message.trim()) {
                      handleProcess(e);
                    }
                  }
                }}
                disabled={loading || ocrLoading}
                autoFocus
                maxLength={MAX_CHARS}
                aria-label="Message to reframe"
              />

              <div className={styles.deskFooter}>
                <span className={styles.charCount}>
                  {message.length} / {MAX_CHARS} chars
                </span>
                <span className={styles.shortcutHint}>Press Ctrl+Enter to reframe</span>
              </div>
            </div>

            {/* Context: Relationship Anchor */}
            <div className={styles.relationshipSection}>
              <div className={styles.fieldHeader}>
                <span className={styles.fieldLabel}>Who sent this?</span>
              </div>
              <div className={styles.segmentGrid}>
                {relationshipOptions.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={`${styles.segmentBtn} ${relationshipCategory === opt.value ? styles.activeSegment : ""}`}
                    onClick={() => setRelationshipCategory(opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Reframe First Option */}
            <div className={styles.reframeOptionSection}>
              <label className={styles.toggleRow}>
                <input
                  type="checkbox"
                  checked={tryFirst}
                  onChange={(e) => setTryFirst(e.target.checked)}
                  className={styles.checkbox}
                />
                <span className={styles.toggleText}>
                  Draft my own calm reframe first before viewing suggestions
                </span>
              </label>

              {tryFirst && (
                <div className={styles.userDraftWrapper}>
                  <textarea
                    className={styles.userDraftTextarea}
                    placeholder="Type what you wish you could say calmly..."
                    value={userDraft}
                    onChange={(e) => setUserDraft(e.target.value)}
                    disabled={loading}
                    rows={3}
                  />
                </div>
              )}
            </div>
            
            <button 
              type="submit" 
              className={`${styles.submitBtn} ${loading ? styles.loadingBtn : ""}`}
              disabled={loading || !message.trim()}
            >
              {loading ? "Finding perspective..." : "Reframe Message"}
            </button>
          </form>

          {error && <div className={styles.error} role="alert">{error}</div>}
        </section>
      ) : (
        /* 3. Results View */
        <section className={styles.resultSection}>
          {result.userReframe && (
            <div className={styles.userReframeBlock}>
              <span className={styles.blockKicker}>Your initial draft</span>
              <p className={styles.userReframeQuote}>&ldquo;{result.userReframe}&rdquo;</p>
            </div>
          )}

          {result.relationshipAnchor && (
            <div className={styles.anchorBlock}>
              <div className={styles.anchorHeader}>
                <ShieldCheck size={14} className={styles.anchorIcon} />
                <span className={styles.blockKicker}>Relationship Anchor</span>
              </div>
              <p className={styles.anchorBody}>{result.relationshipAnchor}</p>
            </div>
          )}

          {result.missingDataHypotheses && result.missingDataHypotheses.length > 0 && (
            <MissingDataCard hypotheses={result.missingDataHypotheses} headingLevel={2} />
          )}

          {/* Core Deconstruction Layout */}
          <div className={styles.deconstructLayout}>
            {/* Emotion & Pattern Diagnosis */}
            <div className={styles.diagnosisBlock}>
              <div className={styles.diagnosisHeader}>
                <span className={styles.blockKicker}>Perceived Impact &amp; Emotion</span>
                {result.pattern && (
                  <span className={styles.patternBadge}>
                    {result.pattern}
                  </span>
                )}
              </div>
              <p className={styles.emotionBody}>{result.emotion}</p>
            </div>
            
            {/* Calmer Translation */}
            <div className={styles.translationBlock}>
              <div className={styles.translationHeaderRow}>
                <span className={styles.blockKicker}>Grounded Response</span>
                <button 
                  type="button"
                  className={styles.copyBtn} 
                  onClick={handleCopy}
                  title="Copy to clipboard"
                  aria-label={copied ? "Copied" : "Copy to clipboard"}
                >
                  {copied ? (
                    <>
                      <Check size={14} className={styles.checkIcon} />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy size={14} />
                      <span>Copy text</span>
                    </>
                  )}
                </button>
              </div>
              <textarea 
                className={styles.editTranslation} 
                value={result.translation}
                onChange={(e) => setResult({ ...result, translation: e.target.value })}
                aria-label="Editable reframed message"
                rows={4}
              />
            </div>
          </div>

          {/* 4. Semantic Retrieval: Past Moments That Felt Like This (pgvector) */}
          <div className={styles.semanticDrawer}>
            <div className={styles.semanticHeader}>
              <div className={styles.semanticKickerRow}>
                <span className={styles.semanticKicker}>
                  <Compass size={12} />
                  pgvector Semantic Retrieval
                </span>
                {similarReflections.length > 0 && (
                  <span className={styles.semanticCountBadge}>
                    {similarReflections.length} related {similarReflections.length === 1 ? "moment" : "moments"}
                  </span>
                )}
              </div>
              <h3 className={styles.semanticTitle}>Past moments that felt like this</h3>
              <p className={styles.semanticSubtitle}>
                Dense vector cosine similarity matches against your reflection history to anchor you when spiral triggers repeat.
              </p>
            </div>

            {similarLoading ? (
              <div className={styles.semanticLoading}>
                <RefreshCw size={14} className={styles.spinIcon} />
                <span>Searching semantic vector index...</span>
              </div>
            ) : similarReflections.length > 0 ? (
              <div className={styles.semanticList}>
                {similarReflections.map((item) => (
                  <div key={item.id} className={styles.semanticItem}>
                    <div className={styles.semanticItemTop}>
                      <div className={styles.semanticBadges}>
                        <span className={styles.semanticScore}>
                          {Math.round(item.similarity * 100)}% match
                        </span>
                        {item.relationshipCategory && item.relationshipCategory !== "general" && (
                          <span className={styles.semanticTag}>{item.relationshipCategory}</span>
                        )}
                        {item.pattern && (
                          <span className={styles.semanticPatternTag}>{item.pattern}</span>
                        )}
                      </div>
                    </div>
                    <div className={styles.semanticQuotes}>
                      <div className={styles.semanticTriggerQuote}>
                        <span className={styles.quoteLabel}>Past trigger:</span>
                        <p>&ldquo;{item.originalMessage}&rdquo;</p>
                      </div>
                      <div className={styles.semanticCalmQuote}>
                        <span className={styles.quoteLabel}>Calm response:</span>
                        <p>&ldquo;{item.neutralTranslation}&rdquo;</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className={styles.semanticEmpty}>
                <p>No previous matching triggers found yet. Save this reflection to grow your personal semantic memory bank.</p>
              </div>
            )}
          </div>

          {/* CBT Behavioral Experiment: Was I right to worry? */}
          <div className={styles.predictionCard}>
            <div className={styles.predictionHeader}>
              <span className={styles.predictionKicker}>CBT Behavioral Experiment</span>
              <h3 className={styles.predictionTitle}>
                What do you think happens if you send this calmer version?
              </h3>
              <p className={styles.predictionSubtitle}>
                Testing what you fear against what actually happens weakens catastrophic spirals over time.
              </p>
            </div>

            <div className={styles.predictionGrid}>
              {[
                { id: "upset" as PredictedOutcome, label: "They'll be upset", Icon: Frown },
                { id: "worse" as PredictedOutcome, label: "It'll get worse", Icon: AlertTriangle },
                { id: "fine" as PredictedOutcome, label: "It'll be fine", Icon: Leaf },
                { id: "unsure" as PredictedOutcome, label: "Not sure", Icon: HelpCircle },
              ].map((opt) => {
                const Icon = opt.Icon;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    className={`${styles.predictionBtn} ${selectedPrediction === opt.id ? styles.predictionBtnActive : ""}`}
                    onClick={() => handlePredictionSelect(opt.id)}
                  >
                    <span className={styles.predictionIcon} aria-hidden="true">
                      <Icon size={16} strokeWidth={1.8} />
                    </span>
                    <span className={styles.predictionLabel}>{opt.label}</span>
                  </button>
                );
              })}
            </div>

            {predictionLogged && (
              <div className={styles.predictionFeedback} aria-live="polite">
                <Check size={14} className={styles.predictionCheckIcon} />
                <span>Prediction recorded. On your next visit, Tempo will check what actually happened to build your reality track record.</span>
              </div>
            )}
          </div>
          
          {/* Actions: Save Privately & Reset */}
          <div className={styles.actionRow}>
            <button 
              type="button" 
              className={`${styles.saveBtn} ${saved ? styles.savedBtn : ""}`}
              onClick={handleSavePrivately}
              disabled={saving || saved}
            >
              {saved ? (
                <>
                  <Check size={15} />
                  <span>Saved to history</span>
                </>
              ) : (
                <>
                  <Bookmark size={15} />
                  <span>{saving ? "Saving..." : "Save privately"}</span>
                </>
              )}
            </button>

            <button 
              type="button" 
              className={styles.outlineBtn} 
              onClick={handleReset}
            >
              <RefreshCw size={14} />
              <span>Start new buffer</span>
            </button>
          </div>

          {error && <div className={styles.error} role="alert">{error}</div>}
        </section>
      )}
      <footer className={styles.broadcastFooter}>
        <button
          type="button"
          className={styles.broadcastTrigger}
          onClick={(e) => {
            broadcastTriggerRef.current = e.currentTarget;
            setBroadcastOpen(true);
          }}
          aria-label="Quick Broadcast"
        >
          <Radio size={16} />
          <span>Quick Broadcast</span>
        </button>
      </footer>
      <StateBroadcastDrawer returnFocusRef={broadcastTriggerRef} open={broadcastOpen} onClose={() => setBroadcastOpen(false)} />
    </main>
  );
}
