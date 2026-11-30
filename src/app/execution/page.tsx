"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import BrandHeader from "@/components/BrandHeader";
import MissingDataCard from "@/components/MissingDataCard";
import IgnitionCard from "@/components/IgnitionCard";
import { IGNITION_PERMISSION_TO_STOP } from "@/lib/ignitionCache";
import { selectMicroIgnitionNode } from "@/lib/microIgnition";
import { localStore, LocalTaskNode, LocalTaskEdge } from "@/lib/crdt/indexedDbStore";
import { syncEngine, SyncEngineStatus } from "@/lib/crdt/syncEngine";
import { VADAudioStreamer, VoiceStreamEvent } from "@/lib/audio/vadStreamer";
import {
  Cpu,
  Zap,
  CheckCircle2,
  Circle,
  GitBranch,
  Clock,
  Sparkles,
  Mic,
  MicOff,
  RotateCcw,
  Layers,
  Send,
  Flame,
  Activity,
  Compass,
  MessageSquare,
  ShieldCheck
} from "lucide-react";
import styles from "./page.module.css";

const nowMs = () => performance.now();

interface InjectedDagTask {
  title: string;
  estimated_mins?: number;
  cognitive_load?: number;
  context_tag?: string;
}

interface CompiledDagNode {
  id: string;
  title: string;
  estimated_mins: number;
  cognitive_load: number;
  context_tag: string;
  parent_dependencies?: string[];
}

interface SpeculateResult {
  cached?: boolean;
  latency_ms?: number;
  triage?: {
    urgency?: number;
    cognitive_friction?: number;
    required_action?: string;
    emotional_trigger_diagnosis?: string;
  };
  trajectories?: {
    accept?: {
      draft?: string;
      injected_dag_tasks?: InjectedDagTask[];
    };
    defer?: {
      draft?: string;
      suggested_new_deadline?: string;
    };
    clarify?: {
      draft?: string;
    };
  };
  missingDataHypotheses?: string[];
}

interface ScheduledSlot {
  node_id: string;
  title: string;
  start_minute: number;
  end_minute: number;
  duration_mins: number;
  cognitive_load: number;
  context_tag: string;
  is_momentum_pivot: boolean;
  context_switched: boolean;
}

export default function ExecutionEnginePage() {
  const [activeTab, setActiveTab] = useState<"dag" | "voice" | "comm">("dag");

  // Sync & Local-First Telemetry
  const [syncStatus, setSyncStatus] = useState<SyncEngineStatus>(syncEngine.getStatus());
  const [mutationLatencyMs, setMutationLatencyMs] = useState<number>(1.8);

  // DAG & Tasks State
  const [goalInput, setGoalInput] = useState("Finish distributed systems lab and prep team sync by 4 PM");
  const [tasks, setTasks] = useState<LocalTaskNode[]>([]);
  const [edges] = useState<LocalTaskEdge[]>([]);
  const [isCompiling, setIsCompiling] = useState(false);
  const [cacheHit, setCacheHit] = useState<boolean | null>(null);
  const [compileLatency, setCompileLatency] = useState<number | null>(null);

  // Deterministic Scheduler State
  const [scheduleSlots, setScheduleSlots] = useState<ScheduledSlot[]>([]);
  const [rescheduleLatency, setRescheduleLatency] = useState<number | null>(null);
  const [energyMode, setEnergyMode] = useState<"normal" | "stuck">("normal");

  // 90-second ignition (local, zero network)
  const [ignitionAction, setIgnitionAction] = useState<string | null>(null);
  const [ignitionNote, setIgnitionNote] = useState("");

  // Voice Stream State
  const [isRecording, setIsRecording] = useState(false);
  const [voiceEvents, setVoiceEvents] = useState<VoiceStreamEvent[]>([]);
  const [audioTelemetry, setAudioTelemetry] = useState<{ is_speech: boolean; rms_energy: number }>({
    is_speech: false,
    rms_energy: 0
  });
  const streamerRef = useRef<VADAudioStreamer | null>(null);

  // Comm Buffer State
  const [commInput, setCommInput] = useState("Can you jump on a quick call right now to discuss the project delays?");
  const [commResult, setCommResult] = useState<SpeculateResult | null>(null);
  const [isSpeculating, setIsSpeculating] = useState(false);

  // Deterministic DAG Rebalance Trigger (<15ms)
  const triggerRebalance = useCallback(async (nodeList: LocalTaskNode[], mode: "normal" | "stuck" = "normal") => {
    const t0 = nowMs();
    try {
      const resp = await fetch("/api/v2/schedule/rebalance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nodes: nodeList,
          start_minute: 0,
          energy_mode: mode
        })
      });
      const data = await resp.json();
      if (resp.ok && data.slots) {
        setScheduleSlots(data.slots);
        const elapsed = nowMs() - t0;
        setRescheduleLatency(Math.round((data.computation_time_ms || elapsed) * 100) / 100);
      }
    } catch (err) {
      console.warn("Rebalance error:", err);
    }
  }, []);

  // Initialize Local-First Store & Engine on Mount
  useEffect(() => {
    syncEngine.start();
    const unsub = syncEngine.subscribe((s) => setSyncStatus(s));

    // Load initial tasks from local IndexedDB
    localStore.getAllTaskNodes().then((nodes) => {
      if (nodes.length > 0) {
        setTasks(nodes);
        void triggerRebalance(nodes, "normal");
      } else {
        // Seed default educational DAG
        const clock = syncEngine.getClock();
        const t1: LocalTaskNode = {
          id: "node-init-1",
          title: "Isolate HLC clock drift & write unit tests",
          status: "COMPLETED",
          estimated_mins: 15,
          cognitive_load: 3,
          context_tag: "coding",
          parent_dependencies: [],
          hlc_timestamp: clock.now().serialize()
        };
        const t2: LocalTaskNode = {
          id: "node-init-2",
          title: "Implement DP topological rescheduler",
          status: "ACTIVE",
          estimated_mins: 25,
          cognitive_load: 4,
          context_tag: "coding",
          parent_dependencies: ["node-init-1"],
          hlc_timestamp: clock.now().serialize()
        };
        const t3: LocalTaskNode = {
          id: "node-init-3",
          title: "Verify p95 latency benchmarks under 12ms",
          status: "PENDING",
          estimated_mins: 15,
          cognitive_load: 2,
          context_tag: "admin",
          parent_dependencies: ["node-init-2"],
          hlc_timestamp: clock.now().serialize()
        };

        Promise.all([
          localStore.putTaskNode(t1),
          localStore.putTaskNode(t2),
          localStore.putTaskNode(t3)
        ]).then(() => {
          setTasks([t1, t2, t3]);
          void triggerRebalance([t1, t2, t3], "normal");
        });
      }
    });

    return () => {
      syncEngine.stop();
      unsub();
      if (streamerRef.current) {
        streamerRef.current.stopStreaming();
      }
    };
  }, [triggerRebalance]);

  // Instant Local-First Task Toggle (<5ms)
  const handleToggleTask = async (task: LocalTaskNode) => {
    const t0 = nowMs();
    const clock = syncEngine.getClock();
    const nextStatus = task.status === "COMPLETED" ? "PENDING" : "COMPLETED";

    const updatedNode: LocalTaskNode = {
      ...task,
      status: nextStatus,
      hlc_timestamp: clock.now().serialize(),
      updated_at: new Date().toISOString()
    };

    // Instant local mutation into IndexedDB
    await localStore.putTaskNode(updatedNode);
    const duration = nowMs() - t0;
    setMutationLatencyMs(Math.round(duration * 100) / 100);

    // Optimistically update UI state
    const updatedTasks = tasks.map((t) => (t.id === task.id ? updatedNode : t));
    setTasks(updatedTasks);

    // Rebalance timeline deterministically
    void triggerRebalance(updatedTasks, energyMode);
  };

  // Compile High-Level Goal to DAG via SSE / Semantic Cache
  const handleCompileGoal = async () => {
    if (!goalInput.trim()) return;
    setIsCompiling(true);
    setCacheHit(null);
    setCompileLatency(null);

    const t0 = nowMs();

    try {
      const resp = await fetch("/api/v2/tasks/compile-dag", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goal: goalInput,
          bypass_cache: false
        })
      });

      const data = await resp.json();
      if (resp.ok && data.dag) {
        const clock = syncEngine.getClock();
        const incomingNodes: LocalTaskNode[] = ((data.dag.nodes || []) as CompiledDagNode[]).map((n) => ({
          id: n.id,
          title: n.title,
          status: "PENDING",
          estimated_mins: n.estimated_mins,
          cognitive_load: n.cognitive_load,
          context_tag: n.context_tag,
          parent_dependencies: n.parent_dependencies || [],
          hlc_timestamp: clock.now().serialize()
        }));

        // Write all compiled nodes to local IndexedDB
        for (const n of incomingNodes) {
          await localStore.putTaskNode(n);
        }

        setTasks(incomingNodes);
        setCacheHit(data.cached || false);
        setCompileLatency(data.latency_ms || Math.round((nowMs() - t0) * 100) / 100);
        void triggerRebalance(incomingNodes, energyMode);
      }
    } catch (err) {
      console.warn("Compilation error:", err);
    } finally {
      setIsCompiling(false);
    }
  };

  // One-Click Stuck / Momentum Pivot
  const handlePivotStuck = () => {
    const nextMode = energyMode === "stuck" ? "normal" : "stuck";
    setEnergyMode(nextMode);
    triggerRebalance(tasks, nextMode);
  };

  const handleJustNinety = () => {
    const node = selectMicroIgnitionNode(tasks, edges);
    if (node) {
      setIgnitionNote("");
      setIgnitionAction("Start on: " + node.title);
    } else {
      setIgnitionNote("Nothing unlocked right now — add a tiny task first.");
    }
  };

  // Voice Stream Toggle with VAD
  const handleToggleVoiceStream = async () => {
    if (isRecording) {
      if (streamerRef.current) {
        streamerRef.current.stopStreaming();
        streamerRef.current = null;
      }
      setIsRecording(false);
    } else {
      try {
        const streamer = new VADAudioStreamer();
        streamer.subscribe((event) => {
          if (event.type === "AUDIO_TELEMETRY") {
            setAudioTelemetry({
              is_speech: Boolean(event.is_speech),
              rms_energy: event.rms_energy ?? 0
            });
          } else {
            setVoiceEvents((prev) => [event, ...prev.slice(0, 19)]);
            // If new node was emitted from voice stream, auto-inject into local IndexedDB
            if (event.type === "NODE_CREATED" && event.node) {
              const clock = syncEngine.getClock();
              const newNode: LocalTaskNode = {
                ...event.node,
                status: "PENDING",
                hlc_timestamp: clock.now().serialize()
              };
              localStore.putTaskNode(newNode).then(() => {
                setTasks((prev) => [newNode, ...prev]);
                triggerRebalance([newNode, ...tasks], energyMode);
              });
            }
          }
        });

        await streamer.startStreaming();
        streamerRef.current = streamer;
        setIsRecording(true);
      } catch (err) {
        console.warn("Could not start microphone stream, running in simulation mode:", err);
        // Simulation mode for environments without mic permission
        setIsRecording(true);
        setTimeout(() => {
          const simNode = {
            id: `node-${Date.now().toString(36)}`,
            title: "Debug Docker networking container connection",
            estimated_mins: 15,
            cognitive_load: 3,
            context_tag: "coding",
            parent_dependencies: [] as string[]
          };
          const simEvent: VoiceStreamEvent = {
            type: "NODE_CREATED",
            node: simNode
          };
          setVoiceEvents((prev) => [simEvent, ...prev]);
          const clock = syncEngine.getClock();
          const newNode: LocalTaskNode = {
            ...simNode,
            status: "PENDING",
            hlc_timestamp: clock.now().serialize()
          };
          localStore.putTaskNode(newNode).then(() => {
            setTasks((prev) => [newNode, ...prev]);
            triggerRebalance([newNode, ...tasks], energyMode);
          });
        }, 1200);

        setTimeout(() => {
          setVoiceEvents((prev) => [
            {
              type: "EPISODIC_INSIGHT",
              similarity: 0.88,
              topic: "Docker networking & port forwarding",
              recurring_count: 3,
              insight: "You mentioned getting blocked on Docker networking 3 times this week — recommend a 15-minute diagnostic spike before diving in."
            },
            ...prev
          ]);
        }, 2200);
      }
    }
  };

  // Speculative Communication Drafter
  const handleSpeculateComm = async () => {
    if (!commInput.trim()) return;
    setIsSpeculating(true);
    try {
      const resp = await fetch("/api/v2/comm/speculate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          inbound_text: commInput,
          relationship: "manager"
        })
      });
      const data = await resp.json();
      if (resp.ok) {
        setCommResult(data);
      }
    } catch (err) {
      console.warn("Comm speculation failed:", err);
    } finally {
      setIsSpeculating(false);
    }
  };

  // Inject Accepted Tasks into Task DAG
  const handleInjectAcceptTasks = async (injectedTasks: InjectedDagTask[]) => {
    if (!injectedTasks || injectedTasks.length === 0) return;
    const clock = syncEngine.getClock();

    const newNodes: LocalTaskNode[] = injectedTasks.map((t, idx) => ({
      id: `comm-inject-${Date.now()}-${idx}`,
      title: t.title,
      status: "PENDING",
      estimated_mins: t.estimated_mins || 20,
      cognitive_load: t.cognitive_load || 3,
      context_tag: t.context_tag || "communication",
      parent_dependencies: [],
      hlc_timestamp: clock.now().serialize()
    }));

    for (const n of newNodes) {
      await localStore.putTaskNode(n);
    }

    const updated = [...newNodes, ...tasks];
    setTasks(updated);
    triggerRebalance(updated, energyMode);
    setActiveTab("dag");
  };

  return (
    <main className={`page-container ${styles.container}`}>
      <BrandHeader />

      {/* Header & Subsystem Telemetry */}
      <header className={styles.engineHeader}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>
            <Cpu className={styles.titleIcon} size={28} />
            <span>Tempo Cognitive Engine</span>
            <span className={styles.badgeV2}>v2.0 Architecture</span>
          </h1>

          {/* Real-Time Telemetry Bar */}
          <div className={styles.telemetryBar}>
            <div className={styles.telemetryGroup}>
              <div className={styles.statusIndicator}>
                <span className={`${styles.statusDot} ${!syncStatus.isOnline ? styles.offline : ""}`} />
                <span>{syncStatus.isOnline ? "Local-First Active" : "Offline Storage Mode"}</span>
              </div>
              <div className={styles.telemetryMetric}>
                <span>Local Mutation:</span>
                <span className={styles.metricHighlight}>{mutationLatencyMs} ms</span>
              </div>
              {rescheduleLatency !== null && (
                <div className={styles.telemetryMetric}>
                  <span>DP Reschedule:</span>
                  <span className={styles.metricHighlight}>{rescheduleLatency} ms</span>
                </div>
              )}
            </div>

            <div className={styles.telemetryGroup}>
              <div className={styles.telemetryMetric}>
                <span>Causality:</span>
                <span className={styles.metricHighlight}>HLC LWW</span>
              </div>
              <div className={styles.telemetryMetric}>
                <span>Outbox:</span>
                <span className={styles.metricHighlight}>{syncStatus.pendingCount} deltas</span>
              </div>
            </div>
          </div>
        </div>

        <p className={styles.subtitle}>
          Distributed cognitive execution layer decoupling sub-5ms local UI mutations from asynchronous AI inference,
          featuring deterministic DP scheduling, WebAssembly VAD streaming, and semantic prompt caching.
        </p>
      </header>

      {/* Navigation Tabs */}
      <nav className={styles.subsystemTabs} aria-label="Engine Subsystems">
        <button
          className={`${styles.tabBtn} ${activeTab === "dag" ? styles.activeTab : ""}`}
          onClick={() => setActiveTab("dag")}
        >
          <GitBranch size={16} />
          <span>DAG Task Chunker & Scheduler</span>
        </button>

        <button
          className={`${styles.tabBtn} ${activeTab === "voice" ? styles.activeTab : ""}`}
          onClick={() => setActiveTab("voice")}
        >
          <Mic size={16} />
          <span>Streaming Voice Journal (VAD)</span>
        </button>

        <button
          className={`${styles.tabBtn} ${activeTab === "comm" ? styles.activeTab : ""}`}
          onClick={() => setActiveTab("comm")}
        >
          <MessageSquare size={16} />
          <span>Speculative Comm Buffer</span>
        </button>
      </nav>

      {/* TAB 1: DAG Compiler & Deterministic DP Scheduler */}
      {activeTab === "dag" && (
        <section className={styles.sectionCard}>
          <div className={styles.sectionHeader}>
            <div>
              <h2 className={styles.sectionTitle}>
                <Layers size={20} className={styles.titleIcon} />
                <span>Deterministic Task DAG & Knapsack Rescheduler</span>
              </h2>
              <p className={styles.sectionDesc}>
                Transforms unstructured goals into Directed Acyclic Graphs and solves optimal time blocks in &lt;15ms.
              </p>
            </div>

            <div className={styles.pivotGroup}>
              <button
                className={styles.pivotBtn}
                onClick={handlePivotStuck}
                title="Prioritizes ready low-friction momentum tasks in <15ms"
              >
                <RotateCcw size={15} />
                <span>{energyMode === "stuck" ? "Reset Normal Focus" : "I'm Stuck / Low Bandwidth"}</span>
              </button>
              <button type="button" className={styles.ignitionLink} onClick={handleJustNinety}>
                Just give me 90 seconds
              </button>
            </div>
          </div>

          {ignitionNote && <p className={styles.ignitionNote} role="status">{ignitionNote}</p>}
          {ignitionAction && (
            <IgnitionCard
              action={ignitionAction}
              permissionToStop={IGNITION_PERMISSION_TO_STOP}
              onKeepGoing={() => setIgnitionAction(null)}
              onStop={() => setIgnitionAction(null)}
            />
          )}

          {/* Goal Compiler Input */}
          <div className={styles.compilerInputBox}>
            <input
              type="text"
              value={goalInput}
              onChange={(e) => setGoalInput(e.target.value)}
              placeholder="Enter high-level objective to compile..."
              className={styles.textInput}
              disabled={isCompiling}
            />
            <button
              className={styles.primaryBtn}
              onClick={handleCompileGoal}
              disabled={isCompiling}
            >
              <Zap size={16} />
              <span>{isCompiling ? "Compiling DAG..." : "Compile DAG"}</span>
            </button>

            {cacheHit !== null && (
              <div className={styles.cacheBadge}>
                <Sparkles size={13} />
                <span>{cacheHit ? `Semantic Cache Hit (${compileLatency}ms)` : `Inference Compiled (${compileLatency}ms)`}</span>
              </div>
            )}
          </div>

          {/* Task Nodes Grid */}
          <div className={styles.nodeGrid}>
            {tasks.map((node) => {
              const isDone = node.status === "COMPLETED";
              return (
                <div key={node.id} className={`${styles.nodeCard} ${isDone ? styles.completed : ""}`}>
                  <div className={nodeCardTopClass(styles)}>
                    <div className={styles.nodeTitleWrapper}>
                      <button
                        className={styles.checkboxBtn}
                        onClick={() => handleToggleTask(node)}
                        aria-label={`Mark ${node.title} as ${isDone ? "pending" : "completed"}`}
                      >
                        {isDone ? <CheckCircle2 size={19} /> : <Circle size={19} />}
                      </button>
                      <h3 className={`${styles.nodeTitle} ${isDone ? styles.strike : ""}`}>
                        {node.title}
                      </h3>
                    </div>
                  </div>

                  <div className={styles.nodeBadges}>
                    <span className={`${styles.tagBadge} ${styles[node.context_tag] || ""}`}>
                      {node.context_tag}
                    </span>
                    <span className={styles.cogLoadBadge}>
                      Load: {node.cognitive_load}/5
                    </span>
                    <span className={styles.dependenciesRow}>
                      <Clock size={12} />
                      <span>{node.estimated_mins}m</span>
                    </span>
                  </div>

                  {node.parent_dependencies && node.parent_dependencies.length > 0 && (
                    <div className={styles.dependenciesRow}>
                      <GitBranch size={12} />
                      <span>Depends on: {node.parent_dependencies.join(", ")}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Deterministic Timeline Slots */}
          <div className={styles.timelineContainer}>
            <div className={styles.sectionHeader}>
              <h3 className={styles.sectionTitle}>
                <Clock size={17} />
                <span>Optimal Schedule Timeline</span>
              </h3>
              {rescheduleLatency !== null && (
                <span className={styles.cacheBadge}>
                  Calculated in {rescheduleLatency}ms
                </span>
              )}
            </div>

            <div className={styles.timelineSlots}>
              {scheduleSlots.map((slot, idx) => (
                <div
                  key={`${slot.node_id}-${idx}`}
                  className={`${styles.slotItem} ${slot.is_momentum_pivot ? styles.momentumPivot : ""}`}
                >
                  <span className={styles.slotTime}>
                    {formatMinuteOffset(slot.start_minute)} – {formatMinuteOffset(slot.end_minute)}
                  </span>
                  <span className={styles.slotTitle}>
                    {slot.title}
                  </span>
                  <span className={`${styles.tagBadge} ${styles[slot.context_tag] || ""}`}>
                    {slot.context_tag}
                  </span>
                  {slot.is_momentum_pivot && (
                    <span className={styles.cacheBadge}>
                      <Flame size={12} /> Momentum Pivot
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* TAB 2: Streaming Audio Journal & Live Graph Extraction */}
      {activeTab === "voice" && (
        <section className={styles.sectionCard}>
          <div className={styles.sectionHeader}>
            <div>
              <h2 className={styles.sectionTitle}>
                <Mic size={20} className={styles.titleIcon} />
                <span>Real-Time Streaming Voice Journal & Episodic Memory</span>
              </h2>
              <p className={styles.sectionDesc}>
                Bi-directional 16kHz WebSocket stream with client-side VAD silence stripping.
                Extracts DAG nodes and surfaces historical blockers from pgvector in real time.
              </p>
            </div>
          </div>

          <div className={styles.voiceStreamControls}>
            <button
              className={`${styles.micBtn} ${isRecording ? styles.recording : ""}`}
              onClick={handleToggleVoiceStream}
            >
              {isRecording ? <MicOff size={18} /> : <Mic size={18} />}
              <span>{isRecording ? "Stop Streaming" : "Start Live Voice Stream"}</span>
            </button>

            {isRecording && (
              <div className={styles.audioWaveform}>
                <Activity size={16} />
                <span>
                  {audioTelemetry.is_speech ? "Active Speech (Streaming)" : "Silence (VAD Stripped)"}
                </span>
                <span>• RMS: {audioTelemetry.rms_energy}</span>
              </div>
            )}
          </div>

          {/* Live Stream Event Feed */}
          <div className={styles.eventsFeed}>
            {voiceEvents.length === 0 ? (
              <div className={styles.eventCard}>
                <span>Click &quot;Start Live Voice Stream&quot; and speak aloud (e.g. &quot;I need to fix the Docker networking bug, then write the design report&quot;) to observe real-time node extraction.</span>
              </div>
            ) : (
              voiceEvents.map((ev, idx) => (
                <div
                  key={idx}
                  className={`${styles.eventCard} ${ev.type === "EPISODIC_INSIGHT" ? styles.episodic : ""}`}
                >
                  {ev.type === "NODE_CREATED" && (
                    <>
                      <Zap size={16} className={styles.titleIcon} />
                      <div>
                        <strong>Node Extracted:</strong> {ev.node?.title} ({ev.node?.estimated_mins}m, {ev.node?.context_tag})
                      </div>
                    </>
                  )}
                  {ev.type === "DEPENDENCY_LINKED" && (
                    <>
                      <GitBranch size={16} />
                      <div>
                        <strong>Dependency Linked:</strong> {ev.from_node_id} &rarr; {ev.to_node_id}
                      </div>
                    </>
                  )}
                  {ev.type === "EPISODIC_INSIGHT" && (
                    <>
                      <Sparkles size={16} style={{ color: "var(--secondary-blue)" }} />
                      <div>
                        <strong>Episodic Blocker Identified ({ev.recurring_count}x this week):</strong> {ev.insight}
                      </div>
                    </>
                  )}
                  {ev.type === "SENTIMENT_SHIFT" && (
                    <>
                      <Compass size={16} />
                      <div>
                        <strong>Sentiment Shift:</strong> {ev.sentiment} (Cognitive strain: {ev.cognitive_state_score})
                      </div>
                    </>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* TAB 3: Speculative Context-Aware Communication Buffer */}
      {activeTab === "comm" && (
        <section className={styles.sectionCard}>
          <div className={styles.sectionHeader}>
            <div>
              <h2 className={styles.sectionTitle}>
                <MessageSquare size={20} className={styles.titleIcon} />
                <span>Context-Aware Speculative Communication Buffer</span>
              </h2>
              <p className={styles.sectionDesc}>
                Scores inbound friction and parallel-drafts three distinct response vectors: Accept/Execute, Defer/Boundary, and Clarify/Compress.
              </p>
            </div>
          </div>

          <div className={styles.compilerInputBox}>
            <input
              type="text"
              value={commInput}
              onChange={(e) => setCommInput(e.target.value)}
              placeholder="Paste inbound message from boss, professor, or client..."
              className={styles.textInput}
              disabled={isSpeculating}
            />
            <button
              className={styles.primaryBtn}
              onClick={handleSpeculateComm}
              disabled={isSpeculating}
            >
              <Send size={16} />
              <span>{isSpeculating ? "Speculating Drafts..." : "Speculate 3 Vectors"}</span>
            </button>
          </div>

          {commResult && (
            <>
              {/* Triage & Friction Score */}
              <div className={styles.telemetryBar} style={{ marginBottom: "1rem" }}>
                <div className={styles.telemetryGroup}>
                  <div className={styles.telemetryMetric}>
                    <span>Urgency:</span>
                    <span className={styles.metricHighlight}>{commResult.triage?.urgency}/5</span>
                  </div>
                  <div className={styles.telemetryMetric}>
                    <span>Cognitive Friction:</span>
                    <span className={styles.metricHighlight}>{commResult.triage?.cognitive_friction}/5</span>
                  </div>
                  <div className={styles.telemetryMetric}>
                    <span>Action:</span>
                    <span className={styles.metricHighlight}>{commResult.triage?.required_action}</span>
                  </div>
                </div>
                <div className={styles.telemetryMetric}>
                  <span>Diagnosis:</span>
                  <span style={{ fontSize: "0.82rem", color: "var(--text-secondary)" }}>
                    {commResult.triage?.emotional_trigger_diagnosis}
                  </span>
                </div>
              </div>

              {Array.isArray(commResult.missingDataHypotheses) && (
                <MissingDataCard hypotheses={commResult.missingDataHypotheses} headingLevel={3} />
              )}

              {/* Three Parallel Vectors Grid */}
              <div className={styles.commVectorGrid}>
                {/* Vector 1: Accept / Execute */}
                <div className={styles.commCard}>
                  <div>
                    <h4 className={styles.commCardTitle} style={{ color: "#23472c" }}>
                      <CheckCircle2 size={16} />
                      <span>Vector 1: Accept & Execute</span>
                    </h4>
                    <p className={styles.commCardDraft}>
                      {commResult.trajectories?.accept?.draft}
                    </p>
                  </div>

                  <button
                    className={styles.actionBtn}
                    onClick={() => {
                      const tasksToInject = commResult.trajectories?.accept?.injected_dag_tasks;
                      if (tasksToInject) handleInjectAcceptTasks(tasksToInject);
                    }}
                  >
                    <span>Insert Action Node into Task DAG &rarr;</span>
                  </button>
                </div>

                {/* Vector 2: Defer / Boundary */}
                <div className={styles.commCard}>
                  <div>
                    <h4 className={styles.commCardTitle} style={{ color: "#57400d" }}>
                      <ShieldCheck size={16} />
                      <span>Vector 2: Defer & Boundary</span>
                    </h4>
                    <p className={styles.commCardDraft}>
                      {commResult.trajectories?.defer?.draft}
                    </p>
                  </div>

                  <div className={styles.dependenciesRow}>
                    <Clock size={13} />
                    <span>Free slot in DAG: {commResult.trajectories?.defer?.suggested_new_deadline || "Tomorrow 2:00 PM"}</span>
                  </div>
                </div>

                {/* Vector 3: Clarify / Compress */}
                <div className={styles.commCard}>
                  <div>
                    <h4 className={styles.commCardTitle} style={{ color: "#4b3d63" }}>
                      <Zap size={16} />
                      <span>Vector 3: Clarify & Compress</span>
                    </h4>
                    <p className={styles.commCardDraft}>
                      {commResult.trajectories?.clarify?.draft}
                    </p>
                  </div>

                  <div className={styles.dependenciesRow}>
                    <span>2-sentence friction reduction</span>
                  </div>
                </div>
              </div>
            </>
          )}
        </section>
      )}
    </main>
  );
}

function nodeCardTopClass(stylesMap: Record<string, string>) {
  return stylesMap.nodeCardTop;
}

function formatMinuteOffset(minutes: number): string {
  const baseHour = 9;
  const totalMins = baseHour * 60 + minutes;
  const h = Math.floor(totalMins / 60) % 24;
  const m = totalMins % 60;
  const ampm = h >= 12 ? "PM" : "AM";
  const displayH = h % 12 === 0 ? 12 : h % 12;
  const displayM = m < 10 ? `0${m}` : m;
  return `${displayH}:${displayM} ${ampm}`;
}
