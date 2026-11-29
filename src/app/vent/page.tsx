"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useTempo } from "@/lib/TempoContext";
import AudioAnchorControl from "@/components/AudioAnchorControl";
import BodyDoublingSyndicate from "@/components/BodyDoublingSyndicate";
import { getAuditoryAnchor } from "@/lib/audioAnchor";
import {
  VAULT_SECONDS,
  vaultSecondsLeft,
  canSealVault,
  computeLockedUntil,
  formatSealLabel,
  vaultResponseAction,
  type LocalVentRecord,
} from "@/lib/replayVault";
import { 
  ChevronLeft, 
  Mic, 
  Square, 
  Edit3, 
  Bookmark, 
  RefreshCw, 
  Check,
  HeartHandshake
} from "lucide-react";
import styles from "./page.module.css";

export default function Vent() {
  const router = useRouter();
  const { setVentContext } = useTempo();
  
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [reply, setReply] = useState("");
  const [error, setError] = useState("");
  const [isCrisis, setIsCrisis] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [volumes, setVolumes] = useState<number[]>([0.1, 0.1, 0.1, 0.1, 0.1]);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animationRef = useRef<number | null>(null);

  const [inputMode, setInputMode] = useState<"voice" | "text">("voice");
  const [writtenText, setWrittenText] = useState("");
  const [recordSeconds, setRecordSeconds] = useState(0);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // Replay Vault state
  const [vaultMode, setVaultMode] = useState(false);
  const [vaultStart, setVaultStart] = useState(0);
  const [vaultLeft, setVaultLeft] = useState(VAULT_SECONDS);
  const [vaultClosing, setVaultClosing] = useState(false);
  const [wentWell, setWentWell] = useState("");
  const [nextTime, setNextTime] = useState("");
  const [sealedUntil, setSealedUntil] = useState<string | null>(null);
  const [grounding, setGrounding] = useState(false);
  const [announce, setAnnounce] = useState("");
  const [vaultNotice, setVaultNotice] = useState("");
  const vaultModeRef = useRef(false);
  const vaultTranscriptsRef = useRef<string[]>([]);
  const vaultReplyRef = useRef("");
  const vaultSessionIdRef = useRef(0);

  const vaultTicking = vaultMode && !vaultClosing && !sealedUntil;

  const closeAfterProcessRef = useRef(false);
  const vaultNoticeRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (!vaultNotice) return;
    const el = vaultNoticeRef.current;
    if (!el) return;
    el.scrollIntoView({ block: "center" });
    el.focus({ preventScroll: true });
  }, [vaultNotice]);

  const beginClose = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      // Do not close mid-recording: stop it, let its response append to the vault,
      // then close once processing finishes (see the effect below).
      mediaRecorderRef.current.stop();
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setIsRecording(false);
      setIsProcessing(true);
      closeAfterProcessRef.current = true;
      return;
    }
    vaultSessionIdRef.current += 1;
    if (canSealVault(vaultTranscriptsRef.current)) {
      setVaultClosing(true);
    } else {
      vaultModeRef.current = false;
      setVaultMode(false);
      setVaultNotice("Nothing to seal \u2014 vault closed.");
      setTranscript("");
      setReply("");
    }
  }, []);

  useEffect(() => {
    if (!vaultTicking) return;
    const id = setInterval(() => {
      const left = vaultSecondsLeft(vaultStart, Date.now());
      setVaultLeft(left);
      if (left === 0 && !isProcessing) {
        setAnnounce("Vault time is up");
        beginClose();
      }
    }, 1000);
    return () => clearInterval(id);
  }, [vaultTicking, vaultStart, beginClose, isProcessing]);

  useEffect(() => {
    if (!closeAfterProcessRef.current || isProcessing || isRecording) return;
    closeAfterProcessRef.current = false;
    if (!isCrisis) beginClose();
  }, [isProcessing, isRecording, isCrisis, beginClose]);

  const resetVaultState = () => {
    vaultSessionIdRef.current += 1;
    vaultTranscriptsRef.current = [];
    vaultReplyRef.current = "";
    setVaultClosing(false);
    setWentWell("");
    setNextTime("");
    setSealedUntil(null);
    setGrounding(false);
    setAnnounce("");
    setVaultLeft(VAULT_SECONDS);
    setVaultStart(Date.now());
  };

  const selectMode = (vault: boolean) => {
    if (vault === vaultMode) return;
    if (isRecording) stopRecording();
    vaultSessionIdRef.current += 1;
    setVaultNotice("");
    setIsCrisis(false);
    setTranscript("");
    setReply("");
    setWrittenText("");
    setError("");
    setSaved(false);
    resetVaultState();
    vaultModeRef.current = vault;
    setVaultMode(vault);
  };

  const recordVaultVent = (text: string, replyText: string) => {
    if (text.trim()) vaultTranscriptsRef.current.push(text.trim());
    vaultReplyRef.current = replyText;
  };

  const handleSeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wentWell.trim() || saving) return;
    setSaving(true);
    setError("");
    const transcriptAll = vaultTranscriptsRef.current.join("\n\n").slice(-12000);
    const lastReply = vaultReplyRef.current;
    let lockedUntil: string | null = null;
    try {
      const res = await fetch("/api/vent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          save: true,
          sessionMode: "replay_vault",
          transcript: transcriptAll,
          reply: lastReply,
          closureWentWell: wentWell.trim(),
          closureNextTime: nextTime.trim(),
          lockHours: 8,
        }),
      });
      const data = await res.json();
      if (data.isCrisis) {
        setIsCrisis(true);
        return;
      }
      if (!res.ok) throw new Error(data.error || "Could not seal the vault.");
      lockedUntil = data.lockedUntil || computeLockedUntil(new Date(), 8);
    } catch (err) {
      if (err instanceof TypeError) {
        lockedUntil = computeLockedUntil(new Date(), 8); // offline
      } else {
        setError(err instanceof Error ? err.message : "Could not seal the vault.");
      }
    } finally {
      setSaving(false);
    }
    if (!lockedUntil) return;
    try {
      const raw = localStorage.getItem("tempo_local_vents");
      const existing = raw ? JSON.parse(raw) : [];
      const record: LocalVentRecord = {
        id: "local_vent_" + Date.now(),
        created_at: new Date().toISOString(),
        transcript: transcriptAll,
        ai_reply: lastReply,
        session_mode: "replay_vault",
        closure_went_well: wentWell.trim(),
        closure_next_time: nextTime.trim() || null,
        locked_until: lockedUntil,
      };
      localStorage.setItem("tempo_local_vents", JSON.stringify([record, ...existing]));
    } catch {
      // ignore
    }
    setSealedUntil(lockedUntil);
  };

  const startGrounding = () => {
    getAuditoryAnchor().setMode("brown");
    setGrounding(true);
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
      if (audioContextRef.current) audioContextRef.current.close();
    };
  }, []);

  const updateWaveform = () => {
    if (!analyserRef.current) return;
    const dataArray = new Uint8Array(analyserRef.current.frequencyBinCount);
    analyserRef.current.getByteFrequencyData(dataArray);
    
    const step = Math.floor(dataArray.length / 5);
    const newVolumes = [
      dataArray[0] / 255,
      dataArray[step] / 255,
      dataArray[step * 2] / 255,
      dataArray[step * 3] / 255,
      dataArray[step * 4] / 255,
    ];
    setVolumes(newVolumes);

    animationRef.current = requestAnimationFrame(updateWaveform);
  };

  const startRecording = async () => {
    const startedInVault = vaultModeRef.current;
    const startedSession = vaultSessionIdRef.current;
    setError("");
    setRecordSeconds(0);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      
      const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioContextClass) {
        const audioCtx = new AudioContextClass();
        audioContextRef.current = audioCtx;
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 64;
        analyserRef.current = analyser;

        const source = audioCtx.createMediaStreamSource(stream);
        source.connect(analyser);
        updateWaveform();
      }

      const mediaRecorder = new MediaRecorder(stream, { mimeType: "audio/webm" });
      mediaRecorderRef.current = mediaRecorder;
      chunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          chunksRef.current.push(e.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(chunksRef.current, { type: "audio/webm" });
        stream.getTracks().forEach((track) => track.stop());
        if (audioContextRef.current) {
          audioContextRef.current.close();
          audioContextRef.current = null;
        }
        if (animationRef.current) {
          cancelAnimationFrame(animationRef.current);
        }
        await processAudio(audioBlob, startedInVault, startedSession);
      };

      mediaRecorder.start();
      setIsRecording(true);

      timerRef.current = setInterval(() => {
        setRecordSeconds((prev) => {
          if (prev >= 60) {
            stopRecording();
            return 60;
          }
          return prev + 1;
        });
      }, 1000);
    } catch (err: unknown) {
      if (err instanceof Error) {
        setError(err.message || "Microphone access denied or not supported.");
      } else {
        setError("Microphone access denied or not supported.");
      }
      setIsRecording(false);
    }
  };

  const stopRecording = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const processAudio = async (blob: Blob, startedInVault: boolean, startedSession: number) => {
    setIsProcessing(true);
    setError("");

    try {
      const reader = new FileReader();
      reader.readAsDataURL(blob);
      reader.onloadend = async () => {
        const base64Audio = reader.result as string;

        try {
          const response = await fetch("/api/vent", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ 
              audio: base64Audio,
              mimeType: blob.type || "audio/webm"
            }),
          });

          const data = await response.json();

          if (!response.ok) {
            throw new Error(data.error || "Failed to process audio.");
          }

          if (data.isCrisis) {
            setIsCrisis(true);
            return;
          }

          const action = vaultResponseAction(startedInVault, startedSession, vaultSessionIdRef.current);
          if (action === "discard") return;
          setTranscript(data.transcript || "");
          setReply(data.reply || "");
          if (action === "append") {
            recordVaultVent(data.transcript || "", data.reply || "");
          } else if (action === "open_vent" && data.transcript) {
            setVentContext(data.transcript);
          }
        } catch (err: unknown) {
          if (err instanceof Error) {
            setError(err.message || "An unexpected error occurred.");
          } else {
            setError("An unexpected error occurred.");
          }
        } finally {
          setIsProcessing(false);
        }
      };
    } catch (err: unknown) {
      if (err instanceof Error) {
        setError(err.message || "An error occurred while reading audio.");
      } else {
        setError("An error occurred while reading audio.");
      }
      setIsProcessing(false);
    }
  };

  const handleProcessWritten = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!writtenText.trim()) return;
    const startedInVault = vaultModeRef.current;
    const startedSession = vaultSessionIdRef.current;

    setIsProcessing(true);
    setError("");

    try {
      const response = await fetch("/api/vent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: writtenText.trim() }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to process written vent.");
      }

      if (data.isCrisis) {
        setIsCrisis(true);
        return;
      }

      const action = vaultResponseAction(startedInVault, startedSession, vaultSessionIdRef.current);
      if (action === "discard") return;
      setTranscript(writtenText.trim());
      setReply(data.reply || "");
      if (action === "append") {
        recordVaultVent(writtenText.trim(), data.reply || "");
      } else if (action === "open_vent") {
        setVentContext(writtenText.trim());
      }
    } catch (err: unknown) {
      if (err instanceof Error) {
        setError(err.message || "An unexpected error occurred.");
      } else {
        setError("An unexpected error occurred.");
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSaveReflection = async () => {
    if (saved || saving || !transcript) return;
    setSaving(true);
    try {
      const res = await fetch("/api/vent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          save: true,
          transcript,
          reply,
        }),
      });
      if (res.ok) {
        if (typeof window !== "undefined") {
          try {
            const raw = localStorage.getItem("tempo_local_vents");
            const existing = raw ? JSON.parse(raw) : [];
            const newEntry = {
              id: "local_vent_" + Date.now(),
              created_at: new Date().toISOString(),
              transcript,
              ai_reply: reply,
            };
            localStorage.setItem("tempo_local_vents", JSON.stringify([newEntry, ...existing]));
          } catch {
            // ignore
          }
        }
        setSaved(true);
      }
    } catch (err) {
      console.error("Save error:", err);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setIsCrisis(false);
    setTranscript("");
    setReply("");
    setWrittenText("");
    setError("");
    setSaved(false);
    setIsProcessing(false);
    setIsRecording(false);
    setRecordSeconds(0);
    if (timerRef.current) clearInterval(timerRef.current);
    if (vaultModeRef.current) {
      // Crisis return exits the vault: no timer, unsealed transcripts dropped.
      resetVaultState();
      vaultModeRef.current = false;
      setVaultMode(false);
    }
  };

  const formatTimer = (totalSeconds: number) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  return (
    <main className={`page-container ${styles.container}`}>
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
          <Mic size={12} strokeWidth={2.2} /> Sensory Vent
        </span>
      </div>

      {!isCrisis && (
        <div className={styles.vaultHeader}>
          <div className={styles.vaultPill} role="group" aria-label="Vent mode">
            <button
              type="button"
              className={styles.vaultPillBtn}
              aria-pressed={!vaultMode}
              onClick={() => selectMode(false)}
            >
              Open Vent
            </button>
            <button
              type="button"
              className={styles.vaultPillBtn}
              aria-pressed={vaultMode}
              onClick={() => selectMode(true)}
            >
              Replay Vault (10m)
            </button>
          </div>
          {vaultTicking && (
            <span className={styles.vaultCountdown} aria-live="off">
              {formatTimer(vaultLeft)} left
            </span>
          )}
          {vaultNotice && <p ref={vaultNoticeRef} className={styles.vaultNotice} role="status" aria-live="polite" tabIndex={-1}>{vaultNotice}</p>}
        </div>
      )}
      <div className={styles.srOnly} role="status" aria-live="polite">
        {announce}
      </div>

      {/* 1. Crisis View */}
      {isCrisis ? (
        <section className={styles.crisisSection} aria-live="assertive">
          <div className={styles.crisisCard}>
            <div className={styles.crisisIconWrapper}>
              <HeartHandshake size={24} />
            </div>
            <h2 className={styles.crisisTitle}>A pause for something heavier</h2>
            <p className={styles.crisisIntro}>
              It sounds like you may be carrying something really heavy right now. You don&apos;t have to navigate this alone.
            </p>

            <div className={styles.resourceList}>
              <div className={styles.resourceItem}>
                <span className={styles.resourceName}>988 Suicide &amp; Crisis Lifeline</span>
                <span className={styles.resourceDetail}>Call or text <strong>988</strong> (Free, confidential, 24/7 in US &amp; Canada)</span>
              </div>
              <div className={styles.resourceItem}>
                <span className={styles.resourceName}>Crisis Text Line</span>
                <span className={styles.resourceDetail}>Text <strong>HOME</strong> to <strong>741741</strong> to connect with a counselor</span>
              </div>
            </div>

            <div className={styles.crisisActions}>
              <button type="button" className={styles.outlineBtn} onClick={handleReset}>
                Return to Vent
              </button>
            </div>
          </div>
        </section>
      ) : vaultMode && sealedUntil ? (
        <section className={styles.vaultPanel}>
          <p className={styles.vaultSealed}>{formatSealLabel(sealedUntil)}</p>
          {!grounding ? (
            <button type="button" className={styles.primaryActionBtn} onClick={startGrounding}>
              Switch to 6-3-8-3 Grounding
            </button>
          ) : (
            <div className={styles.vaultGrounding}>
              <BodyDoublingSyndicate cadence="downregulate" />
              <AudioAnchorControl defaultMode="brown" />
            </div>
          )}
        </section>
      ) : vaultMode && vaultClosing ? (
        <section className={styles.vaultPanel}>
          <form onSubmit={handleSeal} className={styles.vaultForm}>
            <label className={styles.vaultField}>
              <span>What went well or stayed intact?</span>
              <input
                type="text"
                maxLength={500}
                className={styles.vaultInput}
                value={wentWell}
                onChange={(e) => setWentWell(e.target.value)}
                required
              />
            </label>
            <label className={styles.vaultField}>
              <span>One small thing to try next time (optional)?</span>
              <input
                type="text"
                maxLength={500}
                className={styles.vaultInput}
                value={nextTime}
                onChange={(e) => setNextTime(e.target.value)}
              />
            </label>
            <button
              type="submit"
              className={styles.primaryActionBtn}
              disabled={saving || isProcessing || !wentWell.trim()}
            >
              {saving ? "Sealing..." : "Seal for 8 hours"}
            </button>
          </form>
          {error && <div className={styles.error} role="alert">{error}</div>}
        </section>
      ) : !transcript && !reply ? (
        /* 2. Recording / Input View */
        <section className={styles.recordingSection}>
          <header className={styles.header}>
            <h1 className={styles.pageTitle}>Unfiltered Sensory Vent</h1>
            <p className={styles.pageSubtitle}>
              Speak or write freely in a quiet, private space. No judgment, no destination.
            </p>
          </header>

          <div className={styles.topControls}>
            <AudioAnchorControl />
            <div className={styles.modeSwitch} role="tablist">
              <button
                type="button"
                className={`${styles.modeSwitchBtn} ${inputMode === "voice" ? styles.activeMode : ""}`}
                onClick={() => setInputMode("voice")}
                role="tab"
                aria-selected={inputMode === "voice"}
              >
                <Mic size={14} />
                <span>Voice Journal</span>
              </button>
              <button
                type="button"
                className={`${styles.modeSwitchBtn} ${inputMode === "text" ? styles.activeMode : ""}`}
                onClick={() => setInputMode("text")}
                role="tab"
                aria-selected={inputMode === "text"}
              >
                <Edit3 size={14} />
                <span>Written Vent</span>
              </button>
            </div>
          </div>

          {inputMode === "voice" ? (
            <div className={styles.voicePanel}>
              {/* Soft Waveform Metering */}
              <div className={styles.meterContainer}>
                <div className={styles.visualizerBars}>
                  {volumes.map((vol, i) => (
                    <div 
                      key={i} 
                      className={styles.meterBar} 
                      style={{ height: `${Math.max(14, Math.min(100, vol * 100))}%` }}
                    />
                  ))}
                </div>
                <div className={styles.timerRow}>
                  <span className={styles.timerDisplay}>
                    {formatTimer(recordSeconds)} / 01:00
                  </span>
                  <span className={styles.statusDisplay}>
                    {isProcessing ? "Reflecting on your words..." : isRecording ? "Listening closely..." : "Ready when you are"}
                  </span>
                </div>
              </div>

              <div className={styles.voiceActionRow}>
                {!isRecording ? (
                  <button 
                    type="button"
                    className={styles.primaryActionBtn}
                    onClick={startRecording}
                    disabled={isProcessing}
                  >
                    <Mic size={16} />
                    <span>Begin Voice Recording</span>
                  </button>
                ) : (
                  <button 
                    type="button"
                    className={`${styles.primaryActionBtn} ${styles.recordingActionBtn}`}
                    onClick={stopRecording}
                  >
                    <Square size={16} />
                    <span>Stop &amp; Reflect</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            /* Written Vent Mode */
            <form onSubmit={handleProcessWritten} className={styles.textVentForm}>
              <div className={styles.deskInputPanel}>
                <div className={styles.deskHeader}>
                  <span className={styles.deskLabel}>Private Stream of Consciousness</span>
                </div>
                <textarea
                  className={styles.textVentArea}
                  placeholder="What is spinning in your mind right now? Unload it completely..."
                  value={writtenText}
                  onChange={(e) => setWrittenText(e.target.value)}
                  disabled={isProcessing}
                  autoFocus
                  rows={6}
                />
              </div>

              <button 
                type="submit" 
                className={styles.primaryActionBtn}
                disabled={isProcessing || !writtenText.trim()}
              >
                {isProcessing ? "Reflecting on thoughts..." : "Reflect on Vent"}
              </button>
            </form>
          )}

          {vaultMode && (
            <button type="button" className={styles.outlineBtn} onClick={beginClose} disabled={isProcessing}>
              Close Loop
            </button>
          )}

          {error && <div className={styles.error} role="alert">{error}</div>}
        </section>
      ) : (
        /* 3. Output Reflection View */
        <section className={styles.reflectionSection}>
          <div className={styles.transcriptBlock}>
            <span className={styles.blockKicker}>What you expressed</span>
            <p className={styles.transcriptQuote}>&ldquo;{transcript}&rdquo;</p>
          </div>

          <div className={styles.replyBlock}>
            <span className={styles.blockKicker}>Grounding Perspective</span>
            <div className={styles.replyText}>
              {reply.split("\n\n").map((para, i) => (
                <p key={i}>{para}</p>
              ))}
            </div>
          </div>

          {vaultMode ? (
            <div className={styles.actionRow}>
              <button
                type="button"
                className={styles.outlineBtn}
                onClick={() => {
                  setTranscript("");
                  setReply("");
                  setWrittenText("");
                }}
              >
                <RefreshCw size={14} />
                <span>Add another vent</span>
              </button>
              <button type="button" className={styles.saveBtn} onClick={beginClose} disabled={isProcessing}>
                <Check size={15} />
                <span>Close Loop</span>
              </button>
            </div>
          ) : (
          <div className={styles.actionRow}>
            <button
              type="button"
              className={styles.saveBtn}
              onClick={handleSaveReflection}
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
            <button type="button" className={styles.outlineBtn} onClick={handleReset}>
              <RefreshCw size={14} />
              <span>New vent session</span>
            </button>
          </div>
          )}

          {error && <div className={styles.error} role="alert">{error}</div>}
        </section>
      )}
    </main>
  );
}
