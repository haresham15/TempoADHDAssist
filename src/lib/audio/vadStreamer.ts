/**
 * Client-Side Audio Pipeline & Voice Activity Detection (VAD) Streamer.
 * Captures 16kHz mono PCM microphone audio, strips silence frames locally in the browser,
 * and maintains a persistent bi-directional WebSocket connection to the Tempo streaming backend.
 */

export interface VoiceStreamEvent {
  type: "NODE_CREATED" | "DEPENDENCY_LINKED" | "COMM_DRAFT_QUEUED" | "SENTIMENT_SHIFT" | "EPISODIC_INSIGHT" | "AUDIO_TELEMETRY" | "SESSION_INITIALIZED";
  is_speech?: boolean;
  rms_energy?: number;
  node?: {
    id: string;
    title: string;
    estimated_mins: number;
    cognitive_load: number;
    context_tag: string;
    parent_dependencies?: string[];
  };
  similarity?: number;
  topic?: string;
  recurring_count?: number;
  insight?: string;
  from_node_id?: string;
  to_node_id?: string;
  sentiment?: string;
  cognitive_state_score?: number;
  [key: string]: unknown;
}

export type VoiceEventListener = (event: VoiceStreamEvent) => void;

export class VADAudioStreamer {
  private audioCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private ws: WebSocket | null = null;
  private isStreaming = false;
  private listeners: Set<VoiceEventListener> = new Set();
  private silenceThreshold = 0.015; // Normalized amplitude threshold
  private consecutiveSilenceCount = 0;

  constructor(private wsUrl?: string, private sessionMode?: "open_vent" | "replay_vault") {
    if (!this.wsUrl) {
      if (typeof window !== "undefined") {
        const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
        // Connect to FastAPI on 8000 in dev or current host
        this.wsUrl = `${protocol}//${window.location.hostname}:8000/ws/v2/voice-stream`;
      }
    }
  }

  public subscribe(listener: VoiceEventListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(event: VoiceStreamEvent) {
    this.listeners.forEach((l) => l(event));
  }

  public async startStreaming(): Promise<void> {
    if (this.isStreaming || typeof window === "undefined") return;

    // Connect WebSocket
    try {
      const baseUrl = this.wsUrl || "ws://localhost:8000/ws/v2/voice-stream";
      const url = this.sessionMode
        ? `${baseUrl}${baseUrl.includes("?") ? "&" : "?"}session_mode=${this.sessionMode}`
        : baseUrl;
      this.ws = new WebSocket(url);
      this.ws.binaryType = "arraybuffer";

      this.ws.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(ev.data);
          this.emit(parsed);
        } catch {
          // Non-JSON frame
        }
      };

      this.ws.onerror = (e) => {
        console.warn("[VADStreamer] WebSocket error:", e);
      };

      this.ws.onclose = () => {
        console.log("[VADStreamer] WebSocket disconnected.");
      };
    } catch (err) {
      console.warn("[VADStreamer] Could not open WebSocket connection:", err);
    }

    // Capture User Media
    try {
      this.mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true
        }
      });

      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = new AudioContextClass({ sampleRate: 16000 });
      const source = this.audioCtx.createMediaStreamSource(this.mediaStream);

      // Buffer size 2048 samples at 16kHz ≈ 128ms
      this.processorNode = this.audioCtx.createScriptProcessor(2048, 1, 1);

      this.processorNode.onaudioprocess = (e) => {
        if (!this.isStreaming) return;

        const inputData = e.inputBuffer.getChannelData(0);
        let sumSquares = 0.0;

        for (let i = 0; i < inputData.length; i++) {
          sumSquares += inputData[i] * inputData[i];
        }
        const rms = Math.sqrt(sumSquares / inputData.length);

        // VAD Silence Stripping: Check if audio frame has active speech
        if (rms < this.silenceThreshold) {
          this.consecutiveSilenceCount++;
          // Send occasional heartbeat telemetry but strip pure silence PCM frames
          if (this.consecutiveSilenceCount % 20 === 0) {
            this.emit({
              type: "AUDIO_TELEMETRY",
              is_speech: false,
              rms_energy: Math.round(rms * 1000)
            });
          }
          return;
        }

        // Active speech frame: convert Float32 to Int16 PCM
        this.consecutiveSilenceCount = 0;
        const pcm16 = new Int16Array(inputData.length);
        for (let i = 0; i < inputData.length; i++) {
          const s = Math.max(-1, Math.min(1, inputData[i]));
          pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
        }

        // Stream PCM binary bytes over WebSocket
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(pcm16.buffer);
        }

        this.emit({
          type: "AUDIO_TELEMETRY",
          is_speech: true,
          rms_energy: Math.round(rms * 1000)
        });
      };

      source.connect(this.processorNode);
      this.processorNode.connect(this.audioCtx.destination);
      this.isStreaming = true;
    } catch (micErr) {
      console.warn("[VADStreamer] Mic capture error:", micErr);
      throw micErr;
    }
  }

  public sendTranscriptChunk(text: string): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        type: "TRANSCRIPT_CHUNK",
        text
      }));
    }
  }

  public stopStreaming(): void {
    this.isStreaming = false;

    if (this.processorNode) {
      this.processorNode.disconnect();
      this.processorNode = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close();
      this.audioCtx = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
