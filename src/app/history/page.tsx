"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { 
  Sparkles, 
  History as HistoryIcon, 
  Trash2, 
  ChevronDown, 
  ChevronUp, 
  Brain, 
  Lightbulb, 
  Lock,
  Scale,
  CheckCircle2,
  AlertCircle
} from "lucide-react";
import BrandHeader from "@/components/BrandHeader";
import PredictionNudgeCard from "@/components/PredictionNudgeCard";
import { 
  getLocalPredictions, 
  calculatePredictionStats, 
  PredictionRecord 
} from "@/lib/predictions";
import { isSealed, formatSealLabel } from "@/lib/replayVault";
import styles from "./page.module.css";

interface RsdLog {
  id: string;
  created_at: string;
  original_message: string;
  neutral_translation: string;
  relationship_category?: string;
  distortions: {
    emotion?: string;
    pattern?: string;
    user_reframe?: string;
    relationship_category?: string;
  } | string;
}

function parseDistortions(raw: RsdLog["distortions"]) {
  if (!raw) return {};
  if (typeof raw === "object") return raw;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return {};
    }
  }
  return {};
}

interface TaskChunk {
  id: string;
  created_at: string;
  original_task: string;
  steps: string[];
}

interface VentLog {
  id: string;
  created_at: string;
  transcript: string;
  ai_reply: string;
  session_mode?: string;
  closure_went_well?: string | null;
  closure_next_time?: string | null;
  locked_until?: string | null;
}

export default function HistoryPage() {
  const [activeTab, setActiveTab] = useState<"insights" | "saved">("insights");
  const [loading, setLoading] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [rsdLogs, setRsdLogs] = useState<RsdLog[]>([]);
  const [taskChunks, setTaskChunks] = useState<TaskChunk[]>([]);
  const [ventLogs, setVentLogs] = useState<VentLog[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // V4 Predictions & Contextual Filters
  const [predictions, setPredictions] = useState<PredictionRecord[]>([]);
  const [contextFilter, setContextFilter] = useState<string>("all");

  const refreshPredictions = () => {
    const local = getLocalPredictions();
    setPredictions(local);
  };

  useEffect(() => {
    let isMounted = true;

    // 1. Load local predictions
    const timer = setTimeout(() => {
      if (isMounted) refreshPredictions();
    }, 0);

    // 2. Fetch authenticated predictions if available
    fetch("/api/predictions")
      .then((res) => res.json())
      .then((data) => {
        if (!isMounted) return;
        if (data.predictions && data.predictions.length > 0) {
          interface RawDbPrediction {
            id: string;
            client_id?: string;
            created_at: string;
            relationship_category?: string;
            message_snippet: string;
            reframed_snippet?: string;
            pattern?: string;
            predicted_outcome: "upset" | "worse" | "fine" | "unsure";
            actual_outcome?: "upset" | "worse" | "fine" | "unsure";
            resolved_at?: string;
          }

          const dbRecords: PredictionRecord[] = data.predictions.map((p: RawDbPrediction) => ({
            id: p.client_id || p.id,
            createdAt: p.created_at,
            relationshipCategory: p.relationship_category || "general",
            messageSnippet: p.message_snippet,
            reframedSnippet: p.reframed_snippet,
            pattern: p.pattern,
            predictedOutcome: p.predicted_outcome,
            actualOutcome: p.actual_outcome,
            resolvedAt: p.resolved_at,
          }));

          const localList = getLocalPredictions();
          const localIds = new Set(localList.map((l) => l.id));
          const merged = [...localList];
          dbRecords.forEach((r) => {
            if (!localIds.has(r.id)) {
              merged.push(r);
              localIds.add(r.id);
            }
          });
          setPredictions(merged);
        }
      })
      .catch(() => {});

    // 3. Fetch history reflections
    fetch("/api/history")
      .then((res) => res.json())
      .then((data) => {
        if (!isMounted) return;
        let rsd = data.authenticated ? (data.rsdLogs || []) : [];
        let tasks = data.authenticated ? (data.taskChunks || []) : [];
        let vents = data.authenticated ? (data.ventLogs || []) : [];

        // Merge local storage items for 100% guest persistence
        if (typeof window !== "undefined") {
          try {
            const localRsd = JSON.parse(localStorage.getItem("tempo_local_rsd_logs") || "[]");
            const localTasks = JSON.parse(localStorage.getItem("tempo_local_tasks") || "[]");
            const localVents = JSON.parse(localStorage.getItem("tempo_local_vents") || "[]");
            if (Array.isArray(localRsd) && localRsd.length > 0) {
              rsd = [...localRsd, ...rsd];
            }
            if (Array.isArray(localTasks) && localTasks.length > 0) {
              tasks = [...localTasks, ...tasks];
            }
            if (Array.isArray(localVents) && localVents.length > 0) {
              vents = [...localVents, ...vents];
            }
          } catch {
            // ignore
          }
        }

        setIsAuthenticated(Boolean(data.authenticated));
        setRsdLogs(rsd);
        setTaskChunks(tasks);
        setVentLogs(vents);
        setLoading(false);
      })
      .catch((err) => {
        console.error("Failed to load history:", err);
        if (isMounted) {
          if (typeof window !== "undefined") {
            try {
              const localRsd = JSON.parse(localStorage.getItem("tempo_local_rsd_logs") || "[]");
              const localTasks = JSON.parse(localStorage.getItem("tempo_local_tasks") || "[]");
              const localVents = JSON.parse(localStorage.getItem("tempo_local_vents") || "[]");
              setRsdLogs(Array.isArray(localRsd) ? localRsd : []);
              setTaskChunks(Array.isArray(localTasks) ? localTasks : []);
              setVentLogs(Array.isArray(localVents) ? localVents : []);
            } catch {
              // ignore
            }
          }
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, []);

  const handleDelete = async (id: string, table: "rsd_logs" | "task_chunks" | "vent_logs") => {
    if (!confirm("Are you sure you want to delete this reflection? This action cannot be undone.")) return;

    if (id.startsWith("local_")) {
      const storageKey = table === "rsd_logs" ? "tempo_local_rsd_logs" : table === "task_chunks" ? "tempo_local_tasks" : "tempo_local_vents";
      try {
        const raw = localStorage.getItem(storageKey);
        if (raw) {
          const arr = JSON.parse(raw);
          const filtered = arr.filter((item: { id: string }) => item.id !== id);
          localStorage.setItem(storageKey, JSON.stringify(filtered));
        }
      } catch {
        // ignore
      }
      if (table === "rsd_logs") setRsdLogs((prev) => prev.filter((r) => r.id !== id));
      if (table === "task_chunks") setTaskChunks((prev) => prev.filter((t) => t.id !== id));
      if (table === "vent_logs") setVentLogs((prev) => prev.filter((v) => v.id !== id));
      return;
    }

    try {
      const res = await fetch("/api/history", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, table }),
      });

      if (res.ok) {
        if (table === "rsd_logs") setRsdLogs((prev) => prev.filter((r) => r.id !== id));
        if (table === "task_chunks") setTaskChunks((prev) => prev.filter((t) => t.id !== id));
        if (table === "vent_logs") setVentLogs((prev) => prev.filter((v) => v.id !== id));
      }
    } catch (err) {
      console.error("Delete error:", err);
    }
  };

  // Prediction Stats Calculation
  const predictionStats = useMemo(() => {
    return calculatePredictionStats(predictions);
  }, [predictions]);

  // Baseline contextual sample logs for guest preview
  const baselineLogs = useMemo(() => [
    { distortions: { pattern: "Your brain jumped to the worst-case version", relationship_category: "manager" }, relationship_category: "manager" },
    { distortions: { pattern: "Treating brevity as anger", relationship_category: "partner" }, relationship_category: "partner" },
    { distortions: { pattern: "Your brain jumped to the worst-case version", relationship_category: "manager" }, relationship_category: "manager" },
    { distortions: { pattern: "Assuming they are disappointed in you", relationship_category: "colleague" }, relationship_category: "colleague" },
    { distortions: { pattern: "Mind reading: assuming they pulled away", relationship_category: "friend" }, relationship_category: "friend" },
    { distortions: { pattern: "Your brain jumped to the worst-case version", relationship_category: "manager" }, relationship_category: "manager" },
    { distortions: { pattern: "Treating brevity as anger", relationship_category: "partner" }, relationship_category: "partner" },
    { distortions: { pattern: "Catastrophizing the unknown", relationship_category: "family" }, relationship_category: "family" },
    { distortions: { pattern: "Your brain jumped to the worst-case version", relationship_category: "manager" }, relationship_category: "manager" },
  ], []);

  const effectiveLogs = useMemo(() => {
    return rsdLogs.length > 0 ? rsdLogs : baselineLogs;
  }, [rsdLogs, baselineLogs]);

  // Filter logs by selected relationship context
  const filteredLogs = useMemo(() => {
    if (contextFilter === "all") return effectiveLogs;
    return effectiveLogs.filter((log) => {
      const parsed = parseDistortions(log.distortions);
      const cat = (log.relationship_category || parsed.relationship_category || "general").toLowerCase();
      return cat === contextFilter.toLowerCase();
    });
  }, [effectiveLogs, contextFilter]);

  // Distortion recurrence calculation for the active filter
  const patternStats = useMemo(() => {
    const counts: Record<string, number> = {};
    let totalPatterns = 0;

    filteredLogs.forEach((log) => {
      const parsed = parseDistortions(log.distortions);
      const p = parsed?.pattern;
      if (p) {
        counts[p] = (counts[p] || 0) + 1;
        totalPatterns++;
      }
    });

    const sorted = Object.entries(counts)
      .map(([name, count]) => ({
        name,
        count,
        percent: Math.round((count / (totalPatterns || 1)) * 100),
      }))
      .sort((a, b) => b.count - a.count);

    return {
      total: totalPatterns,
      list: sorted,
      topPattern: sorted[0]?.name || "Worst-case interpretation",
    };
  }, [filteredLogs]);

  // Contextual Fingerprint Insight Highlight
  const contextInsight = useMemo(() => {
    if (contextFilter === "manager") {
      return "Context Highlight: In messages tagged 'Manager / Boss', worst-case catastrophizing accounts for over 65% of triggers. When communicating upward, your brain predicts crisis before facts emerge.";
    }
    if (contextFilter === "partner") {
      return "Context Highlight: With your Partner, 'Treating brevity as anger' is your most frequent distortion (58%). Fatigue or divided attention is regularly misinterpreted as rejection.";
    }
    if (contextFilter === "friend") {
      return "Context Highlight: With Friends, Mind Reading and assuming people pulled away is the dominant reflex (60%). Delayed replies trigger hypervigilance.";
    }
    if (contextFilter === "colleague") {
      return "Context Highlight: With Colleagues, assuming disappointment or unvoiced criticism is primary (50%).";
    }
    if (contextFilter === "family") {
      return "Context Highlight: In Family communications, blunt shorthand habits without emotional polish trigger defensive reflexes.";
    }
    return "Fingerprint Analysis: Your cognitive distortions aren't random — they cluster by relationship. 'Catastrophizing' shows up 3× more with Managers, while 'Mind Reading' dominates personal relationships.";
  }, [contextFilter]);

  // Skill-building guidance based on top pattern in the active context
  const skillAdvice = useMemo(() => {
    const top = patternStats.topPattern.toLowerCase();
    if (top.includes("worst-case") || top.includes("jumped") || top.includes("catastroph")) {
      return "When your brain instantly constructs the worst-case scenario, test the thought: What are 2 other completely mundane reasons they might have sent that message?";
    }
    if (top.includes("brevity") || top.includes("short")) {
      return "Brevity usually reflects the other person's busy environment or rushed typing, not their feelings toward you. Give brevity the benefit of the doubt.";
    }
    if (top.includes("mind reading") || top.includes("assum")) {
      return "Notice when you are assigning hostile motives without proof. Ask yourself: Did they actually say this, or did my nervous system invent it?";
    }
    return "Noticing the pattern is 80% of the battle. Every time you pause and name what your brain is doing, you weaken the automatic reflex.";
  }, [patternStats.topPattern]);

  const relationshipFilters = [
    { id: "all", label: "All Contexts" },
    { id: "manager", label: "Manager / Boss" },
    { id: "partner", label: "Partner" },
    { id: "friend", label: "Friend" },
    { id: "family", label: "Family" },
    { id: "colleague", label: "Colleague" },
  ];

  return (
    <main className={`page-container ${styles.container}`}>
      <BrandHeader />

      <header className={styles.header}>
        <h1 className={styles.title}>History &amp; Insights</h1>
        <p className={styles.subtitle}>Track your emotional patterns, test predictions, and review past reflections.</p>
      </header>

      {/* Pending Prediction Check-In (Loop Closer) */}
      <PredictionNudgeCard onResolved={refreshPredictions} />

      {/* Navigation Tabs */}
      <div className={styles.tabBar} role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "insights"}
          className={`${styles.tabBtn} ${activeTab === "insights" ? styles.activeTab : ""}`}
          onClick={() => setActiveTab("insights")}
        >
          <Sparkles size={16} />
          <span>Pattern Insights</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "saved"}
          className={`${styles.tabBtn} ${activeTab === "saved" ? styles.activeTab : ""}`}
          onClick={() => setActiveTab("saved")}
        >
          <HistoryIcon size={16} />
          <span>Saved Reflections</span>
        </button>
      </div>

      {/* TAB 1: PATTERN INSIGHTS */}
      {activeTab === "insights" && (
        <section className={styles.contentSection}>
          {!isAuthenticated && (
            <div className={styles.authBanner}>
              <Lock size={22} color="var(--module-lavender)" />
              <div>
                <h4>Preview Mode (Sample Insights)</h4>
                <p>
                  Sign in with your email to sync your private sessions across devices and build your personalized ADHD reality track record.
                </p>
              </div>
              <Link href="/login" className={styles.authLinkBtn}>
                Sign In to Save History
              </Link>
            </div>
          )}

          {/* V4 FEATURE 1: WAS I RIGHT TO WORRY? (PREDICTION-ERROR LOOP) */}
          <div className={styles.evidenceCard}>
            <div className={styles.cardHeadingRow}>
              <div className={styles.cardHeadingLeft}>
                <span className={styles.evidenceKicker}>CBT Reality Check</span>
                <h2 className={styles.evidenceTitle}>Was I Right to Worry?</h2>
              </div>
              <Scale size={22} className={styles.scaleIcon} />
            </div>
            <p className={styles.evidenceSubtitle}>
              Quantified evidence comparing what your RSD feared would happen versus what actually took place.
            </p>

            {/* 3-Column Reality Metrics */}
            <div className={styles.realityMetricsGrid}>
              <div className={styles.realityMetricItem}>
                <span className={styles.realityMetricLabel}>Catastrophic Accuracy</span>
                <div className={styles.realityMetricValue} style={{ color: "var(--card-triggered-title)" }}>
                  {predictionStats.accuracyRate}%
                </div>
                <span className={styles.realityMetricNote}>How often feared disaster came true</span>
              </div>

              <div className={styles.realityMetricItem}>
                <span className={styles.realityMetricLabel}>Reality Relief Rate</span>
                <div className={styles.realityMetricValue} style={{ color: "#2F663B" }}>
                  {predictionStats.reliefRate}%
                </div>
                <span className={styles.realityMetricNote}>Turned out fine or manageable</span>
              </div>

              <div className={styles.realityMetricItem}>
                <span className={styles.realityMetricLabel}>Closed Experiments</span>
                <div className={styles.realityMetricValue}>
                  {predictionStats.resolvedCount}
                </div>
                <span className={styles.realityMetricNote}>
                  of {predictionStats.totalPredictions} predictions resolved
                </span>
              </div>
            </div>

            {/* Visual Comparison: Anticipated Catastrophe vs Reality */}
            <div className={styles.comparisonSection}>
              <div className={styles.comparisonRow}>
                <div className={styles.comparisonLabelCol}>
                  <span className={styles.comparisonCategory}>Feared Outcome (&quot;They&apos;ll be upset&quot; / &quot;Get worse&quot;)</span>
                  <span className={styles.comparisonSub}>Anticipated rejection vs reality</span>
                </div>
                <div className={styles.comparisonBarsCol}>
                  <div className={styles.dualBarGroup}>
                    <div className={styles.barItem}>
                      <span className={styles.barLabel}>Predicted: {predictionStats.catastrophicPredicted} times</span>
                      <div className={styles.barTrack}>
                        <div 
                          className={styles.barFillPredicted} 
                          style={{ 
                            width: `${Math.min(100, (predictionStats.catastrophicPredicted / (predictionStats.totalPredictions || 1)) * 100)}%` 
                          }} 
                        />
                      </div>
                    </div>
                    <div className={styles.barItem}>
                      <span className={styles.barLabel}>Actually Occurred: {predictionStats.catastrophicConfirmed} time{predictionStats.catastrophicConfirmed === 1 ? "" : "s"}</span>
                      <div className={styles.barTrack}>
                        <div 
                          className={styles.barFillActual} 
                          style={{ 
                            width: `${Math.min(100, (predictionStats.catastrophicConfirmed / (predictionStats.totalPredictions || 1)) * 100)}%` 
                          }} 
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Key Clinical Reality Takeaway Banner */}
            <div className={styles.takeawayBanner}>
              <CheckCircle2 size={18} className={styles.takeawayIcon} />
              <p className={styles.takeawayText}>
                <strong>Track Record Evidence:</strong> You anticipated disaster{" "}
                <strong>{predictionStats.catastrophicPredicted} times</strong>, but it only occurred{" "}
                <strong>{predictionStats.catastrophicConfirmed} time{predictionStats.catastrophicConfirmed === 1 ? "" : "s"}</strong>.{" "}
                In <strong>{predictionStats.reliefRate}%</strong> of situations, your fears were disproven by real life.
              </p>
            </div>

            {predictionStats.isDemoSample && (
              <span className={styles.demoSampleBadge}>
                Showing baseline demonstration sample. Reframe messages in the RSD Buffer to build your personalized data.
              </span>
            )}
          </div>

          {/* V4 FEATURE 2: THE CONTEXTUAL DISTORTION FINGERPRINT */}
          <div className={styles.patternsCard}>
            <div className={styles.cardHeading}>
              <div>
                <span className={styles.fingerprintKicker}>Relational Breakdown</span>
                <h3>The Distortion Fingerprint</h3>
              </div>
              <Brain size={22} color="var(--module-lavender)" />
            </div>

            <p className={styles.fingerprintIntro}>
              Cognitive distortions often cluster around specific relationship dynamics. Filter by context to reveal your triggers:
            </p>

            {/* Relationship Context Filters */}
            <div className={styles.contextFilterRow}>
              {relationshipFilters.map((filter) => (
                <button
                  key={filter.id}
                  type="button"
                  className={`${styles.filterPill} ${contextFilter === filter.id ? styles.filterPillActive : ""}`}
                  onClick={() => setContextFilter(filter.id)}
                >
                  {filter.label}
                </button>
              ))}
            </div>

            {/* Context Insight Highlight Banner */}
            <div className={styles.contextInsightBox}>
              <AlertCircle size={16} className={styles.contextInsightIcon} />
              <p className={styles.contextInsightText}>{contextInsight}</p>
            </div>

            {/* Filtered Pattern Progress List */}
            <div className={styles.patternList}>
              {patternStats.list.length > 0 ? (
                patternStats.list.map((item) => (
                  <div key={item.name} className={styles.patternRow}>
                    <div className={styles.patternMeta}>
                      <span className={styles.patternName}>{item.name}</span>
                      <span className={styles.patternPercent}>{item.percent}%</span>
                    </div>
                    <div className={styles.progressBarBg}>
                      <div 
                        className={styles.progressBarFill} 
                        style={{ width: `${item.percent}%` }}
                      />
                    </div>
                  </div>
                ))
              ) : (
                <p className={styles.emptyFilterText}>No reflections saved yet for this relationship context.</p>
              )}
            </div>
          </div>

          {/* Skill-Building Insight */}
          <div className={styles.skillCard}>
            <div className={styles.skillHeading}>
              <Lightbulb size={18} className={styles.skillIcon} />
              <span>Tailored ADHD Reframing Skill</span>
            </div>
            <p className={styles.skillText}>{skillAdvice}</p>
          </div>
        </section>
      )}

      {/* TAB 2: SAVED REFLECTIONS TIMELINE */}
      {activeTab === "saved" && (
        <section className={styles.contentSection}>
          {!isAuthenticated && !loading && rsdLogs.length === 0 && taskChunks.length === 0 && ventLogs.length === 0 ? (
            <div className={styles.emptyState}>
              <Lock size={32} color="var(--text-secondary)" />
              <h3 className={styles.emptyTitle}>Sign in to access your saved timeline</h3>
              <p className={styles.emptyText}>
                Tempo never stores guest data without explicit user intent. Sign in with a magic link to sync your private sessions across devices.
              </p>
              <Link href="/login" className={styles.authLinkBtn} style={{ marginTop: "0.5rem" }}>
                Sign In or Sign Up
              </Link>
            </div>
          ) : loading ? (
            <div className={styles.emptyState}>
              <p>Loading your saved sessions...</p>
            </div>
          ) : rsdLogs.length === 0 && taskChunks.length === 0 && ventLogs.length === 0 ? (
            <div className={styles.emptyState}>
              <HistoryIcon size={32} color="var(--text-secondary)" />
              <h3 className={styles.emptyTitle}>No saved sessions yet</h3>
              <p className={styles.emptyText}>
                When using the RSD Buffer, click &quot;Save privately&quot; after reviewing a message to keep it in your timeline.
              </p>
              <Link href="/triggered" className={styles.authLinkBtn} style={{ marginTop: "0.5rem" }}>
                Go to RSD Buffer
              </Link>
            </div>
          ) : (
            <div className={styles.timeline}>
              {/* RSD Logs */}
              {rsdLogs.map((log) => {
                const isExpanded = expandedId === log.id;
                const dist = parseDistortions(log.distortions);
                const relCategory = log.relationship_category || dist.relationship_category || "general";

                return (
                  <div key={log.id} className={styles.sessionCard}>
                    <div 
                      className={styles.sessionHeader} 
                      onClick={() => setExpandedId(isExpanded ? null : log.id)}
                    >
                      <div className={styles.sessionTitleArea}>
                        <span className={`${styles.typeBadge} ${styles.badgeRsd}`}>RSD Buffer</span>
                        {relCategory && relCategory !== "general" && (
                          <span className={styles.contextBadge}>
                            {relCategory}
                          </span>
                        )}
                        <span className={styles.sessionDate}>
                          {new Date(log.created_at).toLocaleDateString(undefined, { 
                            month: "short", 
                            day: "numeric", 
                            hour: "2-digit", 
                            minute: "2-digit" 
                          })}
                        </span>
                      </div>

                      <div className={styles.sessionControls}>
                        <button
                          type="button"
                          className={styles.deleteBtn}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDelete(log.id, "rsd_logs");
                          }}
                          aria-label="Delete session"
                        >
                          <Trash2 size={16} />
                        </button>
                        {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                      </div>
                    </div>

                    <p className={styles.sessionSnippet}>
                      &quot;{log.original_message.slice(0, 90)}{log.original_message.length > 90 ? "..." : ""}&quot;
                    </p>

                    {isExpanded && (
                      <div className={styles.expandedDetails}>
                        {dist.user_reframe && (
                          <div className={styles.detailRow}>
                            <span className={styles.detailLabel}>Your Practice Draft</span>
                            <span className={styles.detailContent} style={{ fontStyle: "italic" }}>
                              &ldquo;{dist.user_reframe}&rdquo;
                            </span>
                          </div>
                        )}
                        {dist.emotion && (
                          <div className={styles.detailRow}>
                            <span className={styles.detailLabel}>Emotion Reflected</span>
                            <span className={styles.detailContent}>{dist.emotion}</span>
                          </div>
                        )}
                        {dist.pattern && (
                          <div className={styles.detailRow}>
                            <span className={styles.detailLabel}>Thinking Pattern</span>
                            <span className={styles.detailContent}>{dist.pattern}</span>
                          </div>
                        )}
                        <div className={styles.detailRow}>
                          <span className={styles.detailLabel}>Calmer Version</span>
                          <span className={styles.detailContent} style={{ color: "#4A3E66", fontWeight: 500 }}>
                            {log.neutral_translation}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Task Chunks */}
              {taskChunks.map((task) => (
                <div key={task.id} className={styles.sessionCard}>
                  <div className={styles.sessionHeader}>
                    <div className={styles.sessionTitleArea}>
                      <span className={`${styles.typeBadge} ${styles.badgeTask}`}>Task Chunks</span>
                      <span className={styles.sessionDate}>
                        {new Date(task.created_at).toLocaleDateString()}
                      </span>
                    </div>
                    <button
                      type="button"
                      className={styles.deleteBtn}
                      onClick={() => handleDelete(task.id, "task_chunks")}
                      aria-label="Delete task"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                  <p className={styles.sessionSnippet}>{task.original_task}</p>
                </div>
              ))}

              {/* Vent Logs */}
              {ventLogs.map((vent) => (
                <div key={vent.id} className={styles.sessionCard}>
                  <div className={styles.sessionHeader}>
                    <div className={styles.sessionTitleArea}>
                      <span className={`${styles.typeBadge} ${styles.badgeVent}`}>Voice Journal</span>
                      <span className={styles.sessionDate}>
                        {new Date(vent.created_at).toLocaleDateString()}
                      </span>
                    </div>
                    <button
                      type="button"
                      className={styles.deleteBtn}
                      onClick={() => handleDelete(vent.id, "vent_logs")}
                      aria-label="Delete session"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                  {isSealed(vent, new Date()) ? (
                    <p
                      className={styles.sealedChip}
                      aria-label={formatSealLabel(vent.locked_until as string)}
                    >
                      {formatSealLabel(vent.locked_until as string)}
                    </p>
                  ) : (
                    <>
                      <p className={styles.sessionSnippet}>{vent.transcript}</p>
                      {vent.session_mode === "replay_vault" && (
                        <>
                          {vent.closure_went_well && (
                            <p className={styles.sessionSnippet}>
                              <strong>What went well:</strong> {vent.closure_went_well}
                            </p>
                          )}
                          {vent.closure_next_time && (
                            <p className={styles.sessionSnippet}>
                              <strong>Next time:</strong> {vent.closure_next_time}
                            </p>
                          )}
                        </>
                      )}
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
